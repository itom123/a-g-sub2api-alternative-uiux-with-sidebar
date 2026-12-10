import unittest
import io
import json
import tempfile
import copy
import hashlib
from pathlib import Path
from unittest.mock import MagicMock, patch

from harness import correlation_checks, persistence_checks, origin_identity_checks, alternate_strip_checks
from observations import origin_completion, OriginCompletions, edge_access_events
from topology import configs
from client import raw_request, BIOConnection, correlation_request_headers
from edge_error_case import tcp_header, delivery, characterize, TCPHeaders, reconcile_flows
from acceptance import P3_CASE, P3_OWNER, classify, case_acceptable, known_defect_eligible
from compare import compare, summary_markdown


class CorrelationTests(unittest.TestCase):
    def observation(self, edge):
        return {"native_error_valid": True, "edge_response_header_count": int(bool(edge)),
                "correlation_headers": {"request_id": "origin-fixture", "ag_edge_id": edge}}

    def test_public_overwrite_is_independent_of_origin_body_echo(self):
        forged = "110e8400-e29b-11d4-a716-446655440000"
        minted = "a3abca47-3e05-4ec5-8bbf-21b563b6f2af"
        self.assertTrue(all(correlation_checks(self.observation(minted), "minted", True).values()))
        self.assertFalse(all(correlation_checks(self.observation(forged), "minted", True).values()))
        self.assertFalse(all(correlation_checks(self.observation("client-text"), "minted", True).values()))
        self.assertFalse(all(correlation_checks(self.observation(minted + ", " + minted), "minted", True).values()))
        duplicate = {**self.observation(minted), "edge_response_header_count": 2}
        self.assertFalse(all(correlation_checks(duplicate, "minted", True).values()))

    def test_untrusted_peer_may_not_echo_a_forged_id(self):
        self.assertTrue(all(correlation_checks(self.observation(""), "", True).values()))
        self.assertFalse(all(correlation_checks(self.observation("110e8400-e29b-11d4-a716-446655440000"), "", True).values()))
        broken = self.observation("")
        broken["correlation_headers"]["request_id"] = None
        self.assertFalse(all(correlation_checks(broken, "", True).values()))
        broken["correlation_headers"]["request_id"] = "origin-fixture"
        self.assertTrue(all(correlation_checks(broken, "", False).values()))
        # Direct configured-peer echo must exist in the candidate. A passing
        # public mint alone cannot conceal deletion of the origin feature.
        self.assertFalse(all(correlation_checks(broken, "110e8400-e29b-11d4-a716-446655440000", True).values()))

    def test_minting_is_confined_to_named_fixture_listener(self):
        servers = configs("sg", "/fixture.crt", "/fixture.key")["edge"]["apps"]["http"]["servers"]
        original = servers["edge"]["routes"][0]["handle"]
        probe = servers["edge-id-fixture"]["routes"][1]["handle"]
        self.assertNotEqual(original[0]["handler"], "headers")
        self.assertEqual(probe[0]["request"]["set"]["X-AG-Edge-Id"], ["{http.request.uuid}"])
        self.assertTrue(probe[0]["response"]["deferred"])
        self.assertEqual(probe[0]["response"]["set"]["X-AG-Edge-Id"], ["{http.request.uuid}"])
        self.assertEqual(probe[2:], original)
        self.assertEqual(probe[1]["routes"][1]["match"], [{"path": ["/_fixture/edge-error"]}])
        self.assertNotIn("errors", servers["edge"])
        error_handlers = servers["edge-id-fixture"]["errors"]["routes"][0]["handle"]
        self.assertEqual(error_handlers[0]["response"]["set"]["X-AG-Edge-Id"], ["{http.request.uuid}"])
        self.assertEqual(error_handlers[1]["status_code"], "{http.error.status_code}")
        logged = configs("sg", "/fixture.crt", "/fixture.key", "/fixture-logs")["edge"]
        encoder = logged["logging"]["logs"]["correlation-access"]["encoder"]
        for field in ("request", "resp_headers", "headers", "user_id"):
            self.assertEqual(encoder["fields"][field], {"filter": "delete"})

    def test_alternate_route_strips_before_minting_and_has_no_response_or_log_id(self):
        for region in ("sg", "jp"):
            config = configs(region, "/fixture.crt", "/fixture.key")
            server = config["edge"]["apps"]["http"]["servers"]["edge-id-fixture"]
            route = server["routes"][0]
            self.assertEqual(route["match"], [{"host": ["*.alternate.test"]}])
            self.assertTrue(route["terminal"])
            self.assertEqual(len(route["handle"]), 1)
            proxy = route["handle"][0]
            self.assertEqual(proxy["handler"], "reverse_proxy")
            self.assertEqual(proxy["headers"], {"request": {"delete": ["X-AG-Edge-Id"]}})
            self.assertEqual(proxy["upstreams"], [{"dial": "127.0.0.1:18080"}])
            for frontend in config["frontend"]["apps"]["http"]["servers"].values():
                tripwire = frontend["routes"][0]
                self.assertEqual(tripwire["match"], [{"host": ["*.alternate.test"], "header": {"X-AG-Edge-Id": ["*"]}}])
                self.assertTrue(tripwire["terminal"])
                self.assertEqual(tripwire["handle"][0]["status_code"], 418)

    def test_header_wire_preserves_separate_lowercase_and_comma_values(self):
        lines = [("X-AG-Edge-Id", "first"), ("x-ag-edge-id", "second"), ("X-AG-Edge-Id", "third, fourth")]
        self.assertEqual(correlation_request_headers({"edge_id_lines": lines}),
            b"X-AG-Edge-Id: first\r\nx-ag-edge-id: second\r\nX-AG-Edge-Id: third, fourth\r\n")
        self.assertEqual(correlation_request_headers({"edge_id_values": ["first", "second"]}),
            b"X-AG-Edge-Id: first\r\nX-AG-Edge-Id: second\r\n")
        for bad in ([("Authorization", "secret")], [("X-AG-Edge-Id", "first\r\nInjected: value")]):
            with self.assertRaises(ValueError):
                correlation_request_headers({"edge_id_lines": bad})

    def test_strip_cannot_pass_without_tripwire_and_live_origin_positive_control(self):
        trusted_id = "220e8400-e29b-11d4-a716-446655440000"
        control = {"status": 418, "response_headers_received": True,
                   "response_sha256": hashlib.sha256(b"synthetic strip tripwire").hexdigest()}
        positive = {"verdict": "pass", "observed": {"correlation_headers": {"ag_edge_id": trusted_id}},
                    "checks": {"origin_request_metadata_join": True}}
        self.assertTrue(all(alternate_strip_checks(control, positive, True, trusted_id).values()))
        for bad in ({}, {**control, "status": 400}, {**control, "transport_error": "ConnectionResetError"},
                    {**control, "response_sha256": "other"}, {**control, "response_headers_received": False}):
            self.assertFalse(all(alternate_strip_checks(bad, positive, True, trusted_id).values()))
        for bad in ({}, {**positive, "verdict": "fail"}, {**positive, "checks": {}},
                    {**positive, "observed": {"correlation_headers": {"ag_edge_id": ""}}}):
            self.assertFalse(all(alternate_strip_checks(control, bad, True, trusted_id).values()))
        self.assertTrue(all(alternate_strip_checks(control, {}, False, trusted_id).values()))
        self.assertFalse(all(origin_identity_checks({"request_id": "origin", "client_request_id": "client"}, [], "").values()))

    def test_edge_error_uses_edge_header_without_inventing_origin_ids(self):
        minted = "a3abca47-3e05-4ec5-8bbf-21b563b6f2af"
        observed = {**self.observation(minted), "status": 502,
                    "correlation_headers": {"ag_edge_id": minted}}
        self.assertTrue(all(correlation_checks(observed, "minted", True, edge_generated=True).values()))
        self.assertFalse(all(correlation_checks({**observed, "status": 200}, "minted", True, edge_generated=True).values()))
        invented = {**observed, "correlation_headers": {"ag_edge_id": minted, "request_id": "invented"}}
        self.assertFalse(all(correlation_checks(invented, "minted", True, edge_generated=True).values()))

    def test_origin_log_reader_retains_only_valid_correlation_metadata(self):
        row = {"request_id": "110e8400-e29b-11d4-a716-446655440000",
               "client_request_id": "220e8400-e29b-11d4-a716-446655440000",
               "edge_id": "330e8400-e29b-11d4-a716-446655440000"}
        raw = {**row, "component": "http.access", "msg": "http request completed",
               "headers": {"Authorization": "never-retained"}, "body": "never-retained", "path": "/private"}
        self.assertEqual(origin_completion(json.dumps(raw)), row)
        self.assertEqual(origin_completion(json.dumps({key: value for key, value in raw.items() if key != "edge_id"})), {**row, "edge_id": ""})
        for changed in ({"component": "other"}, {"msg": "other"}, {"edge_id": "secret-not-a-uuid"}, {"request_id": None}):
            self.assertIsNone(origin_completion(json.dumps({**raw, **changed})))
        self.assertIsNone(origin_completion(b"not-json"))
        collector = OriginCompletions()
        collector.drain(io.BytesIO(b"x" * 70000 + b"\n" + json.dumps(raw).encode() + b"\n"))
        self.assertEqual(collector.for_request(row["request_id"]), [row])
        self.assertNotIn("never-retained", json.dumps(list(collector.rows)))

    def test_origin_identity_requires_one_matching_origin_client_and_edge(self):
        headers = {"request_id": "origin", "client_request_id": "client"}
        row = {**headers, "edge_id": "edge"}
        self.assertTrue(all(origin_identity_checks(headers, [row], "edge").values()))
        for rows in ([], [row, row], [{**row, "edge_id": "other"}], [{**row, "request_id": "other"}], [{**row, "client_request_id": "other"}]):
            self.assertFalse(all(origin_identity_checks(headers, rows, "edge").values()))

    def test_edge_log_observation_exports_only_uuid_and_status(self):
        edge = "330e8400-e29b-11d4-a716-446655440000"
        raw = {"logger": "http.log.access.correlation", "edge_id": edge, "status": 502,
               "request": {"headers": {"Authorization": "never-retained"}}}
        with tempfile.TemporaryDirectory() as directory:
            path = Path(directory) / "edge.jsonl"
            path.write_text(json.dumps(raw) + "\n", encoding="utf-8")
            self.assertEqual(edge_access_events(path), [{"edge_id": edge, "status": 502}])
            self.assertEqual(edge_access_events(path, path.stat().st_size), [])
            path.write_text(json.dumps({**raw, "edge_id": "secret-not-a-uuid"}) + "\n", encoding="utf-8")
            self.assertEqual(edge_access_events(path), [])

    def test_tcp_observation_attributes_endpoint_without_exporting_raw_text(self):
        line = "1796922626.970001 IP 192.0.2.1.9443 > 192.0.2.2.60382: Flags [R.], seq 120:130, ack 900, win 0, length 10"
        row = tcp_header(line)
        self.assertEqual(row["sender"], "edge")
        self.assertEqual(row["flags"], "R.")
        self.assertEqual(row["seq_end"], 130)
        self.assertEqual(row["ack"], 900)
        self.assertEqual(row["tcp_payload_bytes"], 10)
        self.assertIsNone(tcp_header(line.replace("192.0.2.1", "8.8.8.8")))
        self.assertIsNone(tcp_header("Authorization: never-retained"))
        capture = TCPHeaders()
        capture.stderr(io.BytesIO(b"tcpdump: listening on fixture\n25 packets captured\n0 packets dropped by kernel\n"))
        self.assertTrue(capture.ready.is_set())
        self.assertEqual(capture.kernel_drops, 0)
        self.assertEqual(capture.packets_captured, 25)
        with patch("edge_error_case.sys.platform", "win32"):
            with self.assertRaisesRegex(ValueError, "ephemeral_hosted_runner"):
                characterize(None)

    def test_diagnostic_delivery_requires_body_single_value_and_matching_log(self):
        edge = "330e8400-e29b-11d4-a716-446655440000"
        value = {"status": 502, "native_error_valid": True, "edge_response_header_count": 1,
                 "correlation_headers": {"ag_edge_id": edge}}
        log = [{"edge_id": edge, "status": 502}]
        self.assertTrue(delivery(value, log))
        for change in ({"status": 0}, {"native_error_valid": False}, {"edge_response_header_count": 2}, {"transport_error": "ConnectionResetError"}):
            self.assertFalse(delivery({**value, **change}, log))
        self.assertFalse(delivery(value, []))
        self.assertFalse(delivery({**value, "http_version": "2", "h2_stream_ended": False}, log))

    def test_capture_is_reconciled_after_late_decoded_packets_arrive(self):
        capture = TCPHeaders()
        attempt = {"client_port": 60382, "client_started_unix_s": 100.0, "client_completed_unix_s": 100.1}
        self.assertEqual(capture.for_flow(60382, 100), [])
        capture.stdout(io.BytesIO(
            b"100.010000 IP 192.0.2.2.60382 > 192.0.2.1.9443: Flags [S], seq 1, win 100, length 0\n"
            b"100.200000 IP 192.0.2.1.9443 > 192.0.2.2.60382: Flags [R.], seq 10, ack 2, win 0, length 0\n"))
        reconcile_flows(capture, [attempt])
        self.assertEqual(capture.decoded_lines, 2)
        self.assertEqual(capture.unparsed_lines, 0)
        self.assertEqual(len(attempt["tcp_headers"]), 2)
        self.assertEqual(attempt["first_rst_sender"], "edge")
        self.assertTrue(attempt["client_syn_observed"])
        capture.stdout(io.BytesIO(b"\n \t\nmalformed packet\n"))
        self.assertEqual(capture.blank_lines, 2)
        self.assertEqual(capture.unparsed_lines, 1)

    def known_delivery_fixture(self, original_pass=False):
        edge = "330e8400-e29b-11d4-a716-446655440000"
        logs = [{"edge_id": edge, "status": 502}]
        good = {"status": 502, "native_error_valid": True, "edge_response_header_count": 1,
                "http_version": "1.1", "correlation_headers": {"ag_edge_id": edge}}
        reset = {"status": 0, "response_headers_received": False, "transport_error": "ConnectionResetError",
                 "transport_error_phase": "response-headers-read"}
        zero = {"executions": 0, "usage_events": 0, "usage_rows": 0, "billed_usd": 0}
        attempts = []
        for mode in ("close", "keep-alive", "h2"):
            for size in (0, 4096, 65536, 524288):
                for repeat in range(1, 6):
                    failed = mode == "close" and size > 0
                    client = copy.deepcopy(reset if failed else good)
                    if mode == "h2":
                        client.update(http_version="2", h2_stream_ended=True)
                    attempts.append({"connection": mode, "body_bytes": size, "repeat": repeat,
                        "client": client, "edge_access": logs, "client_syn_observed": True,
                        "tcp_headers": [{"sender": "client", "flags": "S"}],
                        "first_rst_sender": "edge" if failed else None})
        diag = {"oracle_delta": zero, "attempts": attempts, "expected_caddy_pid": 10, "edge_listener_pids": [10],
                "capture": {"ready": True, "readers_drained": True, "kernel_drops": 0, "unparsed_lines": 0,
                            "packets_captured": 60, "decoded_lines": 60, "retained_headers": 60},
                "checks": {key: True for key in ("all_60_attempts_observed", "edge_listener_owned_by_caddy",
                    "tcp_evidence_complete", "no_diagnostic_execution_usage_or_charge")}}
        observed = {**copy.deepcopy(good if original_pass else reset), "logical_bytes": 4096, "encoded_bytes": 4096,
                    "http_version": "1.1", "edge_access_metadata": logs, "early_response_characterization": diag}
        return {"case": P3_CASE, "hop": "edge-id", "observed": observed, "oracle_delta": zero,
                "checks": {"not_executed": True, "no_invented_origin_ids": True,
                           "diagnostic_unread_body_error_delivery_complete": False},
                "verdict": "fail", "known_defect": None}

    def test_origin_profile_retains_false_checks_and_strict_p3_still_fails(self):
        row = self.known_delivery_fixture()
        before = copy.deepcopy(row["checks"])
        classify(row, "origin")
        self.assertEqual(row["verdict"], "known_defect")
        self.assertEqual(row["known_defect"], P3_OWNER)
        self.assertEqual(row["checks"], before)
        self.assertTrue(case_acceptable(row, "origin"))
        self.assertFalse(case_acceptable(row, "p3"))
        tampered = copy.deepcopy(row)
        tampered["known_defect_detail"]["counts"][0]["delivered"] = 999
        self.assertFalse(case_acceptable(tampered, "origin"))
        strict = self.known_delivery_fixture()
        classify(strict, "p3")
        self.assertEqual(strict["verdict"], "fail")

    def test_known_defect_never_waives_capture_origin_provider_or_unknown_failures(self):
        variants = []
        row = self.known_delivery_fixture(); row["observed"]["early_response_characterization"]["capture"]["unparsed_lines"] = 1; variants.append(row)
        row = self.known_delivery_fixture(); row["oracle_delta"]["executions"] = 1; variants.append(row)
        row = self.known_delivery_fixture(); row["checks"]["new_unrelated_failure"] = False; variants.append(row)
        row = self.known_delivery_fixture(); row["case"] = "H14-public-success-json"; variants.append(row)
        row = self.known_delivery_fixture(); row["observed"]["logical_bytes"] = 0; variants.append(row)
        row = self.known_delivery_fixture(); row["observed"]["early_response_characterization"]["attempts"][5]["first_rst_sender"] = "client"; variants.append(row)
        row = self.known_delivery_fixture(); row["observed"]["early_response_characterization"]["attempts"][20]["client"] = {"status": 0}; variants.append(row)
        row = self.known_delivery_fixture(original_pass=True); row["observed"]["edge_response_header_count"] = 2; variants.append(row)
        for row in variants:
            self.assertFalse(known_defect_eligible(row))
            classify(row, "origin")
            self.assertEqual(row["verdict"], "fail")

    def test_observed_original_pass_remains_known_and_visible_for_review(self):
        row = self.known_delivery_fixture(original_pass=True)
        classify(row, "origin")
        self.assertEqual(row["verdict"], "known_defect")
        detail = row["known_defect_detail"]
        self.assertTrue(detail["review_flags"])
        text = summary_markdown({"verdict": "pass", "acceptance_profile": "origin", "p3_delivery": [
            {**detail, "disposition": "KNOWN-DEFECT", "region": "sg", "lane": "candidate"}]})
        self.assertIn("P3-DELIVERY", text)
        self.assertIn("REVIEW", text)
        self.assertIn("0/5", text)

    def test_comparison_revalidates_known_defect_and_rejects_mixed_profiles(self):
        row = self.known_delivery_fixture()
        classify(row, "origin")
        report = {"verdict": "pass", "acceptance_profile": "origin", "expected_case_count": 1,
                  "source_sha": "a" * 40, "config_hashes": {"edge": {"semantic_sha256": "same"}}, "cases": [row]}
        with tempfile.TemporaryDirectory() as directory:
            for region in ("sg", "jp"):
                for lane in ("main", "candidate"):
                    Path(directory, region + "-" + lane + ".json").write_text(json.dumps(report))
            result = compare(directory)
            self.assertEqual(result["verdict"], "pass")
            self.assertEqual(result["known_defect_count"], 2)
            self.assertEqual(len(result["p3_delivery"]), 4)
            changed = copy.deepcopy(report); changed["cases"][0]["oracle_delta"]["executions"] = 1
            Path(directory, "jp-candidate.json").write_text(json.dumps(changed))
            with self.assertRaisesRegex(ValueError, "missing_or_failed_cases"):
                compare(directory)
            changed = copy.deepcopy(report); changed["acceptance_profile"] = "p3"
            Path(directory, "jp-candidate.json").write_text(json.dumps(changed))
            with self.assertRaisesRegex(ValueError, "acceptance_profile_mismatch"):
                compare(directory)

    def test_strict_p3_requires_actual_delivery_even_if_raw_verdict_claims_pass(self):
        row = self.known_delivery_fixture(original_pass=True)
        row["checks"] = {"all_claimed_green": True}
        row["verdict"] = "pass"
        self.assertFalse(case_acceptable(row, "p3"))
        observed = row["observed"]
        for attempt in observed["early_response_characterization"]["attempts"]:
            attempt["client"] = {key: value for key, value in observed.items() if key not in ("early_response_characterization", "edge_access_metadata")}
        self.assertTrue(case_acceptable(row, "p3"))

    def test_diagnostic_reader_does_not_close_socket_before_peer_close_observation(self):
        connection = MagicMock()
        connection.keep_socket_after_reader_close = True
        view = BIOConnection.makefile(connection)
        view.close()
        connection.close.assert_not_called()

    def test_empty_control_and_error_phase_do_not_change_original_post(self):
        spec = {"host": "127.0.0.1", "port": 9443, "tls": False, "key": "synthetic",
                "protocol": "messages", "size": 0, "empty_body": True, "path": "/_fixture/edge-error"}
        fake = MagicMock()
        with patch("client.socket.create_connection", return_value=fake), patch("client.http.client.HTTPResponse", side_effect=ConnectionResetError):
            observed = raw_request(spec)
        header = fake.sendall.call_args_list[0].args[0]
        self.assertTrue(header.startswith(b"POST /_fixture/edge-error HTTP/1.1\r\n"))
        self.assertIn(b"Content-Length: 0\r\n", header)
        self.assertIn(b"Connection: close\r\n", header)
        self.assertEqual(observed["encoded_bytes"], 0)
        self.assertEqual(observed["transport_error_phase"], "response-headers-read")
        fake = MagicMock()
        with patch("client.socket.create_connection", return_value=fake), patch("client.http.client.HTTPResponse", side_effect=ConnectionResetError):
            original = raw_request({**spec, "size": 4096, "empty_body": False})
        self.assertIn(b"Content-Length: 4096\r\n", fake.sendall.call_args_list[0].args[0])
        self.assertEqual(original["sent_body_bytes"], 4096)

    def test_persistence_requires_matching_edge_origin_ids_and_actual_error_row(self):
        headers = {"request_id": "origin-fixture", "client_request_id": "client-fixture"}
        edge = "220e8400-e29b-11d4-a716-446655440000"
        row = {**headers, "edge_id": edge, "has_error_row": True}
        self.assertTrue(all(persistence_checks({"error_rows": 1, "rows": [row]}, headers, edge).values()))
        for changed in ({"edge_id": "client-forged"}, {"client_request_id": "other-client"}, {"has_error_row": False}):
            self.assertFalse(all(persistence_checks({"error_rows": 1, "rows": [{**row, **changed}]}, headers, edge).values()))
        self.assertFalse(all(persistence_checks({"error_rows": 0, "rows": [row]}, headers, edge).values()))
        self.assertFalse(all(persistence_checks({"error_rows": 1, "rows": []}, headers, edge).values()))
        self.assertFalse(all(persistence_checks({"error_rows": 1, "rows": [row]}, headers, "").values()))

    def test_success_requires_native_protocol_and_minted_header(self):
        minted = "a3abca47-3e05-4ec5-8bbf-21b563b6f2af"
        observed = {**self.observation(minted), "protocol_valid": True}
        self.assertTrue(all(correlation_checks(observed, "minted", True, True).values()))
        self.assertFalse(all(correlation_checks({**observed, "protocol_valid": False}, "minted", True, True).values()))


if __name__ == "__main__":
    unittest.main()
