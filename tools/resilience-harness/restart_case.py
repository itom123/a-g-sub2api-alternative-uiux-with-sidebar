"""HR2: actual app lifecycle, per-request oracles, and a counted CI-only GET."""
from concurrent.futures import ThreadPoolExecutor
import hashlib
import http.client
import json
import os
from pathlib import Path
import re
import secrets
import signal
import subprocess
import sys
import time

from client import body_class, raw_request, validate_target

VARIANTS = {"current": 9201, "default-retry-control": 9202, "f1": 9203}
LISTENER_CLOSE_OBSERVATION_SECONDS = 12  # Existing early-stop bound 10 s + 2 s margin.


def observe_listener_close(listening, exited, *, timeout=LISTENER_CLOSE_OBSERVATION_SECONDS,
                           now=time.monotonic, sleep=time.sleep):
    deadline = now() + timeout
    while now() < deadline:
        if exited():
            return None
        present = listening()
        observed = now()
        # An exit during the socket sample is not proof of a pre-exit close.
        if exited():
            return None
        if not present:
            return observed
        sleep(min(.05, max(0, deadline - now())))
    return None


def early_stop_seconds(log):
    unit_pattern = r"(ns|us|\u00b5s|\u03bcs|ms|s|m|h)"
    duration_pattern = r"(?:[0-9]+(?:\.[0-9]+)?(?:ns|us|\u00b5s|\u03bcs|ms|s|m|h))+"
    match = re.search(r"Background early-stop phase completed after (" + duration_pattern + r")(?![A-Za-z0-9.])", log)
    if not match:
        return None
    duration = match[1]
    if not re.fullmatch(r"(?:[0-9]+(?:\.[0-9]+)?" + unit_pattern + r")+", duration):
        return None
    units = {"h": 3600, "m": 60, "s": 1, "ms": .001,
             "us": .000001, "\u00b5s": .000001, "\u03bcs": .000001, "ns": .000000001}
    return sum(float(value) * units[unit] for value, unit in re.findall(r"([0-9.]+)" + unit_pattern, duration))


class RestartStageError(Exception):
    """Only fixed fixture-stage codes may reach the public verdict."""
    def __init__(self, stage):
        if stage not in {"restart_fixture_native_retry_semantics_drift",
                         "restart_frontend_not_listening", "restart_admitted_requests_not_in_flight"}:
            raise ValueError("unknown restart stage")
        super().__init__(stage)


def caddyfile(variant):
    retry = ""
    if variant != "current":
        retry = "\n        lb_try_duration 20s\n        lb_try_interval 250ms"
    if variant == "f1":
        retry += "\n        lb_retry_match {\n            expression false\n        }"
    return f"""{{
    admin off
    auto_https off
    servers {{
        max_header_size 16384
        timeouts {{
            read_body_idle 60s
            write_idle 60s
        }}
    }}
}}
http://:{VARIANTS[variant]} {{
    @fixture path /_fixture/restart-get /v1/chat/completions /v1/messages
    handle @fixture {{
        reverse_proxy 203.0.113.2:8080 {{{retry}
        }}
    }}
    respond 404
}}
"""


def proxy_objects(value):
    if isinstance(value, dict):
        if value.get("handler") == "reverse_proxy":
            yield value
        for child in value.values():
            yield from proxy_objects(child)
    elif isinstance(value, list):
        for child in value:
            yield from proxy_objects(child)


def prepare(harness):
    directory = harness.work / "restart"
    directory.mkdir()
    for variant in VARIANTS:
        text = caddyfile(variant)
        path = directory / (variant + ".Caddyfile")
        path.write_text(text)
        path.chmod(0o600)
        adapted = json.loads(harness.run("frontend", [harness.args.caddy, "adapt", "--config", path, "--adapter", "caddyfile"]))
        harness.run("frontend", [harness.args.caddy, "validate", "--config", path, "--adapter", "caddyfile"])
        proxies = list(proxy_objects(adapted))
        expected = {} if variant == "current" else {"try_duration": 20_000_000_000, "try_interval": 250_000_000}
        if variant == "f1":
            expected["retry_match"] = [{"expression": "false"}]
        if len(proxies) != 1 or proxies[0].get("load_balancing", {}) != expected:
            raise RestartStageError("restart_fixture_native_retry_semantics_drift")
        harness.config_hashes["frontend-restart-" + variant] = {
            "runtime_sha256": hashlib.sha256(text.encode()).hexdigest(),
            "semantic_sha256": hashlib.sha256(text.encode()).hexdigest(),
            "adapted_load_balancing": expected,
            "load_balancing_sha256": hashlib.sha256(json.dumps(expected, sort_keys=True).encode()).hexdigest()}
    return directory


def get_request(spec):
    validate_target(spec)
    started = time.monotonic()
    result = {"status": 0, "transport_error": None, "terminal": False, "response_bytes": 0,
              "response_headers_received": False, "client_started_monotonic_s": started,
              "client_started_unix_s": time.time(), "status_line": None, "body_class": "unobserved"}
    connection = http.client.HTTPConnection(spec["host"], spec["port"], timeout=35)
    try:
        connection.request("GET", "/_fixture/restart-get?tag=" + spec["fixture_tag"] + ("&hold=1" if spec.get("hold") else ""),
                           headers={"Host": "frontend.test", "Connection": "close"})
        response = connection.getresponse()
        result.update(status=response.status, response_headers_received=True,
                      status_line=f"HTTP/1.1 {response.status} {response.reason}")
        payload = response.read(4096)
        result.update(response_bytes=len(payload), body_class=body_class(payload, response.status))
        result["terminal"] = response.status == 200 and json.loads(payload) == {"fixture": "fixture-ok"}
    except (OSError, http.client.HTTPException, ValueError) as exc:
        result["transport_error"] = type(exc).__name__
    finally:
        connection.close()
        result["elapsed_s"] = round(time.monotonic() - started, 6)
    return result


def request(item):
    spec = item["spec"]
    try:
        observed = get_request(spec) if item["kind"] == "get" else raw_request(spec)
    except (OSError, ValueError) as exc:
        observed = {"status": 0, "terminal": False, "transport_error": type(exc).__name__}
    return {"tag": item["tag"], "kind": item["kind"], "observed": observed}


def load(plan):
    """One client attempt per item; no client retries or payload/key output."""
    stop = Path(plan["stop"])
    started = time.monotonic()
    futures = []
    with ThreadPoolExecutor(max_workers=40) as pool:
        for index, item in enumerate(plan["items"]):
            if stop.exists():
                break
            futures.append(pool.submit(request, item))
            time.sleep(max(0, started + (index + 1) * 0.4 - time.monotonic()))
    return {"requests": [future.result() for future in futures], "interval_s": 0.4,
            "launch_cap": len(plan["items"]), "stop_observed": stop.exists()}


def usage(harness, prefix):
    # Names are synthetic tags; keys, payloads, headers and raw app logs stay private.
    return json.loads(harness.sql(f"""SELECT coalesce(json_object_agg(name,row_to_json(fixture)),'{{}}'::json)
FROM (SELECT k.name,count(u.id) AS usage_rows,coalesce(sum(u.input_tokens),0) AS input_tokens,
coalesce(sum(u.output_tokens),0) AS output_tokens,coalesce(sum(u.actual_cost),0) AS billed_usd
FROM api_keys k LEFT JOIN usage_logs u ON u.api_key_id=k.id
WHERE k.name LIKE '{prefix}%' GROUP BY k.name) fixture;""", True))


def get_ledger(path):
    result = {}
    if path.exists():
        for line in path.read_text().splitlines():
            event = json.loads(line)
            result.setdefault(event["tag"], []).append(event["started_unix_ns"] / 1e9)
    return result


def short_checks(rows, by_tag, app_usage, ledger, variant):
    checks = {}
    failure_kinds = set()
    for row in rows:
        tag, kind, observed = row["tag"], row["kind"], row["observed"]
        executed = len(ledger.get(tag, [])) if kind == "get" else by_tag.get(tag, {}).get("executions", 0)
        success = observed.get("status") == 200 and observed.get("terminal") and not observed.get("transport_error")
        if kind != "get":
            success = success and observed.get("protocol_valid", False)
        counters = by_tag.get(tag, {})
        billed = app_usage.get(tag, {})
        if success:
            coherent = executed == 1
            if kind != "get":
                coherent = coherent and counters.get("usage_events") == counters.get("completed") == 1 and counters.get("cancelled", 0) == 0
                coherent = coherent and billed.get("usage_rows") == 1 and billed.get("input_tokens") == 11 and billed.get("output_tokens") == 7 and billed.get("billed_usd", 0) > 0
        else:
            failure_kinds.add(kind)
            coherent = variant == "current" and observed.get("status") == 502 and executed == 0
            if kind != "get":
                coherent = coherent and counters.get("usage_events", 0) == billed.get("usage_rows", 0) == 0 and billed.get("billed_usd", 0) == 0
        checks[tag] = bool(coherent)
        row["execution_count"] = executed
        row["provider_oracle"] = counters if kind != "get" else None
        row["app_usage"] = billed if kind != "get" else None
    checks["all_three_request_kinds_exercised"] = {row["kind"] for row in rows} == {"json", "sse", "get"}
    checks["current_502_gap_exercised" if variant == "current" else "no_502_or_other_failure"] = (
        failure_kinds == {"json", "sse", "get"} if variant == "current" else not failure_kinds)
    return checks


def make_item(harness, variant, index, kind, port):
    tag = "hr2-" + variant + "-" + str(index)
    spec = {"host": "203.0.113.1", "port": port, "tls": False, "server_name": "frontend.test",
            "fixture_tag": tag, "size": 4096, "socket_timeout_s": 35, "protocol": "chat", "stream": kind == "sse"}
    if kind != "get":
        key = "sk-" + secrets.token_hex(24)
        group = 102 if kind == "long" else 101
        # Quota fixtures add users with deliberately exhausted balances. Billing
        # updates can also change heap order, so LIMIT 1 cannot identify our user.
        # The original baseline key is already bound to the funded fixture owner.
        baseline_key = harness.keys["openai"]
        harness.sql(f"INSERT INTO api_keys(user_id,key,name,group_id,status) SELECT user_id,'{key}','{tag}',{group},'active' FROM api_keys WHERE key='{baseline_key}';", True)
        spec["key"] = key
    return {"tag": tag, "kind": kind, "spec": spec}


def run_variant(harness, variant):
    directory = harness.restart_directory
    port = VARIANTS[variant]
    frontend = harness.spawn("frontend", [harness.args.caddy, "run", "--config", directory / (variant + ".Caddyfile"), "--adapter", "caddyfile"])
    # Startup checked independently of the counted generation requests.
    for _ in range(50):
        sockets = harness.run("frontend", ["ss", "-H", "-ltn", "sport", "=", str(port)])
        if sockets.strip():
            break
        time.sleep(0.1)
    else:
        raise RestartStageError("restart_frontend_not_listening")
    prefix = "hr2-" + variant + "-"
    items = [make_item(harness, variant, n, ("json", "sse", "get")[n % 3], port) for n in range(90)]
    long = make_item(harness, variant, "long", "long", port)
    long["spec"].update(protocol="messages", stream=True, progress_on_data=True,
                        progress_file=str(directory / (variant + "-long-progress.json")))
    admitted_post = make_item(harness, variant, "admitted-post", "json", port)
    admitted_get = make_item(harness, variant, "admitted-get", "get", port)
    admitted_get["spec"]["hold"] = True
    controls = {long["tag"]: {"event_delay_ms": 5000}, admitted_post["tag"]: {"delay_ms": 45000}}
    harness.run("origin", [sys.executable, Path(__file__).with_name("harness.py"), "worker", "control"],
                data=json.dumps({"tag_controls": controls}).encode())
    before = harness.settle()
    ledger_path = harness.work / "restart-get-ledger.jsonl"
    clients = []
    for item in (long, admitted_post, admitted_get):
        plan_path = harness.private_json(item["tag"] + ".json", item)
        clients.append(harness.spawn("origin", [sys.executable, Path(__file__).with_name("harness.py"), "worker", "restart_request", str(plan_path)], stdout=subprocess.PIPE))
    ready = False
    progress_path = Path(long["spec"]["progress_file"])
    for _ in range(200):
        oracle = harness.snapshot().get("by_tag", {})
        ready = (progress_path.exists() and json.loads(progress_path.read_text()).get("stage") == "sse-data-received"
                 and oracle.get(admitted_post["tag"], {}).get("executions") == 1
                 and len(get_ledger(ledger_path).get(admitted_get["tag"], [])) == 1
                 and all(client.poll() is None for client in clients))
        if ready:
            break
        time.sleep(0.05)
    if not ready:
        raise RestartStageError("restart_admitted_requests_not_in_flight")
    stop = directory / (variant + "-load-stop")
    plan_path = harness.private_json(variant + "-load.json", {"items": items, "stop": str(stop)})
    steady = harness.spawn("origin", [sys.executable, Path(__file__).with_name("harness.py"), "worker", "restart_load", str(plan_path)], stdout=subprocess.PIPE)
    # Model the wrapper's 2 s delay after its swap marker. No production wrapper runs.
    swap_marker = time.monotonic()
    time.sleep(2)
    old = harness.app_process
    lifecycle_log = directory / "app-lifecycle.log"
    lifecycle_offset = lifecycle_log.stat().st_size
    signal_mono, signal_unix = time.monotonic(), time.time()
    os.kill(old.pid, signal.SIGTERM)
    listener_closed = observe_listener_close(
        lambda: bool(harness.run("origin", ["ss", "-H", "-ltn", "sport", "=", "8080"]).strip()),
        lambda: old.poll() is not None)
    old.wait(timeout=30)
    exit_mono = time.monotonic()
    early_stop = early_stop_seconds(lifecycle_log.read_bytes()[lifecycle_offset:].decode("utf-8", errors="replace"))
    started_mono = time.monotonic()
    harness.start_app(binary=harness.args.restart_app, log_path=lifecycle_log)
    ready_mono = time.monotonic()
    time.sleep(4)
    stop.write_text("stop")
    output, _ = steady.communicate(timeout=40)
    load_result = json.loads(output)
    admitted = []
    for client in clients:
        output, _ = client.communicate(timeout=40)
        admitted.append(json.loads(output))
    after = harness.settle()
    ledger = get_ledger(ledger_path)
    app_usage = usage(harness, prefix)
    by_tag = after.get("by_tag", {})
    rows = load_result["requests"]
    checks = short_checks(rows, by_tag, app_usage, ledger, variant)
    checks.update(load_stopped_by_controller=load_result["stop_observed"],
                  old_exited_normally=old.returncode == 0,
                  new_process_started_after_old_exit=started_mono >= exit_mono,
                  app_pid_changed=harness.app_process.pid != old.pid,
                  wrapper_delay_observed=signal_mono - swap_marker >= 2,
                  listener_close_observed=listener_closed is not None,
                  requests_admitted_before_signal=ready)
    gap_rows = [row for row in rows if (listener_closed or float("inf")) <= row["observed"].get("client_started_monotonic_s", 0) < started_mono]
    checks["all_kinds_arrived_while_listener_closed"] = {row["kind"] for row in gap_rows} == {"json", "sse", "get"}
    long_row, post_row, get_row = admitted
    post_count = by_tag.get(admitted_post["tag"], {}).get("executions", 0)
    get_count = len(ledger.get(admitted_get["tag"], []))
    checks["admitted_post_once_and_error_visible"] = post_count == 1 and not post_row["observed"].get("terminal") and post_row["observed"].get("status") == 502
    if variant == "default-retry-control":
        checks["default_get_retry_positive_control"] = get_count == 2 and get_row["observed"].get("status") == 200 and get_row["observed"].get("terminal")
    else:
        checks["admitted_get_once_and_error_visible"] = get_count == 1 and get_row["observed"].get("status") == 502 and not get_row["observed"].get("terminal")
    long_observed = long_row["observed"]
    checks["long_stream_admitted_once"] = by_tag.get(long["tag"], {}).get("executions") == 1
    checks["long_stream_cut_is_visible"] = long_observed.get("status") == 200 and long_observed.get("response_bytes", 0) > 0 and not long_observed.get("terminal")
    for row in rows + admitted:
        observed = row["observed"]
        start = observed.get("client_started_monotonic_s")
        observed["started_since_sigterm_s"] = round(start - signal_mono, 6) if start is not None else None
        observed["terminated_since_sigterm_s"] = round(start + observed["elapsed_s"] - signal_mono, 6) if start is not None and "elapsed_s" in observed else None
    long_observed["last_response_byte_since_sigterm_s"] = round(long_observed["client_started_monotonic_s"] + long_observed["last_response_byte_s"] - signal_mono, 6) if "last_response_byte_s" in long_observed else None
    for row in admitted:
        row["provider_oracle"] = by_tag.get(row["tag"], {}) if row["kind"] != "get" else None
        row["app_usage"] = app_usage.get(row["tag"], {}) if row["kind"] != "get" else None
        row["execution_count"] = len(ledger.get(row["tag"], [])) if row["kind"] == "get" else by_tag.get(row["tag"], {}).get("executions", 0)
    frontend.terminate()
    frontend.wait(timeout=5)
    harness.run("origin", [sys.executable, Path(__file__).with_name("harness.py"), "worker", "control"], data=b'{}')
    delta = {key: after[key] - before[key] for key in ("executions", "usage_events", "usage_rows", "input_tokens", "output_tokens")}
    delta["billed_usd"] = round(before["balance"] - after["balance"], 10)
    checks["balance_reconciles_to_per_key_usage"] = abs(delta["billed_usd"] - sum(row.get("billed_usd", 0) for row in app_usage.values())) < 1e-7
    return {"case": "HR2-" + variant + "-backend-restart", "hop": "frontend",
            "expected_current": "502 gap and interrupted admitted requests" if variant == "current" else "dial recovery; admitted requests follow explicit matcher policy",
            "known_defect": "long SSE cut by app shutdown; no replay; default control also reexecutes admitted GET" if variant == "default-retry-control" else "long SSE and admitted requests cut by app shutdown; no replay",
            "observed": {"status": 200 if all(checks.values()) else 0, "http_version": "1.1",
                         "signal_unix_s": signal_unix, "signal_monotonic_s": signal_mono,
                         "signal_second_of_minute": round(signal_unix % 60, 6),
                         "early_stop_s": early_stop,
                         "early_stop_unavailable_reason": None if early_stop is not None else "source emitted no parseable measured early-stop log",
                         "listener_close_observation_timeout_s": LISTENER_CLOSE_OBSERVATION_SECONDS,
                         "old_exit_since_sigterm_s": round(exit_mono - signal_mono, 6),
                         "listener_closed_observed_since_sigterm_s": round(listener_closed - signal_mono, 6) if listener_closed is not None else None,
                         "new_start_since_sigterm_s": round(started_mono - signal_mono, 6),
                         "new_health_since_sigterm_s": round(ready_mono - signal_mono, 6),
                         "old_pid": old.pid, "new_pid": harness.app_process.pid,
                         "configured_app_shutdown_s": 5, "planned_long_sse_duration_s": 30,
                         "short_requests": rows, "admitted_requests": admitted,
                         "new_request_502_count": sum(row["observed"].get("status") == 502 for row in rows),
                         "get_execution_source": "fsynced per-request ledger inside actual app process; GET has no model usage row",
                         "load_interval_s": load_result["interval_s"],
                         "scope": "warm same-build restart, real app lifecycle; cold migrations and production supervisor are not modeled"},
            "oracle_delta": delta, "checks": checks, "verdict": "pass" if all(checks.values()) else "fail"}


def run(harness):
    # No ordinary proxy can route to the instrumented app. HR2 exposes only its
    # explicitly allowlisted frontend routes in the isolated, default-route-free netns.
    for process in harness.normal_caddy_processes + [harness.reload_process]:
        if process.poll() is None:
            process.terminate()
            process.wait(timeout=8)
    harness.app_process.terminate()
    harness.app_process.wait(timeout=30)
    harness.start_app(binary=harness.args.restart_app, log_path=harness.restart_directory / "app-lifecycle.log")
    for variant in VARIANTS:
        yield run_variant(harness, variant)
