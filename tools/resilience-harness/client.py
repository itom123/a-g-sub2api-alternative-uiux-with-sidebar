"""Bounded synthetic HTTP client, including genuine partial ciphertext records."""
import argparse
import gzip
import http.client
import ipaddress
import io
import json
import re
import socket
import ssl
import subprocess
import time
from pathlib import Path

from fixtures import body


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


class BIOConnection(io.RawIOBase):
    def __init__(self, sock, context, hostname):
        self.sock = sock
        self.incoming, self.outgoing = ssl.MemoryBIO(), ssl.MemoryBIO()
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

    def readable(self):
        return True

    def makefile(self, *_):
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
              "response_bytes": 0, "terminal": False, "fixture_text": False}
    payload = body(spec.get("protocol", "chat"), spec.get("stream", False), spec.get("size", 808100))
    encoding = spec.get("encoding")
    if encoding == "gzip":
        payload = gzip.compress(payload, mtime=0)
    elif encoding == "zstd":
        payload = subprocess.run(["zstd", "-q", "-c"], input=payload, capture_output=True, check=True).stdout
    result["encoded_bytes"] = len(payload)
    sock = socket.create_connection((spec["host"], spec["port"]), timeout=10)
    sock.settimeout(190)
    conn = sock
    try:
        if spec.get("tls", True):
            ctx = ssl.create_default_context(cafile=spec["ca"])
            ctx.set_alpn_protocols(["http/1.1"])
            conn = BIOConnection(sock, ctx, spec.get("server_name", "edge.test"))
        headers = {"Host": spec.get("server_name", "edge.test"), "Content-Type": "application/json",
                   "Authorization": "Bearer " + spec["key"], "Anthropic-Version": "2023-06-01", "Connection": "close"}
        if spec.get("header_size"):
            headers["X-Fixture-Pad"] = "a" * spec["header_size"]
        if encoding:
            headers["Content-Encoding"] = encoding
        chunked = spec.get("framing") == "chunked"
        if chunked:
            headers["Transfer-Encoding"] = "chunked"
        else:
            headers["Content-Length"] = str(len(payload) + spec.get("length_delta", 0))
        path = {"chat": "/v1/chat/completions", "messages": "/v1/messages", "responses": "/v1/responses"}[spec.get("protocol", "chat")]
        wire_header = f"POST {path} HTTP/1.1\r\n".encode() + b"".join(f"{k}: {v}\r\n".encode() for k, v in headers.items()) + b"\r\n"
        result["request_header_bytes"] = len(wire_header)
        conn.sendall(wire_header)
        if spec.get("ciphertext"):
            if not isinstance(conn, BIOConnection):
                raise ValueError("ciphertext case requires TLS")
            prefix = 16384
            conn.sendall(payload[:prefix])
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
        else:
            amount = min(len(payload), spec.get("close_at", len(payload)))
            offset = min(amount, spec.get("pause_at", 16384))
            for start, end in ((0, offset), (offset, amount)):
                if start == offset and spec.get("pause_s"):
                    result["pause_started_s"] = round(time.monotonic() - started, 3)
                    time.sleep(spec["pause_s"])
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
        response = http.client.HTTPResponse(conn)
        response.begin()
        result["status"] = response.status
        result["ttfb_s"] = round(time.monotonic() - started, 3)
        received = response.read(2 * 1024 * 1024)
        result["response_bytes"] = len(received)
        result["protocol_valid"] = valid_response(received, spec.get("protocol", "chat"), spec.get("stream", False))
        result["fixture_text"] = b"fixture-ok" in received
        terminal = {"chat": b"[DONE]", "messages": b"message_stop", "responses": b"response.completed"}[spec.get("protocol", "chat")]
        result["terminal"] = terminal in received if spec.get("stream") else result["fixture_text"]
    except (OSError, ssl.SSLError, http.client.HTTPException) as exc:
        # Exception text can contain response data: publish only the class.
        result["transport_error"] = type(exc).__name__
    finally:
        conn.close()
        result["elapsed_s"] = round(time.monotonic() - started, 3)
    return result


def curl_request(spec, directory):
    """curl's HTTP/2 implementation also reports ALPN/HTTP version; no downgrade."""
    validate_target(spec)
    payload = body(spec.get("protocol", "chat"), spec.get("stream", False), spec.get("size", 808100))
    path = {"chat": "/v1/chat/completions", "messages": "/v1/messages", "responses": "/v1/responses"}[spec.get("protocol", "chat")]
    directory = Path(directory)
    request_file, response_file, config_file = [directory / n for n in ("curl-body", "curl-response", "curl.conf")]
    request_file.write_bytes(payload)
    url = ("https" if spec.get("tls", True) else "http") + "://" + spec.get("server_name", "edge.test") + ":" + str(spec["port"]) + path
    options = ["silent", "http2-prior-knowledge", "max-time = 190", "connect-timeout = 10",
               "url = " + json.dumps(url), "resolve = " + json.dumps(f"{spec.get('server_name', 'edge.test')}:{spec['port']}:{spec['host']}"),
               "header = " + json.dumps("Authorization: Bearer " + spec["key"]),
               'header = "Content-Type: application/json"', 'header = "Anthropic-Version: 2023-06-01"',
               "data-binary = " + json.dumps("@" + str(request_file)),
               "output = " + json.dumps(str(response_file)), 'write-out = "%{json}"']
    if spec.get("tls", True):
        options.append("cacert = " + json.dumps(spec["ca"]))
    if spec.get("header_size"):
        options.append("header = " + json.dumps("X-Fixture-Pad: " + "a" * spec["header_size"]))
    config_file.write_text("\n".join(options) + "\n")
    config_file.chmod(0o600)
    try:
        run = subprocess.run(["curl", "--config", str(config_file)], capture_output=True, timeout=200)
        try:
            metrics = json.loads(run.stdout)
        except ValueError:
            metrics = {}
        received = response_file.read_bytes() if response_file.exists() else b""
        terminal = {"chat": b"[DONE]", "messages": b"message_stop", "responses": b"response.completed"}[spec.get("protocol", "chat")]
        return {"status": int(metrics.get("http_code", 0)), "http_version": str(metrics.get("http_version", "")),
                "tls_established": metrics.get("time_appconnect", 0) > 0,
                "tcp_established": metrics.get("time_connect", 0) > 0,
                "transport_error": "curl_" + str(run.returncode) if run.returncode else None,
                "logical_bytes": len(payload), "encoded_bytes": len(payload),
                "sent_body_bytes": int(metrics.get("size_upload", 0)), "response_bytes": len(received),
                "ttfb_s": metrics.get("time_starttransfer"), "elapsed_s": metrics.get("time_total"),
                "fixture_text": b"fixture-ok" in received,
                "protocol_valid": valid_response(received, spec.get("protocol", "chat"), spec.get("stream", False)),
                "terminal": terminal in received if spec.get("stream") else b"fixture-ok" in received}
    finally:
        for file in (request_file, response_file, config_file):
            file.unlink(missing_ok=True)


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("spec")
    args = parser.parse_args()
    spec = json.loads(Path(args.spec).read_text())
    result = curl_request(spec, Path(args.spec).parent) if spec.get("http2") else raw_request(spec)
    print(json.dumps(result))
