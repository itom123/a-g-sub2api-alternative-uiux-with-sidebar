import copy
import hashlib
import http.client
import json
import tempfile
import threading
import unittest
from datetime import datetime, timedelta, timezone
from unittest.mock import patch
from pathlib import Path
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from types import SimpleNamespace

from client import raw_request
from compare import compare
from fixtures import provider
from retry_cases import CALENDAR_CASES, CASE_COUNT, QUOTA_CASE_WINDOW_SECONDS, checks, prepare_calendar_case, seed, valid_error


class OriginRetryCasesTests(unittest.TestCase):
    def test_calendar_fixture_waits_for_configured_non_utc_midnight(self):
        sql, waits = [], []
        zone = timezone(timedelta(hours=5, minutes=30))
        clock = SimpleNamespace(value=datetime(2026, 12, 11, 18, 29, 59, 500000, tzinfo=timezone.utc))
        harness = SimpleNamespace(app_timezone="Asia/Kolkata", sql=lambda value, database: sql.append(value) or "1")
        def sleep(seconds):
            waits.append(seconds)
            clock.value += timedelta(seconds=seconds)
        with patch("retry_cases.ZoneInfo", return_value=zone) as configured_zone:
            metadata = prepare_calendar_case(harness, {"condition": "subscription-day", "fixture_id": 7002}, now=lambda: clock.value, sleep=sleep)
            configured_zone.assert_called_once_with("Asia/Kolkata")
        self.assertEqual(waits, [1.5])
        self.assertLessEqual(waits[0], QUOTA_CASE_WINDOW_SECONDS + 1)
        self.assertIn("daily_window_start='2026-12-11T18:30:00+00:00'", sql[0])
        self.assertIn("daily_usage_usd=1", sql[0])
        self.assertNotIn("UPDATE api_keys", sql[0])
        self.assertGreater(metadata["next_midnight_unix_s"] - clock.value.timestamp(), QUOTA_CASE_WINDOW_SECONDS)

    def test_utc_midnight_does_not_reset_a_different_app_timezone(self):
        sql = []
        zone = timezone(timedelta(hours=5, minutes=30))
        harness = SimpleNamespace(app_timezone="Asia/Kolkata", sql=lambda value, database: sql.append(value) or "1")
        now = datetime(2026, 12, 11, 23, 59, 59, tzinfo=timezone.utc)
        with patch("retry_cases.ZoneInfo", return_value=zone):
            metadata = prepare_calendar_case(harness, {"condition": "calendar-day", "fixture_id": 7006, "platform": "anthropic"},
                now=lambda: now, sleep=lambda _: self.fail("must not wait for UTC midnight"))
        self.assertEqual(metadata["boundary_wait_s"], 0)
        self.assertIn("UPDATE user_platform_quotas", sql[0])
        self.assertIn("2026-12-11T18:30:00+00:00", sql[0])

    def test_calendar_reseed_requires_one_row_and_a_clock_that_advances(self):
        spec = {"condition": "subscription-day", "fixture_id": 7002}
        harness = SimpleNamespace(app_timezone="UTC", sql=lambda value, database: "0")
        with patch("retry_cases.ZoneInfo", return_value=timezone.utc):
            with self.assertRaisesRegex(ValueError, "expected_one_fixture_row"):
                prepare_calendar_case(harness, spec, now=lambda: datetime(2026, 12, 12, 12, tzinfo=timezone.utc))
            with self.assertRaisesRegex(ValueError, "boundary_did_not_advance"):
                prepare_calendar_case(harness, spec, now=lambda: datetime(2026, 12, 12, 23, 59, 59, tzinfo=timezone.utc), sleep=lambda _: None)

    def test_fixed_week_fixture_reseeds_monday_but_rolling_controls_do_not(self):
        sql = []
        harness = SimpleNamespace(app_timezone="UTC", sql=lambda value, database: sql.append(value) or "1")
        clock = SimpleNamespace(value=datetime(2026, 12, 13, 23, 59, 59, tzinfo=timezone.utc))
        def sleep(seconds):
            clock.value += timedelta(seconds=seconds)
        with patch("retry_cases.ZoneInfo", return_value=timezone.utc):
            prepare_calendar_case(harness, {"condition": "calendar-week", "fixture_id": 7007, "platform": "anthropic"}, now=lambda: clock.value, sleep=sleep)
        self.assertIn("weekly_window_start='2026-12-14T00:00:00+00:00'", sql[0])
        self.assertIn("weekly_usage_usd=1", sql[0])
        self.assertNotIn("rolling-key-day", CALENDAR_CASES)
        self.assertNotIn("subscription-week", CALENDAR_CASES)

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
        self.assertFalse(all(checks({**observed, "status": 503}, delta, status=429, stop=True, implemented=True).values()))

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
