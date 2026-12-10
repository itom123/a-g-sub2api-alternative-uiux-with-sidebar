import copy
import http.client
import json
import socket
import tempfile
import threading
import time
import unittest
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path

from compare import compare
from client import valid_response, validate_target
from fixtures import body, provider
from harness import verdict
from topology import configs, relay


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
        self.assertEqual(self.server.oracle.snapshot(), {"executions": 6, "usage_events": 6, "completed": 6, "cancelled": 0})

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
                metrics = json.loads(Path(str(control) + ".0.json").read_text())
                self.assertEqual(metrics["forwarded_body_bytes"], 8)
            finally:
                forwarding.shutdown()
                forwarding.server_close()
                upstream.shutdown()
                upstream.server_close()
                thread.join()
                upstream_thread.join()


class ComparisonTests(unittest.TestCase):
    def test_missing_lane_or_config_drift_never_passes(self):
        with tempfile.TemporaryDirectory() as directory:
            with self.assertRaises(ValueError):
                compare(directory)
            case = {"case": "H01-fixture", "verdict": "pass", "observed": {"status": 200},
                    "oracle_delta": {"executions": 1}, "known_defect": None}
            report = {"verdict": "pass", "source_sha": "a" * 40, "config_hashes": {"edge": {"semantic_sha256": "same"}}, "cases": [case]}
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
