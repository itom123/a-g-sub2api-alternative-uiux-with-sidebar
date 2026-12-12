"""Auth-quota positives and unchanged negative controls. Runtime-only keys."""
import json
import secrets
import time
from datetime import datetime, timedelta, timezone
from pathlib import Path
from zoneinfo import ZoneInfo

from fixtures import MODELS

CONDITIONS = (
    ("total-quota", 429, True), ("subscription-day", 429, True),
    ("stale-total", 429, False), ("subscription-week", 429, False),
    ("rolling-key-day", 429, False),
    ("calendar-day", 429, False), ("calendar-week", 429, False),
    ("invalid", 401, False), ("balance", 403, False), ("allowlist", 404, False),
)
PROTOCOLS = (
    ("messages", "messages", "anthropic", "/v1/messages"),
    ("chat", "chat", "openai", "/v1/chat/completions"),
    ("responses", "responses", "openai", "/v1/responses"),
    ("gemini", "chat", "gemini", "/v1beta/models/gemini-fixture:generateContent"),
)
CASE_COUNT = len(CONDITIONS) * len(PROTOCOLS)
# The client call is bounded to 205 s; reserve settling/SQL/scheduling margin.
QUOTA_CASE_WINDOW_SECONDS = 300
CALENDAR_CASES = {"subscription-day", "calendar-day", "calendar-week"}


def prepare_calendar_case(harness, spec, *, now=None, sleep=time.sleep):
    """Reseed an unused synthetic quota immediately before its first request.

    Use the same explicit IANA zone as the app, never the runner/DB default.
    A case cannot safely straddle midnight: wait across a close boundary first.
    No cache keys or production rules are changed.
    """
    zone = ZoneInfo(harness.app_timezone)
    clock = now or (lambda: datetime.now(timezone.utc))
    current = clock().astimezone(zone)
    boundary = datetime.combine(current.date() + timedelta(days=1), datetime.min.time(), zone)
    remaining = boundary.timestamp() - current.timestamp()
    waited = 0
    if remaining <= QUOTA_CASE_WINDOW_SECONDS:
        waited = max(0, remaining) + 1
        sleep(waited)
        after = clock().astimezone(zone)
        if after.date() <= current.date():
            raise ValueError("quota_clock_boundary_did_not_advance")
        current = after
        boundary = datetime.combine(current.date() + timedelta(days=1), datetime.min.time(), zone)
    start_day = current.date() - timedelta(days=current.weekday()) if spec["condition"] == "calendar-week" else current.date()
    start = datetime.combine(start_day, datetime.min.time(), zone).astimezone(timezone.utc).isoformat()
    identity = int(spec["fixture_id"])
    assert 7001 <= identity < 7001 + CASE_COUNT
    if spec["condition"] == "subscription-day":
        update = f"UPDATE user_subscriptions SET daily_window_start='{start}'::timestamptz,daily_usage_usd=1 WHERE user_id={identity} AND group_id={identity}"
    else:
        assert spec["condition"] in ("calendar-day", "calendar-week") and spec["platform"] in ("openai", "anthropic", "gemini")
        unit = "daily" if spec["condition"] == "calendar-day" else "weekly"
        update = f"UPDATE user_platform_quotas SET {unit}_window_start='{start}'::timestamptz,{unit}_usage_usd=1 WHERE user_id={identity} AND platform='{spec['platform']}'"
    changed = harness.sql("WITH changed AS (" + update + " RETURNING id) SELECT count(*) FROM changed;", True)
    if str(changed).strip() != "1":
        raise ValueError("quota_clock_expected_one_fixture_row")
    return {"app_timezone": harness.app_timezone, "window_prepared_unix_s": current.timestamp(),
            "calendar_day_start_unix_s": datetime.combine(current.date(), datetime.min.time(), zone).timestamp(),
            "next_midnight_unix_s": boundary.timestamp(), "boundary_wait_s": waited,
            "fixture_rows_reseeded": 1}


def seed(harness):
    statements, cases = [], []
    entries = [(label, protocol, platform, path, condition, status, stop)
               for label, protocol, platform, path in PROTOCOLS for condition, status, stop in CONDITIONS]
    for index, (label, protocol, platform, path, condition, status, stop) in enumerate(entries, 7001):
        key = "sk-" + secrets.token_hex(24)
        balance = 0 if condition == "balance" or condition.startswith("subscription-") else 1000
        state = "quota_exhausted" if condition == "stale-total" else "active"
        model = "gemini-fixture" if platform == "gemini" else MODELS[platform]
        allowlist = json.dumps({"enabled": condition == "allowlist", "models": ["synthetic-allowed-only"]})
        subscription = condition.startswith("subscription-")
        statements.append(f"""
INSERT INTO users(id,email,password_hash,role,balance,concurrency,status)
SELECT {index},'fixture-{index}@example.test',password_hash,'user',{balance},20,'active' FROM users ORDER BY id LIMIT 1;
INSERT INTO groups(id,name,platform,rate_multiplier,status,subscription_type,model_allowlist,daily_limit_usd,weekly_limit_usd)
VALUES ({index},'fixture-retry-{index}','{platform}',1,'active','{'subscription' if subscription else 'standard'}','{allowlist}'::jsonb,
 {1 if condition == 'subscription-day' else 'NULL'},{1 if condition == 'subscription-week' else 'NULL'});
INSERT INTO api_keys(user_id,key,name,group_id,status,quota,quota_used,expires_at,rate_limit_1d,usage_1d,window_1d_start)
VALUES ({index},'{key}','fixture-retry',{index},'{state}',
 {1 if condition == 'total-quota' else 0},{1 if condition == 'total-quota' else 0},
 {"now()-interval '1 hour'" if condition == 'expired' else 'NULL'},
 {1 if condition == 'rolling-key-day' else 0},{1 if condition == 'rolling-key-day' else 0},now());
""")
        if subscription:
            statements.append(f"""
INSERT INTO user_subscriptions(user_id,group_id,starts_at,expires_at,status,daily_window_start,weekly_window_start,monthly_window_start,daily_usage_usd,weekly_usage_usd)
VALUES ({index},{index},now()-interval '1 hour',now()+interval '1 day','active',now(),now(),now(),
 {1 if condition == 'subscription-day' else 0},{1 if condition == 'subscription-week' else 0});
""")
        if condition in ("calendar-day", "calendar-week"):
            column = {"calendar-day": "daily", "calendar-week": "weekly"}[condition]
            statements.append(f"""
INSERT INTO user_platform_quotas(user_id,platform,{column}_limit_usd,{column}_usage_usd,daily_window_start,weekly_window_start,monthly_window_start)
VALUES ({index},'{platform}',1,1,now(),now(),now());
""")
        request_key = "sk-" + secrets.token_hex(24) if condition == "invalid" else key
        request_model = model
        if label == "gemini":
            path = "/v1beta/models/" + request_model + ":generateContent"
        cases.append(dict(case="T3-" + label + "-" + condition, protocol=protocol, path=path, key=request_key,
                          condition=condition, platform=platform, fixture_id=index,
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
        prepare = (lambda spec=spec: prepare_calendar_case(harness, spec)) if spec["condition"] in CALENDAR_CASES else None
        harness.case(spec["case"], "reject", protocol=spec["protocol"], path=spec["path"], key=spec["key"],
                     before_request=prepare,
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
