"""HR1: stock Caddyfile/SIGUSR1 reload, inside the existing CI namespaces only."""
import hashlib
import http.client
import json
import os
import signal
import subprocess
import sys
import threading
import time
from pathlib import Path

SOURCE_MESSAGE = "reloading config from last-known source"
SUCCESS_MESSAGE = "successfully reloaded config from file"


def log_options(path):
    return f"""output file {json.dumps(str(path))} {{
            roll_disabled
        }}
        format filter {{
            wrap json
            fields {{
                request delete
                resp_headers delete
            }}
        }}"""


def caddyfile(directory, version):
    directory = Path(directory)
    site_log = "\n    log {\n        " + log_options(directory / "frontend-access.jsonl") + "\n    }" if version == 2 else ""
    return f"""{{
    admin off
    auto_https off
    servers :9101 {{
        max_header_size {16384 if version == 1 else 32768}
        timeouts {{
            read_body_idle 60s
            write_idle 60s
        }}
    }}
    log {{
        level INFO
        {log_options(directory / 'frontend-events.jsonl')}
    }}
}}
http://:9101 {{
    header X-Fixture-Config fixture-v{version}
    reverse_proxy 203.0.113.2:8080{site_log}
}}
"""


def prepare(harness):
    directory = harness.work / "reload"
    directory.mkdir()
    path = directory / "Caddyfile"
    for version in (1, 2):
        text = caddyfile(directory, version)
        path.write_text(text)
        path.chmod(0o600)
        harness.run("frontend", [harness.args.caddy, "validate", "--config", path, "--adapter", "caddyfile"])
        harness.config_hashes[f"frontend-reload-v{version}"] = {
            "runtime_sha256": hashlib.sha256(text.encode()).hexdigest(),
            "semantic_sha256": hashlib.sha256(text.replace(str(harness.work), "$FIXTURE_DIR").encode()).hexdigest()}
    path.write_text(caddyfile(directory, 1))
    return directory


def probe(padding=0, marker="fixture-v1"):
    connection = http.client.HTTPConnection("127.0.0.1", 9101, timeout=2)
    try:
        connection.request("GET", "/health", headers={"X-Fixture-Pad": "a" * padding, "Connection": "close"})
        response = connection.getresponse()
        result = {"status": response.status, "expected_marker": response.getheader("X-Fixture-Config") == marker}
        response.read()
        return result
    except (OSError, http.client.HTTPException) as exc:
        return {"status": 0, "expected_marker": False, "transport_error": type(exc).__name__}
    finally:
        connection.close()


def normalized_log_events(lines, signal_unix):
    result = []
    for line in lines:
        try:
            event = json.loads(line)
        except ValueError:
            continue
        message = event.get("msg", "")
        timestamp = event.get("ts")
        if isinstance(timestamp, (int, float)) and timestamp < signal_unix:
            continue  # Provisioning/validation events cannot satisfy a reload.
        if message == SOURCE_MESSAGE:
            kind = "reload-from-source"
        elif message == SUCCESS_MESSAGE:
            kind = "reload-success"
        elif message.startswith("servers shutting down"):
            kind = "old-server-grace-start"
        elif message.startswith(("failed to reload", "no reload helper", "last config unknown", "reload from source unavailable")):
            kind = "reload-error"
        elif message == "server shutdown":
            kind = "shutdown-error"
        else:
            continue
        result.append({"event": kind, "elapsed_from_signal_s": round(timestamp - signal_unix, 6) if isinstance(timestamp, (int, float)) else None,
                       "message": message if message in (SOURCE_MESSAGE, SUCCESS_MESSAGE) else kind})
    return result


def app_groups(harness):
    return json.loads(harness.sql("""SELECT coalesce(json_object_agg(platform,row_to_json(fixture)),'{}'::json)
FROM (SELECT g.platform,count(*) AS usage_rows,coalesce(sum(u.input_tokens),0) AS input_tokens,
coalesce(sum(u.output_tokens),0) AS output_tokens FROM usage_logs u JOIN api_keys k ON k.id=u.api_key_id
JOIN groups g ON g.id=k.group_id WHERE g.id IN (101,102) GROUP BY g.platform) fixture;""", True))


def run(harness):
    directory = harness.reload_directory
    path = directory / "Caddyfile"
    path.write_text(caddyfile(directory, 1))
    captured = []
    process = harness.spawn("frontend", [harness.args.caddy, "run", "--config", "Caddyfile", "--adapter", "caddyfile"],
                            cwd=directory, stderr=subprocess.PIPE)
    harness.reload_process = process

    def collect_stderr():
        try:
            for line in process.stderr:
                # Only known reload/grace metadata is ever retained from the pipe.
                if normalized_log_events([line], 0):
                    captured.append(line)
        finally:
            process.stderr.close()

    threading.Thread(target=collect_stderr, daemon=True).start()

    def check_config(padding=0, marker="fixture-v1"):
        return json.loads(harness.run("frontend", [sys.executable, Path(__file__).with_name("harness.py"), "worker", "reload_probe"],
                                     data=json.dumps({"padding": padding, "marker": marker}).encode(), timeout=5))

    ready = False
    for _ in range(40):
        initial = check_config()
        if initial["status"] == 200 and initial["expected_marker"]:
            ready = True
            break
        if process.poll() is not None:
            break
        time.sleep(0.1)
    if not ready:
        return {"case": "HR1-frontend-graceful-reload", "hop": "frontend", "verdict": "fail",
                "failure_stage": "reload_fixture_startup", "checks": {"fixture_ready": False}}
    before_large = check_config(24576)
    harness.run("origin", [sys.executable, Path(__file__).with_name("harness.py"), "worker", "control"], data=b'{"event_delay_ms":700}')
    before = harness.settle()
    groups_before = app_groups(harness)
    clients = []
    progress_paths = []
    for kind, protocol, stream in (("sse", "messages", True), ("upload", "chat", False)):
        progress_path = harness.work / ("reload-" + kind + "-progress.json")
        spec = {"host": "198.51.100.2", "port": 9101, "tls": False, "server_name": "frontend.test",
                "key": harness.keys["anthropic" if stream else "openai"], "protocol": protocol, "stream": stream,
                "size": 4096 if stream else 808100, "pause_at": 16384, "pause_s": 0 if stream else 8,
                "progress_file": str(progress_path)}
        spec_path = harness.private_json("reload-" + kind + "-spec.json", spec)
        client = harness.spawn("edge", [sys.executable, Path(__file__).with_name("client.py"), spec_path], stdout=subprocess.PIPE)
        clients.append(client)
        progress_paths.append(progress_path)
    in_flight = False
    for _ in range(100):
        if all(p.exists() for p in progress_paths) and all(p.poll() is None for p in clients):
            stages = [json.loads(p.read_text())["stage"] for p in progress_paths]
            in_flight = stages == ["sse-bytes-received", "upload-paused"]
            if in_flight:
                break
        if any(p.poll() is not None for p in clients):
            break
        time.sleep(0.05)
    pid_before = process.pid
    path.write_text(caddyfile(directory, 2))
    signal_mono, signal_unix = time.monotonic(), time.time()
    signal_sent = False
    if in_flight and process.poll() is None:
        os.kill(process.pid, signal.SIGUSR1)
        signal_sent = True
    active = False
    active_since_signal = None
    for _ in range(60):
        receipt = check_config(24576, "fixture-v2")
        if receipt["status"] == 200 and receipt["expected_marker"]:
            active = True
            active_since_signal = round(time.monotonic() - signal_mono, 6)
            break
        if process.poll() is not None:
            break
        time.sleep(0.1)
    client_results = []
    for client in clients:
        try:
            output, _ = client.communicate(timeout=30)
            client_results.append(json.loads(output))
        except (subprocess.TimeoutExpired, ValueError):
            client_results.append({"status": 0, "transport_error": "reload-client-incomplete"})
    after = harness.settle(before, 2)
    groups_after = app_groups(harness)
    harness.run("origin", [sys.executable, Path(__file__).with_name("harness.py"), "worker", "control"], data=b'{}')
    source_lines = list(captured)
    log = directory / "frontend-events.jsonl"
    if log.exists():
        source_lines += log.read_bytes().splitlines()
    log_events = normalized_log_events(source_lines, signal_unix)
    checks = {"both_requests_in_flight_at_signal": in_flight, "signal_sent": signal_sent,
              "old_header_limit_observed": before_large["status"] == 431,
              "new_config_active": active, "pid_unchanged": process.poll() is None and process.pid == pid_before,
              "reload_source_line": any(e["event"] == "reload-from-source" for e in log_events),
              "reload_success_line": any(e["event"] == "reload-success" for e in log_events),
              "grace_started": any(e["event"] == "old-server-grace-start" for e in log_events),
              "no_reload_or_shutdown_error": not any(e["event"] in ("reload-error", "shutdown-error") for e in log_events)}
    for label, result in zip(("sse", "upload"), client_results):
        checks[label + "_intact"] = result.get("status") == 200 and result.get("protocol_valid", False) and result.get("terminal", False) and not result.get("transport_error")
    checks["full_upload_sent"] = client_results[1].get("sent_body_bytes") == 808100
    delta = {key: after[key] - before[key] for key in ("executions", "usage_events", "usage_rows", "input_tokens", "output_tokens")}
    delta["billed_usd"] = round(before["balance"] - after["balance"], 10)
    checks["exactly_two_executions_and_usage"] = delta["executions"] == delta["usage_events"] == delta["usage_rows"] == 2
    checks["both_synthetic_debits"] = delta["billed_usd"] > 0
    group_delta = {}
    for platform in ("openai", "anthropic"):
        group_delta[platform] = {key: groups_after.get(platform, {}).get(key, 0) - groups_before.get(platform, {}).get(key, 0)
                                 for key in ("usage_rows", "input_tokens", "output_tokens")}
        checks[platform + "_one_usage"] = group_delta[platform] == {"usage_rows": 1, "input_tokens": 11, "output_tokens": 7}
    protocol_delta = {}
    for protocol in ("messages", "chat", "responses"):
        protocol_delta[protocol] = {key: after.get("by_protocol", {}).get(protocol, {}).get(key, 0) - before.get("by_protocol", {}).get(protocol, {}).get(key, 0)
                                    for key in ("executions", "usage_events", "completed", "cancelled")}
    checks["sse_provider_once"] = protocol_delta["messages"] == {"executions": 1, "usage_events": 1, "completed": 1, "cancelled": 0}
    checks["upload_provider_once"] = all(protocol_delta["chat"][key] + protocol_delta["responses"][key] == value
                                         for key, value in {"executions": 1, "usage_events": 1, "completed": 1, "cancelled": 0}.items())
    sockets = harness.run("frontend", ["ss", "-H", "-tn", "state", "established", "sport", "=", "9101"])
    checks["old_connections_drained"] = not sockets.strip()
    observed = {"status": 200 if all(checks.values()) else 0, "http_version": "1.1", "terminal": all(result.get("terminal", False) for result in client_results),
                "signal_monotonic_s": signal_mono, "signal_unix_s": signal_unix,
                "signal_sent": signal_sent, "signal_anchor": "immediately before os.kill, after candidate file write",
                "client_completion_since_signal_s": {name: round(result["client_started_monotonic_s"] + result["elapsed_s"] - signal_mono, 6)
                                                     if "client_started_monotonic_s" in result and "elapsed_s" in result else None
                                                     for name, result in zip(("sse", "upload"), client_results)},
                "pid_before": pid_before, "pid_after": process.pid if process.poll() is None else None,
                "new_config_active_since_signal_s": active_since_signal,
                "old_connections_drained_observed_since_signal_s": round(time.monotonic() - signal_mono, 6) if checks["old_connections_drained"] else None,
                "configured_grace": "eternal (stock default)", "old_shutdown_complete_timestamp": None,
                "shutdown_timestamp_reason": "stock Caddy logs grace start; socket drain is a separate observable bound",
                "reload_events": log_events, "clients": client_results,
                "app_group_delta": group_delta, "provider_protocol_delta": protocol_delta}
    return {"case": "HR1-frontend-graceful-reload", "hop": "frontend", "expected_current": "graceful",
            "known_defect": None, "observed": observed, "oracle_delta": delta, "checks": checks,
            "verdict": "pass" if all(checks.values()) else "fail"}
