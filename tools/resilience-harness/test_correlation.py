import unittest

from harness import correlation_checks
from topology import configs


class CorrelationTests(unittest.TestCase):
    def observation(self, edge):
        return {"native_error_valid": True, "correlation_headers": {"request_id": "origin-fixture", "ag_edge_id": edge}}

    def test_public_overwrite_is_independent_of_origin_body_echo(self):
        forged = "110e8400-e29b-11d4-a716-446655440000"
        minted = "a3abca47-3e05-4ec5-8bbf-21b563b6f2af"
        self.assertTrue(all(correlation_checks(self.observation(minted), "minted", True).values()))
        self.assertFalse(all(correlation_checks(self.observation(forged), "minted", True).values()))
        self.assertFalse(all(correlation_checks(self.observation("client-text"), "minted", True).values()))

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
        probe = servers["edge-id-fixture"]["routes"][0]["handle"]
        self.assertNotEqual(original[0]["handler"], "headers")
        self.assertEqual(probe[0]["request"]["set"]["X-AG-Edge-Id"], ["{http.request.uuid}"])
        self.assertEqual(probe[1:], original)


if __name__ == "__main__":
    unittest.main()
