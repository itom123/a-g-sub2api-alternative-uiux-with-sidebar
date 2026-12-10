"""Hosted-only early-response characterization; no packet or payload artifacts."""
import json
import os
import re
import subprocess
import sys
import threading
import time
from collections import deque
from pathlib import Path

from observations import edge_access_events, error_events


def tcp_header(line):
    match = re.match(r"^(\d+\.\d+) IP (192\.0\.2\.[12])\.(\d+) > (192\.0\.2\.[12])\.(\d+): Flags \[([A-Z.]+)\],(.*)$", line)
    if not match:
        return None
    stamp, source, source_port, target, target_port, flags, rest = match.groups()
    if {source, target} != {"192.0.2.1", "192.0.2.2"} or "9443" not in (source_port, target_port):
        return None
    length = re.search(r"\blength (\d+)\b", rest)
    sequence = re.search(r"\bseq (\d+)(?::(\d+))?", rest)
    ack = re.search(r"\back (\d+)", rest)
    return {"at_unix_s": float(stamp), "sender": "edge" if source == "192.0.2.1" else "client",
            "source_port": int(source_port), "target_port": int(target_port), "flags": flags,
            "tcp_payload_bytes": int(length.group(1)) if length else None,
            "seq_start": int(sequence.group(1)) if sequence else None,
            "seq_end": int(sequence.group(2)) if sequence and sequence.group(2) else None,
            "ack": int(ack.group(1)) if ack else None}


class TCPHeaders:
    def __init__(self):
        self.rows = deque(maxlen=20000)
        self.ready = threading.Event()
        self.lock = threading.Lock()
        self.kernel_drops = None
        self.packets_captured = None

    def stdout(self, stream):
        with stream:
            for line in stream:
                row = tcp_header(line.decode(errors="replace"))
                if row:
                    with self.lock:
                        self.rows.append(row)

    def stderr(self, stream):
        with stream:
            for line in stream:
                text = line.decode(errors="replace")
                if "listening on" in text:
                    self.ready.set()
                match = re.match(r"(\d+) packets dropped by kernel", text)
                if match:
                    self.kernel_drops = int(match.group(1))
                match = re.match(r"(\d+) packets captured", text)
                if match:
                    self.packets_captured = int(match.group(1))

    def for_flow(self, client_port, started):
        with self.lock:
            return [dict(row) for row in self.rows if client_port in (row["source_port"], row["target_port"])
                    and row["at_unix_s"] >= started - 0.05]


def delivery(observed, logged):
    edge = observed.get("correlation_headers", {}).get("ag_edge_id")
    return (observed.get("status") == 502 and not observed.get("transport_error")
            and observed.get("native_error_valid") is True and observed.get("edge_response_header_count") == 1
            and bool(edge) and logged == [{"edge_id": edge, "status": 502}])


def characterize(harness):
    # This function is invoked only after Harness.main's hosted-root guard and
    # namespace setup. It never runs as part of the local unit suite.
    if sys.platform != "linux" or os.geteuid() != 0 or os.environ.get("GITHUB_ACTIONS") != "true" or os.environ.get("RUNNER_ENVIRONMENT") != "github-hosted":
        raise ValueError("early_response_characterization_requires_ephemeral_hosted_runner")
    capture = TCPHeaders()
    listener = harness.run("edge", ["ss", "-H", "-lntp", "sport", "=", ":9443"]).decode()
    listener_pids = sorted({int(value) for value in re.findall(r"pid=(\d+)", listener)})
    edge_pid = harness.normal_caddy_processes[0].pid
    process = harness.spawn("client", ["tcpdump", "-i", harness.public[0], "-nn", "-tt", "-S", "-l", "-s", "96",
                                         "tcp", "port", "9443"], stdout=subprocess.PIPE, stderr=subprocess.PIPE)
    readers = [threading.Thread(target=capture.stdout, args=(process.stdout,), daemon=True),
               threading.Thread(target=capture.stderr, args=(process.stderr,), daemon=True)]
    for reader in readers:
        reader.start()
    before = harness.settle()
    attempts = []
    try:
        if not capture.ready.wait(timeout=5):
            raise ValueError("namespace_tcp_header_capture_unavailable")
        for keep_alive in (False, True):
            for size in (0, 4096, 65536, 524288):
                for repeat in range(5):
                    log_path = harness.work / "edge-correlation.jsonl"
                    offset = log_path.stat().st_size if log_path.exists() else 0
                    error_path = harness.work / "edge-errors.jsonl"
                    error_offset = error_path.stat().st_size if error_path.exists() else 0
                    spec = {"host": "192.0.2.1", "port": 9443, "tls": True, "server_name": "edge.test",
                            "ca": harness.ca, "key": harness.keys["anthropic"], "protocol": "messages",
                            "size": size, "empty_body": size == 0, "keep_alive": keep_alive,
                            "path": "/_fixture/edge-error", "correlation_probe": True, "socket_timeout_s": 5,
                            "edge_id_values": ["110e8400-e29b-11d4-a716-446655440000"] * 2}
                    plan = harness.private_json("edge-error-diagnostic.json", spec)
                    started = time.time()
                    try:
                        observed = json.loads(harness.run("client", [sys.executable, Path(__file__).with_name("client.py"), plan], timeout=8))
                    except Exception as exc:
                        # Preserve a failed diagnostic process as an outcome;
                        # never expose arguments/output or quietly drop a trial.
                        observed = {"status": 0, "transport_error": type(exc).__name__,
                                    "transport_error_phase": "diagnostic-client-process",
                                    "client_started_unix_s": started}
                    time.sleep(0.05)
                    logged = edge_access_events(log_path, offset)
                    packets = capture.for_flow(observed.get("client_local_port"), observed["client_started_unix_s"])
                    resets = sorted((row for row in packets if "R" in row["flags"]), key=lambda row: row["at_unix_s"])
                    fields = ("status", "transport_error", "transport_error_phase", "response_headers_received", "body_class",
                              "response_bytes", "response_sha256", "native_error_valid", "edge_response_header_count",
                              "correlation_headers", "logical_bytes", "encoded_bytes", "sent_body_bytes", "elapsed_s")
                    attempts.append({"body_bytes": size, "connection": "keep-alive" if keep_alive else "close", "repeat": repeat + 1,
                                     "client": {key: observed[key] for key in fields if key in observed}, "edge_access": logged,
                                     "edge_errors": error_events(error_path, error_offset, "edge", observed),
                                     "client_received_502_with_matching_id": delivery(observed, logged),
                                     "first_rst_sender": resets[0]["sender"] if resets else None,
                                     "tcp_headers": [{**row, "from_client_start_s": round(row["at_unix_s"] - observed["client_started_unix_s"], 6)} for row in packets]})
    finally:
        process.terminate()
        process.wait(timeout=3)
        for reader in readers:
            reader.join(timeout=2)
    after = harness.settle()
    build = harness.run("edge", [harness.args.caddy, "build-info"]).decode()
    version = re.search(r"(?m)^go\s+(go\S+)", build)
    oracle = {key: after[key] - before[key] for key in ("executions", "usage_events", "usage_rows")}
    oracle["billed_usd"] = round(before["balance"] - after["balance"], 10)
    return {"scope": "40 independent synthetic POST attempts, all outcomes retained, never best-of retries",
            "lane": harness.args.lane, "region": harness.args.region, "app_source_sha": harness.args.source_sha,
            "caddy_go_version": version.group(1) if version else None,
            "edge_listener_pids": listener_pids, "expected_caddy_pid": edge_pid,
            "edge_config_hashes": harness.config_hashes["edge"],
            "capture": {"ready": capture.ready.is_set(), "kernel_drops": capture.kernel_drops,
                        "packets_captured": capture.packets_captured, "snaplen": 96,
                        "format": "decoded TCP header fields only; no -A/-X/-w and no packet artifact"},
            "attempts": attempts, "oracle_delta": oracle,
            "checks": {"all_40_attempts_observed": len(attempts) == 40,
                       "edge_listener_owned_by_caddy": edge_pid in listener_pids,
                       "tcp_evidence_complete": capture.kernel_drops == 0 and all(attempt["tcp_headers"] for attempt in attempts),
                       "no_diagnostic_execution_usage_or_charge": all(abs(value) < 1e-9 for value in oracle.values()),
                       "unread_body_error_delivery_complete": all(attempt["client_received_502_with_matching_id"] for attempt in attempts)}}
