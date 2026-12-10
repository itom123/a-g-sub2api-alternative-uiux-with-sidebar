"""Allowlisted observations from privacy-filtered synthetic Caddy error events."""
import json
import re
import threading
import uuid
from collections import deque


def canonical_uuid(value):
    if not isinstance(value, str) or len(value) != 36:
        return None
    try:
        return value if str(uuid.UUID(value)) == value else None
    except ValueError:
        return None


def origin_completion(line):
    """Discard every raw field except three validated synthetic correlation IDs."""
    try:
        event = json.loads(line)
    except (ValueError, UnicodeError):
        return None
    if not isinstance(event, dict) or event.get("component") != "http.access" or event.get("msg") != "http request completed":
        return None
    request_id, client_id = (canonical_uuid(event.get(key)) for key in ("request_id", "client_request_id"))
    edge_value = event.get("edge_id", "")
    edge_id = canonical_uuid(edge_value) if edge_value != "" else ""
    if not request_id or not client_id or edge_id is None:
        return None
    return {"request_id": request_id, "client_request_id": client_id, "edge_id": edge_id}


class OriginCompletions:
    """Bounded in-memory metadata only; raw app stdout is never written to disk."""
    def __init__(self):
        self.rows = deque(maxlen=4096)
        self.lock = threading.Lock()

    def drain(self, stream):
        with stream:
            while line := stream.readline(65537):
                if len(line) > 65536:
                    while line and not line.endswith(b"\n"):
                        line = stream.readline(65537)
                    continue
                row = origin_completion(line)
                if row is not None:
                    with self.lock:
                        self.rows.append(row)

    def for_request(self, request_id):
        with self.lock:
            return [dict(row) for row in self.rows if row["request_id"] == request_id]


def edge_access_events(path, offset=0):
    """Read the fixture's privacy-filtered access log without exporting raw events."""
    if not path.exists():
        return []
    rows = []
    with path.open("rb") as stream:
        stream.seek(offset)
        for line in stream:
            try:
                event = json.loads(line)
            except (ValueError, UnicodeError):
                continue
            if not isinstance(event, dict) or event.get("logger") != "http.log.access.correlation":
                continue
            edge_id = canonical_uuid(event.get("edge_id"))
            status = event.get("status")
            if edge_id and isinstance(status, int):
                rows.append({"edge_id": edge_id, "status": status})
    return rows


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
