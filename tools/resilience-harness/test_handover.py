import copy
import unittest
import http.client
import json
import tempfile
import threading
import time
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path

from build_restart_fixture import SERVE_ANCHOR, instrument
from fixtures import Oracle
from handover_case import completed_once, init_duration, lifecycle_checks
from handover_fixture import ANCHOR, instrument_token_refresh
from observations import handover_events
from topology import configs, relay, relay_idle_timeout


class HandoverTests(unittest.TestCase):
    def test_jp_static_health_and_sg_timing_are_pinned(self):
        jp = configs("jp", Path("fixture.crt"), Path("fixture.key"))
        edge = jp["edge"]["apps"]["http"]["servers"]["edge"]
        proxy = edge["routes"][0]["handle"][-1]
        self.assertEqual(proxy["health_checks"]["active"], {"uri": "/", "interval": 10_000_000_000,
            "timeout": 10_000_000_000, "fails": 3, "passes": 1})
        self.assertEqual(proxy["health_checks"]["passive"], {"fail_duration": 20_000_000_000, "max_fails": 2})
        self.assertEqual(proxy["load_balancing"], {"selection_policy": {"policy": "least_conn"},
            "try_duration": 15_000_000_000, "try_interval": 250_000_000, "retry_match": [{"method": ["GET", "HEAD"]}]})
        self.assertEqual(proxy["load_balancing"]["retry_match"], [{"method": ["GET", "HEAD"]}])
        self.assertEqual(proxy["transport"], {"protocol": "http", "response_header_timeout": 180_000_000_000})
        self.assertNotIn("dial_timeout", proxy["transport"], "retain the pinned Caddy dial default")
        sg = configs("sg", Path("fixture.crt"), Path("fixture.key"))
        sg_proxy = sg["edge"]["apps"]["http"]["servers"]["edge"]["routes"][0]["handle"][-1]
        self.assertEqual(sg_proxy["health_checks"]["active"], {"uri": "/health", "interval": 10_000_000_000,
            "timeout": 10_000_000_000, "fails": 3, "passes": 1})
        self.assertEqual(sg_proxy["load_balancing"], {"selection_policy": {"policy": "least_conn"},
            "try_duration": 15_000_000_000, "try_interval": 250_000_000})
        self.assertEqual(sg_proxy["transport"], {"protocol": "http"})
        for server in jp["frontend"]["apps"]["http"]["servers"].values():
            static = server["routes"][0]
            self.assertEqual(static["match"], [{"method": ["GET"], "path": ["/"]}])
            self.assertEqual(static["handle"][0]["handler"], "static_response")
            self.assertEqual(static["handle"][0]["status_code"], 200)
            self.assertEqual(server["routes"][1]["handle"][0]["handler"], "reverse_proxy")

    def test_health_evidence_is_allowlisted_and_joined_to_signal(self):
        with tempfile.TemporaryDirectory() as directory:
            path = Path(directory, "events.jsonl")
            rows = [
                {"logger": "http.handlers.reverse_proxy.health_checker.active", "msg": "HTTP request failed", "ts": 105,
                 "host": "127.0.0.1:18081", "error": "never-copy-error", "request": {"headers": {"Authorization": "never-copy-key"}}},
                {"logger": "http.log.error", "msg": "no upstreams available", "ts": 106, "status": 503},
                {"logger": "unrelated", "msg": "never-copy-message", "ts": 107}]
            path.write_text("\n".join(json.dumps(row) for row in rows))
            events = handover_events(path, 0, "edge", 100)
            self.assertEqual([row["event_class"] for row in events], ["active-health-request-failed", "handler-no-healthy-upstream"])
            self.assertEqual(events[0]["since_signal_s"], 5)
            self.assertEqual(events[0]["fixture_port"], 18081)
            self.assertNotIn("never-copy", json.dumps(events))

    def test_response_stream_outlives_the_old_request_direction_idle_cap(self):
        self.assertEqual(relay_idle_timeout("baseline"), 190)
        self.assertEqual(relay_idle_timeout("handover"), 400)
        payload = b"fixture" * 100
        class Upstream(BaseHTTPRequestHandler):
            protocol_version = "HTTP/1.1"
            def log_message(self, *_):
                pass
            def do_POST(self):
                self.send_response(200)
                self.send_header("Content-Length", str(len(payload)))
                self.send_header("Connection", "close")
                self.end_headers()
                try:
                    for offset in range(0, len(payload), 35):
                        self.wfile.write(payload[offset:offset+35])
                        self.wfile.flush()
                        time.sleep(.01)
                except OSError:
                    pass
        upstream = ThreadingHTTPServer(("127.0.0.1", 0), Upstream)
        upstream_thread = threading.Thread(target=upstream.serve_forever, daemon=True)
        upstream_thread.start()
        try:
            with tempfile.TemporaryDirectory() as directory:
                control = Path(directory, "control.json")
                control.write_text("{}")
                results = []
                for idle in (.05, 1):
                    forwarding = relay(0, control, upstream.server_address, idle_timeout_s=idle)
                    thread = threading.Thread(target=forwarding.serve_forever, daemon=True)
                    thread.start()
                    connection = http.client.HTTPConnection(*forwarding.server_address, timeout=3)
                    try:
                        connection.request("POST", "/fixture", b"")
                        response = connection.getresponse()
                        try:
                            results.append(response.read())
                        except http.client.IncompleteRead as exc:
                            results.append(exc.partial)
                    finally:
                        connection.close()
                        forwarding.shutdown()
                        forwarding.server_close()
                        thread.join()
                self.assertNotEqual(results[0], payload, "the old request-side idle cap must truncate the active response control")
                self.assertEqual(results[1], payload, "the HR3-sized cap must preserve the complete response")
        finally:
            upstream.shutdown()
            upstream.server_close()
            upstream_thread.join()

    def test_no_overlap_oracle_rejects_overlap_and_missing_jobs(self):
        oracle = Oracle()
        for role, kind in (("old", "start"), ("old", "tick"), ("old", "stop"), ("new", "start"), ("new", "tick")):
            self.assertTrue(oracle.lifecycle_event({"case": "grace600", "role": role, "event": kind}))
        row = oracle.snapshot()["lifecycle"]["grace600"]
        self.assertTrue(all(lifecycle_checks(row).values()))
        bad = copy.deepcopy(row)
        bad["max_active"] = 2
        self.assertFalse(all(lifecycle_checks(bad).values()))
        bad = copy.deepcopy(row)
        bad["events"][1], bad["events"][2] = bad["events"][2], bad["events"][1]
        self.assertFalse(all(lifecycle_checks(bad).values()))
        bad = copy.deepcopy(row)
        bad["new_ticks"] = 0
        self.assertFalse(all(lifecycle_checks(bad).values()))
        self.assertFalse(oracle.lifecycle_event({"case": "customer", "role": "old", "event": "start"}))

    def test_each_task_requires_one_execution_and_one_charge(self):
        observed = {"status": 200, "terminal": True, "protocol_valid": True, "fixture_text": True}
        counts = {"executions": 1, "completed": 1, "usage_events": 1, "cancelled": 0}
        billed = {"usage_rows": 1, "input_tokens": 11, "output_tokens": 7, "billed_usd": .00025}
        self.assertTrue(completed_once(observed, counts, billed))
        for key in ("executions", "usage_events", "completed"):
            self.assertFalse(completed_once(observed, {**counts, key: 2}, billed))
        self.assertFalse(completed_once(observed, counts, {**billed, "usage_rows": 0}))
        self.assertFalse(completed_once({**observed, "terminal": False}, counts, billed))

    def test_overlay_preserves_real_join_and_new_serve_anchor(self):
        source = ANCHOR + "\n}\n"
        patched = instrument_token_refresh(source)
        self.assertLess(patched.index("defer s.wg.Done()"), patched.index("defer fixtureStop()"))
        with self.assertRaises(ValueError):
            instrument_token_refresh(patched)
        main = 'package main\nimport (\n "net/http"\n)\nfunc f(){\n' + SERVE_ANCHOR + '\n}\n'
        self.assertIn(SERVE_ANCHOR, instrument(main))

    def test_initialization_is_measured_not_assumed(self):
        self.assertEqual(init_duration("Server started on :8080 (initialization 1m2.5s)"), 62.5)
        self.assertAlmostEqual(init_duration("Server started on :8080 (initialization 45.2ms)"), .0452)
        self.assertIsNone(init_duration("health ok"))


if __name__ == "__main__":
    unittest.main()
