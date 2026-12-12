"""Synthetic protocol fixtures. No production endpoints, data or credentials."""
import json
import re
import select
import secrets
import socket
import threading
import time
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from urllib.parse import urlsplit

MODELS = {"anthropic": "claude-sonnet-4-5", "openai": "gpt-4.1"}


def body(protocol="chat", stream=False, size=0, tag=None):
    model = MODELS["anthropic" if protocol == "messages" else "openai"]
    data = {"model": model, "stream": stream, "max_tokens": 32}
    if protocol == "responses":
        data.pop("max_tokens")
        data["input"] = "fixture"
    else:
        data["messages"] = [{"role": "user", "content": "fixture"}]
    # Padding is real synthetic input, rather than an unsupported extra field.
    field = data if protocol == "responses" else data["messages"][0]
    name = "input" if protocol == "responses" else "content"
    if tag is not None:
        if not re.fullmatch(r"hr2-[a-z0-9-]{1,64}", tag):
            raise ValueError("invalid synthetic tag")
        field[name] += " [ag-fixture:" + tag + "]"
    encoded = json.dumps(data, separators=(",", ":")).encode()
    if size:
        if size < len(encoded):
            raise ValueError("fixture size too small")
        field[name] += "a" * (size - len(encoded))
    return json.dumps(data, separators=(",", ":")).encode()


def fixture_tag(value):
    """Survives the real gateway's chat-to-Responses conversion; values stay private."""
    if isinstance(value, str):
        return set(re.findall(r"\[ag-fixture:(hr2-[a-z0-9-]{1,64})\]", value))
    if isinstance(value, dict):
        return set().union(*(fixture_tag(item) for item in value.values()))
    if isinstance(value, (list, tuple)):
        return set().union(*(fixture_tag(item) for item in value))
    return set()


def completion(protocol):
    usage = {"input_tokens": 11, "output_tokens": 7}
    if protocol == "messages":
        return {"id": "msg_fixture", "type": "message", "role": "assistant",
                "model": MODELS["anthropic"], "content": [{"type": "text", "text": "fixture-ok"}],
                "stop_reason": "end_turn", "stop_sequence": None, "usage": usage}
    if protocol == "responses":
        return {"id": "resp_fixture", "object": "response", "created_at": 1,
                "status": "completed", "model": MODELS["openai"],
                "output": [{"id": "item_fixture", "type": "message", "role": "assistant",
                            "status": "completed", "content": [{"type": "output_text", "text": "fixture-ok", "annotations": []}]}],
                "usage": {**usage, "total_tokens": 18}}
    return {"id": "chatcmpl_fixture", "object": "chat.completion", "created": 1,
            "model": MODELS["openai"], "choices": [{"index": 0, "message": {"role": "assistant", "content": "fixture-ok"}, "finish_reason": "stop"}],
            "usage": {"prompt_tokens": 11, "completion_tokens": 7, "total_tokens": 18}}


def events(protocol):
    final = completion(protocol)
    if protocol == "messages":
        start = {**final, "content": [], "stop_reason": None, "usage": {"input_tokens": 11, "output_tokens": 0}}
        return [("message_start", {"type": "message_start", "message": start}),
                ("content_block_start", {"type": "content_block_start", "index": 0, "content_block": {"type": "text", "text": ""}}),
                ("content_block_delta", {"type": "content_block_delta", "index": 0, "delta": {"type": "text_delta", "text": "fixture-ok"}}),
                ("content_block_stop", {"type": "content_block_stop", "index": 0}),
                ("message_delta", {"type": "message_delta", "delta": {"stop_reason": "end_turn", "stop_sequence": None}, "usage": {"output_tokens": 7}}),
                ("message_stop", {"type": "message_stop"})]
    if protocol == "responses":
        return [("response.created", {"type": "response.created", "response": {**final, "status": "in_progress", "output": []}}),
                ("response.output_text.delta", {"type": "response.output_text.delta", "item_id": "item_fixture", "output_index": 0, "content_index": 0, "delta": "fixture-ok"}),
                ("response.completed", {"type": "response.completed", "response": final})]
    base = {"id": "chatcmpl_fixture", "object": "chat.completion.chunk", "created": 1, "model": MODELS["openai"]}
    return [(None, {**base, "choices": [{"index": 0, "delta": {"role": "assistant", "content": "fixture-ok"}, "finish_reason": None}]}),
            (None, {**base, "choices": [{"index": 0, "delta": {}, "finish_reason": "stop"}]}),
            (None, {**base, "choices": [], "usage": final["usage"]}), (None, "[DONE]")]


class Oracle:
    def __init__(self):
        self.lock = threading.Lock()
        self.counts = {"executions": 0, "usage_events": 0, "completed": 0, "cancelled": 0, "provider_requests": 0}
        self.control = {}
        self.by_protocol = {}
        self.by_tag = {}
        self.lifecycle = {}

    def lifecycle_event(self, event):
        # An inert CI-only job attached to the real token-refresh lifecycle.
        if (event.get("case") not in ("grace600", "grace5", "adoption") or
                event.get("role") not in ("old", "new") or
                event.get("event") not in ("start", "tick", "stop")):
            return False
        with self.lock:
            row = self.lifecycle.setdefault(event["case"], {"active": [], "max_active": 0, "events": []})
            role, kind = event["role"], event["event"]
            if kind == "start":
                if role in row["active"]:
                    return False
                row["active"].append(role)
            if kind == "stop" and role in row["active"]:
                row["active"].remove(role)
            row["max_active"] = max(row["max_active"], len(row["active"]))
            # Bounded metadata only, no request values or payloads.
            if kind != "tick":
                row["events"].append({"role": role, "event": kind, "monotonic_s": time.monotonic()})
            else:
                row[role + "_ticks"] = row.get(role + "_ticks", 0) + 1
        return True

    def add(self, key, protocol=None, tag=None):
        with self.lock:
            self.counts[key] += 1
            if protocol is not None:
                counters = self.by_protocol.setdefault(protocol, {name: 0 for name in self.counts})
                counters[key] += 1
            if tag is not None:
                self.by_tag.setdefault(tag, {name: 0 for name in self.counts})[key] += 1

    def snapshot(self):
        with self.lock:
            return {**self.counts, "by_protocol": {key: dict(value) for key, value in self.by_protocol.items()},
                    "by_tag": {key: dict(value) for key, value in self.by_tag.items()},
                    "lifecycle": json.loads(json.dumps(self.lifecycle))}


def provider(address=("127.0.0.1", 9090)):
    oracle = Oracle()

    class Handler(BaseHTTPRequestHandler):
        protocol_version = "HTTP/1.1"

        def log_message(self, *_):
            pass  # Never log bodies, paths, headers or credentials.

        def reply(self, status, obj):
            payload = json.dumps(obj).encode()
            self.send_response(status)
            self.send_header("Content-Type", "application/json")
            self.send_header("request-id", "fixture-" + secrets.token_hex(12))
            self.send_header("Content-Length", str(len(payload)))
            self.end_headers()
            self.wfile.write(payload)

        def do_GET(self):
            path = urlsplit(self.path).path
            if path == "/_oracle":
                self.reply(200, oracle.snapshot())
            elif path.endswith("/models"):
                self.reply(200, {"object": "list", "data": [{"id": m, "object": "model", "created": 1, "owned_by": "fixture"} for m in MODELS.values()]})
            else:
                self.reply(404, {"error": {"message": "fixture endpoint only"}})

        def do_POST(self):
            path = urlsplit(self.path).path
            if path not in ("/_control", "/_lifecycle"):
                oracle.add("provider_requests")
            length = int(self.headers.get("Content-Length", "0"))
            if length > 9 * 1024 * 1024:
                self.reply(413, {})
                return
            raw = self.rfile.read(length)
            if len(raw) != length:
                return  # A partial provider receive is not an execution.
            try:
                data = json.loads(raw)
            except ValueError:
                self.reply(400, {})
                return
            if path == "/_control":
                with oracle.lock:
                    oracle.control = {k: v for k, v in data.items() if k in ("delay_ms", "event_delay_ms", "status", "cut_after_events", "tag_controls")}
                self.reply(200, {})
                return
            if path == "/_lifecycle":
                self.reply(200 if oracle.lifecycle_event(data) else 400, {})
                return
            protocol = next((p for p in ("messages", "responses", "chat") if path.endswith("/" + ("chat/completions" if p == "chat" else p))), None)
            if protocol is None:
                self.reply(404, {})
                return
            with oracle.lock:
                control = dict(oracle.control)
            tags = fixture_tag(data)
            tag = next(iter(tags)) if len(tags) == 1 else None
            control.update(control.pop("tag_controls", {}).get(tag, {}))
            # Status failures model rejection BEFORE execution/billing.
            status = int(control.get("status", 200))
            if status != 200:
                self.reply(status, {"error": {"type": "fixture_error", "message": "synthetic rejection"}})
                return
            oracle.add("executions", protocol, tag)

            def delay(seconds, heartbeat=False):
                until = time.monotonic() + min(45 if tag else 5, seconds)
                while time.monotonic() < until:
                    ready, _, _ = select.select([self.connection], [], [], min(0.2, max(0, until - time.monotonic())))
                    if ready and not self.connection.recv(1, socket.MSG_PEEK):
                        raise BrokenPipeError("synthetic caller closed")
                    if heartbeat and tag:
                        self.wfile.write(b": fixture heartbeat\n\n")
                        self.wfile.flush()

            try:
                delay(control.get("delay_ms", 0) / 1000)
                if not data.get("stream"):
                    self.reply(200, completion(protocol))
                    oracle.add("usage_events", protocol, tag)
                else:
                    self.send_response(200)
                    self.send_header("Content-Type", "text/event-stream")
                    self.send_header("request-id", "fixture-" + secrets.token_hex(12))
                    self.send_header("Connection", "close")
                    self.end_headers()
                    self.close_connection = True
                    for n, (event, value) in enumerate(events(protocol)):
                        # HR3 holds an already-started stream for >=5 minutes.
                        # Only explicitly tagged controls can select this duration.
                        if n == 1 and tag and "stream_hold_ms" in control:
                            remaining = min(330, max(0, control["stream_hold_ms"] / 1000))
                            while remaining > 0:
                                interval = min(10, remaining)
                                delay(interval, heartbeat=True)
                                # A real protocol event also traverses gateways
                                # that intentionally discard SSE comments.
                                if protocol == "messages":
                                    heartbeat = 'event: ping\ndata: {"type":"ping"}\n\n'
                                elif protocol == "responses":
                                    heartbeat = 'event: response.output_text.delta\ndata: {"type":"response.output_text.delta","delta":""}\n\n'
                                else:
                                    heartbeat = 'data: {"choices":[{"index":0,"delta":{},"finish_reason":null}]}\n\n'
                                self.wfile.write(heartbeat.encode())
                                self.wfile.flush()
                                remaining -= interval
                        if n == control.get("cut_after_events"):
                            oracle.add("cancelled", protocol, tag)
                            return
                        delay(control.get("event_delay_ms", 0) / 1000, heartbeat=True)
                        text = value if isinstance(value, str) else json.dumps(value, separators=(",", ":"))
                        frame = (f"event: {event}\n" if event else "") + f"data: {text}\n\n"
                        self.wfile.write(frame.encode())
                        self.wfile.flush()
                    oracle.add("usage_events", protocol, tag)
                oracle.add("completed", protocol, tag)
            except (BrokenPipeError, ConnectionResetError):
                oracle.add("cancelled", protocol, tag)

    server = ThreadingHTTPServer(address, Handler)
    server.daemon_threads = True
    server.handle_error = lambda *_: None  # No tracebacks containing request data.
    server.oracle = oracle
    return server
