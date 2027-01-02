import test from "node:test";
import assert from "node:assert/strict";
import { dedupeBloggerPosts, loadDirectBloggerFeed, publishDirectToBlogger } from "../src/blogger-direct.ts";

test("direct Blogger token verification requests OpenID identity scopes", async () => {
  const { readFile } = await import("node:fs/promises");
  const source = await readFile(new URL("../src/blogger-direct.ts", import.meta.url), "utf8");
  assert.match(source, /BLOGGER_SCOPE \+ " openid email profile"/);
  assert.match(source, /profile\.sub !== identity\.sub/);
  assert.match(source, /profile\.email_verified !== true/);
});

test("deduplicates by immutable blog ID and Blogger post ID across routes", () => {
  const merged = dedupeBloggerPosts([
    { blogId: "blog-a", id: "post-1", url: "https://owner.blogspot.com/p/one.html" },
    { blog: { id: "blog-a" }, id: "post-1", url: "https://owner.blogspot.com/p/one.html?m=1" },
    { blogId: "blog-b", id: "post-1", url: "https://other.blogspot.com/p/one.html" },
  ]);
  assert.equal(merged.length, 2);
});

test("deduplicates legacy feed rows by normalized canonical URL", () => {
  const merged = dedupeBloggerPosts([
    { id: "row-1", url: "https://owner.blogspot.com/2027/01/post.html#comments" },
    { id: "row-2", url: "https://owner.blogspot.com/2027/01/post.html" },
  ]);
  assert.equal(merged.length, 1);
});

test("direct publishing returns existing Blogger post carrying the same operation key", async () => {
  const originalFetch = globalThis.fetch;
  const calls = [];
  globalThis.fetch = async (url, init) => {
    calls.push({ url: String(url), init });
    return new Response(JSON.stringify({ items: [{ id: "existing-7", blog: { id: "blog-1" }, published: "2027-01-01T10:00:00Z", customMetaData: JSON.stringify({ blueskiPublishKey: "operation-7" }) }] }), { status: 200, headers: { "content-type": "application/json" } });
  };
  try {
    const result = await publishDirectToBlogger("access-token", { blogId: "blog-1", title: "A post", content: "Hello", idempotencyKey: "operation-7" });
    assert.equal(result.duplicate, true);
    assert.equal(result.post.id, "existing-7");
    assert.equal(calls.length, 1);
    assert.equal(calls[0].init.method, undefined);
    const scanUrl = new URL(calls[0].url);
    assert.deepEqual(scanUrl.searchParams.getAll("status"), ["LIVE", "DRAFT", "SCHEDULED"]);
  } finally { globalThis.fetch = originalFetch; }
});

test("direct publishing finalizes a discovered draft instead of returning false success", async () => {
  const originalFetch = globalThis.fetch;
  const calls = [];
  globalThis.fetch = async (url, init = {}) => {
    calls.push({ url: String(url), init });
    if (calls.length === 1) return new Response(JSON.stringify({ items: [
      { id: "existing-draft", blog: { id: "blog-1" }, status: "DRAFT",
        customMetaData: JSON.stringify({ blueskiPublishKey: "operation-draft" }) },
    ] }), { status: 200 });
    return new Response(JSON.stringify({
      id: "existing-draft", blog: { id: "blog-1" }, status: "LIVE",
      published: "2027-01-01T10:00:00Z", url: "https://owner.blogspot.com/2027/01/existing.html",
    }), { status: 200 });
  };
  try {
    const result = await publishDirectToBlogger("access-token", {
      blogId: "blog-1", title: "A post", content: "Hello", idempotencyKey: "operation-draft"
    });
    assert.equal(result.duplicate, true);
    assert.equal(result.post.id, "existing-draft");
    assert.equal(result.post.status, "LIVE");
    assert.equal(calls.length, 2);
    assert.equal(calls[1].init.method, "POST");
    assert.match(calls[1].url, /\/posts\/existing-draft\/publish$/);
  } finally { globalThis.fetch = originalFetch; }
});

test("direct retry discovers an insert accepted before the provider response was lost", async () => {
  const originalFetch = globalThis.fetch;
  let inserted = null, inserts = 0, loseInsertResponse = true;
  globalThis.fetch = async (url, init = {}) => {
    const parsed = new URL(String(url));
    if (init.method === "POST") {
      inserts++;
      inserted = { id: "accepted-before-disconnect", blog: { id: "blog-1" },
        title: "A post", url: "https://owner.blogspot.com/2027/01/recovered.html",
        published: "2027-01-01T10:00:00Z",
        customMetaData: JSON.parse(init.body).customMetaData };
      if (loseInsertResponse) { loseInsertResponse = false; throw new TypeError("connection lost after provider accepted insert"); }
      return new Response(JSON.stringify(inserted), { status: 200 });
    }
    return new Response(JSON.stringify({ items: inserted ? [inserted] : [] }), { status: 200 });
  };
  try {
    const input = { blogId: "blog-1", title: "A post", content: "Hello", idempotencyKey: "operation-lost-response" };
    await assert.rejects(() => publishDirectToBlogger("access-token", input), /connection lost after provider accepted insert/);
    const recovered = await publishDirectToBlogger("access-token", input, { allowInsert: false });
    assert.equal(recovered.duplicate, true);
    assert.equal(recovered.post.id, "accepted-before-disconnect");
    assert.equal(inserts, 1);
  } finally { globalThis.fetch = originalFetch; }
});

test("direct publishing fails closed when multiple Blogger posts carry the same operation key", async () => {
  const originalFetch = globalThis.fetch;
  globalThis.fetch = async () => new Response(JSON.stringify({ items: [
    { id: "duplicate-a", blog: { id: "blog-1" }, customMetaData: JSON.stringify({ blueskiPublishKey: "operation-duplicate" }) },
    { id: "duplicate-b", blog: { id: "blog-1" }, customMetaData: JSON.stringify({ blueskiPublishKey: "operation-duplicate" }) },
  ] }), { status: 200 });
  try {
    await assert.rejects(
      () => publishDirectToBlogger("access-token", { blogId: "blog-1", title: "A post", content: "Hello", idempotencyKey: "operation-duplicate" }),
      /multiple posts with this Blueski operation key/
    );
  } finally { globalThis.fetch = originalFetch; }
});

test("direct publishing inserts with Blogger metadata only after duplicate scan", async () => {
  const originalFetch = globalThis.fetch;
  const calls = [];
  globalThis.fetch = async (url, init = {}) => {
    calls.push({ url: String(url), init });
    if (calls.length === 1) return new Response(JSON.stringify({ items: [] }), { status: 200 });
    return new Response(JSON.stringify({ id: "new-8", blog: { id: "blog-1" }, url: "https://owner.blogspot.com/2027/01/a-post.html" }), { status: 200 });
  };
  try {
    const result = await publishDirectToBlogger("access-token", { blogId: "blog-1", title: "A post", content: "Hello", labels: ["News", "News"], idempotencyKey: "operation-8" });
    assert.equal(result.duplicate, false);
    assert.equal(result.post.id, "new-8");
    assert.equal(calls.length, 2);
    const body = JSON.parse(calls[1].init.body);
    assert.equal(body.customMetaData, JSON.stringify({ blueskiPublishKey: "operation-8", blueskiPublisher: "blueski-fusion-v1" }));
    assert.deepEqual(body.labels, ["News"]);
  } finally { globalThis.fetch = originalFetch; }
});

test("direct Blogger route does not present provider 429 as a hybrid-only failure", async () => {
  const originalFetch = globalThis.fetch;
  globalThis.fetch = async () => new Response(JSON.stringify({ error: { message: "quota exceeded" } }), {
    status: 429,
    headers: { "content-type": "application/json", "retry-after": "60" },
  });
  try {
    await assert.rejects(
      () => publishDirectToBlogger("access-token", { blogId: "blog-1", title: "A post", content: "Hello", idempotencyKey: "operation-quota" }),
      /shared Google API quota.*Switching publishing routes cannot bypass this quota.*Retry-After: 60/
    );
  } finally { globalThis.fetch = originalFetch; }
});

test("records definitive direct Blogger provider rejection with Main before returning", async () => {
  const originalFetch = globalThis.fetch;
  const calls = [];
  const recordedFailures = [];
  globalThis.fetch = async (url, init = {}) => {
    calls.push({ url: String(url), method: init.method || "GET" });
    if (!init.method || init.method === "GET") {
      return new Response(JSON.stringify({ items: [] }), { status: 200 });
    }
    return new Response(JSON.stringify({ error: { message: "quota exceeded" } }), {
      status: 429,
      headers: { "content-type": "application/json", "retry-after": "60" },
    });
  };
  try {
    await assert.rejects(
      () => publishDirectToBlogger("access-token", {
        blogId: "blog-1", title: "A post", content: "Hello", idempotencyKey: "operation-provider-receipt"
      }, {
        beforeInsert: async () => true,
        recordProviderFailure: async statusCode => { recordedFailures.push(statusCode); },
      }),
      /shared Google API quota.*Switching publishing routes cannot bypass this quota.*Retry-After: 60/
    );
    assert.equal(calls.length, 2);
    assert.deepEqual(recordedFailures, [429]);
    assert.equal(calls[1].method, "POST");
  } finally { globalThis.fetch = originalFetch; }
});

test("does not report a definitive direct provider rejection if Main cannot acknowledge it", async () => {
  const originalFetch = globalThis.fetch;
  let inserts = 0;
  globalThis.fetch = async (_url, init = {}) => {
    if (!init.method || init.method === "GET") {
      return new Response(JSON.stringify({ items: [] }), { status: 200 });
    }
    inserts++;
    return new Response(JSON.stringify({ error: { message: "forbidden" } }), { status: 403 });
  };
  try {
    await assert.rejects(
      () => publishDirectToBlogger("access-token", {
        blogId: "blog-1", title: "A post", content: "Hello", idempotencyKey: "operation-provider-receipt-fail"
      }, {
        beforeInsert: async () => true,
        recordProviderFailure: async () => { throw new Error("Main receipt unavailable"); },
      }),
      /Main receipt unavailable/
    );
    assert.equal(inserts, 1);
  } finally { globalThis.fetch = originalFetch; }
});

test("fails closed when Blogger pagination is incomplete instead of risking a duplicate", async () => {
  const originalFetch = globalThis.fetch;
  globalThis.fetch = async () => new Response(JSON.stringify({ items: [], nextPageToken: "next" }), { status: 200 });
  try {
    await assert.rejects(() => publishDirectToBlogger("access-token", { blogId: "blog-1", title: "A post", content: "Hello", idempotencyKey: "operation-9" }), /Blogger returned more than 10,000 posts/);
  } finally { globalThis.fetch = originalFetch; }
});

test("direct sync reads each member-owned blog from Google and returns canonical source IDs", async () => {
  const originalFetch = globalThis.fetch;
  const calls = [];
  globalThis.fetch = async url => {
    calls.push(String(url));
    const blogId = new URL(String(url)).pathname.split("/")[4];
    return new Response(JSON.stringify({ items: [
      { id: "post-1", blog: { id: blogId }, title: "From Blogger", content: "<p>Direct</p>", url: "https://" + blogId + ".blogspot.com/p/one.html", published: "2027-01-01T10:00:00Z" },
    ] }), { status: 200 });
  };
  try {
    const result = await loadDirectBloggerFeed("access-token", ["blog-a", "blog-b"]);
    assert.equal(calls.length, 2);
    assert.ok(calls.every(url => url.startsWith("https://www.googleapis.com/blogger/v3/")));
    assert.deepEqual(result.posts.map(post => post.id).sort(), ["blog-a:post-1", "blog-b:post-1"]);
    assert.equal(result.posts[0].provider, "blogger");
    assert.deepEqual(result.nextPageTokens, {});
  } finally { globalThis.fetch = originalFetch; }
});

test("direct feed de-duplication uses sourceBlogId plus Blogger post ID", () => {
  const rows = dedupeBloggerPosts([
    { sourceBlogId: "blog-a", id: "blog-a:post-1", url: "https://a.blogspot.com/p/1.html" },
    { sourceBlogId: "blog-a", id: "blog-a:post-1", url: "https://a.blogspot.com/p/1.html?m=1" },
  ]);
  assert.equal(rows.length, 1);
});

test("deduplicates a direct canonical Blogger ID against a legacy URL-only feed row", () => {
  const rows = dedupeBloggerPosts([
    { sourceBlogId: "blog-a", id: "post-1", url: "https://owner.blogspot.com/2027/01/post.html" },
    { id: "legacy-row", url: "https://owner.blogspot.com/2027/01/post.html#comments" },
  ]);
  assert.equal(rows.length, 1);
});

test("direct reconciliation-only mode never inserts after an ambiguous provider attempt", async () => {
  const originalFetch = globalThis.fetch;
  const calls = [];
  globalThis.fetch = async url => {
    calls.push(String(url));
    return new Response(JSON.stringify({ items: [] }), { status: 200 });
  };
  try {
    await assert.rejects(
      () => publishDirectToBlogger("access-token", {
        blogId: "blog-1", title: "A post", content: "Hello", idempotencyKey: "operation-ambiguous"
      }, { allowInsert: false }),
      /No second insert was made/
    );
    assert.equal(calls.length, 1);
    assert.ok(calls[0].includes("/posts?"));
  } finally { globalThis.fetch = originalFetch; }
});

test("direct provider insert requires the one-time Main admission claim", async () => {
  const originalFetch = globalThis.fetch;
  const calls = [];
  globalThis.fetch = async (url, init = {}) => {
    calls.push({ url: String(url), init });
    return new Response(JSON.stringify({ items: [] }), { status: 200 });
  };
  try {
    await assert.rejects(
      () => publishDirectToBlogger("access-token", {
        blogId: "blog-1", title: "A post", content: "Hello", idempotencyKey: "operation-claim"
      }, { beforeInsert: async () => false }),
      /Another direct publishing attempt already claimed/
    );
    assert.equal(calls.length, 1);
    assert.equal(calls[0].init.method, undefined);
  } finally { globalThis.fetch = originalFetch; }
});

test("direct Blogger route durably records a definitive provider rejection", async () => {
  const originalFetch = globalThis.fetch;
  const calls = [];
  const failures = [];
  globalThis.fetch = async (url, init = {}) => {
    calls.push({ url: String(url), init });
    if (calls.length === 1) return new Response(JSON.stringify({ items: [] }), { status: 200 });
    return new Response(JSON.stringify({ error: { message: "permission denied" } }), { status: 403 });
  };
  try {
    await assert.rejects(() => publishDirectToBlogger("access-token", {
      blogId: "blog-1", title: "A post", content: "Hello", idempotencyKey: "operation-provider-403",
    }, {
      beforeInsert: async () => true,
      recordProviderFailure: async status => { failures.push(status); },
    }), /permission denied/);
    assert.equal(calls.length, 2);
    assert.deepEqual(failures, [403]);
  } finally { globalThis.fetch = originalFetch; }
});

test("direct Blogger route never releases its provider claim after an ambiguous 5xx", async () => {
  const originalFetch = globalThis.fetch;
  const failures = [];
  let calls = 0;
  globalThis.fetch = async () => {
    calls++;
    if (calls === 1) return new Response(JSON.stringify({ items: [] }), { status: 200 });
    return new Response(JSON.stringify({ error: { message: "provider unavailable" } }), { status: 503 });
  };
  try {
    await assert.rejects(() => publishDirectToBlogger("access-token", {
      blogId: "blog-1", title: "A post", content: "Hello", idempotencyKey: "operation-provider-503",
    }, {
      beforeInsert: async () => true,
      recordProviderFailure: async status => { failures.push(status); },
    }), /provider unavailable/);
    assert.equal(calls, 2);
    assert.deepEqual(failures, []);
  } finally { globalThis.fetch = originalFetch; }
});
