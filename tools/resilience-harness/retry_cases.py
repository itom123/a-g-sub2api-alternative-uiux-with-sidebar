"""Synthetic origin business rejections. Runtime-only keys; no T2 dependency."""
import json
import secrets
from pathlib import Path

from fixtures import MODELS

CONDITIONS = (
    ("invalid", 401, True), ("disabled", 401, True), ("expired", 403, True),
    ("total-quota", 429, True), ("allowlist", 404, True), ("balance", 403, True),
    ("calendar-day", 429, True), ("calendar-week", 429, True),
    ("rolling-month", 429, False), ("rolling-key-day", 429, False),
    ("unknown-status", 401, False), ("unknown-model", 404, True),
)
PROTOCOLS = (
    ("messages", "messages", "anthropic", "/v1/messages"),
    ("chat", "chat", "openai", "/v1/chat/completions"),
    ("responses", "responses", "openai", "/v1/responses"),
    ("gemini", "chat", "gemini", "/v1beta/models/gemini-fixture:generateContent"),
)
CASE_COUNT = len(CONDITIONS) * len(PROTOCOLS) + 3


def seed(harness):
    statements, cases = [], []
    entries = [(label, protocol, platform, path, condition, status, stop)
               for label, protocol, platform, path in PROTOCOLS for condition, status, stop in CONDITIONS]
    entries += [(label, protocol, "typesafe", path, "wrong-endpoint", 404, True)
                for label, protocol, _, path in PROTOCOLS if label != "gemini"]
    for index, (label, protocol, platform, path, condition, status, stop) in enumerate(entries, 7001):
        key, upstream_key = "sk-" + secrets.token_hex(24), secrets.token_hex(24)
        balance = 0 if condition == "balance" else 1000
        state = {"disabled": "disabled", "unknown-status": "unknown-internal"}.get(condition, "active")
        model = "jev-latest" if platform == "typesafe" else "gemini-fixture" if platform == "gemini" else MODELS[platform]
        mapping = json.dumps({model: model})
        allowlist = json.dumps({"enabled": condition == "allowlist", "models": ["synthetic-allowed-only"]})
        credentials = json.dumps({"api_key": upstream_key, "base_url": "http://127.0.0.1:9090", "model_mapping": json.loads(mapping)})
        # Passthrough ignores a leftover model_mapping by design. Only these
        # unsupported-model accounts must enforce their explicit source keys.
        extra = json.dumps({"openai_passthrough": condition != "unknown-model", "anthropic_passthrough": True, "openai_responses_supported": True,
                            "upstream_billing_probe_enabled": False, "upstream_billing_group_sync_enabled": False})
        statements.append(f"""
INSERT INTO users(id,email,password_hash,role,balance,concurrency,status)
SELECT {index},'fixture-{index}@example.test',password_hash,'user',{balance},20,'active' FROM users ORDER BY id LIMIT 1;
INSERT INTO groups(id,name,platform,rate_multiplier,status,subscription_type,model_allowlist)
VALUES ({index},'fixture-retry-{index}','{platform}',1,'active','standard','{allowlist}'::jsonb);
INSERT INTO api_keys(user_id,key,name,group_id,status,quota,quota_used,expires_at,rate_limit_1d,usage_1d,window_1d_start)
VALUES ({index},'{key}','fixture-retry',{index},'{state}',
 {1 if condition == 'total-quota' else 0},{1 if condition == 'total-quota' else 0},
 {"now()-interval '1 hour'" if condition == 'expired' else 'NULL'},
 {1 if condition == 'rolling-key-day' else 0},{1 if condition == 'rolling-key-day' else 0},now());
""")
        if condition == "unknown-model":
            statements.append(f"""
INSERT INTO accounts(id,name,platform,type,credentials,extra,concurrency,status,schedulable)
VALUES ({index},'fixture-retry','{platform}','apikey','{credentials}'::jsonb,'{extra}'::jsonb,20,'active',true);
INSERT INTO account_groups(account_id,group_id) VALUES ({index},{index});
""")
        if condition in ("calendar-day", "calendar-week", "rolling-month"):
            column = {"calendar-day": "daily", "calendar-week": "weekly", "rolling-month": "monthly"}[condition]
            statements.append(f"""
INSERT INTO user_platform_quotas(user_id,platform,{column}_limit_usd,{column}_usage_usd,daily_window_start,weekly_window_start,monthly_window_start)
VALUES ({index},'{platform}',1,1,now(),now(),now());
""")
        request_key = "sk-" + secrets.token_hex(24) if condition == "invalid" else key
        request_model = "synthetic-missing" if condition == "unknown-model" else model
        if label == "gemini":
            path = "/v1beta/models/" + request_model + ":generateContent"
        cases.append(dict(case="T3-" + label + "-" + condition, protocol=protocol, path=path, key=request_key,
                          request_model=request_model, gemini_body=label == "gemini", grammar=label,
                          status=status, stop=stop))
    harness.sql("BEGIN;\n" + "\n".join(statements) + "\nCOMMIT;", True)
    harness.retry_cases = cases


def checks(observed, delta, *, status, stop, implemented):
    return {"origin_status_unchanged": observed.get("status") == status,
            "origin_error_body_preserved": observed.get("retry_error_valid") is True,
            "explicit_retry_hint": observed.get("x_should_retry") == ("false" if stop and implemented else None),
            "zero_provider_requests": delta.get("provider_requests") == 0,
            "zero_execution": delta.get("executions") == 0,
            "zero_usage": delta.get("usage_rows") == delta.get("usage_events") == 0,
            "zero_charge": delta.get("billed_usd") == 0}


def run(harness):
    implemented = harness.args.lane == "candidate" or (Path(harness.args.source) / "backend/internal/pkg/retryhint/header.go").exists()
    for spec in harness.retry_cases:
        harness.case(spec["case"], "reject", protocol=spec["protocol"], path=spec["path"], key=spec["key"],
                     size=4096, request_model=spec["request_model"], gemini_body=spec["gemini_body"],
                     retry_probe=True, retry_grammar=spec["grammar"], retry_status=spec["status"],
                     retry_stop=spec["stop"], retry_implemented=implemented,
                     known_defect="main lacks explicit origin retry hints" if spec["stop"] and not implemented else None)


def valid_error(value, grammar):
    if not isinstance(value, dict):
        return False
    if grammar != "gemini" and isinstance(value.get("code"), str) and isinstance(value.get("message"), str):
        return True  # Existing auth middleware's legacy code/message body.
    error = value.get("error")
    if not isinstance(error, dict) or not isinstance(error.get("message"), str):
        return False
    if grammar == "gemini":
        return isinstance(error.get("code"), int) and isinstance(error.get("status"), str)
    return isinstance(error.get("type", error.get("code")), str)
