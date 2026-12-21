"""Header-list probes with protocol events, without curl/nghttp2's header caps."""
import socket
import ssl
import time

from h2.config import H2Configuration
from h2.connection import H2Connection
from h2.events import ConnectionTerminated, DataReceived, RemoteSettingsChanged, ResponseReceived, StreamEnded, StreamReset
from h2.exceptions import H2Error
from h2.settings import SettingCodes

from client import body_class, valid_response, validate_target
from fixtures import body


def request_headers(spec, length):
    protocol = spec.get("protocol", "chat")
    path = {"chat": "/v1/chat/completions", "messages": "/v1/messages", "responses": "/v1/responses"}[protocol]
    fields = [(":method", "POST"), (":scheme", "https" if spec.get("tls", True) else "http"),
              (":authority", spec.get("server_name", "edge.test") + ":" + str(spec["port"])), (":path", path),
              ("content-type", "application/json"), ("authorization", "Bearer " + spec["key"]),
              ("anthropic-version", "2023-06-01"), ("content-length", str(length)), ("user-agent", "ag-resilience-fixture")]
    if spec.get("header_size"):
        # Repeated small fields allow HPACK indexing. The aggregate decoded list
        # crosses the tested ceiling while its encoded block fits one HEADERS
        # frame. A multi-CONTINUATION flood guard is a different rejection path.
        remaining = spec["header_size"] - sum(len(name) + len(value) + 32 for name, value in fields)
        name = "x-fixture-pad"
        cost = len(name) + 32
        first = len(fields)
        while remaining >= cost:
            size = min(1024, remaining - cost)
            fields.append((name, "a" * size))
            remaining -= cost + size
        if remaining:
            if len(fields) == first:
                raise ValueError("header budget smaller than fixture metadata")
            fields[-1] = (name, fields[-1][1] + "a" * remaining)
    return fields


def h2_request(spec):
    validate_target(spec)
    started = time.monotonic()
    result = {"status": 0, "http_version": "0", "transport_error": None,
              "response_headers_received": False, "body_class": "unobserved", "status_line": None,
              "client_display_status_line": None, "status_pseudo_header": None,
              "client_started_unix_s": time.time(), "client_started_monotonic_s": started,
              "tcp_established": False, "tls_established": False, "h2_rejection_frame": None,
              "h2_error_code": None, "peer_max_header_list_bytes": None,
              "sent_body_bytes": 0, "response_bytes": 0, "terminal": False, "fixture_text": False,
              "protocol_valid": False}
    sock = None
    payload = body(spec.get("protocol", "chat"), spec.get("stream", False), spec.get("size", 4096))
    result.update(logical_bytes=len(payload), encoded_bytes=len(payload))
    received = bytearray()
    try:
        sock = socket.create_connection((spec["host"], spec["port"]), timeout=10)
        result["tcp_established"] = True
        sock.settimeout(15)
        if spec.get("tls", True):
            context = ssl.create_default_context(cafile=spec["ca"])
            context.set_alpn_protocols(["h2"])
            sock = context.wrap_socket(sock, server_hostname=spec.get("server_name", "edge.test"))
            result["tls_established"] = True
            if sock.selected_alpn_protocol() != "h2":
                raise ValueError("h2 ALPN required")
            result["http_version"] = "2"
        session = H2Connection(config=H2Configuration(client_side=True, header_encoding="utf-8"))
        session.initiate_connection()
        sock.sendall(session.data_to_send())
        settings_seen = False
        while not settings_seen:
            wire = sock.recv(65536)
            if not wire:
                raise EOFError("peer closed before settings")
            for event in session.receive_data(wire):
                if isinstance(event, RemoteSettingsChanged):
                    settings_seen = True
                    result["http_version"] = "2"
                    setting = event.changed_settings.get(SettingCodes.MAX_HEADER_LIST_SIZE)
                    if setting is not None:
                        result["peer_max_header_list_bytes"] = setting.new_value
        fields = request_headers(spec, len(payload))
        result["request_header_list_bytes"] = sum(len(name) + len(value) + 32 for name, value in fields)
        result["request_header_fields"] = len(fields)
        result["largest_header_value_bytes"] = max(len(value) for _, value in fields)
        session.send_headers(1, fields, end_stream=False)
        header_wire = session.data_to_send()
        position, frames, encoded_size = 0, 0, 0
        while position + 9 <= len(header_wire):
            length = int.from_bytes(header_wire[position:position + 3], "big")
            if header_wire[position + 3] in (1, 9):
                frames += 1
                encoded_size += length
            position += 9 + length
        result["request_header_frame_count"] = frames
        result["encoded_header_block_bytes"] = encoded_size
        sock.sendall(header_wire)
        if len(payload) > session.local_flow_control_window(1):
            raise ValueError("header probe body must fit the initial flow-control window")
        session.send_data(1, payload, end_stream=True)
        try:
            sock.sendall(session.data_to_send())
            result["sent_body_bytes"] = len(payload)
        except OSError as exc:
            # Still read any buffered GOAWAY/RST rather than infer its cause.
            result["send_error"] = type(exc).__name__
        finished = False
        while not finished:
            wire = sock.recv(65536)
            if not wire:
                result["transport_error"] = "PeerClosedBeforeStreamEnd"
                break
            for event in session.receive_data(wire):
                if isinstance(event, ResponseReceived):
                    result["status"] = int(dict(event.headers)[":status"])
                    result["status_pseudo_header"] = result["status"]
                    result["client_display_status_line"] = "HTTP/2 " + str(result["status"])
                    result["response_headers_received"] = True
                    result["ttfb_s"] = round(time.monotonic() - started, 6)
                elif isinstance(event, DataReceived):
                    received.extend(event.data)
                    session.acknowledge_received_data(event.flow_controlled_length, event.stream_id)
                    if len(received) > 2 * 1024 * 1024:
                        raise ValueError("fixture response limit")
                elif isinstance(event, StreamEnded) and event.stream_id == 1:
                    finished = True
                elif isinstance(event, (StreamReset, ConnectionTerminated)):
                    result["h2_rejection_frame"] = "RST_STREAM" if isinstance(event, StreamReset) else "GOAWAY"
                    result["h2_error_code"] = int(event.error_code)
                    result["transport_error"] = type(event).__name__
                    finished = True
            if not finished:
                pending = session.data_to_send()
                if pending:
                    sock.sendall(pending)
        data = bytes(received)
        result["response_bytes"] = len(data)
        result["body_class"] = body_class(data, result["status"], spec.get("stream", False))
        result["fixture_text"] = b"fixture-ok" in data
        result["protocol_valid"] = valid_response(data, spec.get("protocol", "chat"), spec.get("stream", False))
        result["terminal"] = result["protocol_valid"]
    except (OSError, EOFError, H2Error, ValueError) as exc:
        result["transport_error"] = type(exc).__name__
    finally:
        if sock is not None:
            sock.close()
        result["elapsed_s"] = round(time.monotonic() - started, 6)
    return result
