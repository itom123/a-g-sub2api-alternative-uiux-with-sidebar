import copy
import unittest

from build_restart_fixture import SERVE_ANCHOR, instrument
from fixtures import Oracle
from handover_case import completed_once, init_duration, lifecycle_checks
from handover_fixture import ANCHOR, instrument_token_refresh


class HandoverTests(unittest.TestCase):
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
