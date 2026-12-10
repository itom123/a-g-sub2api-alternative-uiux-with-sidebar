"""Synthetic protocol fixtures. No production endpoints, data or credentials."""
import json
import secrets
import threading
import time
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from urllib.parse import urlsplit

MODELS = {"anthropic": "claude-sonnet-4-5", "openai": "gpt-4.1"}


def body(protocol="chat", stream=False, size=0):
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
    encoded = json.dumps(data, separators=(",", ":")).encode()
    if size:
        if size < len(encoded):
            raise ValueError("fixture size too small")
        field[name] += "a" * (size - len(encoded))
    return json.dumps(data, separators=(",", ":")).encode()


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
        self.counts = {"executions": 0, "usage_events": 0, "completed": 0, "cancelled": 0}
        self.control = {}
        self.by_protocol = {}

    def add(self, key, protocol=None):
        with self.lock:
            self.counts[key] += 1
            if protocol is not None:
                counters = self.by_protocol.setdefault(protocol, {name: 0 for name in self.counts})
                counters[key] += 1

    def snapshot(self):
        with self.lock:
            return {**self.counts, "by_protocol": {key: dict(value) for key, value in self.by_protocol.items()}}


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
                    oracle.control = {k: v for k, v in data.items() if k in ("delay_ms", "event_delay_ms", "status", "cut_after_events")}
                self.reply(200, {})
                return
            protocol = next((p for p in ("messages", "responses", "chat") if path.endswith("/" + ("chat/completions" if p == "chat" else p))), None)
            if protocol is None:
                self.reply(404, {})
                return
            with oracle.lock:
                control = dict(oracle.control)
            # Status failures model rejection BEFORE execution/billing.
            status = int(control.get("status", 200))
            if status != 200:
                self.reply(status, {"error": {"type": "fixture_error", "message": "synthetic rejection"}})
                return
            oracle.add("executions", protocol)
            time.sleep(min(5, control.get("delay_ms", 0) / 1000))
            try:
                if not data.get("stream"):
                    self.reply(200, completion(protocol))
                    oracle.add("usage_events", protocol)
                else:
                    self.send_response(200)
                    self.send_header("Content-Type", "text/event-stream")
                    self.send_header("request-id", "fixture-" + secrets.token_hex(12))
                    self.send_header("Connection", "close")
                    self.end_headers()
                    self.close_connection = True
                    for n, (event, value) in enumerate(events(protocol)):
                        if n == control.get("cut_after_events"):
                            oracle.add("cancelled", protocol)
                            return
                        time.sleep(min(5, control.get("event_delay_ms", 0) / 1000))
                        text = value if isinstance(value, str) else json.dumps(value, separators=(",", ":"))
                        frame = (f"event: {event}\n" if event else "") + f"data: {text}\n\n"
                        self.wfile.write(frame.encode())
                        self.wfile.flush()
                    oracle.add("usage_events", protocol)
                oracle.add("completed", protocol)
            except (BrokenPipeError, ConnectionResetError):
                oracle.add("cancelled", protocol)

    server = ThreadingHTTPServer(address, Handler)
    server.daemon_threads = True
    server.handle_error = lambda *_: None  # No tracebacks containing request data.
    server.oracle = oracle
    return server
