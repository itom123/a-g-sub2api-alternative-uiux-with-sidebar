import json
import socket
import threading
import unittest

from h2.config import H2Configuration
from h2.connection import H2Connection
from h2.events import DataReceived, RequestReceived, StreamEnded
from h2.settings import SettingCodes
from hpack import Encoder

from fixtures import completion
from h2_client import h2_request, request_headers


class HeaderProbeTests(unittest.TestCase):
    def test_decoded_list_budget_is_exact_and_encoded_block_is_bounded(self):
        for total in (15360, 31744, 73728):
            fields = request_headers({"port": 8443, "key": "synthetic", "header_size": total}, 4096)
            self.assertEqual(sum(len(name) + len(value) + 32 for name, value in fields), total)
            self.assertLess(max(len(value) for _, value in fields), 16384)
            self.assertLess(len(Encoder().encode(fields)), 16384)

    def serve(self, goaway=False):
        listener = socket.socket()
        listener.bind(("127.0.0.1", 0))
        listener.listen()
        errors = []

        def worker():
            try:
                sock, _ = listener.accept()
                with sock:
                    sock.settimeout(3)
                    session = H2Connection(config=H2Configuration(client_side=False, header_encoding="utf-8"))
                    session.local_settings[SettingCodes.MAX_HEADER_LIST_SIZE] = 16384
                    session.initiate_connection()
                    sock.sendall(session.data_to_send())
                    total = None
                    buffer = bytearray()
                    preface_seen = False
                    while True:
                        wire = sock.recv(65536)
                        if not wire:
                            break
                        buffer.extend(wire)
                        events = []
                        if not preface_seen:
                            if len(buffer) < 24:
                                continue
                            events += session.receive_data(bytes(buffer[:24]))
                            del buffer[:24]
                            preface_seen = True
                        while len(buffer) >= 9:
                            size = int.from_bytes(buffer[:3], "big") + 9
                            if len(buffer) < size:
                                break
                            # Decode one frame at a time so a Settings ACK cannot
                            # reset the fixture's generous parser midway through
                            # a coalesced read. The advertised policy is still16KiB;
                            # the application returns431 after decoding its list.
                            session.decoder.max_header_list_size = 1024 * 1024
                            events += session.receive_data(bytes(buffer[:size]))
                            del buffer[:size]
                        finished = False
                        for event in events:
                            if isinstance(event, RequestReceived):
                                total = sum(len(name) + len(value) + 32 for name, value in event.headers)
                            elif isinstance(event, DataReceived):
                                session.acknowledge_received_data(event.flow_controlled_length, event.stream_id)
                            elif isinstance(event, StreamEnded):
                                if goaway:
                                    session.close_connection(error_code=1)
                                else:
                                    status = 200 if total <= 16384 else 431
                                    payload = json.dumps(completion("chat")).encode() if status == 200 else b"431 Request Header Fields Too Large"
                                    session.send_headers(event.stream_id, [(":status", str(status)), ("content-length", str(len(payload)))])
                                    session.send_data(event.stream_id, payload, end_stream=True)
                                finished = True
                        pending = session.data_to_send()
                        if pending:
                            sock.sendall(pending)
                        if finished:
                            break
            except Exception as exc:
                errors.append(type(exc).__name__)
            finally:
                listener.close()

        address = listener.getsockname()
        thread = threading.Thread(target=worker, daemon=True)
        thread.start()
        return address, thread, errors

    def test_receives_native_success_and_real_431_beyond_peer_setting(self):
        for total, status in ((15360, 200), (73728, 431)):
            address, thread, errors = self.serve()
            result = h2_request({"host": address[0], "port": address[1], "tls": False,
                                 "server_name": "edge.test", "key": "synthetic", "size": 4096, "header_size": total})
            thread.join(timeout=4)
            self.assertFalse(thread.is_alive())
            self.assertEqual(errors, [])
            self.assertEqual(result["status"], status, result)
            self.assertEqual(result["http_version"], "2")
            self.assertEqual(result["request_header_list_bytes"], total)
            self.assertEqual(result["request_header_frame_count"], 1)
            if status == 200:
                self.assertTrue(result["protocol_valid"])
            else:
                self.assertEqual(result["body_class"], "go-431-literal")

    def test_protocol_goaway_is_observed_without_inventing_a_431(self):
        address, thread, errors = self.serve(goaway=True)
        result = h2_request({"host": address[0], "port": address[1], "tls": False,
                             "server_name": "edge.test", "key": "synthetic", "size": 4096, "header_size": 15360})
        thread.join(timeout=4)
        self.assertEqual(errors, [])
        self.assertEqual(result["status"], 0)
        self.assertEqual(result["h2_rejection_frame"], "GOAWAY")
        self.assertEqual(result["h2_error_code"], 1)


if __name__ == "__main__":
    unittest.main()
