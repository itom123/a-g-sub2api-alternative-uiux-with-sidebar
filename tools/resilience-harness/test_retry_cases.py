import copy
import hashlib
import http.client
import json
import tempfile
import threading
import unittest
from pathlib import Path
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from types import SimpleNamespace

from client import raw_request
from compare import compare
from fixtures import provider
from retry_cases import CASE_COUNT, checks, seed, valid_error


class OriginRetryCasesTests(unittest.TestCase):
    def test_runtime_seeding_is_distinct_and_covers_four_grammars_without_cache_mutation(self):
        sql = []
        harness = SimpleNamespace(sql=lambda value, database: sql.append(value))
        seed(harness)
        first = harness.retry_cases
        seed(harness)
        self.assertEqual(len(first), CASE_COUNT)
        self.assertEqual(CASE_COUNT, 40)
        self.assertEqual({r["grammar"] for r in first}, {"messages", "chat", "responses", "gemini"})
        self.assertEqual(len({r["key"] for r in first}), CASE_COUNT)
        self.assertTrue(first[0]["key"] != harness.retry_cases[0]["key"])
        self.assertTrue(all("UPDATE api_keys" not in value for value in sql))
        self.assertTrue(all(value.startswith("BEGIN;") and value.endswith("COMMIT;") for value in sql))
        self.assertNotIn("INSERT INTO accounts", sql[0])
        self.assertEqual(sql[0].count("INSERT INTO user_subscriptions"), 8)
        self.assertEqual(sum(row["stop"] for row in first), 8)
        self.assertTrue(all(not row["stop"] for row in first if row["status"] != 429))

    def test_retry_probe_reads_actual_responses_and_uses_the_requested_route(self):
        requests = []

        class Handler(BaseHTTPRequestHandler):
            def do_POST(self):
                data = self.rfile.read(int(self.headers["Content-Length"]))
                requests.append((self.path, json.loads(data)))
                payload = json.dumps({"error": {"code": 401, "type": "authentication_error",
                    "status": "UNAUTHENTICATED", "message": "synthetic rejection"}}).encode()
                self.send_response(401)
                self.send_header("Content-Length", str(len(payload)))
                self.send_header("Content-Type", "application/json")
                self.send_header("x-should-retry", "false")
                self.send_header("Retry-After", "1")
                self.send_header("retry-after-ms", "25")
                self.end_headers()
                self.wfile.write(payload)

            def log_message(self, *_):
                pass

        server = ThreadingHTTPServer(("127.0.0.1", 0), Handler)
        thread = threading.Thread(target=server.serve_forever, daemon=True)
        thread.start()
        try:
            for grammar, protocol, path in (
                ("messages", "messages", "/v1/messages"),
                ("chat", "chat", "/v1/chat/completions"),
                ("responses", "responses", "/v1/responses"),
                ("gemini", "chat", "/v1beta/models/synthetic-model:generateContent"),
            ):
                with self.subTest(grammar=grammar):
                    observed = raw_request({"host": "127.0.0.1", "port": server.server_port,
                        "tls": False, "key": "synthetic-test-only", "protocol": protocol,
                        "size": 512, "path": path, "retry_probe": True, "retry_grammar": grammar,
                        "gemini_body": grammar == "gemini", "request_model": "synthetic-model"})
                    expected = json.dumps({"error": {"code": 401, "type": "authentication_error",
                        "status": "UNAUTHENTICATED", "message": "synthetic rejection"}}).encode()
                    self.assertEqual(observed["status"], 401)
                    self.assertIsNone(observed["transport_error"])
                    self.assertEqual(observed["response_sha256"], hashlib.sha256(expected).hexdigest())
                    self.assertTrue(observed["retry_error_valid"])
                    self.assertEqual(observed["x_should_retry"], "false")
                    self.assertEqual(observed["retry_after"], "1")
                    self.assertEqual(observed["retry_after_ms"], "25")
                    self.assertEqual(requests[-1][0], path)
                    if grammar == "gemini":
                        self.assertIn("contents", requests[-1][1])
                    else:
                        self.assertEqual(requests[-1][1]["model"], "synthetic-model")
        finally:
            server.shutdown()
            server.server_close()
            thread.join()

    def test_rejection_requires_zero_provider_attempts_not_just_zero_executions(self):
        observed = {"status": 429, "retry_error_valid": True, "x_should_retry": "false"}
        delta = {"provider_requests": 0, "executions": 0, "usage_rows": 0, "usage_events": 0, "billed_usd": 0}
        self.assertTrue(all(checks(observed, delta, status=429, stop=True, implemented=True).values()))
        for key in delta:
            self.assertFalse(all(checks(observed, {**delta, key: 1}, status=429, stop=True, implemented=True).values()))
        self.assertFalse(all(checks({**observed, "x_should_retry": None}, delta, status=429, stop=True, implemented=True).values()))
        self.assertFalse(all(checks(observed, delta, status=429, stop=False, implemented=True).values()))
        self.assertTrue(all(checks({**observed, "x_should_retry": None}, delta, status=429, stop=True, implemented=False).values()))

    def test_error_grammar_accepts_existing_auth_shape_without_new_envelope(self):
        self.assertTrue(valid_error({"code": "INVALID_API_KEY", "message": "fixture"}, "messages"))
        self.assertTrue(valid_error({"error": {"type": "invalid_request_error", "message": "fixture"}}, "responses"))
        self.assertTrue(valid_error({"error": {"code": 401, "status": "UNAUTHENTICATED", "message": "fixture"}}, "gemini"))
        self.assertFalse(valid_error({"code": "INVALID_API_KEY", "message": "fixture"}, "gemini"))
        self.assertFalse(valid_error({"error": "unstructured"}, "chat"))

    def test_provider_counts_unrecognized_inference_paths_but_not_control_requests(self):
        server = provider(("127.0.0.1", 0))
        thread = threading.Thread(target=server.serve_forever, daemon=True)
        thread.start()
        connection = http.client.HTTPConnection(*server.server_address, timeout=3)
        try:
            connection.request("POST", "/_control", b"{}", {"Content-Type": "application/json"})
            connection.getresponse().read()
            connection.request("POST", "/unsupported-inference", b"{}", {"Content-Type": "application/json"})
            self.assertEqual(connection.getresponse().status, 404)
            connection.close()
            connection = http.client.HTTPConnection(*server.server_address, timeout=3)
            connection.request("GET", "/_oracle")
            state = json.loads(connection.getresponse().read())
            self.assertEqual(state["provider_requests"], 1)
            self.assertEqual(state["executions"], 0)
        finally:
            connection.close()
            server.shutdown()
            server.server_close()
            thread.join()

    def test_compare_rejects_status_or_native_body_changes(self):
        with tempfile.TemporaryDirectory() as directory:
            case = {"case": "T3-messages-invalid", "verdict": "pass", "observed": {"status": 401, "response_sha256": "unchanged"},
                    "oracle_delta": {"executions": 0}, "known_defect": None}
            report = {"verdict": "pass", "source_sha": "a"*40, "config_hashes": {"edge": {"semantic_sha256": "same"}}, "cases": [case]}
            for region in ("sg", "jp"):
                for lane in ("main", "candidate"):
                    Path(directory, f"{region}-{lane}.json").write_text(json.dumps(report))
            self.assertEqual(compare(directory)["verdict"], "pass")
            changed = copy.deepcopy(report)
            changed["cases"][0]["observed"]["response_sha256"] = "changed"
            Path(directory, "jp-candidate.json").write_text(json.dumps(changed))
            with self.assertRaisesRegex(ValueError, "origin_retry_body_or_status_changed"):
                compare(directory)
