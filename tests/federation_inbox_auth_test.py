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

    def test_rfc9421_authorized_fetch_get_omits_content_digest_but_post_requires_it(self):
        source = (ROOT / "worker" / "federation.ts").read_text(encoding="utf-8")
        self.assertIn('if(modern.contentDigest)modernHeaders.set("Content-Digest",modern.contentDigest);', source)
        post = source.split('const modern=await signHttpMessageRequest({url:inbox,method:"POST"', 1)[1].split("if (response.status>=200", 1)[0]
        self.assertIn('if(!modern.contentDigest)throw new Error("RFC9421 POST signature is missing Content-Digest");', post)
        self.assertIn('"content-digest":modern.contentDigest', post)


if __name__ == "__main__":
    unittest.main()
