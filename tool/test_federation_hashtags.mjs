import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { buildNote, buildCreate, validateInboundActivity } from "@testagram/federation";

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
