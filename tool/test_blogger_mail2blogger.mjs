import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import {
  buildMail2BloggerMimeMessage,
  normalizeMail2BloggerAddress,
  safeMailAttachmentFilename,
  MAIL2BLOGGER_IMAGE_MAX_BYTES
} from "../worker/blogger-mail2blogger.ts";

const png = Uint8Array.from([0x89,0x50,0x4e,0x47,0x0d,0x0a,0x1a,0x0a]);
const marker = "testagram-upload-0123456789abcdef0123";

test("Mail2Blogger accepts only the member's Blogger email-to-post address", () => {
  assert.equal(normalizeMail2BloggerAddress("  member.secretword@blogger.com "), "member.secretword@blogger.com");
  assert.equal(normalizeMail2BloggerAddress("member@gmail.com"), null);
  assert.equal(normalizeMail2BloggerAddress("blogger.com"), null);
  assert.equal(normalizeMail2BloggerAddress("member@blogger.com"), null);
  assert.equal(normalizeMail2BloggerAddress("member.secretword@blogger.com\r\nBcc:evil@example.com"), null);
});

test("MIME message includes a Blogger Mail2Blogger image attachment and unique draft marker", () => {
  const raw = buildMail2BloggerMimeMessage({
    to: "member.secretword@blogger.com",
    marker,
    filename: "profile.png",
    mimeType: "image/png",
    bytes: png
  });
  assert.ok(raw.includes("MIME-Version: 1.0"));
  const message = raw;
  assert.ok(message.includes("To: member.secretword@blogger.com"));
  assert.ok(message.includes("Subject: Testagram upload " + marker));
  assert.ok(message.includes("Content-Type: multipart/mixed"));
  assert.ok(message.includes("Content-Type: image/png; name=\"profile.png\""));
  assert.ok(message.includes("Content-Disposition: attachment; filename=\"profile.png\""));
  assert.ok(message.includes("iVBORw0KGgo="));
  assert.ok(message.includes("#end"));
  assert.ok(message.includes("\r\n"));
  assert.ok(!message.includes("Bcc:"));
});

test("large attachment base64 survives chunk boundaries without padding corruption", () => {
  const large = new Uint8Array(80_000);
  large.set(png);
  large.fill(0x5a, png.length);
  const raw = buildMail2BloggerMimeMessage({
    to: "member.secretword@blogger.com", marker, filename: "large.png", mimeType: "image/png", bytes: large
  });
  const message = raw;
  const boundary = "--testagram_" + marker;
  const attachmentPart = message.split(boundary)[2];
  const payload = attachmentPart.split("\r\n\r\n")[1].split("\r\n--")[0].replace(/\r\n/g, "");
  assert.deepEqual(Buffer.from(payload, "base64"), Buffer.from(large));
});

test("Mail2Blogger message builder rejects unsupported media, bad signatures and unsafe markers", () => {
  const base = { to:"member.secretword@blogger.com", marker, filename:"x.png", mimeType:"image/png", bytes:png };
  assert.throws(() => buildMail2BloggerMimeMessage({...base, mimeType:"video/mp4"}), /images only/);
  assert.throws(() => buildMail2BloggerMimeMessage({...base, mimeType:"image/webp"}), /images only/);
  assert.throws(() => buildMail2BloggerMimeMessage({...base, mimeType:"image/avif"}), /images only/);
  assert.throws(() => buildMail2BloggerMimeMessage({...base, bytes:Uint8Array.from([0,1,2,3])}), /bytes do not match/);
  assert.throws(() => buildMail2BloggerMimeMessage({...base, marker:"bad-marker"}), /marker/);
  assert.throws(() => buildMail2BloggerMimeMessage({...base, to:"attacker@example.com"}), /Blogger Post using email/);
  assert.throws(() => buildMail2BloggerMimeMessage({...base, bytes:new Uint8Array(MAIL2BLOGGER_IMAGE_MAX_BYTES+1)}), /3 MB/);
});

test("attachment filenames are bounded and cannot inject MIME headers", () => {
  const safe = safeMailAttachmentFilename('../avatar"\r\nBcc:evil.png');
  assert.ok(safe.length <= 120);
  assert.ok(!safe.includes("\r"));
  assert.ok(!safe.includes("\n"));
  assert.ok(!safe.includes('"'));
  assert.ok(!safe.includes("/"));
});


test("Worker scopes Gmail sending to the authenticated member and encrypts both secrets", () => {
  const worker = readFileSync(new URL("../worker/index.ts", import.meta.url), "utf8");
  assert.match(worker, /https:\/\/www\.googleapis\.com\/auth\/gmail\.send/);
  assert.match(worker, /isSameVerifiedGoogleIdentity/);
  assert.match(worker, /encrypt\(refreshToken,e\)/);
  assert.ok(worker.includes("SELECT encrypted_refresh_token,granted_scopes,google_sub,google_email FROM blogger_mail_credentials WHERE user_id=?")&&worker.includes("identity.sub!==linkedGoogleSub")&&worker.includes("!==linkedGoogleEmail")&&worker.includes("identity.email_verified!==true"),"Mail2Blogger must re-verify its separately linked Gmail sender identity rather than assume it matches the Testagram sign-in account");
  assert.match(worker, /google_sub=excluded\.google_sub,google_email=excluded\.google_email/);
  assert.match(worker, /encrypt\(address,e\)/);
  assert.match(worker, /DELETE FROM blogger_mail_credentials WHERE user_id=\?/);
  const settingsRoute = worker.slice(worker.indexOf('if(p==="/api/media/mail2blogger-settings"'), worker.indexOf('if(p==="/api/media/upload-session"'));
  const getRoute = settingsRoute.slice(settingsRoute.indexOf('if(r.method==="GET"){'), settingsRoute.indexOf('if(r.method==="PUT"){'));
  assert.match(getRoute, /configured:!!settings/);
  assert.doesNotMatch(getRoute, /encrypted_email_address|emailAddress:/);
});

test("Worker bounds local images, validates signatures and never treats email acceptance as verification", () => {
  const worker = readFileSync(new URL("../worker/index.ts", import.meta.url), "utf8");
  const uploadStart = worker.indexOf('if(p==="/api/media/upload"&&r.method==="POST"){');
  const uploadEnd = worker.indexOf('if(p==="/api/media/upload-status"&&r.method==="GET"){', uploadStart);
  const route = worker.slice(uploadStart, uploadEnd);
  assert.match(route, /readBoundedRequestBody/);
  assert.match(route, /file\.arrayBuffer\(\)/);
  assert.match(route, /bloggerMediaSignatureMatches/);
  assert.match(route, /MAIL2BLOGGER_IMAGE_MAX_BYTES/);
  assert.match(route, /gmail\.googleapis\.com\/upload\/gmail\/v1\/users\/me\/messages\/send\?uploadType=media/);
  assert.match(route, /emailAccepted:true/);
  assert.doesNotMatch(route, /binaryUploaded:true/);
  assert.doesNotMatch(route, /video\/mp4|video\/webm|video\/ogg/);
});

test("Mail2Blogger reconciliation requires one exact draft marker and detects accidental immediate publication", () => {
  const worker = readFileSync(new URL("../worker/index.ts", import.meta.url), "utf8");
  const start = worker.indexOf("async function reconcileMail2BloggerUploadJob");
  const end = worker.indexOf("function bloggerCommentText", start);
  const helper = worker.slice(start, end);
  assert.match(helper, /includes\(marker\)/);
  assert.match(helper, /drafts\.length>1/);
  assert.match(helper, /published\.length===1/);
  assert.match(helper, /mail2blogger_published_immediately/);
  assert.match(helper, /reconcileMediaUploadJob/);
  assert.match(helper, /job\.provider_post_id/);
  assert.match(helper, /status='unknown'/);
});


test("all local image surfaces share the direct Blogger orchestrator", () => {
  const main = readFileSync(new URL("../src/main.tsx", import.meta.url), "utf8");
  const avatar = readFileSync(new URL("../src/ProfileAvatarUpload.tsx", import.meta.url), "utf8");
  const picker = readFileSync(new URL("../src/BloggerMediaPicker.tsx", import.meta.url), "utf8");
  assert.match(main, /BloggerMediaPicker/);
  assert.match(main, /Media library photo/);
  assert.match(main, /Media library video/);
  assert.match(main, /Testagram post photo/);
  assert.match(main, /purpose="Threaded reply attachment"/);
  assert.match(main, /purpose="Threaded reply video"/);
  assert.match(main, /purpose="Testagram post photos" mediaType="image"/);
   assert.match(main, /purpose="Testagram post video" mediaType="video"/);
  assert.match(avatar, /BloggerMediaPicker/);
  assert.match(picker, /prepareBloggerMediaUpload/);
  assert.match(picker, /verifyBloggerMediaUpload/);
  assert.match(picker, /Upload image to Blogger/);
});


test("scheduled reconciliation covers every member Mail2Blogger job, not only Federation imports", () => {
  const worker = readFileSync(new URL("../worker/index.ts", import.meta.url), "utf8");
  const start = worker.indexOf("async function reconcileMail2BloggerUploads");
  const end = worker.indexOf("async function notifyUser", start);
  const helper = worker.slice(start, end);
  assert.match(helper, /SELECT \* FROM media_upload_jobs/);
  assert.match(helper, /ingestion_method='mail2blogger'/);
  assert.match(helper, /status IN \('unknown','verifying'\)/);
  assert.doesNotMatch(helper, /federated_media_import_jobs/);
  assert.match(worker, /reconcileMail2BloggerUploads\(e\)/);
  assert.match(worker, /Background member Mail2Blogger reconciliation/);
});

test("Mail2Blogger reconciliation follows multiple Blogger pages with a bounded scan", () => {
  const worker = readFileSync(new URL("../worker/index.ts", import.meta.url), "utf8");
  const start = worker.indexOf("async function reconcileMail2BloggerUploadJob");
  const end = worker.indexOf("function bloggerCommentText", start);
  const helper = worker.slice(start, end);
  assert.match(helper, /for\(let page=0;page<10;page\+\+\)/);
  assert.match(helper, /nextPageToken/);
  assert.match(helper, /if\(!pageToken\)break/);
});
