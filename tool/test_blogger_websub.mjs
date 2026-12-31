import test from "node:test";
import assert from "node:assert/strict";
import { handleBloggerWebSubRequest } from "../worker/blogger-websub.ts";

const root = "test-root-secret-with-sufficient-entropy";
const userId = "member-a";
const blogId = "blog-123456789";
const topic = "https://www.blogger.com/feeds/123456789/posts/default";
const encoder = new TextEncoder();

function toHex(bytes) {
  return Array.from(bytes, value => value.toString(16).padStart(2, "0")).join("");
}

async function derive(label) {
  const value = await crypto.subtle.digest(
    "SHA-256",
    encoder.encode(root + "\u0000blogger-websub\u0000" + label + "\u0000" + userId + "\u0000" + blogId),
  );
  return toHex(new Uint8Array(value));
}

async function sign(body, secret) {
  const key = await crypto.subtle.importKey(
    "raw",
    encoder.encode(secret),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"],
  );
  return toHex(new Uint8Array(await crypto.subtle.sign("HMAC", key, encoder.encode(body))));
}

class FakeDb {
  constructor(state = "pending") {
    this.row = {
      user_id: userId,
      blog_id: blogId,
      topic_url: topic,
      hub_url: "https://pubsubhubbub.appspot.com/",
      lease_expires_at: state === "active" ? "2099-01-01 00:00:00" : null,
      subscription_state: state,
      wake_pending: 0,
      wake_sequence: 0,
    };
  }

  prepare(sql) {
    const db = this;
    let args = [];
    return {
      bind(...values) { args = values; return this; },
      async first() {
        if (sql.includes("WHERE topic_url=?")) return db.row.topic_url === args[0] && db.row.user_id === args[1] && db.row.blog_id === args[2] ? { ...db.row } : null;
        if (sql.includes("WHERE user_id=? AND blog_id=?")) return db.row.user_id === args[0] && db.row.blog_id === args[1] ? { ...db.row } : null;
        return null;
      },
      async run() {
        if (sql.includes("subscription_state='active'")) {
          db.row.subscription_state = "active";
          db.row.lease_expires_at = "2099-01-01 00:00:00";
        }
        if (sql.includes("wake_pending=1")) {
          db.row.wake_pending = 1;
          db.row.wake_sequence += 1;
        }
        if (sql.includes("wake_pending=0")) {
          if (db.row.wake_sequence === args[2]) db.row.wake_pending = 0;
        }
        return { meta: { changes: 1 } };
      },
    };
  }
}

test("Blogger WebSub challenge is bound to the exact topic and derived verification token", async () => {
  const db = new FakeDb();
  const token = await derive("verify");
  const url = new URL("https://api.blueski.top/api/blogger/websub");
  url.searchParams.set("topic", topic);
  url.searchParams.set("user", userId);
  url.searchParams.set("blog", blogId);
  url.searchParams.set("hub.mode", "subscribe");
  url.searchParams.set("hub.topic", topic);
  url.searchParams.set("hub.verify_token", token);
  url.searchParams.set("hub.challenge", "challenge-123");
  url.searchParams.set("hub.lease_seconds", "864000");

  const response = await handleBloggerWebSubRequest(
    new Request(url),
    db,
    root,
    async () => assert.fail("verification must not trigger a sync"),
  );
  assert.equal(response.status, 200);
  assert.equal(await response.text(), "challenge-123");
  assert.equal(db.row.subscription_state, "active");

  url.searchParams.set("hub.verify_token", "wrong-token");
  const rejected = await handleBloggerWebSubRequest(
    new Request(url),
    db,
    root,
    async () => assert.fail("invalid verification must not trigger a sync"),
  );
  assert.equal(rejected.status, 403);
});

test("Blogger WebSub accepts only signed active notifications and wakes the exact owner/blog", async () => {
  const db = new FakeDb("active");
  const body = "<feed><entry><id>post-1</id></entry></feed>";
  const signature = await sign(body, await derive("signature"));
  const url = "https://api.blueski.top/api/blogger/websub?topic=" + encodeURIComponent(topic) + "&user=" + encodeURIComponent(userId) + "&blog=" + encodeURIComponent(blogId);
  const notified = [];
  const response = await handleBloggerWebSubRequest(
    new Request(url, { method: "POST", headers: { "x-hub-signature-256": "sha256=" + signature }, body }),
    db,
    root,
    async (owner, blog) => notified.push([owner, blog]),
  );
  assert.equal(response.status, 202);
  assert.deepEqual(notified, [[userId, blogId]]);
  assert.equal(db.row.wake_pending, 1);
  assert.equal(db.row.wake_sequence, 1);

  const rejected = await handleBloggerWebSubRequest(
    new Request(url, { method: "POST", headers: { "x-hub-signature-256": "sha256=" + "00".repeat(32) }, body }),
    db,
    root,
    async () => assert.fail("invalid signature must not wake a sync"),
  );
  assert.equal(rejected.status, 401);
  assert.equal(db.row.wake_sequence, 1);
});

test("Blogger WebSub rejects notifications after the subscription lease is inactive", async () => {
  const db = new FakeDb("expired");
  const url = "https://api.blueski.top/api/blogger/websub?topic=" + encodeURIComponent(topic) + "&user=" + encodeURIComponent(userId) + "&blog=" + encodeURIComponent(blogId);
  const response = await handleBloggerWebSubRequest(
    new Request(url, { method: "POST", body: "untrusted" }),
    db,
    root,
    async () => assert.fail("expired subscription must not wake a sync"),
  );
  assert.equal(response.status, 410);
});
