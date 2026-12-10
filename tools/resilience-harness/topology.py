"""Production-shaped, sanitized Caddy configs and namespace-only TCP relays."""
import json
import copy
import hashlib
import os
import socket
import socketserver
import threading
import time
import uuid
from pathlib import Path

CADDY_VERSION = "2.11.7"
CADDY_SHA256 = "727b91701a392de6ebc5027509f548bf39979e5216340d0faed8fa5e69c84f8b"
CADDY_SHA512 = "a7a433a1b133efc3c8d10eb0b99d52a24b5ef5c322dc77f5282182b1c0402139ab83f3a99f0c52409df77d20123fb0b523edad8a66d8f5e49136197bf61ef0e7"


def relay_cancel_file(control_path, case):
    tag = hashlib.sha256(str(case).encode()).hexdigest()[:16]
    return Path(str(control_path) + "." + tag + ".cancel")


def relay_pause_records(control_path, case):
    cancel = relay_cancel_file(control_path, case)
    prefix = cancel.name.removesuffix(".cancel")
    return [record for path in cancel.parent.glob(prefix + ".*.json")
            if (record := json.loads(path.read_text())).get("case") == case]


def record_pause(control_path, port, control, sent, stop):
    """Publish before waiting, then fence this flow on client termination.

    Separate case/flow records prevent an old paused writer from overwriting a
    later case. A terminal client cancels the remaining forwarding, not merely
    the wait, so bytes cannot be dispatched late into the next oracle interval.
    """
    case = control.get("case")
    cancel = relay_cancel_file(control_path, case)
    flow = uuid.uuid4().hex[:12]
    path = Path(str(control_path) + f".{cancel.stem.split('.')[-1]}.{port}.{flow}.json")
    started = time.monotonic()
    record = {"case": case, "phase": "started", "forwarded_body_bytes": sent,
              "requested_pause_s": control["pause_s"], "pause_started_monotonic_s": started,
              "pause_ended_monotonic_s": None, "effective_pause_s": None, "end_reason": None,
              "cancelled_before_forwarding": False}

    def publish():
        temporary = Path(str(path) + ".tmp")
        temporary.write_text(json.dumps(record))
        os.replace(temporary, path)

    publish()
    deadline = started + control["pause_s"]
    while True:
        if cancel.exists():
            reason = "client-terminated"
            break
        if stop.is_set():
            reason = "upstream-closed"
            break
        remaining = deadline - time.monotonic()
        if remaining <= 0:
            reason = "timer-elapsed"
            break
        stop.wait(min(remaining, 0.05))
    ended = time.monotonic()
    record.update(phase="ended", pause_ended_monotonic_s=ended, effective_pause_s=round(ended - started, 6),
                  end_reason=reason, ended_by_upstream=reason == "upstream-closed",
                  cancelled_before_forwarding=reason != "timer-elapsed")
    publish()
    return reason != "timer-elapsed"


def configs(region, cert, key, error_log_dir=None):
    active = {"uri": "/health", "interval": 10_000_000_000,
              "timeout": (10 if region == "sg" else 3) * 1_000_000_000,
              "fails": 3 if region == "sg" else 2, "passes": 1 if region == "sg" else 2}
    proxy = {"handler": "reverse_proxy", "upstreams": [{"dial": f"127.0.0.1:{port}"} for port in (18080, 18081, 18082)],
             "health_checks": {"active": active}, "transport": {"protocol": "http"},
             "load_balancing": {"selection_policy": {"policy": "least_conn"},
                                "try_duration": (15 if region == "sg" else 3) * 1_000_000_000,
                                "try_interval": 250_000_000}}
    if region == "jp":
        proxy["load_balancing"]["retry_match"] = [{"method": ["GET", "HEAD"]}]
        proxy["health_checks"]["passive"] = {"fail_duration": 20_000_000_000, "max_fails": 2}
        proxy["transport"]["response_header_timeout"] = 180_000_000_000
        proxy.update(flush_interval=-1, stream_close_delay=300_000_000_000)
    handlers = ([{"handler": "request_body", "max_size": 256000000}] if region == "sg" else []) + [proxy]
    edge = {"listen": [":8443"], "max_header_bytes": 16384,
            "read_idle_timeout": 60_000_000_000, "write_idle_timeout": 60_000_000_000,
            "protocols": ["h1", "h2"], "tls_connection_policies": [{}],
            "routes": [{"handle": handlers}]}

    def front(limit, listeners, tls):
        obj = {"listen": listeners, "max_header_bytes": limit,
               "read_idle_timeout": 60_000_000_000, "write_idle_timeout": 60_000_000_000,
               "protocols": ["h1", "h2", "h2c"],
               "routes": [
                   # CI-only negative oracle: any residual nonempty header on
                   # the alternate host is rejected before the real app. This
                   # prevents origin multi-value rejection hiding a bad strip.
                   {"match": [{"host": ["*.alternate.test"], "header": {"X-AG-Edge-Id": ["*"]}}],
                    "terminal": True, "handle": [{"handler": "static_response", "status_code": 418,
                        "body": "synthetic strip tripwire"}]},
                   {"handle": [{"handler": "reverse_proxy", "upstreams": [{"dial": "203.0.113.2:8080"}]}]}]}
        if tls:
            obj["tls_connection_policies"] = [{}]
        return obj

    servers = {"frontend": front(16384, [":8081"], False),
               "frontend-header-probe": front(16384, [":8443"], True),
               "frontend-32k-header-probe": front(32768, [":8444"], True)}

    def wrap(http_servers, hop):
        result = {"admin": {"disabled": True},
                "apps": {"http": {"servers": {name: {**value, "automatic_https": {"disable": True}} for name, value in http_servers.items()}},
                         "tls": {"certificates": {"load_files": [{"certificate": str(cert), "key": str(key)}]}}}}
        if error_log_dir is not None:
            result["logging"] = {"logs": {"default": {"level": "DEBUG", "include": ["http.log.error"],
                "writer": {"output": "file", "filename": str(Path(error_log_dir) / (hop + "-errors.jsonl")), "roll": False},
                "encoder": {"format": "filter", "wrap": {"format": "json"},
                            "fields": {"request": {"filter": "delete"}, "resp_headers": {"filter": "delete"},
                                       "headers": {"filter": "delete"}}}}}}
        return result
    correlation_edge = copy.deepcopy(edge)
    correlation_edge["listen"] = [":9443"]
    correlation_edge["routes"][0]["handle"].insert(0, {"handler": "headers",
        "request": {"set": {"X-AG-Edge-Id": ["{http.request.uuid}"]}},
        # The origin echoes this field too. Apply Set after upstream headers
        # are copied; an eager Set would be appended to by reverse_proxy.
        "response": {"deferred": True, "set": {"X-AG-Edge-Id": ["{http.request.uuid}"]}}})
    correlation_edge["routes"][0]["handle"].insert(1, {"handler": "subroute", "routes": [
        {"handle": [{"handler": "log_append", "key": "edge_id", "value": "{http.request.uuid}"}]},
        {"match": [{"path": ["/_fixture/edge-error"]}], "handle": [
            {"handler": "error", "status_code": 502, "error": "synthetic edge-generated error"}]}]})
    # Deferred headers from the failed chain do not run in handle_errors.
    # The edge owns the single response value on this separate path as well.
    correlation_edge["errors"] = {"routes": [{"handle": [
        {"handler": "headers", "response": {"set": {"X-AG-Edge-Id": ["{http.request.uuid}"]}}},
        {"handler": "static_response", "status_code": "{http.error.status_code}",
         "headers": {"Content-Type": ["application/json"]},
         "body": json.dumps({"type": "error", "error": {
             "type": "api_error", "message": "synthetic edge-generated error"}})}]}]}
    alternate = copy.deepcopy(proxy)
    alternate["upstreams"] = [{"dial": "127.0.0.1:18080"}]
    alternate["headers"] = {"request": {"delete": ["X-AG-Edge-Id"]}}
    correlation_edge["routes"].insert(0, {"match": [{"host": ["*.alternate.test"]}],
        "terminal": True, "handle": [alternate]})
    if error_log_dir is not None:
        correlation_edge["logs"] = {"default_logger_name": "correlation"}
    edge_config = wrap({"edge": edge, "edge-id-fixture": correlation_edge}, "edge")
    if error_log_dir is not None:
        edge_config["logging"]["logs"]["correlation-access"] = {
            "level": "INFO", "include": ["http.log.access.correlation"],
            "writer": {"output": "file", "filename": str(Path(error_log_dir) / "edge-correlation.jsonl"), "roll": False},
            "encoder": {"format": "filter", "wrap": {"format": "json"},
                        "fields": {"request": {"filter": "delete"}, "resp_headers": {"filter": "delete"},
                                   "headers": {"filter": "delete"}, "user_id": {"filter": "delete"}}}}
    return {"edge": edge_config, "frontend": wrap(servers, "frontend")}


def relay(port, control_path, target=("198.51.100.2", 8081)):
    """Three independent receivers model forwarding, not SSH's TCP multiplexing.

    The long-haul pause is after an exact number of HTTP body bytes forwarded.
    No body/header value is retained. netem independently affects the TCP path.
    """
    class Handler(socketserver.BaseRequestHandler):
        def handle(self):
            upstream = socket.create_connection(target, timeout=5)
            downstream = self.request
            downstream.settimeout(190)
            upstream.settimeout(190)
            try:
                stop = threading.Event()

                def copy_response():
                    try:
                        while data := upstream.recv(65536):
                            downstream.sendall(data)
                    except OSError:
                        pass
                    finally:
                        stop.set()
                        try:
                            downstream.shutdown(socket.SHUT_WR)
                        except OSError:
                            pass

                thread = threading.Thread(target=copy_response, daemon=True)
                thread.start()

                def line():
                    value = bytearray()
                    while not value.endswith(b"\r\n"):
                        byte = downstream.recv(1)
                        if not byte or len(value) > 128 * 1024:
                            raise EOFError()
                        value.extend(byte)
                    return bytes(value)

                def copy_body(count, control, sent):
                    pause_at = control.get("pause_at", 16384)
                    while count and not stop.is_set():
                        if sent == pause_at and control.get("pause_s"):
                            aborted = record_pause(control_path, port, control, sent, stop)
                            control = {}  # Exactly one pause for this request.
                            if aborted:
                                stop.set()
                                try:
                                    upstream.shutdown(socket.SHUT_RDWR)
                                except OSError:
                                    pass
                                return sent
                        amount = min(count, 65536)
                        if sent < pause_at:
                            amount = min(amount, pause_at - sent)
                        data = downstream.recv(amount)
                        if not data:
                            raise EOFError()
                        upstream.sendall(data)
                        sent += len(data)
                        count -= len(data)
                    return sent

                # Parse each request so a reused receiver connection cannot skip
                # the next case's fault. Response bytes are copied unmodified.
                while not stop.is_set():
                    first = line()
                    header = bytearray(first)
                    fields = {}
                    while (item := line()) != b"\r\n":
                        header.extend(item)
                        name, value = item.split(b":", 1)
                        fields[name.strip().lower()] = value.strip().lower()
                    header.extend(b"\r\n")
                    upstream.sendall(header)
                    try:
                        control = json.loads(Path(control_path).read_text()) if first.startswith(b"POST ") else {}
                    except (OSError, ValueError):
                        control = {}
                    chunked = fields.get(b"transfer-encoding") == b"chunked"
                    length = int(fields.get(b"content-length", b"0"))
                    del header, fields, first
                    if chunked:
                        sent = 0
                        while True:
                            chunk = line()
                            upstream.sendall(chunk)
                            count = int(chunk.split(b";", 1)[0], 16)
                            if not count:
                                while True:
                                    trailer = line()
                                    upstream.sendall(trailer)
                                    if trailer == b"\r\n":
                                        break
                                break
                            sent = copy_body(count, control, sent)
                            upstream.sendall(line())
                    else:
                        copy_body(length, control, 0)
                thread.join(timeout=2)
            except (OSError, EOFError, ValueError):
                pass
            finally:
                upstream.close()

    class Server(socketserver.ThreadingTCPServer):
        allow_reuse_address = True
        daemon_threads = True

    server = Server(("127.0.0.1", port), Handler)
    server.handle_error = lambda *_: None
    return server
