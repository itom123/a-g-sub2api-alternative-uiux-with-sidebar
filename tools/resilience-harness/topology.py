"""Production-shaped, sanitized Caddy configs and namespace-only TCP relays."""
import json
import os
import socket
import socketserver
import threading
import time
from pathlib import Path

CADDY_VERSION = "2.11.7"
CADDY_SHA256 = "727b91701a392de6ebc5027509f548bf39979e5216340d0faed8fa5e69c84f8b"
CADDY_SHA512 = "a7a433a1b133efc3c8d10eb0b99d52a24b5ef5c322dc77f5282182b1c0402139ab83f3a99f0c52409df77d20123fb0b523edad8a66d8f5e49136197bf61ef0e7"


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
               "routes": [{"handle": [{"handler": "reverse_proxy", "upstreams": [{"dial": "203.0.113.2:8080"}]}]}]}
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
            result["logging"] = {"logs": {"default": {"level": "ERROR",
                "writer": {"output": "file", "filename": str(Path(error_log_dir) / (hop + "-errors.jsonl")), "roll": False},
                "encoder": {"format": "filter", "wrap": {"format": "json"},
                            "fields": {"request": {"filter": "delete"}, "resp_headers": {"filter": "delete"}}}}}}
        return result
    return {"edge": wrap({"edge": edge}, "edge"), "frontend": wrap(servers, "frontend")}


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
                            paused_at = time.monotonic()
                            stop.wait(control["pause_s"])
                            metrics = {"case": control.get("case"), "forwarded_body_bytes": sent,
                                       "requested_pause_s": control["pause_s"],
                                       "pause_started_monotonic_s": paused_at,
                                       "pause_ended_monotonic_s": time.monotonic(),
                                       "effective_pause_s": round(time.monotonic() - paused_at, 3),
                                       "ended_by_upstream": stop.is_set()}
                            path = Path(str(control_path) + f".{port}.json")
                            temporary = Path(str(path) + f".{threading.get_ident()}.tmp")
                            temporary.write_text(json.dumps(metrics))
                            os.replace(temporary, path)
                            control = {}  # Exactly one pause for this request.
                            if stop.is_set():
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
