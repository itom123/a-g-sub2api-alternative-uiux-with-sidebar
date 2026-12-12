"""HR3: real same-port two-process overlap; synthetic traffic and metadata only."""
import json
import hashlib
import re
import signal
import subprocess
import sys
import time
from pathlib import Path

from restart_case import make_item, usage
from observations import handover_events
from topology import relay_idle_timeout

HERE = Path(__file__).resolve().parent
WRAPPER_SHA256 = "324dfbb76bde55eaf717473e60f1e82634d6d9bb898c33eb44f3e30eb5403429"


def wait_until(predicate, seconds, stage):
    deadline = time.monotonic() + seconds
    while time.monotonic() < deadline:
        if predicate():
            return
        time.sleep(.1)
    raise RuntimeError(stage)


def lifecycle_checks(row):
    events = row.get("events", [])
    positions = {(event["role"], event["event"]): index for index, event in enumerate(events)}
    return {
        "scheduler_never_overlaps": row.get("max_active") == 1,
        "old_job_stopped_before_new_started": positions.get(("old", "stop"), 9999) < positions.get(("new", "start"), -1),
        "both_real_lifecycle_jobs_observed": row.get("old_ticks", 0) > 0 and row.get("new_ticks", 0) > 0,
    }


def completed_once(observed, counts, billed):
    return (observed.get("status") == 200 and observed.get("terminal") and observed.get("protocol_valid") and observed.get("fixture_text")
            and not observed.get("transport_error") and counts.get("executions") == 1
            and counts.get("completed") == 1 and counts.get("usage_events") == 1
            and counts.get("cancelled") == 0 and billed.get("usage_rows") == 1
            and billed.get("input_tokens") == 11 and billed.get("output_tokens") == 7
            and billed.get("billed_usd", 0) > 0)


def start_client(harness, item):
    spec = item["spec"]
    spec.update(host="192.0.2.1", port=8443, tls=True, ca=harness.ca, server_name="edge.test")
    path = harness.private_json(item["tag"] + ".json", item)
    return harness.spawn("client", [sys.executable, HERE / "harness.py", "worker", "restart_request", path], stdout=subprocess.PIPE)


def read_client(process, timeout=380):
    output, _ = process.communicate(timeout=timeout)
    return json.loads(output)


def init_duration(log):
    match = re.search(r"initialization ([0-9.a-zµ]+)\)", log)
    if not match:
        return None
    units = {"h": 3600, "m": 60, "s": 1, "ms": .001, "µs": .000001, "ns": .000000001}
    return sum(float(value) * units[unit] for value, unit in re.findall(r"([0-9.]+)(ms|µs|ns|h|m|s)", match[1]))


def run_case(harness, grace, supports_handover, *, adoption=False):
    fixture = "adoption" if adoption else "grace" + str(grace)
    prefix = "hr2-f1-" + fixture + "-"
    error_offsets = {hop: (harness.work / (hop + "-errors.jsonl")).stat().st_size
                     if (harness.work / (hop + "-errors.jsonl")).exists() else 0 for hop in ("edge", "frontend")}
    harness.app_process.terminate()
    harness.app_process.wait(timeout=30)
    common = {"SHUTDOWN_GRACE_SECONDS": str(grace), "AG_HANDOVER_FIXTURE_CASE": fixture}
    old_log, new_log = harness.work / (fixture + "-old.log"), harness.work / (fixture + "-new.log")
    old = harness.start_app(binary=harness.args.restart_app, extra_env={**common, "AG_HANDOVER_FIXTURE_ROLE": "old"}, log_path=old_log)
    long = make_item(harness, "f1", fixture + "-long", "long", 8443)
    long["spec"].update(protocol="messages", stream=True, progress_on_data=True,
                         progress_file=str(harness.work / (fixture + "-sse-progress.json")), socket_timeout_s=400)
    upload = make_item(harness, "f1", fixture + "-upload", "json", 8443)
    upload["spec"].update(size=512*1024, pause_at=16384, pause_s=30,
                           progress_file=str(harness.work / (fixture + "-upload-progress.json")))
    harness.run("origin", [sys.executable, HERE / "harness.py", "worker", "control"],
                data=json.dumps({"tag_controls": {long["tag"]: {"stream_hold_ms": 305000}}}).encode())
    before = harness.snapshot()
    long_client, upload_client = start_client(harness, long), start_client(harness, upload)
    def ready():
        return (Path(long["spec"]["progress_file"]).exists() and Path(upload["spec"]["progress_file"]).exists()
                and long_client.poll() is None and upload_client.poll() is None)
    wait_until(ready, 20, "handover_clients_not_in_flight")
    # New attempts cross the same public/long-haul namespaces and F1 frontend.
    items = [make_item(harness, "f1", fixture + "-short-" + str(n), ("json", "sse")[n % 2], 8443) for n in range(30)]
    for item in items:
        item["spec"].update(host="192.0.2.1", port=8443, tls=True, ca=harness.ca, server_name="edge.test")
    stop = harness.work / (fixture + "-load-stop")
    plan = harness.private_json(fixture + "-load.json", {"items": items, "stop": str(stop)})
    steady = harness.spawn("client", [sys.executable, HERE / "harness.py", "worker", "restart_load", plan], stdout=subprocess.PIPE)
    time.sleep(.5)
    ready_at_signal = ready()
    signal_at = time.monotonic()
    signal_unix = time.time()
    old.send_signal(signal.SIGTERM)
    last_listening_at, first_absent_at = signal_at, None
    if adoption:
        deadline = time.monotonic() + 40
        while old.poll() is None and time.monotonic() < deadline:
            observed_at = time.monotonic()
            listening = harness.run("origin", ["ss", "-H", "-ltn", "sport", "=", "8080"]).strip()
            if listening and first_absent_at is None:
                last_listening_at = observed_at
            elif not listening and first_absent_at is None:
                first_absent_at = observed_at
            time.sleep(.05)
        old.wait(timeout=1)
        adoption_old_exit = time.monotonic()
    new_start = time.monotonic()
    new = harness.start_app(binary=harness.args.restart_app, extra_env={**common, "AG_HANDOVER_FIXTURE_ROLE": "new"}, wait=False, log_path=new_log)
    # No sleep or old-exit barrier before spawning the successor.
    try:
        old.wait(timeout=630 if supports_handover and grace == 600 else 40)
    except subprocess.TimeoutExpired:
        raise RuntimeError("handover_old_did_not_exit_itself")
    old_exit = time.monotonic()
    if adoption:
        old_exit = adoption_old_exit
    # Read immediately after wait/exit, before settling any later activity. The
    # long task was admitted only on the predecessor and is never client-retried.
    predecessor_exit_usage = usage(harness, prefix).get(long["tag"], {})
    ready_at = None
    if new.poll() is None:
        def successor_ready():
            if new.poll() is not None or "Server started on" not in new_log.read_text(errors="replace"):
                return False
            return bool(harness.run("origin", ["curl", "-fsS", "--max-time", "2", "http://127.0.0.1:8080/health"]))
        wait_until(successor_ready, 15, "handover_successor_not_ready")
        ready_at = time.monotonic()
    long_result, upload_result = read_client(long_client), read_client(upload_client)
    rows = read_client(steady, 70)["requests"]
    after = harness.settle()
    app_usage = usage(harness, prefix)
    oracle = after.get("by_tag", {})
    life = after.get("lifecycle", {}).get(fixture, {})
    checks = {
        "both_clients_in_flight_at_signal": ready_at_signal,
        "successor_spawn_order": new_start >= old_exit if adoption else 0 <= new_start - signal_at < 1,
        "old_exited_without_kill": old.returncode == 0,
        "all_new_attempts_launched": len(rows) == 30,
    }
    observations = []
    for row in [long_result, upload_result] + rows:
        tag = row["tag"]
        row["provider_oracle"] = oracle.get(tag, {})
        row["app_usage"] = app_usage.get(tag, {})
        observed = row["observed"]
        started = observed.get("client_started_monotonic_s")
        observed["started_since_signal_s"] = started-signal_at if started is not None else None
        observed["terminated_since_signal_s"] = started+observed["elapsed_s"]-signal_at if started is not None and "elapsed_s" in observed else None
        observations.append(row)
    long_observed = long_result["observed"]
    if supports_handover:
        checks.update(lifecycle_checks(life))
        checks["successor_alive_after_predecessor_exit"] = new.poll() is None
        checks["new_attempts_once_no_502"] = all(completed_once(row["observed"], row["provider_oracle"], row["app_usage"]) for row in rows)
        initialization = init_duration(new_log.read_text(errors="replace"))
        checks["initialization_measured_under_15s"] = initialization is not None and initialization < 15
        if grace == 600:
            checks["five_minute_stream_intact_once"] = completed_once(long_observed, long_result["provider_oracle"], long_result["app_usage"]) and long_observed.get("elapsed_s", 0) >= 300
            checks["slow_upload_intact_once"] = completed_once(upload_result["observed"], upload_result["provider_oracle"], upload_result["app_usage"])
            checks["old_drained_before_600s"] = 300 <= old_exit - signal_at < 620
            checks["predecessor_long_usage_committed_at_exit"] = (
                predecessor_exit_usage.get("usage_rows") == 1
                and predecessor_exit_usage.get("input_tokens") == 11
                and predecessor_exit_usage.get("output_tokens") == 7
                and predecessor_exit_usage.get("billed_usd", 0) > 0)
        else:
            checks["five_second_negative_control_cut"] = not long_observed.get("terminal") and long_result["provider_oracle"].get("executions") == 1 and old_exit - signal_at < 30
        if adoption:
            checks["adoption_gap_conservative_upper_bound_le_10s"] = ready_at is not None and ready_at-last_listening_at <= 10
            checks["adoption_listener_close_bracket_observed"] = first_absent_at is not None
    else:
        initialization = None
        checks["frozen_main_ignores_long_grace_and_cuts"] = not long_observed.get("terminal") and old_exit - signal_at < 30
        if not adoption:
            checks["frozen_main_overlap_or_bind_failure_observed"] = life.get("max_active", 0) > 1 or new.poll() is not None
    if new.poll() is None:
        new.terminate()
        new.wait(timeout=30)
    delta = {name: after[name] - before[name] for name in ("executions", "usage_events", "usage_rows")}
    delta["billed_usd"] = round(before["balance"] - after["balance"], 10)
    checks["balance_reconciles_to_per_task_usage"] = abs(delta["billed_usd"] - sum(row.get("billed_usd", 0) for row in app_usage.values())) < 1e-7
    result = {"case": "HR3-" + fixture + "-handover", "hop": "edge",
              "expected_current": "graceful overlap" if supports_handover else "known five-second cut and startup race",
              "known_defect": None if supports_handover and grace == 600 else "default five-second drain cuts long requests; frozen main also starts jobs before bind",
              "observed": {"status": long_observed.get("status", 0), "elapsed_s": old_exit-signal_at,
                           "signal_monotonic_s": signal_at, "signal_unix_s": signal_unix,
                           "relay_request_idle_timeout_s": relay_idle_timeout(harness.args.profile),
                           "health_and_error_events": [event for hop in error_offsets for event in handover_events(harness.work / (hop+"-errors.jsonl"), error_offsets[hop], hop, signal_unix)],
                           "configured_grace_s": grace, "planned_stream_hold_s": 305, "old_exit_since_signal_s": old_exit-signal_at,
                           "predecessor_long_usage_at_exit": predecessor_exit_usage,
                           "new_spawn_since_signal_s": new_start-signal_at, "initialization_s": initialization,
                           "adoption_gap_upper_bound_s": ready_at-last_listening_at if adoption and ready_at else None,
                           "adoption_listener_last_present_since_signal_s": last_listening_at-signal_at if adoption else None,
                           "adoption_listener_first_absent_since_signal_s": first_absent_at-signal_at if first_absent_at else None,
                           "scheduler_oracle": life, "new_502_count": sum(row["observed"].get("status") == 502 for row in rows),
                           "wrapper_contract": {"commit": "b8f452a1240ec1bf492ab60c29ae7e0cce4390c8", "blob": "e9c91cf19f34b4bbbcf1ecc72878e3a68705a552", "sha256": WRAPPER_SHA256,
                                                "scope": "verified source contract; HR3 models TERM/spawn ordering, not Bash or launchd execution; separate host fixture covers wrapper"},
                           "requests": observations, "scope": "same-port warm handover; real app and one instrumented joinable early job; unjoined service risks remain in inventory"},
              "oracle_delta": delta, "checks": checks, "verdict": "pass" if all(checks.values()) else "fail"}
    return result


def run(harness):
    if not harness.args.wrapper_contract or hashlib.sha256(Path(harness.args.wrapper_contract).read_bytes()).hexdigest() != WRAPPER_SHA256:
        raise RuntimeError("handover_wrapper_contract_mismatch")
    supports = (Path(harness.args.source) / "backend/cmd/server/shutdown.go").exists()
    # Restore a health-ready app between independent cases, never retry a model call.
    for grace, adoption in ((600, False), (5, False), (5, True)):
        yield run_case(harness, grace, supports, adoption=adoption)
        harness.start_app(binary=harness.args.restart_app)
