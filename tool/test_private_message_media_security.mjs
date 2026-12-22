import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const read = path => readFileSync(path, "utf8");
const worker = read("worker/index.ts");
const schema = read("worker/schema.sql");
const deviceMigration = read("worker/migrations/20261210_testagram_media_devices.sql");
const dmUi = read("src/direct-messages.tsx");
const mediaEncryption = read("src/media-encryption.ts");
const keyEnvelope = read("src/media-key-envelope.ts");
const deviceVault = read("src/media-device-vault.ts");
const design = read("docs/PRIVATE_MESSAGE_MEDIA_SECURITY.md");

function directMessageRoute() {
  const start = worker.indexOf('if(p==="/api/messages"&&(r.method==="GET"||r.method==="POST")){');
  const end = worker.indexOf('if(p==="/api/search"', start + 1);
  assert.ok(start >= 0, "direct-message route must exist");
  assert.ok(end > start, "direct-message route must have a bounded body");
  return worker.slice(start, end);
}

test("direct-message UI remains text-only until private attachment delivery is implemented", () => {
  assert.match(dmUi, /type ThreadMessage\s*=\s*\{[^}]*deleted_at\?:string\|null/s);
  assert.doesNotMatch(dmUi, /mediaAssetId|media_asset_id|media_url|attachmentUrl|attachmentId/);
  assert.doesNotMatch(dmUi, /type=["']file["']/i);
  assert.match(dmUi, /Message history is protected · secure sending is not ready/);
  assert.match(dmUi, /Secure messaging unavailable/);
});

test("direct-message Worker preserves legacy reads but rejects all new plaintext sends", () => {
  const route = directMessageRoute();
  assert.ok(route.includes('if(r.method==="GET"){'), "legacy GET history remains available");
  assert.match(route, /SELECT id,sender_id,recipient_id,strftime\(\x27%Y-%m-%dT%H:%M:%fZ\x27,created_at\) AS created_at,CASE WHEN read_at IS NULL THEN NULL ELSE strftime\(\x27%Y-%m-%dT%H:%M:%fZ\x27,read_at\) END AS read_at FROM direct_messages/, "thread reads expose metadata only with RFC 3339 timestamps");
  assert.ok(route.includes("SELECT m.id,m.sender_id,m.recipient_id,strftime('%Y-%m-%dT%H:%M:%fZ',m.created_at) AS created_at,other.id AS user_id"), "inbox reads expose metadata only with RFC 3339 timestamps");
  assert.doesNotMatch(route, /decryptMessage|body:await/, "legacy message plaintext must never be decrypted for browser delivery");
  assert.ok(route.includes('code:"E2EE_NOT_READY"},503'), "new plaintext sends fail closed");
  assert.doesNotMatch(route, /r\\.json\\(\\) as \\{toUserId\\?:string;body\\?:string\\}/);
  assert.doesNotMatch(route, /encryptMessage\\(body,e\\)/);
  assert.doesNotMatch(route, /INSERT INTO direct_messages/);
  assert.doesNotMatch(route, /await notifyUser/);
  assert.doesNotMatch(route, /media_assets|media_url|mediaAssetId|attachment|upload-session|key_envelope/i);
});

test("public image upload uses bounded, owner-authorized Mail2Blogger delivery rather than an undocumented Blogger upload API", () => {
  const start = worker.indexOf('if(p==="/api/media/upload"&&r.method==="POST"){');
  const end = worker.indexOf('if(p==="/api/media/upload-status"', start + 1);
  assert.ok(start >= 0 && end > start, "media upload route must remain bounded and present");
  const route = worker.slice(start, end);
  assert.match(route, /readBoundedRequestBody\(r,MAIL2BLOGGER_IMAGE_MAX_BYTES/);
  assert.match(route, /bloggerMediaSignatureMatches\(mimeType/);
  assert.match(route, /connected_blogs WHERE blog_id=\? AND user_id=\?/);
  assert.match(route, /blogger_mail2blogger_settings WHERE user_id=\? AND blog_id=\?/);
  assert.match(route, /gmail\.send/);
  assert.match(route, /gmail\.googleapis\.com\/upload\/gmail\/v1\/messages\/send|gmail\.googleapis\.com\/upload\/gmail\/v1\/users\/me\/messages\/send/);
  assert.doesNotMatch(route, /blogger\.googleapis\.com\/upload/);
  assert.doesNotMatch(route, /verifyBloggerMediaReference/);
});

test("device and encryption primitives are not mistaken for a complete DM attachment protocol", () => {
  assert.ok(mediaEncryption.includes("view.setBigUint64(12, BigInt(file.size), false)"));
  assert.ok(mediaEncryption.includes("header.set(mime, FIXED_HEADER_BYTES)"));
  assert.ok(keyEnvelope.includes("ECDH-P256/HKDF-SHA256/AES-256-GCM"));
  assert.ok(keyEnvelope.includes('assetId + ":" + deviceId'));
  assert.ok(deviceVault.includes("existing.privateKey.extractable === false"));
  assert.match(worker, /SELECT device_id,public_key_jwk,key_fingerprint,created_at,updated_at FROM testagram_media_devices WHERE user_id=\? AND status='active'/);
  assert.doesNotMatch(directMessageRoute(), /testagram_media_devices|media_key_envelopes/i);
});

test("schema does not expose a partial private-message attachment table without the required protocol", () => {
  assert.match(schema, /CREATE TABLE IF NOT EXISTS direct_messages/);
  assert.match(deviceMigration, /CREATE TABLE IF NOT EXISTS testagram_media_devices/);
  assert.doesNotMatch(schema, /CREATE TABLE IF NOT EXISTS direct_message_media(?:\s|\()/i);
  assert.doesNotMatch(schema, /CREATE TABLE IF NOT EXISTS direct_message_media_key_envelopes(?:\s|\()/i);
});

test("security design documents the storage, key-binding and release blockers", () => {
  assert.match(design, /byte-preserving ciphertext object store/i);
  assert.match(design, /conversation ID, message ID, attachment ID/i);
  assert.match(design, /Blogger image optimization/i);
  assert.match(design, /No alternate permanent object store/i);
  assert.match(design, /copied link/i);
  assert.match(design, /text-only direct messaging/i);
});
