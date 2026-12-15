import assert from "node:assert/strict";
import test from "node:test";
import { mixCommunityFeed, sortCommunityFeedChronologically } from "../src/organic-feed.ts";

function blogger(id, published = "2026-12-06T10:00:00Z") {
  return { id, title: "Blogger " + id, html: "", author: "Member", authorUrl: "https://blog.example/profile",
    published, url: "https://blog.example/posts/" + id, labels: ["Community"], commentsUrl: "" };
}
function fediverse(id, published = "2026-12-06T10:00:00Z", personalized = false, url) {
  return { title: "Fediverse " + id, labels: ["Community"], published, personalized, source: "federation",
    actorUrl: "https://social.example/users/" + id, author: "Remote " + id,
    handle: "@remote" + id + "@social.example", url: url || "https://social.example/@remote/" + id };
}

test("unified Home merges Blogger and federated posts by publication time, not a provider ratio", () => {
  const bloggers = [blogger("old", "2026-12-05T10:00:00Z"), blogger("new", "2026-12-07T10:00:00Z")];
  const remote = [fediverse("middle", "2026-12-06T10:00:00Z")];
  const result = mixCommunityFeed(bloggers, remote, 0);
  assert.deepEqual(result.map(entry => entry.post.url), [
    "https://blog.example/posts/new", "https://social.example/@remote/middle", "https://blog.example/posts/old"
  ]);
  assert.equal(mixCommunityFeed(bloggers, remote, 1).map(x => x.post.url).join("|"), result.map(x => x.post.url).join("|"),
    "refresh windows must not rotate provider slots");
});

test("all eligible posts from either provider survive; no source is given reserved slots", () => {
  const bloggers = Array.from({ length: 6 }, (_, i) => blogger(String(i), new Date(Date.parse("2026-12-06T10:00:00Z") + i * 1000).toISOString()));
  const remote = Array.from({ length: 3 }, (_, i) => fediverse(String(i), new Date(Date.parse("2026-12-06T10:00:00Z") + (i + 6) * 1000).toISOString()));
  const result = mixCommunityFeed(bloggers, remote, 12);
  assert.equal(result.length, 9);
  assert.equal(result.filter(x => x.source === "blogger").length, 6);
  assert.equal(result.filter(x => x.source === "federation").length, 3);
  assert.deepEqual(result.map(x => Date.parse(x.post.published)), [...result].map(x => Date.parse(x.post.published)).sort((a,b) => b-a));
});

test("duplicate canonical URLs and unsafe remote URLs are excluded without mutating inputs", () => {
  const bloggers = [blogger("same")];
  const remote = [
    fediverse("duplicate", "2026-12-06T12:00:00Z", false, "https://blog.example/posts/same"),
    fediverse("unsafe", "2026-12-06T11:00:00Z", false, "http://social.example/@remote/unsafe"),
    fediverse("valid", "2026-12-06T10:00:00Z")
  ];
  const originalBloggers = [...bloggers], originalRemote = [...remote];
  const result = mixCommunityFeed(bloggers, remote, 0);
  assert.deepEqual(result.map(x => x.post.url), ["https://blog.example/posts/same", "https://social.example/@remote/valid"]);
  assert.deepEqual(bloggers, originalBloggers);
  assert.deepEqual(remote, originalRemote);
});

test("a single available provider is returned in full", () => {
  assert.deepEqual(mixCommunityFeed([], [fediverse("one"), fediverse("two")], 0).map(x => x.source), ["federation", "federation"]);
  assert.deepEqual(mixCommunityFeed([blogger("one")], [], 0).map(x => x.source), ["blogger"]);
});

test("Following is strictly newest-first across providers without mutating input", () => {
  const entries = [
    { source: "blogger", post: blogger("old", "2026-12-05T10:00:00Z") },
    { source: "federation", post: fediverse("newest", "2026-12-07T12:00:00Z", true) },
    { source: "blogger", post: blogger("middle", "2026-12-06T10:00:00Z") }
  ];
  const sorted = sortCommunityFeedChronologically(entries);
  assert.deepEqual(sorted.map(x => x.post.url), [
    "https://social.example/@remote/newest", "https://blog.example/posts/middle", "https://blog.example/posts/old"
  ]);
  assert.deepEqual(entries.map(x => x.post.url), [
    "https://blog.example/posts/old", "https://social.example/@remote/newest", "https://blog.example/posts/middle"
  ]);
});

test("first-party YouTube creator videos join the same chronological social timeline", () => {
  const youtube = { ...blogger("youtube-video", "2026-12-06T11:00:00Z"), provider: "youtube",
    url: "https://www.youtube.com/watch?v=abcdefghijk", video: "https://www.youtube-nocookie.com/embed/abcdefghijk" };
  const result = mixCommunityFeed(
    [blogger("older", "2026-12-06T09:00:00Z")],
    [fediverse("middle", "2026-12-06T10:00:00Z")],
    0
  );
  const withYoutube = sortCommunityFeedChronologically([
    ...result,
    { source: "blogger", post: youtube }
  ]);
  assert.deepEqual(withYoutube.map(entry => entry.post.url), [
    "https://www.youtube.com/watch?v=abcdefghijk",
    "https://social.example/@remote/middle",
    "https://blog.example/posts/older"
  ]);
  assert.equal(withYoutube[0].post.provider, "youtube", "provider remains attribution metadata, not a feed lane");
});
