import assert from "node:assert/strict";
import {
  BLOGGER_MAIL2BLOGGER_MAX_BYTES,
  fetchBloggerImportImage,
  federatedMediaFingerprint,
  findMatchingFederatedAttachment,
  federatedMediaReference,
  normalizeFederatedAttachment,
  planFederatedMediaImport
} from "../worker/federated-media-ingestion.ts";

const jpeg = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10]);

const image = normalizeFederatedAttachment({
  type: "Image",
  mediaType: "image/jpeg",
  url: { href: "https://media.example.social/files/original/abc.jpg", width: 1200, height: 800 },
  name: "original photograph",
  blurhash: "LEHV6nWB2yk8pyo0adR*.7kCMdnj"
});
assert.equal(image.mediaType, "image/jpeg");
assert.equal(image.name, "original photograph");

const linkedImage = normalizeFederatedAttachment({
  type: "Document",
  mediaType: "image/png",
  url: [{ type: "Link", href: "https://media.example.social/files/linked.png" }]
});

assert.equal(linkedImage.url, "https://media.example.social/files/linked.png");

const remoteReference = federatedMediaReference(image);
assert.deepEqual(remoteReference, {
  type: "Image",
  mediaType: "image/jpeg",
  url: "https://media.example.social/files/original/abc.jpg",
  name: "original photograph",
  width: 1200,
  height: 800,
  blurhash: "LEHV6nWB2yk8pyo0adR*.7kCMdnj",
  storage: "remote-reference",
  storagePolicy: "remote-origin",
  importRequired: false,
  canImportOnRequest: true
});
assert.equal(Object.hasOwn(remoteReference, "bytes"), false);
assert.equal(Object.hasOwn(remoteReference, "content"), false);
const unsafeDimensions = normalizeFederatedAttachment({
  type: "Image",
  mediaType: "image/jpeg",
  url: "https://media.example.social/files/unsafe-dimensions.jpg",
  width: 999999,
  height: -4
});
assert.equal(Object.hasOwn(unsafeDimensions, "width"), false);
assert.equal(Object.hasOwn(unsafeDimensions, "height"), false);


assert.equal(findMatchingFederatedAttachment([
  { type: "Document", mediaType: "image/png", url: [{ type: "Link", href: "https://media.example.social/files/linked.png" }] }
], linkedImage.url, "image/png") !== null, true);
assert.equal(findMatchingFederatedAttachment([
  { type: "Image", mediaType: "image/jpeg", url: "https://media.example.social/files/other.jpg" }
], linkedImage.url, "image/png"), null);

assert.throws(() => normalizeFederatedAttachment({
  type: "Video", mediaType: "image/jpeg",
  url: "https://media.example.social/files/wrong-type.jpg"
}), /does not match/);

for (const url of [
  "http://media.example.social/image.jpg",
  "https://user:pass@media.example.social/image.jpg",
  "https://localhost/image.jpg",
  "https://127.0.0.1/image.jpg",
  "https://media.example.social:8443/image.jpg"
]) {
  assert.throws(() => normalizeFederatedAttachment({
    type: "Image", mediaType: "image/jpeg", url
  }));
}

assert.equal(normalizeFederatedAttachment({
  type: "Image", mediaType: "image/jpeg", url: "https://media.example.social/image.jpg#fragment"
}).url.includes("#"), false);

const publicPlan = planFederatedMediaImport(image, {
  visibility: "public", rightsConfirmed: true
});
assert.equal(publicPlan.destination, "blogger_mail2blogger");
assert.equal(publicPlan.status, "ready_for_blogger_upload");

for (const context of [
  { visibility: "followers", rightsConfirmed: true },
  { visibility: "private", rightsConfirmed: true },
  { visibility: "public", rightsConfirmed: false },
  { visibility: "public", rightsConfirmed: true, deleted: true },
  { visibility: "public", rightsConfirmed: true, blocked: true },
  { visibility: "public", rightsConfirmed: true, moderated: true }
]) {
  assert.equal(planFederatedMediaImport(image, context).status, "blocked");
}

const video = normalizeFederatedAttachment({
  type: "Video", mediaType: "video/mp4",
  url: "https://media.example.social/video/clip.mp4"
});
assert.equal(planFederatedMediaImport(video, {
  visibility: "public", rightsConfirmed: true
}).status, "awaiting_native_editor");

const audio = normalizeFederatedAttachment({
  type: "Audio", mediaType: "audio/mpeg",
  url: "https://media.example.social/audio/clip.mp3"
});
assert.equal(planFederatedMediaImport(audio, {
  visibility: "public", rightsConfirmed: true
}).status, "awaiting_external_host");

let redirectPolicy = "";
const downloaded = await fetchBloggerImportImage(image, async (_url, init) => {
  redirectPolicy = String(init?.redirect || "");
  return new Response(jpeg, {
    status: 200,
    headers: { "content-type": "image/jpeg", "content-length": String(jpeg.length) }
  });
});
assert.equal(redirectPolicy, "manual");
assert.deepEqual([...downloaded], [...jpeg]);

await assert.rejects(() => fetchBloggerImportImage(image, async () =>
  new Response(jpeg, { status: 200, headers: { "content-type": "image/png" } })
), /Content-Type/);

await assert.rejects(() => fetchBloggerImportImage(image, async () =>
  new Response(new Uint8Array(BLOGGER_MAIL2BLOGGER_MAX_BYTES + 1), {
    status: 200, headers: { "content-type": "image/jpeg" }
  })
), /upload limit/);

const firstFingerprint = await federatedMediaFingerprint("member-a", "https://social.example/objects/1", image);
const sameFingerprint = await federatedMediaFingerprint("member-a", "https://social.example/objects/1", image);
const otherOwnerFingerprint = await federatedMediaFingerprint("member-b", "https://social.example/objects/1", image);
assert.equal(firstFingerprint, sameFingerprint);
assert.notEqual(firstFingerprint, otherOwnerFingerprint);

console.log("Fediverse media ingestion primitives: all checks passed");
