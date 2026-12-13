import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { buildNote, buildCreate, validateInboundActivity, normalizeHashtags } from "@testagram/federation";

const runtime = readFileSync(new URL("../worker/federation.ts", import.meta.url), "utf8");

test("Testagram exports Blogger labels and authored hashtags as ActivityPub Hashtag tags", () => {
  assert.match(runtime, /hashtags:\s*\[\.\.\.\(Array\.isArray\(post\.labels\)/);
  assert.match(runtime, /rawContent\.matchAll\(/);
  const note = buildNote({ origin: "https://www.testagram.site", username: "alice", postId: "tagged", content: "Hello", published: "2026-12-14T08:00:00Z", canonicalUrl: "https://www.testagram.site/posts/tagged", hashtags: ["Kenya", "#Tech"] });
  assert.deepEqual(note.tag.map(tag => tag.name), ["#Kenya", "#Tech"]);
  assert.equal(validateInboundActivity(buildCreate({ origin: "https://www.testagram.site", username: "alice", activityId: "tagged-create", note })).type, "Create");
});

test("federation tags remain bounded and cannot introduce unsafe destinations", () => {
  assert.throws(() => buildNote({ origin: "https://www.testagram.site", username: "alice", postId: "bad", content: "x", published: "2026-12-14T08:00:00Z", canonicalUrl: "https://www.testagram.site/posts/bad", hashtags: ["bad tag"] }));
  const note = buildNote({ origin: "https://www.testagram.site", username: "alice", postId: "safe", content: "x", published: "2026-12-14T08:00:00Z", canonicalUrl: "https://www.testagram.site/posts/safe", hashtags: ["Kenya"] });
  note.tag[0].href = "http://evil.example/tags/Kenya";
  assert.throws(() => validateInboundActivity(buildCreate({ origin: "https://www.testagram.site", username: "alice", activityId: "unsafe", note })));
});

test("hashtag normalization deduplicates case-insensitively and bounds unsafe input", () => {
  assert.deepEqual(normalizeHashtags(["Kenya", "#KENYA", "Tech"]), ["Kenya", "Tech"]);
  assert.throws(() => normalizeHashtags(["bad tag"]));
  assert.throws(() => normalizeHashtags(Array.from({ length: 31 }, (_, index) => "tag" + index)));
});

test("inbound Update Notes validate ActivityPub hashtag tags just like Create Notes", () => {
  const note = buildNote({ origin: "https://remote.example", username: "alice", postId: "updated-note", content: "Edited content", published: "2026-12-14T08:00:00Z", canonicalUrl: "https://remote.example/posts/updated-note", hashtags: ["Kenya"] });
  const update = { id: "https://remote.example/activities/update-1", type: "Update", actor: "https://remote.example/@alice", object: note };
  assert.equal(validateInboundActivity(update).type, "Update");
  const malformed = { ...update, object: { ...note, tag: [{ type: "Hashtag", name: "#bad tag", href: "https://remote.example/tags/bad" }] } };
  assert.throws(() => validateInboundActivity(malformed));
});
