import copy
import http.client
import json
import socket
import ssl
import subprocess
import shutil
import tempfile
import threading
import time
import unittest
from unittest.mock import patch
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path

from compare import compare
from client import BIOConnection, body_class, padding_fields, raw_request, valid_response, validate_target
from fixtures import body, provider
from harness import verdict
from topology import configs, relay, record_pause, relay_cancel_file, relay_pause_records
from observations import error_class, error_events
from reload_case import SOURCE_MESSAGE, normalized_log_events
from fixtures import completion


class ProviderTests(unittest.TestCase):
    def setUp(self):
        self.server = provider(("127.0.0.1", 0))
        self.thread = threading.Thread(target=self.server.serve_forever, daemon=True)
        self.thread.start()
        self.port = self.server.server_address[1]

    def tearDown(self):
        self.server.shutdown()
        self.server.server_close()
        self.thread.join()

    def request(self, path, payload):
        connection = http.client.HTTPConnection("127.0.0.1", self.port, timeout=3)
        connection.request("POST", path, payload, {"Content-Type": "application/json"})
        response = connection.getresponse()
        result = response.status, response.read()
        connection.close()
        return result

    def test_all_protocols_json_sse_and_exact_size(self):
        for protocol, path, end in (("chat", "chat/completions", b"[DONE]"),
                                    ("responses", "responses", b"response.completed"),
                                    ("messages", "messages?beta=true", b"message_stop")):
            for stream in (False, True):
                with self.subTest(protocol=protocol, stream=stream):
                    payload = body(protocol, stream, 808100)
                    self.assertEqual(len(payload), 808100)
                    status, response = self.request("/v1/" + path, payload)
                    self.assertEqual(status, 200)
                    self.assertIn(b"fixture-ok", response)
                    self.assertTrue(valid_response(response, protocol, stream))
                    if stream:
                        self.assertIn(end, response)
        counters = self.server.oracle.snapshot()
        self.assertEqual({key: counters[key] for key in ("executions", "usage_events", "completed", "cancelled")},
                         {"executions": 6, "usage_events": 6, "completed": 6, "cancelled": 0})
        self.assertEqual({key: value["executions"] for key, value in counters["by_protocol"].items()},
                         {"chat": 2, "responses": 2, "messages": 2})

    def test_rejection_does_not_execute_or_emit_usage(self):
        self.request("/_control", b'{"status":429}')
        self.assertEqual(self.request("/v1/chat/completions", body())[0], 429)
        self.assertEqual(self.server.oracle.snapshot()["executions"], 0)
        self.assertEqual(self.server.oracle.snapshot()["usage_events"], 0)

    def test_partial_body_does_not_execute(self):
        connection = socket.create_connection(("127.0.0.1", self.port), timeout=3)
        connection.sendall(b"POST /v1/messages HTTP/1.1\r\nHost: fixture.test\r\nContent-Length: 808100\r\n\r\n" + body("messages", size=808100)[:162396])
        connection.shutdown(socket.SHUT_WR)
        connection.close()
        time.sleep(0.05)
        self.assertEqual(self.server.oracle.snapshot()["executions"], 0)

    def test_mid_sse_failure_does_not_claim_completion(self):
        self.request("/_control", b'{"cut_after_events":1}')
        status, response = self.request("/v1/messages", body("messages", True))
        self.assertEqual(status, 200)
        self.assertNotIn(b"message_stop", response)
        counters = self.server.oracle.snapshot()
        self.assertEqual(counters["executions"], 1)
        self.assertEqual(counters["usage_events"], 0)
        self.assertEqual(counters["completed"], 0)


class OracleTests(unittest.TestCase):
    def setUp(self):
        self.reject = {"status": 504, "transport_error": None}
        self.zero = {"executions": 0, "usage_events": 0, "usage_rows": 0, "billed_usd": 0,
                     "input_tokens": 0, "output_tokens": 0}

    def test_http_error_cannot_hide_execution_or_billing(self):
        self.assertTrue(all(verdict("reject", self.reject, self.zero).values()))
        for key, value in (("executions", 1), ("usage_events", 1), ("usage_rows", 1), ("billed_usd", 0.1)):
            with self.subTest(key=key):
                self.assertFalse(all(verdict("reject", self.reject, {**self.zero, key: value}).values()))

    def test_success_requires_real_app_billing_and_terminal_delivery(self):
        observation = {"status": 200, "terminal": True, "fixture_text": True, "http_version": "2", "protocol_valid": True}
        delta = {"executions": 1, "usage_events": 1, "usage_rows": 1, "billed_usd": 0.1,
                 "input_tokens": 11, "output_tokens": 7}
        self.assertTrue(all(verdict("success", observation, delta, http2=True).values()))
        self.assertFalse(all(verdict("success", observation, {**delta, "usage_rows": 0}).values()))
        self.assertFalse(all(verdict("success", {**observation, "terminal": False}, delta).values()))
        self.assertFalse(all(verdict("success", {**observation, "http_version": "1.1"}, delta, http2=True).values()))
        self.assertFalse(all(verdict("success", {**observation, "protocol_valid": False}, delta).values()))

    def test_clients_refuse_non_fixture_targets_before_connecting(self):
        validate_target({"host": "192.0.2.1", "server_name": "edge.test"})
        with self.assertRaises(ValueError):
            validate_target({"host": "8.8.8.8", "server_name": "edge.test"})
        with self.assertRaises(ValueError):
            validate_target({"host": "127.0.0.1", "server_name": "example.com"})

    def test_header_list_probe_does_not_cross_single_field_caps(self):
        fields = padding_fields(73728)
        self.assertEqual(sum(fields), 73728)
        self.assertLess(max(fields), 16384)

    def test_client_body_fingerprints_never_copy_error_payloads(self):
        self.assertEqual(body_class(b"431 Request Header Fields Too Large", 431), "go-431-literal")
        self.assertEqual(body_class(b"<html>fixture</html>", 431), "html-431")
        self.assertEqual(body_class(b'{"error":{"message":"do not copy me"}}', 400), "json-error")

    def test_h15_requires_acknowledged_ciphertext_progress(self):
        observed = {**self.reject, "cipher_record_complete": False, "cipher_bytes_sent": 384,
                    "cipher_record_bytes": 16406, "elapsed_s": 60,
                    "tcp_ack_samples": [{"bytes_acked": n} for n in (100, 164, 228)]}
        self.assertTrue(all(verdict("reject", observed, self.zero, ciphertext=True).values()))
        observed["tcp_ack_samples"] = [{"bytes_acked": None}]
        self.assertFalse(all(verdict("reject", observed, self.zero, ciphertext=True).values()))

    def test_hop_configs_preserve_retry_and_limit_boundaries(self):
        for region in ("sg", "jp"):
            config = configs(region, Path("fixture.crt"), Path("fixture.key"))
            edge = config["edge"]["apps"]["http"]["servers"]["edge"]
            self.assertEqual(edge["max_header_bytes"], 16384)
            self.assertEqual(edge["read_idle_timeout"], 60_000_000_000)
            proxy = edge["routes"][0]["handle"][-1]
            matcher = proxy["load_balancing"].get("retry_match", [])
            self.assertNotIn("POST", [method for item in matcher for method in item["method"]])
            frontend = config["frontend"]["apps"]["http"]["servers"]
            self.assertEqual(frontend["frontend"]["max_header_bytes"], 16384)
            self.assertEqual(frontend["frontend-32k-header-probe"]["max_header_bytes"], 32768)


class ObservationTests(unittest.TestCase):
    def test_deadline_owner_and_timing_do_not_invent_a_read_start(self):
        self.assertEqual(error_class("read tcp 192.0.2.1:8443->192.0.2.2:12345: i/o timeout"),
                         ("client-body-read-timeout", "client-body-reader", "read-deadline"))
        with tempfile.TemporaryDirectory() as directory:
            path = Path(directory) / "errors.jsonl"
            event = {"logger": "http.log.error", "msg": "read tcp 192.0.2.1:8443->192.0.2.2:12345: i/o timeout",
                     "ts": 1060, "duration": 60, "status": 504,
                     "request": {"headers": {"Authorization": ["never-copy-fixture-secret"]}}}
            path.write_text(json.dumps(event) + "\n")
            rows = error_events(path, 0, "edge", {"client_started_unix_s": 1000, "elapsed_s": 60.1,
                                                 "last_complete_record_sent_s": 0.1, "last_ack_advance_s": 50})
            self.assertEqual(len(rows), 1)
            self.assertIsNone(rows[0]["pending_read_start_s"])
            self.assertEqual(rows[0]["event_from_last_ack_advance_s"], 10)
            self.assertNotIn("never-copy-fixture-secret", json.dumps(rows))
        config = configs("sg", Path("fixture.crt"), Path("fixture.key"), Path("logs"))
        fields = config["edge"]["logging"]["logs"]["default"]["encoder"]["fields"]
        self.assertEqual(fields["request"], {"filter": "delete"})
        self.assertEqual(fields["resp_headers"], {"filter": "delete"})
        logger = config["edge"]["logging"]["logs"]["default"]
        self.assertEqual(logger["level"], "DEBUG")
        self.assertEqual(logger["include"], ["http.log.error"])


class TLSWaitTests(unittest.TestCase):
    def test_upload_pause_observes_reply_and_ignores_tls_control_records(self):
        executable = shutil.which("openssl")
        if executable is None and shutil.which("git"):
            candidate = Path(shutil.which("git")).resolve().parent.parent / "usr" / "bin" / "openssl.exe"
            executable = str(candidate) if candidate.exists() else None
        self.assertIsNotNone(executable, "fixture TLS test needs the runner prerequisite openssl")
        with tempfile.TemporaryDirectory() as directory:
            cert, key = Path(directory) / "fixture.crt", Path(directory) / "fixture.key"
            subprocess.run([executable, "req", "-x509", "-newkey", "rsa:2048", "-nodes", "-days", "1",
                            "-out", str(cert), "-keyout", str(key), "-subj", "/CN=edge.test",
                            "-addext", "subjectAltName=DNS:edge.test"], check=True,
                           stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL,
                           creationflags=getattr(subprocess, "CREATE_NO_WINDOW", 0))
            context = ssl.SSLContext(ssl.PROTOCOL_TLS_SERVER)
            context.load_cert_chain(cert, key)
            listener = socket.socket()
            listener.bind(("127.0.0.1", 0))
            listener.listen()
            release = threading.Event()

            def respond():
                raw, _ = listener.accept()
                with context.wrap_socket(raw, server_side=True) as connection:
                    release.wait(3)
                    connection.sendall(b"HTTP/1.1 504 Gateway Timeout\r\nContent-Length: 0\r\nConnection: close\r\n\r\n")

            thread = threading.Thread(target=respond, daemon=True)
            thread.start()
            raw = socket.create_connection(listener.getsockname(), timeout=3)
            connection = BIOConnection(raw, ssl.create_default_context(cafile=str(cert)), "edge.test")
            try:
                self.assertFalse(connection.wait_response(0.05))
                release.set()
                self.assertTrue(connection.wait_response(2))
                response = http.client.HTTPResponse(connection)
                response.begin()
                self.assertEqual(response.status, 504)
                response.read()
            finally:
                release.set()
                connection.close()
                listener.close()
                thread.join(timeout=3)

    def test_plaintext_slow_upload_really_pauses_and_sends_the_full_body(self):
        received = []

        class Handler(BaseHTTPRequestHandler):
            def log_message(self, *_):
                pass

            def do_POST(self):
                received.append(len(self.rfile.read(int(self.headers["Content-Length"]))))
                payload = json.dumps(completion("chat")).encode()
                self.send_response(200)
                self.send_header("Content-Length", str(len(payload)))
                self.end_headers()
                self.wfile.write(payload)

        server = ThreadingHTTPServer(("127.0.0.1", 0), Handler)
        thread = threading.Thread(target=server.serve_forever, daemon=True)
        thread.start()
        try:
            result = raw_request({"host": "127.0.0.1", "port": server.server_port, "tls": False,
                                  "server_name": "frontend.test", "key": "synthetic", "size": 4096,
                                  "pause_at": 1638, "pause_s": 0.1})
            self.assertEqual(received, [4096])
            self.assertEqual(result["status"], 200)
            self.assertTrue(result["protocol_valid"])
            self.assertGreaterEqual(result["pause_effective_s"], 0.09)
            self.assertFalse(result["response_during_pause"])
        finally:
            server.shutdown()
            server.server_close()
            thread.join()

    def test_reload_events_keep_only_safe_metadata(self):
        lines = [json.dumps({"msg": SOURCE_MESSAGE, "ts": 1001, "request": {"headers": {"Authorization": ["never-copy"]}}}),
                 json.dumps({"msg": "arbitrary request data never-copy", "ts": 1002})]
        result = normalized_log_events(lines, 1000)
        self.assertEqual(len(result), 1)
        self.assertEqual(result[0]["elapsed_from_signal_s"], 1)
        self.assertNotIn("never-copy", json.dumps(result))
        self.assertEqual(normalized_log_events(lines, 1003), [])


class RelayTests(unittest.TestCase):
    def test_pause_is_applied_after_exact_body_bytes_on_reused_connection(self):
        received = []

        class Upstream(BaseHTTPRequestHandler):
            protocol_version = "HTTP/1.1"

            def log_message(self, *_):
                pass

            def do_GET(self):
                self.send_response(200)
                self.send_header("Content-Length", "0")
                self.end_headers()

            def do_POST(self):
                data = self.rfile.read(int(self.headers["Content-Length"]))
                received.append(len(data))
                self.do_GET()

        upstream = ThreadingHTTPServer(("127.0.0.1", 0), Upstream)
        upstream_thread = threading.Thread(target=upstream.serve_forever, daemon=True)
        upstream_thread.start()
        with tempfile.TemporaryDirectory() as directory:
            control = Path(directory) / "control.json"
            control.write_text(json.dumps({"case": "fixture", "pause_at": 8, "pause_s": 0.05}))
            forwarding = relay(0, control, upstream.server_address)
            thread = threading.Thread(target=forwarding.serve_forever, daemon=True)
            thread.start()
            try:
                connection = http.client.HTTPConnection(*forwarding.server_address, timeout=3)
                connection.request("GET", "/health")
                connection.getresponse().read()
                for _ in range(2):
                    start = time.monotonic()
                    connection.request("POST", "/fixture", b"x" * 32)
                    response = connection.getresponse()
                    self.assertEqual(response.status, 200)
                    response.read()
                    self.assertGreaterEqual(time.monotonic() - start, 0.045)
                connection.close()
                self.assertEqual(received, [32, 32])
                records = relay_pause_records(control, "fixture")
                self.assertEqual(len(records), 2)
                self.assertTrue(all(record["forwarded_body_bytes"] == 8 and record["phase"] == "ended" for record in records))
            finally:
                forwarding.shutdown()
                forwarding.server_close()
                upstream.shutdown()
                upstream.server_close()
                thread.join()
                upstream_thread.join()

    def test_pause_start_is_visible_before_a_long_timer_and_client_cancel(self):
        with tempfile.TemporaryDirectory() as directory:
            control = Path(directory) / "control.json"
            result = []
            stop = threading.Event()
            thread = threading.Thread(target=lambda: result.append(record_pause(control, 18080,
                {"case": "fixture-90", "pause_s": 90}, 16384, stop)), daemon=True)
            thread.start()
            try:
                deadline = time.monotonic() + 2
                records = []
                while time.monotonic() < deadline and not records:
                    records = relay_pause_records(control, "fixture-90")
                    time.sleep(0.01)
                self.assertEqual(len(records), 1)
                self.assertEqual(records[0]["phase"], "started")
                self.assertIsNone(records[0]["effective_pause_s"])
                relay_cancel_file(control, "fixture-90").write_text("client terminated")
                thread.join(timeout=2)
                self.assertFalse(thread.is_alive())
                records = relay_pause_records(control, "fixture-90")
                self.assertEqual(result, [True])
                self.assertEqual(records[0]["phase"], "ended")
                self.assertEqual(records[0]["end_reason"], "client-terminated")
                self.assertLess(records[0]["effective_pause_s"], 2)
            finally:
                stop.set()
                thread.join(timeout=2)

    def test_cancelled_case_never_forwards_its_buffered_remainder(self):
        received = []

        class Upstream(BaseHTTPRequestHandler):
            def log_message(self, *_):
                pass

            def do_POST(self):
                received.append(len(self.rfile.read(int(self.headers["Content-Length"]))))

        upstream = ThreadingHTTPServer(("127.0.0.1", 0), Upstream)
        upstream.handle_error = lambda *_: None
        upstream_thread = threading.Thread(target=upstream.serve_forever, daemon=True)
        upstream_thread.start()
        with tempfile.TemporaryDirectory() as directory:
            control = Path(directory) / "control.json"
            control.write_text(json.dumps({"case": "fixture-fence", "pause_at": 8, "pause_s": 90}))
            forwarding = relay(0, control, upstream.server_address)
            thread = threading.Thread(target=forwarding.serve_forever, daemon=True)
            thread.start()
            connection = http.client.HTTPConnection(*forwarding.server_address, timeout=3)
            try:
                connection.request("POST", "/fixture", b"x" * 32)
                deadline = time.monotonic() + 2
                while time.monotonic() < deadline and not relay_pause_records(control, "fixture-fence"):
                    time.sleep(0.01)
                self.assertTrue(relay_pause_records(control, "fixture-fence"))
                relay_cancel_file(control, "fixture-fence").write_text("client terminated")
                deadline = time.monotonic() + 2
                while time.monotonic() < deadline and not received:
                    time.sleep(0.01)
                self.assertEqual(received, [8])
                record = relay_pause_records(control, "fixture-fence")[0]
                self.assertTrue(record["cancelled_before_forwarding"])
            finally:
                connection.close()
                forwarding.shutdown()
                forwarding.server_close()
                upstream.shutdown()
                upstream.server_close()
                thread.join()
                upstream_thread.join()


class ComparisonTests(unittest.TestCase):
    def test_missing_lane_or_config_drift_never_passes(self):
        # Contract validation is exercised against real-shaped observations in
        # CorrelationTests; this unit isolates lane/config reconciliation.
        with tempfile.TemporaryDirectory() as directory, patch("compare.case_acceptable", return_value=True):
            with self.assertRaises(ValueError):
                compare(directory)
            case = {"case": "H14-edge-generated-error", "verdict": "pass", "observed": {"status": 502},
                    "checks": {"fixture": True}, "oracle_delta": {"executions": 0}, "known_defect": None}
            report = {"verdict": "pass", "acceptance_profile": "p3", "expected_case_count": 1,
                      "source_sha": "a" * 40, "config_hashes": {"edge": {"semantic_sha256": "same"}}, "cases": [case]}
            for region in ("sg", "jp"):
                for lane in ("main", "candidate"):
                    Path(directory, f"{region}-{lane}.json").write_text(json.dumps(report))
            self.assertEqual(compare(directory)["verdict"], "pass")
            changed = copy.deepcopy(report)
            changed["config_hashes"]["edge"]["semantic_sha256"] = "drift"
            Path(directory, "jp-candidate.json").write_text(json.dumps(changed))
            with self.assertRaisesRegex(ValueError, "config_drift"):
                compare(directory)


if __name__ == "__main__":
    unittest.main()
