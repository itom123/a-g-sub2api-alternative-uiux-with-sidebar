"""Allowlisted observations from privacy-filtered synthetic Caddy error events."""
import json
import re


def error_class(message):
    if "i/o timeout" in message:
        match = re.search(r"read tcp (\S+)->(\S+): i/o timeout", message)
        if match:
            local_port = match[1].rsplit(":", 1)[-1]
            if local_port in ("8443", "8081", "8444"):
                return "client-body-read-timeout", "client-body-reader", "read-deadline"
            return "upstream-socket-read-timeout", "upstream-reader", "read-deadline"
        if "write tcp" in message:
            return "socket-write-timeout", "unresolved-writer", "write-deadline"
        return "transport-timeout-unattributed", None, None
    if "context canceled" in message:
        return "context-cancelled", None, None
    if "context deadline exceeded" in message:
        return "context-deadline", "unresolved-context", "context-deadline"
    if "no upstreams" in message:
        return "no-healthy-upstream", None, None
    if "EOF" in message:
        return "upstream-eof", None, None
    return "other-transport-error", None, None


def error_events(path, offset, hop, observed):
    if not path.exists():
        return []
    events = []
    with path.open("rb") as stream:
        stream.seek(offset)
        for line in stream:
            try:
                event = json.loads(line)
            except ValueError:
                continue
            # Access events and unrelated startup logs are not handler errors.
            if not str(event.get("logger", "")).startswith("http.log.error"):
                continue
            classification, owner, deadline_type = error_class(str(event.get("msg", "")))
            timestamp = event.get("ts")
            duration = event.get("duration")
            started = observed.get("client_started_unix_s")
            relative = timestamp - started if isinstance(timestamp, (float, int)) and started is not None else None
            record = {"hop": hop, "status": event.get("status"), "error_message_class": classification,
                      "deadline_owner_evidence": hop + ":" + owner if owner else None,
                      "deadline_type_evidence": deadline_type, "event_from_client_start_s": round(relative, 6) if relative is not None else None,
                      "handler_elapsed_s": duration,
                      "pending_read_start_s": None, "pending_read_start_reason": "not exposed by checksum-pinned stock Caddy"}
            if relative is not None and isinstance(duration, (float, int)):
                record["handler_start_from_client_start_s"] = round(relative - duration, 6)
                record["client_termination_from_handler_start_s"] = round(observed.get("elapsed_s", 0) - relative + duration, 6)
            for source, target in (("last_complete_record_sent_s", "event_from_last_complete_record_sent_s"),
                                   ("last_ack_advance_s", "event_from_last_ack_advance_s")):
                if relative is not None and observed.get(source) is not None:
                    record[target] = round(relative - observed[source], 6)
            if deadline_type == "read-deadline" and owner == "client-body-reader":
                # Type inferred from the controlled config, not an internal timer hook.
                record["configured_deadline_candidate"] = "read_idle_timeout=60s; no total read_timeout"
            events.append(record)
    return events


def handover_events(path, offset, hop, signal_unix_s):
    """Keep fixed health/error classes and timing, never raw debug messages."""
    if not path.exists():
        return []
    events = []
    with path.open("rb") as stream:
        stream.seek(offset)
        for line in stream:
            try:
                event = json.loads(line)
            except ValueError:
                continue
            logger, message = str(event.get("logger", "")), str(event.get("msg", ""))
            classification = None
            if "health_checker.active" in logger:
                classification = {"HTTP request failed": "active-health-request-failed", "host is up": "active-host-up",
                                  "unexpected status code": "active-health-status-failed"}.get(message)
            elif "health_checker.passive" in logger:
                classification = "passive-health-event"
            elif logger.startswith("http.log.error"):
                classification = "handler-" + error_class(message)[0]
            elif logger.startswith("http.handlers.reverse_proxy"):
                status = event.get("status", 0)
                if isinstance(status, int) and status >= 500:
                    classification = "upstream-5xx"
                elif event.get("error"):
                    classification = "upstream-" + error_class(str(event["error"]))[0]
            if classification is None:
                continue
            timestamp = event.get("ts")
            match = re.search(r":(18080|18081|18082|8080|8081)$", str(event.get("host", event.get("upstream", ""))))
            status = event.get("status", event.get("status_code"))
            events.append({"hop": hop, "event_class": classification,
                           "since_signal_s": round(timestamp-signal_unix_s, 6) if isinstance(timestamp, (float, int)) else None,
                           "fixture_port": int(match[1]) if match else None,
                           "status": status if isinstance(status, int) else None})
    return events
