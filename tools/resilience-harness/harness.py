#!/usr/bin/env python3
"""Destructive tests ONLY on an ephemeral GitHub-hosted Linux runner.

All network changes are scoped to namespaces created by this process. App and
provider have no default route. Only allowlisted JSON verdicts leave the runner.
"""
import argparse
import hashlib
import json
import os
import secrets
import shutil
import subprocess
import sys
import tempfile
import time
import threading
import urllib.error
import urllib.request
import uuid
from pathlib import Path

from fixtures import MODELS, provider
from topology import CADDY_SHA256, CADDY_VERSION, configs, relay, relay_cancel_file, relay_pause_records
from observations import error_events, edge_access_events, OriginCompletions
from acceptance import P3_CASE, classify, case_acceptable, summarize_delivery

HERE = Path(__file__).resolve().parent


class StageError(Exception):
    pass


def command(args, *, data=None, env=None, timeout=30):
    run = subprocess.run([str(a) for a in args], input=data, capture_output=True, env=env, timeout=timeout)
    if run.returncode:
        # Never include shell arguments, raw output or a traceback in CI artifacts.
        raise StageError("command_failed:" + Path(str(args[0])).name)
    return run.stdout


def rpc(path, data=None):
    request = urllib.request.Request("http://127.0.0.1:9090" + path,
                                     data=json.dumps(data).encode() if data is not None else None,
                                     headers={"Content-Type": "application/json"})
    with urllib.request.urlopen(request, timeout=8) as response:
        return json.load(response)


def verdict(expected, observed, delta, *, http2=False, ciphertext=False):
    checks = {"at_most_one_execution": delta["executions"] <= 1,
              "at_most_one_usage_row": delta["usage_rows"] <= 1,
              "at_most_one_provider_usage": delta["usage_events"] <= 1}
    success = observed["status"] == 200 and observed.get("terminal") and observed.get("fixture_text")
    rejected = observed["status"] >= 400 or bool(observed.get("transport_error")) or observed.get("client_closed", False)
    if expected == "success":
        checks.update(success=bool(success), executed=delta["executions"] == 1,
                      native_response=observed.get("protocol_valid", False),
                      provider_usage=delta["usage_events"] == 1, app_usage=delta["usage_rows"] == 1,
                      billed=delta["billed_usd"] > 0, tokens=delta["input_tokens"] == 11 and delta["output_tokens"] == 7)
    elif expected == "reject":
        checks.update(rejected=bool(rejected), not_executed=delta["executions"] == 0,
                      no_provider_usage=delta["usage_events"] == 0, no_app_usage=delta["usage_rows"] == 0,
                      not_billed=abs(delta["billed_usd"]) < 1e-9)
    elif expected == "idle_boundary":
        # Exactly 60 s races a 60 s deadline. Both outcomes must remain coherent.
        branch = verdict("success" if success else "reject", observed, delta, http2=http2)
        checks.update(branch)
    else:
        raise ValueError("unreviewed expectation")
    if http2 and success:
        checks["negotiated_h2"] = observed.get("http_version") == "2"
    if ciphertext:
        samples = observed.get("tcp_ack_samples", [])
        counts = [x["bytes_acked"] for x in samples if x["bytes_acked"] is not None]
        checks.update(partial_tls_record=observed.get("cipher_record_complete") is False,
                      encrypted_tcp_progress=len(set(counts)) >= 3,
                      record_incomplete=observed.get("cipher_bytes_sent", 0) < observed.get("cipher_record_bytes", 0),
                      bounded_observed_failure=50 <= observed.get("elapsed_s", 0) <= 80)
    return checks


def correlation_checks(observed, expected_edge, implemented, success=False, edge_generated=False):
    headers = observed.get("correlation_headers", {})
    header_edge = headers.get("ag_edge_id") or ""
    checks = {"native_success_preserved" if success else "native_error_grammar_preserved": observed.get("protocol_valid", False) if success else observed.get("native_error_valid", False),
              "single_edge_response_header": observed.get("edge_response_header_count") == (1 if expected_edge == "minted" or implemented and expected_edge else 0)}
    if edge_generated:
        checks["edge_generated_error_status"] = observed.get("status") == 502
        checks["no_invented_origin_ids"] = not headers.get("request_id") and not headers.get("client_request_id")
    else:
        checks["origin_request_header_present"] = bool(headers.get("request_id"))
    if expected_edge == "minted":
        try:
            checks["public_edge_overwrites_forged_id"] = str(uuid.UUID(header_edge)) == header_edge and header_edge != "110e8400-e29b-11d4-a716-446655440000"
        except ValueError:
            checks["public_edge_overwrites_forged_id"] = False
        expected_edge = header_edge
    else:
        checks["immediate_peer_trust_enforced"] = header_edge == (expected_edge if implemented else "")
    return checks


def alternate_strip_checks(control, trusted_control, implemented, trusted_id):
    return {"alternate_frontend_tripwire_control": control.get("status") == 418
                and control.get("response_headers_received") is True and not control.get("transport_error")
                and control.get("response_sha256") == hashlib.sha256(b"synthetic strip tripwire").hexdigest(),
            "same_lane_origin_trust_positive_control": not implemented or (
                trusted_control.get("verdict") == "pass" and
                trusted_control.get("observed", {}).get("correlation_headers", {}).get("ag_edge_id") == trusted_id
                and trusted_control.get("checks", {}).get("origin_request_metadata_join") is True)}


def persistence_checks(state, headers, expected_edge):
    rows = state.get("rows", [])
    return {"native_error_row_persisted": state.get("error_rows", 0) >= 1,
            "edge_metadata_persistence": bool(rows) and all(
                row.get("edge_id") == expected_edge and row.get("request_id") == headers.get("request_id")
                and row.get("client_request_id") == headers.get("client_request_id") and row.get("has_error_row")
                for row in rows) if expected_edge else not rows}


def origin_identity_checks(headers, rows, expected_edge):
    return {"origin_request_metadata_join": len(rows) == 1 and all(
        row.get("request_id") == headers.get("request_id")
        and row.get("client_request_id") == headers.get("client_request_id")
        and row.get("edge_id") == expected_edge for row in rows)}


class Harness:
    def __init__(self, args):
        self.args = args
        self.work = Path(tempfile.mkdtemp(prefix="ag-resilience-"))
        self.work.chmod(0o700)
        self.prefix = "ag-rh-" + str(os.getpid())
        self.namespaces = []
        self.processes = []
        self.host_links = []
        self.results = []
        self.config_hashes = {}
        self.database = "rh_" + secrets.token_hex(8)
        self.db_password = secrets.token_hex(24)
        self.admin_email = "fixture-" + secrets.token_hex(8) + "@example.test"
        self.admin_password = secrets.token_hex(24)
        self.jwt_secret = secrets.token_hex(32)
        self.keys = {p: "sk-" + secrets.token_hex(24) for p in ("openai", "anthropic")}
        self.relay_control = self.private_json("relay-control.json", {})
        self.normal_caddy_processes = []
        self.origin_completions = OriginCompletions()
        self.origin_log_readers = []
        self.edge_error_characterization = None

    def private_json(self, name, value):
        path = self.work / name
        path.write_text(json.dumps(value))
        path.chmod(0o600)
        return path

    def ns(self, name):
        return self.prefix + "-" + name

    def run(self, name, args, **kwargs):
        return command(["ip", "netns", "exec", self.ns(name), *args], **kwargs)

    def spawn(self, name, args, *, env=None, cwd=None, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL):
        process = subprocess.Popen(["ip", "netns", "exec", self.ns(name), *map(str, args)],
                                   env=env, cwd=cwd, stdout=stdout, stderr=stderr,
                                   start_new_session=True)
        self.processes.append(process)
        return process

    def link(self, left, right, left_ip, right_ip, label):
        a, b = "rh" + str(os.getpid()) + label + "a", "rh" + str(os.getpid()) + label + "b"
        command(["ip", "link", "add", a, "type", "veth", "peer", "name", b])
        self.host_links.extend((a, b))
        for name, dev, address in ((left, a, left_ip), (right, b, right_ip)):
            if name:
                command(["ip", "link", "set", dev, "netns", self.ns(name)])
                self.run(name, ["ip", "addr", "add", address, "dev", dev])
                self.run(name, ["ip", "link", "set", dev, "up"])
            else:
                command(["ip", "addr", "add", address, "dev", dev])
                command(["ip", "link", "set", dev, "up"])
        return a, b

    def setup_network(self):
        for name in ("client", "edge", "frontend", "origin"):
            command(["ip", "netns", "add", self.ns(name)])
            self.namespaces.append(name)
            self.run(name, ["ip", "link", "set", "lo", "up"])
        self.public = self.link("client", "edge", "192.0.2.2/30", "192.0.2.1/30", "p")
        self.longhaul = self.link("edge", "frontend", "198.51.100.1/30", "198.51.100.2/30", "l")
        self.link("frontend", "origin", "203.0.113.1/30", "203.0.113.2/30", "o")
        self.link("origin", None, "192.0.2.5/30", "192.0.2.6/30", "d")
        # No namespace has a default route, forwarding or external DNS access.
        for name, dev in (("client", self.public[0]), ("edge", self.public[1]),
                          ("edge", self.longhaul[0]), ("frontend", self.longhaul[1])):
            self.run(name, ["tc", "qdisc", "add", "dev", dev, "root", "netem", "delay", "5ms", "1ms"])

    def sql(self, text, database=None):
        env = {"PATH": os.environ["PATH"], "PGPASSWORD": self.db_password} if database else {"PATH": os.environ["PATH"]}
        args = ["psql", "-X", "-qAt", "-v", "ON_ERROR_STOP=1", "-h", "127.0.0.1", "-p", str(self.args.postgres_port),
                "-U", self.database if database else "postgres", "-d", self.database if database else "postgres"]
        return command(args, data=text.encode(), env=env).decode().strip()

    def start_app(self, binary=None):
        env = {"PATH": os.environ["PATH"], "HOME": str(self.work), "TZ": "UTC", "DATA_DIR": str(self.work / "app"),
               "AUTO_SETUP": "true", "ADMIN_EMAIL": self.admin_email, "ADMIN_PASSWORD": self.admin_password,
               "JWT_SECRET": self.jwt_secret, "DATABASE_HOST": "192.0.2.6", "DATABASE_PORT": str(self.args.postgres_port),
               "DATABASE_USER": self.database, "DATABASE_PASSWORD": self.db_password, "DATABASE_DBNAME": self.database,
               "DATABASE_SSLMODE": "disable", "REDIS_HOST": "192.0.2.6", "REDIS_PORT": str(self.args.redis_port),
               "SERVER_HOST": "0.0.0.0", "SERVER_PORT": "8080", "SERVER_MODE": "release",
               "PRICING_REMOTE_URL": "http://127.0.0.1:9090/pricing", "PRICING_HASH_URL": "http://127.0.0.1:9090/hash"}
        (self.work / "app").mkdir(exist_ok=True)
        if binary is not None:
            env["AG_RESTART_FIXTURE_LEDGER"] = str(self.work / "restart-get-ledger.jsonl")
        process = self.spawn("origin", [binary or self.args.app], env=env, cwd=Path(self.args.source) / "backend",
                             stdout=subprocess.PIPE)
        reader = threading.Thread(target=self.origin_completions.drain, args=(process.stdout,), daemon=True)
        reader.start()
        self.origin_log_readers.append(reader)
        self.app_process = process
        for _ in range(120):
            if process.poll() is not None:
                raise StageError("app_exited_before_health")
            try:
                result = self.run("origin", ["curl", "-fsS", "--max-time", "2", "http://127.0.0.1:8080/health"], timeout=4)
                if json.loads(result).get("status") == "ok":
                    return process
                # Some versions expose a different JSON shape; HTTP 200 is startup only.
                if result:
                    return process
            except (StageError, ValueError, subprocess.TimeoutExpired):
                pass
            time.sleep(1)
        raise StageError("app_health_timeout")

    def seed(self):
        self.sql(f"CREATE USER {self.database} PASSWORD '{self.db_password}';\nCREATE DATABASE {self.database} OWNER {self.database};")
        bootstrap = self.start_app()
        bootstrap.terminate()
        bootstrap.wait(timeout=15)
        self.sql("UPDATE users SET balance=1000, concurrency=20;", True)
        # SQL seeding precedes the real runtime's scheduler/cache startup; admin
        # create APIs would launch capability probes and contaminate the oracle.
        for index, platform in enumerate(("openai", "anthropic"), 101):
            credentials = json.dumps({"api_key": secrets.token_hex(24), "base_url": "http://127.0.0.1:9090",
                                      "model_mapping": {MODELS[platform]: MODELS[platform]}})
            extra = json.dumps({"openai_passthrough": True, "anthropic_passthrough": True,
                                "openai_responses_supported": True, "upstream_billing_probe_enabled": False,
                                "upstream_billing_group_sync_enabled": False})
            sql = f"""
INSERT INTO groups(id,name,platform,rate_multiplier,status,subscription_type)
VALUES ({index},'fixture-{platform}', '{platform}',1,'active','standard');
INSERT INTO accounts(id,name,platform,type,credentials,extra,concurrency,status,schedulable)
VALUES ({index},'fixture-{platform}','{platform}','apikey','{credentials}'::jsonb,'{extra}'::jsonb,20,'active',true);
INSERT INTO account_groups(account_id,group_id) VALUES ({index},{index});
INSERT INTO api_keys(user_id,key,name,group_id,status)
SELECT id,'{self.keys[platform]}','fixture-{platform}',{index},'active' FROM users LIMIT 1;
"""
            self.sql(sql, True)
        pricing = self.work / "pricing"
        pricing.mkdir()
        price_file = pricing / "model_pricing.json"
        price_file.write_text(json.dumps({model: {"input_cost_per_token": 0.00001, "output_cost_per_token": 0.00002,
                                                 "max_input_tokens": 2000000, "max_output_tokens": 4096} for model in MODELS.values()}))
        config = {"database": {"host": "192.0.2.6", "port": self.args.postgres_port, "user": self.database,
                               "password": self.db_password, "dbname": self.database, "sslmode": "disable"},
                  "redis": {"host": "192.0.2.6", "port": self.args.redis_port},
                  "jwt": {"secret": self.jwt_secret}, "server": {"host": "0.0.0.0", "port": 8080, "mode": "release",
                    "max_header_bytes": 65536, "h2c": {"enabled": True}, "trusted_proxies": ["203.0.113.1/32"]},
                  "pricing": {"remote_url": "http://127.0.0.1:9090/pricing", "hash_url": "http://127.0.0.1:9090/hash",
                              "data_dir": str(pricing), "fallback_file": str(price_file)}, "ops": {"enabled": True},
                  "log": {"level": "info", "format": "json", "output": {"to_stdout": True, "to_file": False},
                          "sampling": {"enabled": False}}}
        config_path = self.work / "app" / "config.yaml"
        config_path.write_text(json.dumps(config))
        config_path.chmod(0o600)
        self.start_app()

    def setup_services(self):
        self.spawn("origin", [sys.executable, HERE / "harness.py", "worker", "provider"])
        self.seed()
        cert, key = self.work / "fixture.crt", self.work / "fixture.key"
        command(["openssl", "req", "-x509", "-newkey", "rsa:2048", "-nodes", "-days", "1", "-keyout", key,
                 "-out", cert, "-subj", "/CN=edge.test", "-addext", "subjectAltName=DNS:edge.test,DNS:frontend.test,DNS:*.alternate.test"])
        key.chmod(0o600)
        self.ca = str(cert)
        for name, config in configs(self.args.region, cert, key, self.work).items():
            path = self.private_json(name + ".json", config)
            # Normalize ephemeral cert paths before hashing; real hashes also retained.
            normalized = json.dumps(config, sort_keys=True).replace(str(self.work), "$FIXTURE_DIR")
            self.config_hashes[name] = {"semantic_sha256": hashlib.sha256(normalized.encode()).hexdigest(),
                                        "runtime_sha256": hashlib.sha256(path.read_bytes()).hexdigest()}
            self.run(name, [self.args.caddy, "validate", "--config", path])
            self.normal_caddy_processes.append(self.spawn(name, [self.args.caddy, "run", "--config", path]))
        for port in (18080, 18081, 18082):
            self.spawn("edge", [sys.executable, HERE / "harness.py", "worker", "relay", "--port", str(port), "--control", self.relay_control])
        from reload_case import prepare
        self.reload_directory = prepare(self)
        from restart_case import prepare as prepare_restart
        self.restart_directory = prepare_restart(self)
        time.sleep(2)

    def snapshot(self):
        provider_counts = json.loads(self.run("origin", [sys.executable, HERE / "harness.py", "worker", "oracle"]))
        aggregate = json.loads(self.sql("""SELECT json_build_object(
 'usage_rows',count(*),'input_tokens',coalesce(sum(input_tokens),0),'output_tokens',coalesce(sum(output_tokens),0),
 'balance',(SELECT sum(balance)::double precision FROM users)) FROM usage_logs;""", True))
        return {**provider_counts, **aggregate}

    def settle(self, before=None, expected_rows=None):
        previous = None
        for _ in range(20):
            current = self.snapshot()
            if current == previous and (expected_rows is None or current["usage_rows"] - before["usage_rows"] >= expected_rows):
                return current
            previous = current
            time.sleep(0.5)
        return current

    def correlation_persistence(self, headers, expected_edge):
        try:
            request_id = str(uuid.UUID(headers.get("request_id", "")))
            client_id = str(uuid.UUID(headers.get("client_request_id", "")))
        except (ValueError, TypeError, AttributeError):
            return {"rows": [], "error_rows": 0, "reason": "invalid synthetic origin IDs"}
        query = f"""SELECT json_build_object('error_rows',
 (SELECT count(*) FROM ops_error_logs WHERE request_id='{request_id}' AND client_request_id='{client_id}'),
 'rows', (SELECT coalesce(json_agg(json_build_object('request_id',l.request_id,
 'client_request_id',l.client_request_id,'edge_id',l.extra->>'edge_id',
 'has_error_row',EXISTS(SELECT 1 FROM ops_error_logs e WHERE e.request_id=l.request_id AND e.client_request_id=l.client_request_id))),'[]'::json)
 FROM ops_system_logs l WHERE l.component='ops.error.correlation' AND l.request_id='{request_id}'));
"""
        state = {"rows": [], "error_rows": 0}
        for _ in range(40):
            state = json.loads(self.sql(query, True))
            if state["error_rows"] and (not expected_edge or state["rows"]):
                break
            time.sleep(0.25)
        return state

    def case(self, case_id, expected="success", *, hop="edge", known_defect=None, relay_pause=None, **options):
        platform = "anthropic" if options.get("protocol") == "messages" else "openai"
        namespace = {"edge": "client", "edge-id": "client", "frontend": "frontend", "frontend32": "frontend", "origin": "origin", "origin-trusted": "frontend", "origin-untrusted": None}[hop]
        tls = not hop.startswith("origin")
        spec = {"host": "192.0.2.1" if hop.startswith("edge") else "203.0.113.2" if hop == "origin-trusted" else "192.0.2.5" if hop == "origin-untrusted" else "127.0.0.1", "port": 8080 if hop.startswith("origin") else 9443 if hop == "edge-id" else 8444 if hop == "frontend32" else 8443,
                "tls": tls, "server_name": "edge.test" if hop == "edge" else "frontend.test", "ca": self.ca,
                "key": self.keys[platform], "size": 808100, **options}
        before = self.settle()
        error_offsets = {name: (self.work / (name + "-errors.jsonl")).stat().st_size
                         if (self.work / (name + "-errors.jsonl")).exists() else 0 for name in ("edge", "frontend")}
        edge_access_path = self.work / "edge-correlation.jsonl"
        edge_access_offset = edge_access_path.stat().st_size if edge_access_path.exists() else 0
        spec_file = self.private_json("client-spec.json", spec)
        strip_control = None
        if options.get("alternate_strip_probe"):
            control_spec = {**spec, "host": "127.0.0.1", "port": 8081, "tls": False,
                            "size": 0, "empty_body": True}
            control_file = self.private_json("strip-tripwire-spec.json", control_spec)
            strip_control = json.loads(self.run("frontend", [sys.executable, HERE / "client.py", control_file], timeout=10))
        try:
            observed = json.loads(self.run(namespace, [sys.executable, HERE / "client.py", spec_file], timeout=205) if namespace else command([sys.executable, HERE / "client.py", spec_file], timeout=205))
        except (StageError, ValueError, subprocess.TimeoutExpired) as exc:
            observed = {"status": 0, "transport_error": type(exc).__name__}
        if relay_pause is not None:
            # Fence only writers belonging to this completed case, before the
            # next oracle interval begins. The actual pause end is observed.
            relay_cancel_file(self.relay_control, case_id).write_text("client terminated\n")
            for _ in range(20):
                pause_records = relay_pause_records(self.relay_control, case_id)
                if pause_records and all(record.get("phase") == "ended" for record in pause_records):
                    break
                time.sleep(0.05)
        after = self.settle(before, 1 if expected == "success" else None)
        observed["handler_errors"] = [event for name in ("edge", "frontend")
            for event in error_events(self.work / (name + "-errors.jsonl"), error_offsets[name], name, observed)]
        observed["rejection_target_hop"] = hop if expected == "reject" else None
        observed["rejection_target_basis"] = "direct fixture target with configured boundary" if case_id.startswith("H02-") and expected == "reject" else None
        delta = {k: after[k] - before[k] for k in ("executions", "usage_events", "completed", "cancelled", "usage_rows", "input_tokens", "output_tokens")}
        delta["billed_usd"] = round(before["balance"] - after["balance"], 10)
        checks = verdict(expected, observed, delta, http2=options.get("http2", False), ciphertext=options.get("ciphertext", False))
        if case_id == "H14-edge-generated-error" and self.edge_error_characterization is not None:
            observed["early_response_characterization"] = self.edge_error_characterization
            checks.update({"diagnostic_" + key: value for key, value in self.edge_error_characterization["checks"].items()})
        if options.get("correlation_probe"):
            implemented = self.args.lane == "candidate" or (Path(self.args.source) / "backend/internal/server/middleware/edge_id.go").exists()
            checks.update(correlation_checks(observed, options["correlation_edge"], implemented,
                                             expected == "success", options.get("edge_generated_error", False)))
            if options.get("alternate_strip_probe"):
                trusted = next((row for row in self.results if row["case"] == "H14-trusted-proxy-valid"), {})
                checks.update(alternate_strip_checks(strip_control, trusted, implemented, options["trusted_control_id"]))
                observed["strip_tripwire_control"] = {key: strip_control.get(key) for key in
                    ("status", "response_headers_received", "transport_error", "response_sha256")}
                observed["strip_origin_trust_control_enforced"] = implemented
            headers = observed.get("correlation_headers", {})
            if not options.get("edge_generated_error"):
                rows = []
                for _ in range(20):
                    rows = self.origin_completions.for_request(headers.get("request_id"))
                    if rows:
                        break
                    time.sleep(0.05)
                observed["origin_completion_metadata"] = rows
                expected_edge = headers.get("ag_edge_id", "") if options["correlation_edge"] == "minted" else options["correlation_edge"]
                checks.update(origin_identity_checks(headers, rows, expected_edge if implemented else ""))
            if hop == "edge-id" and not options.get("alternate_strip_probe"):
                rows = []
                for _ in range(20):
                    rows = edge_access_events(edge_access_path, edge_access_offset)
                    if rows:
                        break
                    time.sleep(0.05)
                observed["edge_access_metadata"] = rows
                checks["edge_logged_identity_matches_response"] = len(rows) == 1 and all(
                    row["edge_id"] == headers.get("ag_edge_id") and row["status"] == observed.get("status") for row in rows)
            if options.get("verify_persistence"):
                headers = observed.get("correlation_headers", {})
                edge = headers.get("ag_edge_id", "") if options["correlation_edge"] == "minted" else options["correlation_edge"]
                edge = edge if implemented else ""
                observed["persisted_correlation"] = self.correlation_persistence(headers, edge)
                checks.update(persistence_checks(observed["persisted_correlation"], headers, edge))
            if options.get("baseline_case"):
                baseline = next(row["observed"] for row in self.results if row["case"] == options["baseline_case"])
                checks["body_bytes_and_framing_match_baseline"] = (observed.get("response_sha256") == baseline.get("response_sha256")
                    and bool(observed.get("response_sha256")) and observed.get("response_bytes") == baseline.get("response_bytes"))
            if options.get("audit_forbidden_ids"):
                forbidden = [str(uuid.UUID(value)) for value in options["audit_forbidden_ids"]]
                literals = ",".join("'" + value + "'" for value in forbidden)
                count = int(self.sql("SELECT count(*) FROM ops_system_logs WHERE component='ops.error.correlation' AND extra->>'edge_id' IN (" + literals + ");", True))
                observed["forbidden_persisted_ids_count"] = count
                checks["no_forged_or_untrusted_persisted_id"] = count == 0
        if case_id.startswith("H02-") and options.get("http2", False):
            checks["exact_decoded_header_list_budget"] = observed.get("request_header_list_bytes") == options["header_size"]
            checks["single_header_block_frame"] = observed.get("request_header_frame_count") == 1
        if case_id.startswith("H02-") and expected == "reject":
            checks["header_limit_rejection"] = observed["status"] == 431
            if options.get("http2", False):
                checks["h2_header_rejection_protocol"] = observed.get("http_version") == "2"
        if relay_pause is not None:
            events = relay_pause_records(self.relay_control, case_id)
            observed["longhaul_pauses"] = events
            if events and observed.get("client_started_monotonic_s") is not None:
                elapsed_to_pause = events[0]["pause_started_monotonic_s"] - observed["client_started_monotonic_s"]
                observed["pause_started_s"] = round(elapsed_to_pause, 6)
                observed["termination_from_pause_s"] = round(observed.get("elapsed_s", 0) - elapsed_to_pause, 6)
            checks["pause_applied_at_body_offset"] = bool(events) and all(event["forwarded_body_bytes"] == 16384 and event["requested_pause_s"] == relay_pause for event in events)
            checks["pause_end_recorded"] = bool(events) and all(event.get("phase") == "ended" for event in events)
        if case_id.startswith(("H05-", "H15-")):
            observed["client_termination_from_edge_read_start_s"] = None
            observed["edge_read_start_unavailable_reason"] = "stock Caddy exposes handler duration, not pending body Read entry"
            edge_errors = [event["error_message_class"] for event in observed["handler_errors"] if event["hop"] == "edge"]
            observed["edge_error_message_classes"] = edge_errors
            observed["edge_handle_error_observed"] = bool(edge_errors)
            observed["deadline_owner_evidence"] = [event["deadline_owner_evidence"] for event in observed["handler_errors"] if event["deadline_owner_evidence"]]
            observed["deadline_type_evidence"] = [event["deadline_type_evidence"] for event in observed["handler_errors"] if event["deadline_type_evidence"]]
        row = {"case": case_id, "hop": hop, "expected_current": expected,
               "known_defect": known_defect, "observed": observed, "oracle_delta": delta,
               "checks": checks, "verdict": "pass" if all(checks.values()) else "fail"}
        classify(row, self.args.acceptance_profile)
        self.results.append(row)
        print(json.dumps(row), flush=True)

    def run_cases(self):
        for protocol in ("chat", "responses", "messages"):
            for stream in (False, True):
                self.case(f"H01-{protocol}-{'sse' if stream else 'json'}", protocol=protocol, stream=stream, size=4096)
        if any(row["verdict"] == "fail" for row in self.results):
            raise StageError("baseline_admission_failed")
        fixture_id = "110e8400-e29b-11d4-a716-446655440000"
        trusted_id = "220e8400-e29b-11d4-a716-446655440000"
        untrusted_id = "330e8400-e29b-11d4-a716-446655440000"
        # Conflicting fields are ingress aggregates, not ops error rows. The
        # Messages missing-model handler rejection exercises actual persistence.
        for grammar in ("chat", "responses", "messages", "gemini"):
            options = {"protocol": grammar if grammar != "gemini" else "chat", "error_grammar": grammar}
            if grammar == "gemini":
                options["path"] = "/v1beta/models/fixture:generateContent"
            self.case("H14-public-forged-" + grammar, "reject", hop="edge-id", size=4096,
                      duplicate_model=grammar != "messages", missing_model=grammar == "messages",
                      verify_persistence=grammar == "messages", correlation_probe=True, correlation_edge="minted",
                      edge_id_values=[fixture_id, fixture_id], **options,
                      known_defect="old main lacks origin edge-ID trust/echo" if self.args.lane == "main" and not (Path(self.args.source) / "backend/internal/server/middleware/edge_id.go").exists() else None)
        for label, hop, values, expected_edge in (
            ("direct-untrusted", "origin-untrusted", [untrusted_id], ""),
            ("trusted-proxy-valid", "origin-trusted", [trusted_id], trusted_id),
            ("trusted-proxy-multiple", "origin-trusted", [trusted_id, trusted_id], ""),
            ("trusted-proxy-invalid", "origin-trusted", ["client-forged"], ""),
            ("loopback-valid", "origin", [trusted_id], trusted_id)):
            self.case("H14-" + label, "reject", hop=hop, size=4096, missing_model=True,
                      protocol="messages", verify_persistence=True,
                      correlation_probe=True, correlation_edge=expected_edge, edge_id_values=values,
                      forged_forwarded_peer=True,
                      known_defect="old main lacks origin edge-ID trust/echo" if self.args.lane == "main" and not (Path(self.args.source) / "backend/internal/server/middleware/edge_id.go").exists() else None)
        for stream in (False, True):
            self.case("H14-public-success-" + ("sse" if stream else "json"), hop="edge-id", size=4096,
                      protocol="messages", stream=stream, correlation_probe=True, correlation_edge="minted",
                      edge_id_values=[fixture_id], baseline_case="H01-messages-" + ("sse" if stream else "json"),
                      audit_forbidden_ids=[fixture_id, untrusted_id] if stream else None)
        for label, lines, stream, reject in (
            ("native-error", [("X-AG-Edge-Id", fixture_id)], False, True),
            ("success-json", [("X-AG-Edge-Id", fixture_id), ("x-ag-edge-id", untrusted_id),
                              ("X-AG-Edge-Id", fixture_id + ", " + untrusted_id)], False, False),
            ("success-sse", [("x-ag-edge-id", fixture_id + ", " + untrusted_id)], True, False)):
            self.case("H14-alternate-strip-" + label, "reject" if reject else "success",
                      hop="edge-id", size=4096, protocol="messages", stream=stream,
                      server_name="probe.alternate.test", edge_id_lines=lines,
                      missing_model=reject, verify_persistence=reject,
                      correlation_probe=True, correlation_edge="", alternate_strip_probe=True,
                      trusted_control_id=trusted_id, audit_forbidden_ids=[fixture_id, untrusted_id],
                      baseline_case=None if reject else "H01-messages-" + ("sse" if stream else "json"))
        self.case("H14-edge-generated-error-empty", "reject", hop="edge-id", size=0, empty_body=True,
                  protocol="messages", path="/_fixture/edge-error", correlation_probe=True,
                  correlation_edge="minted", edge_id_values=[fixture_id, fixture_id], edge_generated_error=True)
        from edge_error_case import characterize
        self.edge_error_characterization = characterize(self)
        self.case("H14-edge-generated-error", "reject", hop="edge-id", size=4096,
                  protocol="messages", path="/_fixture/edge-error", correlation_probe=True,
                  correlation_edge="minted", edge_id_values=[fixture_id, fixture_id], edge_generated_error=True)
        if any(row["verdict"] == "fail" for row in self.results):
            raise StageError("correlation_assertion_failed")
        # Padding sizes straddle each nominal ceiling and Go h1's read allowance.
        for hop, limit in (("edge", 16384), ("frontend", 16384), ("frontend32", 32768), ("origin", 65536)):
            for http2 in (False, True):
                for ceiling in (16384, 32768, 65536):
                    for offset in (-1024, 8192):
                        size = ceiling + offset
                        expected = "success" if size < limit else "reject"
                        # h1's parser can read MaxHeaderBytes+4096; the +8192
                        # sample is intentionally beyond that allowance.
                        if limit < size < limit + 4096:
                            expected = "success" if not http2 else "reject"
                        self.case(f"H02-{hop}-{'h2' if http2 else 'h1'}-{size}", expected,
                                  hop=hop, http2=http2, header_size=size, size=4096,
                                  known_defect="unexplained-parser-rejection" if expected == "reject" and hop != "frontend32" else None)
        if any(row["verdict"] == "fail" for row in self.results):
            raise StageError("header_boundary_assertion_failed")
        for framing in ("chunked",):
            self.case("H03-" + framing, framing=framing)
        for encoding in ("gzip", "zstd"):
            self.case("H03-" + encoding, encoding=encoding)
        self.case("H03-short-content-length", "reject", length_delta=-10)
        self.case("H03-long-content-length", "reject", length_delta=10)
        if any(row["verdict"] == "fail" for row in self.results):
            raise StageError("framing_assertion_failed")
        for point in (0, 16384, 162396):
            self.case(f"H07-close-{point}-of-808100", "reject", close_at=point,
                      known_defect="no-correlated-explained-upload-error")
        # Both independent legs have netem. A pause is deliberate no-progress,
        # not a diagnosis of customer packet loss. Exact 60 s is a race test.
        for leg in ("public", "longhaul"):
            for seconds in (30, 60, 90, 120):
                expected = "success" if seconds == 30 else "idle_boundary" if seconds == 60 else "reject"
                case_id = f"H05-{leg}-pause-{seconds}s"
                self.private_json("relay-control.json", {"case": case_id, "pause_s": seconds, "pause_at": 16384} if leg == "longhaul" else {})
                self.case(case_id, expected, relay_pause=seconds if leg == "longhaul" else None,
                          pause_s=seconds if leg == "public" else 0, pause_at=16384,
                          known_defect="generic-idle-error-without-recovery" if seconds >= 60 else None)
        self.private_json("relay-control.json", {})
        self.case("H15-partial-ciphertext-record", "reject", ciphertext=True,
                  known_defect="read-idle-can-expire-despite-ciphertext-progress")
        from reload_case import run
        reload_result = run(self)
        self.results.append(reload_result)
        print(json.dumps(reload_result), flush=True)
        from restart_case import run as restart
        for row in restart(self):
            self.results.append(row)
            print(json.dumps(row), flush=True)

    def cleanup(self):
        for process in reversed(self.processes):
            if process.poll() is None:
                process.terminate()
        for process in reversed(self.processes):
            try:
                process.wait(timeout=3)
            except subprocess.TimeoutExpired:
                process.kill()
                process.wait(timeout=3)
        for reader in self.origin_log_readers:
            reader.join(timeout=1)
        for name in reversed(self.namespaces):
            subprocess.run(["ip", "netns", "delete", self.ns(name)], stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
        for link in self.host_links:
            subprocess.run(["ip", "link", "delete", link], stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
        shutil.rmtree(self.work)


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--app", required=True)
    parser.add_argument("--restart-app", required=True)
    parser.add_argument("--restart-receipt", required=True)
    parser.add_argument("--source", required=True)
    parser.add_argument("--source-sha", required=True)
    parser.add_argument("--lane", choices=("main", "candidate"), required=True)
    parser.add_argument("--region", choices=("sg", "jp"), required=True)
    parser.add_argument("--caddy", required=True)
    parser.add_argument("--output", required=True)
    parser.add_argument("--acceptance-profile", choices=("origin", "p3"), default="p3")
    parser.add_argument("--postgres-port", type=int, default=5432)
    parser.add_argument("--redis-port", type=int, default=6379)
    args = parser.parse_args()
    if sys.platform != "linux" or os.geteuid() != 0 or os.environ.get("GITHUB_ACTIONS") != "true" or os.environ.get("RUNNER_ENVIRONMENT") != "github-hosted":
        parser.error("network impairment is restricted to an ephemeral GitHub-hosted Linux runner")
    harness = Harness(args)
    report = {"schema": 1, "lane": args.lane, "source_sha": args.source_sha, "region": args.region,
              "acceptance_profile": args.acceptance_profile, "expected_case_count": 91,
              "caddy_version": CADDY_VERSION, "caddy_archive_sha256": CADDY_SHA256,
              "app_binary_sha256": hashlib.sha256(Path(args.app).read_bytes()).hexdigest(),
              "harness_sha256": hashlib.sha256(b"".join(path.name.encode() + path.read_bytes() for path in sorted(HERE.glob("*.py")))).hexdigest(),
              "config_hashes": harness.config_hashes, "cases": harness.results, "fatal_stage": None,
              "transport_model": "three TCP receivers; SSH framing/multiplexing and SSH recovery are not modeled"}
    try:
        from build_restart_fixture import binary_controls
        report["restart_fixture_build"] = json.loads(Path(args.restart_receipt).read_text())
        report["restart_fixture_binary_controls"] = binary_controls(args.app, args.restart_app)
        if not all(report["restart_fixture_build"]["controls"].values()):
            raise StageError("restart_fixture_build_controls_failed")
        if (report["restart_fixture_build"]["instrumented_binary_sha256"] != hashlib.sha256(Path(args.restart_app).read_bytes()).hexdigest()
                or report["restart_fixture_build"]["source_sha"] != args.source_sha):
            raise StageError("restart_fixture_build_receipt_mismatch")
        version = command([args.caddy, "version"]).decode().split()[0]
        if version != "v" + CADDY_VERSION:
            raise StageError("caddy_version_mismatch")
        harness.setup_network()
        harness.setup_services()
        harness.run_cases()
    except Exception as exc:
        report["fatal_stage"] = str(exc) if isinstance(exc, StageError) else type(exc).__name__
    finally:
        harness.cleanup()
        report["p3_delivery"] = summarize_delivery(report["cases"], args.acceptance_profile, args.lane, args.region)
        complete = len(report["cases"]) == report["expected_case_count"] and any(c["case"] == P3_CASE for c in report["cases"])
        report["verdict"] = "pass" if not report["fatal_stage"] and complete and all(case_acceptable(c, args.acceptance_profile) for c in report["cases"]) else "fail"
        report["known_defect_count"] = sum(c["verdict"] == "known_defect" for c in report["cases"])
        Path(args.output).parent.mkdir(parents=True, exist_ok=True)
        Path(args.output).write_text(json.dumps(report, indent=2) + "\n")
    return 0 if report["verdict"] == "pass" else 1


if __name__ == "__main__":
    if len(sys.argv) > 2 and sys.argv[1] == "worker":
        mode = sys.argv[2]
        if mode == "provider":
            provider().serve_forever()
        elif mode == "oracle":
            print(json.dumps(rpc("/_oracle")))
        elif mode == "control":
            print(json.dumps(rpc("/_control", json.load(sys.stdin))))
        elif mode == "reload_probe":
            from reload_case import probe
            print(json.dumps(probe(**json.load(sys.stdin))))
        elif mode in ("restart_request", "restart_load"):
            from restart_case import request, load
            plan = json.loads(Path(sys.argv[3]).read_text())
            print(json.dumps(request(plan) if mode == "restart_request" else load(plan)))
        elif mode == "relay":
            worker_parser = argparse.ArgumentParser()
            worker_parser.add_argument("--port", type=int, required=True)
            worker_parser.add_argument("--control", required=True)
            worker = worker_parser.parse_args(sys.argv[3:])
            relay(worker.port, worker.control).serve_forever()
        else:
            raise SystemExit(2)
    else:
        raise SystemExit(main())
