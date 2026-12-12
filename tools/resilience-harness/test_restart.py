"""Oracle/build negative controls; destructive lifecycle runs only in Actions."""
import copy
import http.client
import json
import sqlite3
from pathlib import Path
import tempfile
import threading
import time
import unittest
from types import SimpleNamespace
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer

from build_restart_fixture import ANCHOR, HANDLER, binary_controls, instrument
from client import raw_request
from fixtures import Oracle, body, fixture_tag, provider
from restart_case import RestartStageError, caddyfile, get_request, make_item, short_checks, observe_listener_close, early_stop_seconds
from harness import failure_stage


class RestartOracleTests(unittest.TestCase):
    def test_listener_observer_covers_a_three_second_early_stop(self):
        clock = SimpleNamespace(value=0.)
        def sleep(seconds):
            clock.value += seconds
        def observe(timeout):
            clock.value = 0.
            return observe_listener_close(lambda: clock.value < 3.04, lambda: False,
                timeout=timeout, now=lambda: clock.value, sleep=sleep)
        self.assertIsNone(observe(1.5), "old observation window misses the existing cron stop")
        observed = observe(12)
        self.assertGreaterEqual(observed, 3.04)
        self.assertLess(observed, 3.10)

    def test_listener_that_never_closes_is_not_accepted(self):
        clock = SimpleNamespace(value=0.)
        def sleep(seconds):
            clock.value += seconds
        self.assertIsNone(observe_listener_close(lambda: True, lambda: False,
            now=lambda: clock.value, sleep=sleep))
        self.assertEqual(clock.value, 12)

    def test_exit_before_or_during_a_close_sample_is_not_accepted(self):
        for race in (False, True):
            with self.subTest(exit_during_sample=race):
                clock = SimpleNamespace(value=0.)
                def sleep(seconds):
                    clock.value += seconds
                def listening():
                    if race:
                        clock.value = 3.05
                    return clock.value < 3.04
                self.assertIsNone(observe_listener_close(listening, lambda: clock.value >= 3.,
                    now=lambda: clock.value, sleep=sleep))

    def test_measured_early_stop_duration_is_parsed_without_raw_logs(self):
        self.assertAlmostEqual(early_stop_seconds('Background early-stop phase completed after 3.046s'), 3.046)
        self.assertAlmostEqual(early_stop_seconds(json.dumps({'msg': 'Background early-stop phase completed after 3.046s'})), 3.046)
        self.assertAlmostEqual(early_stop_seconds('Background early-stop phase completed after 42.3ms'), .0423)
        self.assertAlmostEqual(early_stop_seconds('Background early-stop phase completed after 9.5\u00b5s'), .0000095)
        self.assertIsNone(early_stop_seconds('Background early-stop phase completed after not-a-duration'))
        self.assertIsNone(early_stop_seconds('frozen main has no early phase'))

    def test_restart_keys_stay_with_baseline_owner_among_quota_users(self):
        with sqlite3.connect(":memory:") as database:
            database.executescript("""
CREATE TABLE users(id INTEGER PRIMARY KEY, balance REAL);
CREATE TABLE api_keys(user_id INTEGER, key TEXT UNIQUE, name TEXT, group_id INTEGER, status TEXT);
INSERT INTO users VALUES (1, 0), (42, 1000);
INSERT INTO api_keys VALUES (42, 'baseline-synthetic', 'baseline', 101, 'active');
""")
            # Negative control: the old unqualified query selects a quota user.
            self.assertEqual(database.execute("SELECT id FROM users LIMIT 1").fetchone()[0], 1)
            harness = SimpleNamespace(keys={"openai": "baseline-synthetic"},
                                      sql=lambda sql, own_db: database.execute(sql))
            for index, variant in enumerate(("current", "default-retry-control", "f1")):
                database.execute("UPDATE users SET balance=balance-1 WHERE id=42")
                item = make_item(harness, variant, index, "json", 9201)
                owner = database.execute("SELECT user_id FROM api_keys WHERE key=?",
                                         (item["spec"]["key"],)).fetchone()[0]
                self.assertEqual(owner, 42)
                self.assertGreater(database.execute("SELECT balance FROM users WHERE id=?", (owner,)).fetchone()[0], 0)

    def test_restart_stage_reporting_keeps_only_allowlisted_codes(self):
        stage = "restart_admitted_requests_not_in_flight"
        self.assertEqual(failure_stage(RestartStageError(stage)), stage)
        self.assertEqual(failure_stage(ValueError("private synthetic value")), "ValueError")
        with self.assertRaises(ValueError):
            RestartStageError("private synthetic value")

    def test_each_short_request_must_reconcile_not_just_aggregate(self):
        rows = []
        counts, usage, ledger = {}, {}, {}
        for index, kind in enumerate(("json", "sse", "get")):
            tag = "hr2-f1-" + str(index)
            rows.append({"tag": tag, "kind": kind, "observed": {
                "status": 200, "terminal": True, "protocol_valid": True, "transport_error": None}})
            if kind == "get":
                ledger[tag] = [1]
            else:
                counts[tag] = {"executions": 1, "usage_events": 1, "completed": 1, "cancelled": 0}
                usage[tag] = {"usage_rows": 1, "input_tokens": 11, "output_tokens": 7, "billed_usd": .00025}
        self.assertTrue(all(short_checks(copy.deepcopy(rows), counts, usage, ledger, "f1").values()))
        missing_duplicate = copy.deepcopy(counts)
        missing_duplicate["hr2-f1-0"]["executions"] = 0
        missing_duplicate["hr2-f1-1"]["executions"] = 2
        self.assertEqual(sum(c["executions"] for c in missing_duplicate.values()), 2)
        self.assertFalse(all(short_checks(copy.deepcopy(rows), missing_duplicate, usage, ledger, "f1").values()))
        wrong_usage = copy.deepcopy(usage)
        wrong_usage["hr2-f1-0"]["usage_rows"] = 2
        self.assertFalse(all(short_checks(copy.deepcopy(rows), counts, wrong_usage, ledger, "f1").values()))
        failed = copy.deepcopy(rows)
        failed[0]["observed"].update(status=503, terminal=False)
        self.assertFalse(all(short_checks(failed, counts, usage, ledger, "f1").values()))

    def test_current_gap_requires_zero_execution_for_every_502(self):
        rows = [{"tag": "hr2-current-" + kind, "kind": kind, "observed": {"status": 502, "terminal": False}}
                for kind in ("json", "sse", "get")]
        self.assertTrue(all(short_checks(copy.deepcopy(rows), {}, {}, {}, "current").values()))
        self.assertFalse(all(short_checks(copy.deepcopy(rows), {"hr2-current-json": {"executions": 1}}, {}, {}, "current").values()))
        self.assertFalse(all(short_checks(copy.deepcopy(rows), {}, {}, {}, "f1").values()))

    def test_tags_survive_nested_input_and_counters_do_not_share_identity(self):
        tag = "hr2-f1-123"
        for protocol in ("chat", "responses", "messages"):
            payload = body(protocol, True, 4096, tag)
            self.assertEqual(len(payload), 4096)
            self.assertEqual(fixture_tag(json.loads(payload)), {tag})
        self.assertEqual(fixture_tag({"input": [{"content": [{"text": "[ag-fixture:" + tag + "]"}]}]}), {tag})
        oracle = Oracle()
        oracle.add("executions", "responses", tag)
        oracle.add("executions", "responses", "hr2-f1-other")
        snapshot = oracle.snapshot()
        snapshot["by_tag"][tag]["executions"] = 900
        self.assertEqual(oracle.snapshot()["by_tag"][tag]["executions"], 1)
        with self.assertRaises(ValueError):
            body(tag="customer-id")

    def test_overlay_controls_fail_closed_and_preserve_shutdown(self):
        original = 'package main\nimport (\n "net/http"\n)\nfunc f() {\n' + ANCHOR + '\n }\n}\n'
        patched = instrument(original)
        self.assertEqual(patched.count("installRestartFixture(app.Server)"), 1)
        self.assertIn(ANCHOR, patched)
        self.assertIn(HANDLER, patched)
        with self.assertRaises(ValueError):
            instrument(original.replace(ANCHOR, "changed source"))
        with tempfile.TemporaryDirectory() as temporary:
            normal, fixture = Path(temporary, "normal"), Path(temporary, "fixture")
            normal.write_bytes(b"normal compiled bytes")
            fixture.write_bytes(b"compiled /_fixture/restart-get AG_HANDOVER_FIXTURE_CASE")
            self.assertTrue(all(binary_controls(normal, fixture).values()))
            normal.write_bytes(b"accidentally compiled /_fixture/restart-get")
            with self.assertRaises(ValueError):
                binary_controls(normal, fixture)

    def test_false_matcher_is_separate_from_default_retry_positive_control(self):
        self.assertNotIn("lb_try_duration", caddyfile("current"))
        self.assertIn("lb_try_duration 20s", caddyfile("default-retry-control"))
        self.assertNotIn("lb_retry_match", caddyfile("default-retry-control"))
        self.assertIn("expression false", caddyfile("f1"))
        self.assertNotIn("method", caddyfile("f1"))


class RestartClientTests(unittest.TestCase):
    def test_truncated_stream_retains_partial_bytes_without_claiming_completion(self):
        class Handler(BaseHTTPRequestHandler):
            def log_message(self, *_):
                pass

            def do_POST(self):
                self.rfile.read(int(self.headers["Content-Length"]))
                self.send_response(200)
                self.send_header("Transfer-Encoding", "chunked")
                self.end_headers()
                # A complete chunk followed by EOF, with no terminal zero chunk.
                partial = b'data: {"type":"message_start"}\n\n'
                self.wfile.write(("%x\r\n" % len(partial)).encode() + partial + b"\r\n")
                self.wfile.flush()
        server = ThreadingHTTPServer(("127.0.0.1", 0), Handler)
        thread = threading.Thread(target=server.serve_forever, daemon=True)
        thread.start()
        try:
            with tempfile.TemporaryDirectory() as temporary:
                result = raw_request({"host": "127.0.0.1", "port": server.server_address[1], "tls": False,
                    "key": "synthetic-only", "stream": True, "protocol": "messages", "size": 4096,
                    "progress_file": str(Path(temporary, "progress.json")), "progress_on_data": True})
                self.assertEqual(result["status"], 200)
                self.assertGreater(result["response_bytes"], 0)
                self.assertFalse(result["terminal"])
                # HTTPResponse.readline can surface chunk EOF without throwing;
                # native terminal validation must still expose the interruption.
                self.assertTrue(result["incomplete_native_stream"])
                self.assertFalse(result["protocol_valid"])
                self.assertIn("last_response_byte_s", result)
        finally:
            server.shutdown()
            server.server_close()
            thread.join()

    def test_provider_applies_delay_only_to_named_synthetic_tag(self):
        server = provider(("127.0.0.1", 0))
        thread = threading.Thread(target=server.serve_forever, daemon=True)
        thread.start()
        def call(path, payload):
            conn = http.client.HTTPConnection(*server.server_address, timeout=3)
            try:
                conn.request("POST", path, payload, {"Content-Type": "application/json"})
                return conn.getresponse().read()
            finally:
                conn.close()
        try:
            call("/_control", b'{"tag_controls":{"hr2-f1-slow":{"delay_ms":100}}}')
            started = time.monotonic()
            call("/v1/chat/completions", body(tag="hr2-f1-slow"))
            self.assertGreaterEqual(time.monotonic() - started, .09)
            call("/v1/chat/completions", body(tag="hr2-f1-fast"))
            counters = server.oracle.snapshot()["by_tag"]
            self.assertEqual(counters["hr2-f1-slow"]["executions"], 1)
            self.assertEqual(counters["hr2-f1-fast"]["usage_events"], 1)
        finally:
            server.shutdown()
            server.server_close()
            thread.join()


if __name__ == "__main__":
    unittest.main()
