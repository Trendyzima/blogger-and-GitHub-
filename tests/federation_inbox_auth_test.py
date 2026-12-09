import unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]


class FederationInboxAuthenticationTests(unittest.TestCase):
    def test_missing_or_malformed_signatures_are_classified_as_auth_failures(self):
        source = (ROOT / "worker" / "federation.ts").read_text(encoding="utf-8")
        self.assertIn("class FederationAuthenticationError extends Error", source)
        self.assertIn('catch{throw new FederationAuthenticationError("Missing or malformed ActivityPub signature")}', source)
        self.assertIn('catch{throw new FederationAuthenticationError("ActivityPub signature verification failed")}', source)

    def test_inbox_returns_401_for_signature_failures_not_generic_500(self):
        source = (ROOT / "worker" / "federation.ts").read_text(encoding="utf-8")
        self.assertIn('catch(error){if(error instanceof FederationAuthenticationError)return json({error:error.message},401);throw error}', source)

    def test_unrelated_remote_resolution_failures_are_not_misreported_as_auth_failures(self):
        source = (ROOT / "worker" / "federation.ts").read_text(encoding="utf-8")
        block = source.split("async function resolveSignedActor", 1)[1].split("async function queueAccept", 1)[0]
        self.assertIn("const resolved = await resolveRemoteActor(actorId, keyId, signer)", block)
        self.assertLess(block.index("const resolved = await resolveRemoteActor"), block.index("try{verified=await verifyHttpSignature"))
        self.assertNotIn("try{const resolved = await resolveRemoteActor", block)


if __name__ == "__main__":
    unittest.main()
