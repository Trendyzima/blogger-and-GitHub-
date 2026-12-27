import unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]


class FederationUpdateInteropTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.runtime = (ROOT / "worker" / "federation.ts").read_text(encoding="utf-8")
        cls.ui = (ROOT / "src" / "federation.tsx").read_text(encoding="utf-8")
        cls.media_policy = (ROOT / "worker" / "federated-media-ingestion.ts").read_text(encoding="utf-8")
        cls.protocol = cls.runtime

    def test_webfinger_profile_queries_join_optional_branding_table(self):
        # Both username-based WebFinger lookup and immutable actor lookup select
        # the optional member avatar. Keep their LEFT JOINs aligned with D1 schema.
        join = "LEFT JOIN member_profile_branding pb ON pb.user_id=u.id"
        avatar = "COALESCE(pb.avatar_url,u.avatar_url) AS avatar_url"
        self.assertGreaterEqual(self.runtime.count(join), 2)
        self.assertGreaterEqual(self.runtime.count(avatar), 2)
        schema = (ROOT / "worker" / "schema.sql").read_text(encoding="utf-8")
        self.assertIn("CREATE TABLE IF NOT EXISTS member_profile_branding", schema)

    def test_worker_deployment_verifies_webfinger_lookup_after_deploy(self):
        workflow = (ROOT / ".github" / "workflows" / "deploy-worker.yml").read_text(encoding="utf-8")
        self.assertIn('const webfingerProbe = "ci-probe-" + crypto.randomUUID()', workflow)
        self.assertIn('webfingerData.error !== "Federated account not found"', workflow)

    def test_inbound_update_is_restricted_to_signing_actors_own_note(self):
        self.assertIn('activity.type === "Update" && activity.object?.type === "Note"', self.runtime)
        self.assertIn('WHERE object_id=? AND actor_url=? AND deleted=0', self.runtime)
        self.assertIn("actorUrl: account.actor_url, postId:", self.protocol)
        self.assertIn("actorUrl: account.actor_url, activityId:", self.protocol)
        self.assertNotIn("bindStableActorIdentity", self.protocol)

    def test_visibility_downgrade_removes_public_note_material(self):
        self.assertIn("if (!isPublicAddressed(note))", self.runtime)
        self.assertIn("visibility='followers',content_html='',content_text='',attachments_json='[]'", self.runtime)

    def test_remote_media_stays_on_origin_and_loads_only_after_member_consent(self):
        self.assertIn("federatedMediaReference(item)", self.runtime)
        self.assertIn("applyVerifiedImportedMedia", self.runtime)
        self.assertIn('storage: "remote-reference" as const', self.media_policy)
        self.assertIn('storagePolicy: "remote-origin" as const', self.media_policy)
        self.assertIn("importRequired: false", self.media_policy)
        self.assertIn("canImportOnRequest: true", self.media_policy)
        self.assertIn('storage:"blogger",storagePolicy:"member-owned-copy",importRequired:false', self.runtime)
        self.assertIn('referrerPolicy="no-referrer"', self.ui)
        self.assertIn(r'attachment.type==="Document"&&/^image\//i.test(attachment.mediaType)', self.ui)
        self.assertIn("loadedRemoteMedia[attachment.url]", self.ui)
        self.assertIn("Load remote image", self.ui)

    def test_public_note_update_refreshes_content_and_attachments(self):
        self.assertIn("content_html=?,content_text=?,canonical_url=COALESCE(?,canonical_url),in_reply_to=COALESCE(?,in_reply_to),visibility='public',attachments_json=?,deleted=0", self.runtime)

    def test_outbound_edit_preserves_object_id_and_sends_update(self):
        self.assertIn('note.id = existing.object_id', self.runtime)
        self.assertIn('buildUpdate({ origin:origin(env), username:account.username, actorUrl:account.actor_url, activityId:id("update"), object:note })', self.runtime)
        self.assertIn('await deliverToFollowers(env,user.id,activity)', self.runtime)

    def test_mastodon_authorized_fetch_uses_the_actual_local_recipient_key(self):
        self.assertIn('method:"GET",bodyBytes:new Uint8Array(),keyId:signer.keyId', self.runtime)
        self.assertIn('if(signed.digest)headers.set("Digest",signed.digest)', self.runtime)
        self.assertIn('async function remoteFetchSignerForInbound', self.runtime)
        self.assertIn("f.remote_actor_url=? AND f.direction IN (\'outbound\',\'inbound\') AND f.status=\'accepted\'", self.runtime)
        self.assertIn('resolveRemoteActor(actorId, keyId, signer)', self.runtime)
        self.assertIn('getSignatureKeyId(request)', self.runtime)
        self.assertIn('signHttpMessageRequest', self.runtime)
        self.assertIn('response.status===400||response.status===401', self.runtime)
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
