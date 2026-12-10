"""Bounded synthetic HTTP client, including genuine partial ciphertext records."""
import argparse
import gzip
import hashlib
import http.client
import ipaddress
import io
import json
import re
import select
import socket
import ssl
import subprocess
import time
from pathlib import Path

from fixtures import body


def correlation_request_headers(spec):
    lines = spec.get("edge_id_lines", [("X-AG-Edge-Id", value) for value in spec.get("edge_id_values", [])])
    if any(name.lower() != "x-ag-edge-id" or "\r" in value or "\n" in value for name, value in lines):
        raise ValueError("synthetic edge-ID headers only")
    return b"".join(f"{name}: {value}\r\n".encode() for name, value in lines)


def padding_fields(total):
    # A large *list* must not accidentally test the HPACK decoder's single-string
    # cap or libnghttp2's 64 KiB single-value cap instead of the server list limit.
    return [min(12000, total - start) for start in range(0, total, 12000)]


def progress(spec, stage, **numbers):
    if spec.get("progress_file"):
        path = Path(spec["progress_file"])
        temporary = Path(str(path) + ".tmp")
        temporary.write_text(json.dumps({"stage": stage, "monotonic_s": time.monotonic(), **numbers}))
        temporary.replace(path)


def body_class(payload, status, stream=False):
    stripped = payload.strip()
    if not stripped:
        return "empty"
    if stripped == b"431 Request Header Fields Too Large":
        return "go-431-literal"
    if stripped.startswith((b"<!DOCTYPE", b"<html", b"<HTML")):
        return "html-" + str(status)
    if stream and b"data: " in payload:
        return "sse"
    try:
        parsed = json.loads(payload)
        if isinstance(parsed, dict):
            if parsed.get("type") == "error":
                return "anthropic-json-error"
            return "json-error" if "error" in parsed else "json"
        return "json-other"
    except (ValueError, UnicodeError):
        return "other-text"


def validate_target(spec):
    address = ipaddress.ip_address(spec["host"])
    documentation = ("192.0.2.0/24", "198.51.100.0/24", "203.0.113.0/24")
    if not address.is_loopback and not any(address in ipaddress.ip_network(network) for network in documentation):
        raise ValueError("synthetic targets only")
    if not spec.get("server_name", "edge.test").endswith(".test"):
        raise ValueError("synthetic TLS names only")


def valid_response(payload, protocol, stream):
    try:
        if stream:
            values = [line[6:] for line in payload.decode().splitlines() if line.startswith("data: ")]
            if protocol == "chat":
                return bool(values) and values[-1] == "[DONE]" and all(isinstance(json.loads(value).get("choices"), list) for value in values[:-1])
            frames = [json.loads(value) for value in values]
            if protocol == "messages":
                return bool(frames) and frames[0]["type"] == "message_start" and frames[-1]["type"] == "message_stop"
            return bool(frames) and frames[0]["type"] == "response.created" and frames[-1]["type"] == "response.completed"
        value = json.loads(payload)
        if protocol == "chat":
            return value["object"] == "chat.completion" and value["choices"][0]["message"]["content"] == "fixture-ok"
        if protocol == "messages":
            return value["type"] == "message" and value["role"] == "assistant" and value["content"][0]["text"] == "fixture-ok"
        return value["object"] == "response" and value["status"] == "completed" and value["output"][0]["content"][0]["text"] == "fixture-ok"
    except (ValueError, KeyError, TypeError, IndexError, UnicodeError):
        return False


class _BIOReaderView(io.RawIOBase):
    """A file view can finish without closing the diagnostic socket itself."""
    def __init__(self, connection):
        self.connection = connection

    def readable(self):
        return True

    def readinto(self, buffer):
        return self.connection.readinto(buffer)


class BIOConnection(io.RawIOBase):
    def __init__(self, sock, context, hostname):
        self.sock = sock
        self.incoming, self.outgoing = ssl.MemoryBIO(), ssl.MemoryBIO()
        self.prefix = bytearray()
        self.tls = context.wrap_bio(self.incoming, self.outgoing, server_side=False, server_hostname=hostname)
        while True:
            try:
                self.tls.do_handshake()
                self.flush_wire()
                break
            except ssl.SSLWantReadError:
                self.flush_wire()
                self.receive_wire()

    def flush_wire(self):
        data = self.outgoing.read()
        if data:
            self.sock.sendall(data)

    def receive_wire(self):
        data = self.sock.recv(65536)
        if not data:
            self.incoming.write_eof()
            return False
        self.incoming.write(data)
        return True

    def sendall(self, data):
        for pos in range(0, len(data), 16384):
            self.tls.write(data[pos:pos + 16384])
            self.flush_wire()

    def readinto(self, buf):
        if self.prefix:
            count = min(len(buf), len(self.prefix))
            buf[:count] = self.prefix[:count]
            del self.prefix[:count]
            return count
        while True:
            try:
                data = self.tls.read(len(buf))
                buf[:len(data)] = data
                return len(data)
            except ssl.SSLWantReadError:
                self.flush_wire()
                if not self.receive_wire():
                    return 0
            except (ssl.SSLZeroReturnError, ssl.SSLEOFError):
                return 0

    def wait_response(self, timeout):
        """Consume TLS control records while waiting for an actual response/EOF.

        A readable TCP socket alone can be a NewSessionTicket, not an HTTP reply.
        Preserve the first decrypted byte for the ordinary HTTP response parser.
        """
        deadline = time.monotonic() + timeout
        while True:
            try:
                data = self.tls.read(1)
                if data:
                    self.prefix.extend(data)
                return True
            except ssl.SSLWantReadError:
                self.flush_wire()
                remaining = deadline - time.monotonic()
                if remaining <= 0:
                    return False
                ready, _, _ = select.select([self.sock], [], [], remaining)
                if not ready:
                    return False
                if not self.receive_wire():
                    return True
            except (ssl.SSLZeroReturnError, ssl.SSLEOFError):
                return True

    def readable(self):
        return True

    def makefile(self, *_):
        if getattr(self, "keep_socket_after_reader_close", False):
            return io.BufferedReader(_BIOReaderView(self))
        return io.BufferedReader(self)

    def close(self):
        self.sock.close()
        super().close()


def acked(sock):
    # ss exposes the kernel's aggregate TCP acknowledgement counter. No capture.
    result = subprocess.run(["ss", "-tinH", "sport", "=", str(sock.getsockname()[1])], capture_output=True, text=True, timeout=2)
    match = re.search(r"bytes_acked:(\d+)", result.stdout)
    return int(match[1]) if match else None


def raw_request(spec):
    validate_target(spec)
    started = time.monotonic()
    result = {"status": 0, "http_version": "1.1", "transport_error": None,
              "logical_bytes": spec.get("size", 808100), "sent_body_bytes": 0,
              "response_bytes": 0, "terminal": False, "fixture_text": False,
              "response_headers_received": False, "body_class": "unobserved", "status_line": None,
              "client_started_unix_s": time.time(), "client_started_monotonic_s": started}
    payload = body(spec.get("protocol", "chat"), spec.get("stream", False), spec.get("size", 808100), spec.get("fixture_tag"))
    if spec.get("duplicate_model"):
        payload = payload.replace(b'"model":', b'"model":"fixture-other","model":', 1)
    if spec.get("missing_model"):
        value = json.loads(payload)
        value.pop("model")
        payload = json.dumps(value, separators=(",", ":")).encode()
    if spec.get("empty_body"):
        payload = b""
    encoding = spec.get("encoding")
    if encoding == "gzip":
        payload = gzip.compress(payload, mtime=0)
    elif encoding == "zstd":
        payload = subprocess.run(["zstd", "-q", "-c"], input=payload, capture_output=True, check=True).stdout
    result["encoded_bytes"] = len(payload)
    sock = socket.create_connection((spec["host"], spec["port"]), timeout=10)
    result["client_local_port"] = sock.getsockname()[1]
    sock.settimeout(spec.get("socket_timeout_s", 190))
    conn = sock
    phase = "tls-handshake" if spec.get("tls", True) else "request-headers-send"
    try:
        if spec.get("tls", True):
            ctx = ssl.create_default_context(cafile=spec["ca"])
            ctx.set_alpn_protocols(["http/1.1"])
            conn = BIOConnection(sock, ctx, spec.get("server_name", "edge.test"))
        headers = {"Host": spec.get("server_name", "edge.test"), "Content-Type": "application/json",
                   "Authorization": "Bearer " + spec["key"], "Anthropic-Version": "2023-06-01",
                   "Connection": "keep-alive" if spec.get("keep_alive") else "close"}
        if spec.get("header_size"):
            for index, size in enumerate(padding_fields(spec["header_size"])):
                headers[f"X-Fixture-Pad-{index}"] = "a" * size
        if encoding:
            headers["Content-Encoding"] = encoding
        chunked = spec.get("framing") == "chunked"
        if chunked:
            headers["Transfer-Encoding"] = "chunked"
        else:
            headers["Content-Length"] = str(len(payload) + spec.get("length_delta", 0))
        path = {"chat": "/v1/chat/completions", "messages": "/v1/messages", "responses": "/v1/responses"}[spec.get("protocol", "chat")]
        path = spec.get("path", path)
        correlation_headers = correlation_request_headers(spec)
        if spec.get("forged_forwarded_peer"):
            correlation_headers += b"X-Forwarded-For: 127.0.0.1\r\nX-Real-IP: 127.0.0.1\r\n"
        wire_header = f"POST {path} HTTP/1.1\r\n".encode() + b"".join(f"{k}: {v}\r\n".encode() for k, v in headers.items()) + correlation_headers + b"\r\n"
        result["request_header_bytes"] = len(wire_header)
        phase = "request-headers-send"
        conn.sendall(wire_header)
        phase = "request-body-send"
        if spec.get("ciphertext"):
            if not isinstance(conn, BIOConnection):
                raise ValueError("ciphertext case requires TLS")
            prefix = 16384
            conn.sendall(payload[:prefix])
            result["last_complete_record_sent_s"] = round(time.monotonic() - started, 6)
            result["sent_body_bytes"] = prefix
            conn.tls.write(payload[prefix:prefix + 16384])
            encrypted = conn.outgoing.read()
            # A single application-data record with a deliberately missing tail.
            record_len = int.from_bytes(encrypted[3:5], "big") + 5
            if encrypted[0] != 23 or record_len != len(encrypted) or record_len < 16384:
                raise ValueError("TLS implementation did not produce the required record")
            samples = []
            initial = acked(sock)
            for n in range(6):
                if n:
                    time.sleep(10)
                sock.sendall(encrypted[n * 64:(n + 1) * 64])
                time.sleep(0.05)
                samples.append({"elapsed_s": round(time.monotonic() - started, 3), "bytes_acked": acked(sock)})
            result.update(cipher_record_bytes=record_len, cipher_bytes_sent=384,
                          cipher_record_complete=False, tcp_acked_before=initial, tcp_ack_samples=samples)
            advances = [sample["elapsed_s"] for index, sample in enumerate(samples)
                        if sample["bytes_acked"] is not None and sample["bytes_acked"] != (initial if index == 0 else samples[index - 1]["bytes_acked"])]
            result["last_ack_advance_s"] = advances[-1] if advances else None
        else:
            amount = min(len(payload), spec.get("close_at", len(payload)))
            offset = min(amount, spec.get("pause_at", 16384))
            for start, end in ((0, offset), (offset, amount)):
                if start == offset and spec.get("pause_s"):
                    result["pause_started_s"] = round(time.monotonic() - started, 3)
                    progress(spec, "upload-paused", sent_body_bytes=result["sent_body_bytes"])
                    # Keep the client's receive side alive while its upload pauses.
                    # Thus a 60 s error is observed at 60 s even in a planned 120 s pause.
                    result["response_during_pause"] = conn.wait_response(spec["pause_s"]) if isinstance(conn, BIOConnection) else bool(select.select([sock], [], [], spec["pause_s"])[0])
                    result["pause_effective_s"] = round(time.monotonic() - started - result["pause_started_s"], 3)
                    if result["response_during_pause"]:
                        break
                data = payload[start:end]
                if data:
                    conn.sendall((f"{len(data):x}\r\n".encode() + data + b"\r\n") if chunked else data)
                    result["sent_body_bytes"] += len(data)
            if chunked:
                conn.sendall(b"0\r\n\r\n")
            if "close_at" in spec or spec.get("length_delta", 0) > 0:
                if spec.get("tls", True):
                    # Abrupt TCP EOF intentionally tests an unclean TLS/body close.
                    sock.shutdown(socket.SHUT_WR)
                else:
                    sock.shutdown(socket.SHUT_WR)
                if "close_at" in spec:
                    result["client_closed"] = True
                    return result
        phase = "response-headers-read"
        if spec.get("early_error_probe") and isinstance(conn, BIOConnection):
            conn.keep_socket_after_reader_close = True
        response = http.client.HTTPResponse(conn)
        response.begin()
        result["status"] = response.status
        result["response_headers_received"] = True
        if spec.get("early_error_probe"):
            result["response_connection"] = response.getheader("Connection")
            result["response_will_close"] = response.will_close
        if spec.get("correlation_probe"):
            result["correlation_headers"] = {"request_id": response.getheader("X-Request-ID"), "client_request_id": response.getheader("X-Client-Request-ID"), "ag_edge_id": response.getheader("X-AG-Edge-Id")}
        result["status_line"] = f"HTTP/{response.version // 10}.{response.version % 10} {response.status} {response.reason}"
        result["ttfb_s"] = round(time.monotonic() - started, 3)
        phase = "response-body-read"
        if spec.get("stream") and spec.get("progress_file"):
            chunks, count = [], 0
            reported = False
            while count < 2 * 1024 * 1024:
                try:
                    line = response.readline(65536)
                except (OSError, http.client.HTTPException) as exc:
                    result["transport_error"] = type(exc).__name__
                    break
                if not line:
                    break
                chunks.append(line)
                count += len(line)
                result["last_response_byte_s"] = round(time.monotonic() - started, 6)
                if not reported and (not spec.get("progress_on_data") or line.startswith(b"data: ")):
                    progress(spec, "sse-data-received" if spec.get("progress_on_data") else "sse-bytes-received", response_bytes=count)
                    reported = True
            received = b"".join(chunks)
        else:
            received = response.read(2 * 1024 * 1024)
        result["response_bytes"] = len(received)
        if spec.get("early_error_probe"):
            result["response_body_complete"] = True
            result["body_complete_s"] = round(time.monotonic() - started, 6)
            if spec.get("keep_alive"):
                # An idle read observes the server's own connection decision;
                # it does not ask the client to close or send a second request.
                sock.settimeout(1)
                try:
                    result["post_response_peer_closed"] = not bool(conn.read(1))
                except socket.timeout:
                    result["post_response_peer_closed"] = False
                except OSError as exc:
                    result["post_response_error"] = type(exc).__name__
        result["response_sha256"] = hashlib.sha256(received).hexdigest()
        result["body_class"] = body_class(received, response.status, spec.get("stream", False))
        if spec.get("correlation_probe"):
            result["edge_response_header_count"] = sum(
                name.lower() == "x-ag-edge-id" for name, _ in response.getheaders())
            try:
                decoded = json.loads(received)
                error = decoded.get("error", {})
                grammar = spec.get("error_grammar", spec.get("protocol", "chat"))
                native = isinstance(error, dict) and isinstance(error.get("message"), str)
                if grammar == "gemini":
                    native = native and isinstance(error.get("code"), int) and isinstance(error.get("status"), str)
                else:
                    native = native and isinstance(error.get("type", error.get("code")), str)
                    if grammar == "messages":
                        native = native and decoded.get("type") == "error"
                result["native_error_valid"] = bool(native)
            except (ValueError, TypeError, AttributeError):
                result["native_error_valid"] = False
        result["protocol_valid"] = valid_response(received, spec.get("protocol", "chat"), spec.get("stream", False))
        if spec.get("stream") and response.status == 200:
            result["incomplete_native_stream"] = not result["protocol_valid"]
        result["fixture_text"] = b"fixture-ok" in received
        terminal = {"chat": b"[DONE]", "messages": b"message_stop", "responses": b"response.completed"}[spec.get("protocol", "chat")]
        result["terminal"] = terminal in received if spec.get("stream") else result["fixture_text"]
    except (OSError, ssl.SSLError, http.client.HTTPException) as exc:
        # Exception text can contain response data: publish only the class.
        result["transport_error"] = type(exc).__name__
        result["transport_error_phase"] = phase
    finally:
        conn.close()
        result["elapsed_s"] = round(time.monotonic() - started, 3)
        if "pause_started_s" in result:
            result["termination_from_pause_s"] = round(result["elapsed_s"] - result["pause_started_s"], 3)
        if result.get("last_ack_advance_s") is not None:
            result["termination_from_last_ack_s"] = round(result["elapsed_s"] - result["last_ack_advance_s"], 3)
        if "last_complete_record_sent_s" in result:
            result["termination_from_last_complete_record_sent_s"] = round(result["elapsed_s"] - result["last_complete_record_sent_s"], 3)
    return result




if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("spec")
    args = parser.parse_args()
    spec = json.loads(Path(args.spec).read_text())
    if spec.get("http2"):
        from h2_client import h2_request
        result = h2_request(spec)
    else:
        result = raw_request(spec)
    print(json.dumps(result))
