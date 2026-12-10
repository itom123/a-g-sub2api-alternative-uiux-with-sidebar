"""Separate the origin contract from the explicitly owned P3 delivery defect."""
from edge_error_case import delivery
from observations import canonical_uuid

P3_CASE = "H14-edge-generated-error"
P3_OWNER = "P3-DELIVERY"
SIZES = (0, 4096, 65536, 524288)
ALLOWED_FAILURES = {"diagnostic_unread_body_error_delivery_complete", "native_error_grammar_preserved",
    "single_edge_response_header", "edge_generated_error_status", "public_edge_overwrites_forged_id",
    "edge_logged_identity_matches_response"}


def delivery_detail(row):
    observed = row.get("observed", {})
    diagnostic = observed.get("early_response_characterization", {})
    counts = []
    for mode in ("close", "keep-alive", "h2"):
        for size in SIZES:
            trials = [a for a in diagnostic.get("attempts", []) if a["connection"] == mode and a["body_bytes"] == size]
            counts.append({"mode": mode, "body_bytes": size, "attempts": len(trials),
                           "delivered": sum(delivery(a["client"], a["edge_access"]) for a in trials)})
    original = delivery(observed, observed.get("edge_access_metadata", []))
    return {"id": P3_OWNER, "owner": "WP-P/P3", "case": P3_CASE,
            "strict_verdict": "pass" if row.get("checks") and all(row["checks"].values()) else "fail",
            "original_post": {"attempts": 1, "delivered": int(original)}, "counts": counts,
            "review_flags": ["OBSERVED_ORIGINAL_PASS_REQUIRES_REVIEW"] if original else [],
            "capture_complete": diagnostic.get("checks", {}).get("tcp_evidence_complete") is True}


def _zero(values):
    required = {"executions", "usage_events", "usage_rows", "billed_usd"}
    return required.issubset(values) and all(isinstance(v, (int, float)) and abs(v) < 1e-9 for v in values.values())


def _reset_loss(observed):
    return (observed.get("status") == 0 and not observed.get("response_headers_received")
            and observed.get("transport_error") == "ConnectionResetError"
            and observed.get("transport_error_phase") in ("request-body-send", "response-headers-read"))


def known_defect_eligible(row):
    """Allow only attributed close-mode loss; never waive origin or capture checks."""
    if row.get("case") != P3_CASE or row.get("hop") != "edge-id":
        return False
    observed, checks = row.get("observed", {}), row.get("checks", {})
    if (observed.get("logical_bytes") != 4096 or observed.get("encoded_bytes") != 4096
            or observed.get("http_version") != "1.1" or not checks
            or any(not value for name, value in checks.items() if name not in ALLOWED_FAILURES)
            or not _zero(row.get("oracle_delta", {}))):
        return False
    diagnostic = observed.get("early_response_characterization", {})
    if not _zero(diagnostic.get("oracle_delta", {})):
        return False
    required = {"all_60_attempts_observed", "edge_listener_owned_by_caddy", "tcp_evidence_complete",
                "no_diagnostic_execution_usage_or_charge"}
    if not all(diagnostic.get("checks", {}).get(key) is True for key in required):
        return False
    cap = diagnostic.get("capture", {})
    if (cap.get("ready") is not True or cap.get("readers_drained") is not True or cap.get("kernel_drops") != 0
            or cap.get("unparsed_lines") != 0 or not cap.get("packets_captured")
            or cap.get("decoded_lines") != cap.get("packets_captured")
            or cap.get("retained_headers") != cap.get("packets_captured")
            or diagnostic.get("expected_caddy_pid") not in diagnostic.get("edge_listener_pids", [])):
        return False
    trials = diagnostic.get("attempts", [])
    expected = {(mode, size, repeat) for mode in ("close", "keep-alive", "h2") for size in SIZES for repeat in range(1, 6)}
    if len(trials) != 60 or {(a["connection"], a["body_bytes"], a["repeat"]) for a in trials} != expected:
        return False
    for trial in trials:
        if not trial.get("client_syn_observed") or not trial.get("tcp_headers"):
            return False
        if delivery(trial["client"], trial["edge_access"]):
            continue
        if (trial["connection"] != "close" or not trial["body_bytes"]
                or not _reset_loss(trial["client"]) or trial.get("first_rst_sender") != "edge"):
            return False
    logs = observed.get("edge_access_metadata", [])
    if (len(logs) != 1 or logs[0].get("status") != 502 or not canonical_uuid(logs[0].get("edge_id"))
            or logs[0]["edge_id"] == "110e8400-e29b-11d4-a716-446655440000"):
        return False
    return delivery(observed, logs) or _reset_loss(observed)


def classify(row, profile):
    if row["case"] != P3_CASE:
        return
    row["known_defect"] = P3_OWNER
    row["p3_delivery"] = delivery_detail(row)
    if profile == "origin" and known_defect_eligible(row):
        # Preserve every raw false check; only this named acceptance disposition
        # changes. Strict p3 runs never enter this branch.
        row["verdict"] = "known_defect"
        row["known_defect_detail"] = delivery_detail(row)


def case_acceptable(row, profile):
    if row.get("verdict") == "pass":
        raw_pass = bool(row.get("checks")) and all(row["checks"].values())
        if row.get("case") == P3_CASE:
            observed = row.get("observed", {})
            trials = observed.get("early_response_characterization", {}).get("attempts", [])
            return (profile == "p3" and raw_pass and known_defect_eligible(row)
                    and delivery(observed, observed.get("edge_access_metadata", []))
                    and all(delivery(a["client"], a["edge_access"]) for a in trials))
        return raw_pass
    return (profile == "origin" and row.get("verdict") == "known_defect"
            and row.get("known_defect") == P3_OWNER and known_defect_eligible(row)
            and row.get("known_defect_detail") == delivery_detail(row))


def summarize_delivery(cases, profile, lane, region):
    rows = []
    for case in cases:
        if case.get("case") != P3_CASE:
            continue
        detail = delivery_detail(case)
        detail.update(lane=lane, region=region,
                      disposition="KNOWN-DEFECT" if case.get("verdict") == "known_defect" else case.get("verdict", "fail").upper(),
                      acceptance_profile=profile)
        rows.append(detail)
    return rows
