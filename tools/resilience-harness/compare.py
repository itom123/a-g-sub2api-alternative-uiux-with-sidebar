"""Compare only allowlisted synthetic metrics, never attach raw runner logs."""
import argparse
import json
from pathlib import Path


def compare(directory):
    directory = Path(directory)
    rows = []
    for region in ("sg", "jp"):
        reports = {}
        for lane in ("main", "candidate"):
            files = list(directory.glob(f"**/{region}-{lane}.json"))
            if len(files) != 1:
                raise ValueError("missing_or_duplicate_lane")
            report = json.loads(files[0].read_text())
            if report["verdict"] != "pass":
                raise ValueError("lane_failed")
            if not report["cases"] or any(case["verdict"] != "pass" for case in report["cases"]):
                raise ValueError("missing_or_failed_cases")
            reports[lane] = report
        main, candidate = reports["main"], reports["candidate"]
        if main["config_hashes"].keys() != candidate["config_hashes"].keys():
            raise ValueError("config_coverage_changed")
        for hop in main["config_hashes"]:
            if main["config_hashes"][hop]["semantic_sha256"] != candidate["config_hashes"][hop]["semantic_sha256"]:
                raise ValueError("config_drift")
        left, right = ({case["case"]: case for case in report["cases"]} for report in (main, candidate))
        if len(left) != len(main["cases"]) or len(right) != len(candidate["cases"]):
            raise ValueError("duplicate_cases")
        if left.keys() != right.keys():
            raise ValueError("case_coverage_changed")
        for name in left:
            a, b = left[name], right[name]
            if name.startswith("T3-") and (not a["observed"].get("response_sha256") or
                    a["observed"]["response_sha256"] != b["observed"].get("response_sha256") or
                    a["observed"].get("status") != b["observed"].get("status")):
                raise ValueError("origin_retry_body_or_status_changed")
            fields = ("status", "transport_error", "http_version", "terminal")
            changed = [field for field in fields if a["observed"].get(field) != b["observed"].get(field)]
            rows.append({"region": region, "case": name, "main_sha": main["source_sha"],
                         "candidate_sha": candidate["source_sha"], "changed_observations": changed,
                         "main_status": a["observed"]["status"], "candidate_status": b["observed"]["status"],
                         "main_execution_count": a["oracle_delta"]["executions"],
                         "candidate_execution_count": b["oracle_delta"]["executions"],
                         "main_elapsed_s": a["observed"].get("elapsed_s"), "candidate_elapsed_s": b["observed"].get("elapsed_s"),
                         "known_defect": a["known_defect"], "verdict": "pass"})
    return {"schema": 1, "verdict": "pass", "cases": rows}


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("directory")
    parser.add_argument("output")
    args = parser.parse_args()
    try:
        result = compare(args.directory)
    except (ValueError, KeyError) as exc:
        result = {"schema": 1, "verdict": "fail", "reason": str(exc)}
    Path(args.output).write_text(json.dumps(result, indent=2) + "\n")
    raise SystemExit(0 if result["verdict"] == "pass" else 1)
