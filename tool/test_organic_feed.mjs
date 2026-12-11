import assert from "node:assert/strict";
import test from "node:test";
import { mixCommunityFeed, sortCommunityFeedChronologically } from "../src/organic-feed.ts";

function blogger(id, published = "2026-12-06T10:00:00Z") {
  return {
    id, title: "Blogger " + id, html: "", author: "Member", authorUrl: "https://blog.example/profile",
    published, url: "https://blog.example/posts/" + id, labels: ["Community"], commentsUrl: "",
  };
}

function fediverse(id, published = "2026-12-06T10:00:00Z", personalized = false, url) {
  return {
    title: "Fediverse " + id, labels: ["Community"], published, personalized, source: "federation",
    actorUrl: "https://social.example/users/" + id, author: "Remote " + id, handle: "@remote" + id + "@social.example",
    url: url || "https://social.example/@remote/" + id,
  };
}

test("two-minute live refresh window zero interleaves two Blogger posts for each Fediverse post", () => {
  const bloggers = Array.from({ length: 6 }, (_, i) => blogger(String(i)));
  const remote = Array.from({ length: 3 }, (_, i) => fediverse(String(i)));
  const result = mixCommunityFeed(bloggers, remote, 0);
  assert.deepEqual(result.slice(0, 6).map((entry) => entry.source), [
    "blogger", "blogger", "federation", "blogger", "blogger", "federation",
  ]);
  assert.equal(result.length, 9);
});

test("the source pattern rotates between two-minute live refresh windows and is stable within a bucket", () => {
  const bloggers = Array.from({ length: 3 }, (_, i) => blogger(String(i)));
  const remote = Array.from({ length: 3 }, (_, i) => fediverse(String(i)));
  const bucketOne = mixCommunityFeed(bloggers, remote, 1);
  const bucketTwo = mixCommunityFeed(bloggers, remote, 2);
  assert.deepEqual(bucketOne.map((entry) => entry.source).slice(0, 3), ["blogger", "federation", "blogger"]);
  assert.deepEqual(bucketTwo.map((entry) => entry.source).slice(0, 3), ["federation", "blogger", "blogger"]);
  assert.deepEqual(
    mixCommunityFeed(bloggers, remote, 1).map((entry) => entry.source + ":" + entry.post.url),
    bucketOne.map((entry) => entry.source + ":" + entry.post.url),
  );
});

test("duplicate URLs and non-HTTPS remote posts are excluded without mutating inputs", () => {
  const bloggers = [blogger("same")];
  const remote = [
    fediverse("duplicate", "2026-12-06T12:00:00Z", false, "https://blog.example/posts/same"),
    fediverse("unsafe", "2026-12-06T11:00:00Z", false, "http://social.example/@remote/unsafe"),
    fediverse("valid", "2026-12-06T10:00:00Z"),
  ];
  const originalBloggers = [...bloggers];
  const originalRemote = [...remote];
  const result = mixCommunityFeed(bloggers, remote, 0);
  assert.deepEqual(result.map((entry) => entry.post.url).sort(), [
    "https://blog.example/posts/same",
    "https://social.example/@remote/valid",
  ].sort());
  assert.deepEqual(bloggers, originalBloggers);
  assert.deepEqual(remote, originalRemote);
});

test("followed Fediverse posts receive priority within the remote source lane", () => {
  const result = mixCommunityFeed(
    [blogger("one")],
    [
      fediverse("public", "2026-12-06T12:00:00Z", false),
      fediverse("followed", "2026-12-06T09:00:00Z", true),
    ],
    2,
  );
  const remote = result.filter((entry) => entry.source === "federation");
  assert.equal(remote[0].post.author, "Remote followed");
});

test("a single available source is returned in full", () => {
  const remote = [fediverse("one"), fediverse("two")];
  assert.deepEqual(mixCommunityFeed([], remote, 0).map((entry) => entry.source), ["federation", "federation"]);
  assert.deepEqual(mixCommunityFeed([blogger("one")], [], 0).map((entry) => entry.source), ["blogger"]);
});

test("Following feed is strictly newest-first across Blogger and Fediverse sources", () => {
  const entries = [
    { source: "blogger", post: blogger("old", "2026-12-05T10:00:00Z") },
    { source: "federation", post: fediverse("newest", "2026-12-07T12:00:00Z", true) },
    { source: "blogger", post: blogger("middle", "2026-12-06T10:00:00Z") },
  ];
  const sorted = sortCommunityFeedChronologically(entries);
  assert.deepEqual(sorted.map((entry) => entry.post.url), [
    "https://social.example/@remote/newest",
    "https://blog.example/posts/middle",
    "https://blog.example/posts/old",
  ]);
  assert.deepEqual(entries.map((entry) => entry.post.url), [
    "https://blog.example/posts/old",
    "https://social.example/@remote/newest",
    "https://blog.example/posts/middle",
  ], "the source array is not mutated");
});
