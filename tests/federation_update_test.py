import unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]


class FederationUpdateInteropTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.runtime = (ROOT / "worker" / "federation.ts").read_text(encoding="utf-8")
        cls.ui = (ROOT / "src" / "federation.tsx").read_text(encoding="utf-8")
        protocol_candidates = [
            ROOT / "federation-protocol" / "src" / "index.js",
            ROOT.parent / "federation" / "src" / "index.js",
        ]
        protocol_path = next((path for path in protocol_candidates if path.is_file()), None)
        if protocol_path is None:
            raise AssertionError("The pinned federation protocol checkout is required for Update conformance tests")
        cls.protocol = protocol_path.read_text(encoding="utf-8")

    def test_inbound_update_is_restricted_to_signing_actors_own_note(self):
        self.assertIn('activity.type === "Update" && activity.object?.type === "Note"', self.runtime)
        self.assertIn('WHERE object_id=? AND actor_url=? AND deleted=0', self.runtime)
        self.assertIn('note.attributedTo', self.protocol)

    def test_visibility_downgrade_removes_public_note_material(self):
        self.assertIn("if (!isPublicAddressed(note))", self.runtime)
        self.assertIn("visibility='followers',content_html='',content_text='',attachments_json='[]'", self.runtime)

    def test_remote_media_urls_reach_the_ui_for_safe_origin_previews(self):
        self.assertIn('url:a.url,storage:"remote-reference"', self.runtime)
        self.assertIn('referrerPolicy="no-referrer"', self.ui)
        self.assertIn('attachment.type==="Document"&&/^image\//i.test(attachment.mediaType)', self.ui)

    def test_public_note_update_refreshes_content_and_attachments(self):
        self.assertIn("content_html=?,content_text=?,canonical_url=COALESCE(?,canonical_url),in_reply_to=COALESCE(?,in_reply_to),visibility='public',attachments_json=?,deleted=0", self.runtime)

    def test_outbound_edit_preserves_object_id_and_sends_update(self):
        self.assertIn('note.id = existing.object_id', self.runtime)
        self.assertIn('type:"Update", actor:account.actor_url', self.runtime)
        self.assertIn('await deliverToFollowers(env,user.id,activity)', self.runtime)

    def test_mastodon_authorized_fetch_uses_the_actual_local_recipient_key(self):
        self.assertIn('method:"GET",bodyBytes:new Uint8Array(),keyId:signer.keyId', self.runtime)
        self.assertIn('if(signed.digest)headers.set("Digest",signed.digest)', self.runtime)
        self.assertIn('async function remoteFetchSignerForInbound', self.runtime)
        self.assertIn("f.remote_actor_url=? AND f.direction IN (\'outbound\',\'inbound\') AND f.status=\'accepted\'", self.runtime)
        self.assertIn('resolveRemoteActor(actorId, keyId, signer)', self.runtime)
        self.assertIn('const signer=await remoteFetchSignerForUser(env,user.id,services)', self.runtime)

    def test_update_retries_reuse_the_stored_activity_id_for_idempotent_delivery(self):
        self.assertIn("SELECT object_id,content_html,canonical_url,activity_json", self.runtime)
        self.assertIn('if(previous.type==="Update")recipientsQueued=await deliverToFollowers(env,user.id,previous)', self.runtime)
        self.assertIn("in_reply_to=COALESCE(?,in_reply_to)", self.runtime)

    def test_member_can_resync_edited_blogger_post(self):
        self.assertIn("Sync latest edits", self.ui)
        self.assertIn("syncPost(p.post_key)", self.ui)


if __name__ == "__main__":
    unittest.main()
