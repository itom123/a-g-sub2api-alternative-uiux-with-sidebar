"""Compare only allowlisted synthetic metrics, never attach raw runner logs."""
import argparse
import json
import sys
from pathlib import Path
from acceptance import P3_CASE, case_acceptable, summarize_delivery


def compare(directory):
    directory = Path(directory)
    rows = []
    profiles = set()
    delivery_summaries = []
    for region in ("sg", "jp"):
        reports = {}
        for lane in ("main", "candidate"):
            files = list(directory.glob(f"**/{region}-{lane}.json"))
            if len(files) != 1:
                raise ValueError("missing_or_duplicate_lane")
            report = json.loads(files[0].read_text())
            profile = report.get("acceptance_profile")
            if profile not in ("origin", "p3"):
                raise ValueError("missing_acceptance_profile")
            profiles.add(profile)
            if len(profiles) != 1:
                raise ValueError("acceptance_profile_mismatch")
            if report["verdict"] != "pass":
                raise ValueError("lane_failed")
            if not report["cases"] or any(not case_acceptable(case, profile) for case in report["cases"]):
                raise ValueError("missing_or_failed_cases")
            if (len(report["cases"]) != report.get("expected_case_count")
                    or not any(case["case"] == P3_CASE for case in report["cases"])):
                raise ValueError("required_case_missing_or_count_changed")
            delivery_summaries.extend(summarize_delivery(report["cases"], profile, lane, region))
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
            fields = ("status", "transport_error", "http_version", "terminal")
            changed = [field for field in fields if a["observed"].get(field) != b["observed"].get(field)]
            rows.append({"region": region, "case": name, "main_sha": main["source_sha"],
                         "candidate_sha": candidate["source_sha"], "changed_observations": changed,
                         "main_status": a["observed"]["status"], "candidate_status": b["observed"]["status"],
                         "main_execution_count": a["oracle_delta"]["executions"],
                         "candidate_execution_count": b["oracle_delta"]["executions"],
                         "main_elapsed_s": a["observed"].get("elapsed_s"), "candidate_elapsed_s": b["observed"].get("elapsed_s"),
                         "known_defect": a["known_defect"],
                         "verdict": "known_defect" if "known_defect" in (a["verdict"], b["verdict"]) else "pass"})
    if len(profiles) != 1:
        raise ValueError("acceptance_profile_mismatch")
    return {"schema": 1, "verdict": "pass", "acceptance_profile": next(iter(profiles)),
            "cases": rows, "p3_delivery": delivery_summaries,
            "known_defect_count": sum(row["verdict"] == "known_defect" for row in rows)}


def summary_markdown(report):
    lines = ["## Resilience acceptance: " + report.get("acceptance_profile", "unknown"),
             "Contract verdict: **" + report.get("verdict", "fail").upper() + "**"]
    summaries = report.get("p3_delivery", [])
    if not summaries:
        lines.append("**P3-DELIVERY NOT OBSERVED: run incomplete.**")
    for item in summaries:
        lines += ["", "### P3-DELIVERY — " + item["disposition"] + " (" + item["region"] + "/" + item["lane"] + ")",
                  "Strict delivery verdict: **" + item["strict_verdict"].upper() + "**. Original 4 KiB POST: "
                  + str(item["original_post"]["delivered"]) + "/1 delivered."]
        if item["review_flags"]:
            lines.append("**REVIEW: original POST delivered this time; that observation alone does not clear the known defect.**")
        lines += ["", "| Request mode | Body bytes | Complete 502 / attempts |", "|---|---:|---:|"]
        for count in item["counts"]:
            lines.append("| " + count["mode"] + " | " + str(count["body_bytes"]) + " | "
                         + str(count["delivered"]) + "/" + str(count["attempts"]) + " |")
    return "\n".join(lines) + "\n"


if __name__ == "__main__":
    if len(sys.argv) == 3 and sys.argv[1] == "--summary":
        path = Path(sys.argv[2])
        print(summary_markdown(json.loads(path.read_text())) if path.exists() else "**Resilience report missing; acceptance failed.**")
        raise SystemExit(0)
    parser = argparse.ArgumentParser()
    parser.add_argument("directory")
    parser.add_argument("output")
    args = parser.parse_args()
    try:
        result = compare(args.directory)
    except (ValueError, KeyError) as exc:
        result = {"schema": 1, "verdict": "fail", "reason": str(exc)}
        # Failed comparisons still retain observed P3 counts. This is evidence
        # extraction only and cannot turn the failed verdict into acceptance.
        result["p3_delivery"] = []
        for region in ("sg", "jp"):
            for lane in ("main", "candidate"):
                files = list(Path(args.directory).glob(f"**/{region}-{lane}.json"))
                if len(files) == 1:
                    evidence = json.loads(files[0].read_text())
                    profile = evidence.get("acceptance_profile", "unknown")
                    result["acceptance_profile"] = profile
                    result["p3_delivery"].extend(summarize_delivery(evidence.get("cases", []), profile, lane, region))
    Path(args.output).write_text(json.dumps(result, indent=2) + "\n")
    raise SystemExit(0 if result["verdict"] == "pass" else 1)
