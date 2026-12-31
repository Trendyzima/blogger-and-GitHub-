/**
 * Authenticated WebSub notifications for public Blogger Atom feeds.
 *
 * Notifications are wake-ups, never authoritative post payloads. Every wake-up
 * is followed by the existing owner-scoped Blogger API reconciliation.
 */
type WebSubDB = {
  prepare(sql: string): {
    bind(...values: unknown[]): {
      first<T = Record<string, unknown>>(): Promise<T | null>;
      run(): Promise<{ meta?: { changes?: number } }>;
    };
  };
};

type WebSubSubscription = {
  user_id: string;
  blog_id: string;
  topic_url: string | null;
  hub_url: string | null;
  lease_expires_at: string | null;
  subscription_state: string;
  updated_at?: string;
  last_error_code?: string | null;
};

const HUB_HOSTS = new Set(["pubsubhubbub.appspot.com", "pubsubhubbub.com"]);
const encoder = new TextEncoder();

function hex(bytes: Uint8Array): string {
  return Array.from(bytes, value => value.toString(16).padStart(2, "0")).join("");
}

async function derive(secret: string, label: string, userId: string, blogId: string): Promise<string> {
  const digest = await crypto.subtle.digest("SHA-256", encoder.encode(secret + "\u0000blogger-websub\u0000" + label + "\u0000" + userId + "\u0000" + blogId));
  return hex(new Uint8Array(digest));
}

function safeHub(value: string): string | null {
  try {
    const url = new URL(value);
    if (!HUB_HOSTS.has(url.hostname.toLowerCase()) || url.username || url.password) return null;
    if (url.protocol === "http:") url.protocol = "https:";
    if (url.protocol !== "https:") return null;
    return url.href;
  } catch { return null; }
}

function atomLinks(xml: string): { topic: string; hub: string } | null {
  const links = [...xml.matchAll(/<link\b([^>]*)\/?\s*>/gi)].map(match => {
    const attrs: Record<string, string> = {};
    for (const attr of match[1].matchAll(/([\w:-]+)\s*=\s*("[^"]*"|'[^']*')/g)) attrs[attr[1].toLowerCase()] = attr[2].slice(1, -1).replace(/&amp;/g, "&").replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&lt;/g, "<").replace(/&gt;/g, ">");
    return attrs;
  });
  const hub = links.find(link => link.rel?.toLowerCase() === "hub")?.href;
  const self = links.find(link => link.rel?.toLowerCase() === "self")?.href;
  if (!hub || !self) return null;
  const safe = safeHub(hub);
  if (!safe) return null;
  try {
    const topic = new URL(self);
    if (topic.hostname !== "www.blogger.com" || !["http:", "https:"].includes(topic.protocol)) return null;
    if (topic.protocol === "http:") topic.protocol = "https:";
    return { topic: topic.href, hub: safe };
  } catch { return null; }
}

async function signatureMatches(secret: string, body: Uint8Array, header: string): Promise<boolean> {
  const match = /^(sha256|sha1)=([a-f0-9]+)$/i.exec(header.trim());
  if (!match) return false;
  const algorithm = match[1].toLowerCase() === "sha256" ? "SHA-256" : "SHA-1";
  const key = await crypto.subtle.importKey("raw", encoder.encode(secret), { name: "HMAC", hash: algorithm }, false, ["verify"]);
  const supplied = new Uint8Array(match[2].match(/.{2}/g)?.map(pair => parseInt(pair, 16)) || []);
  if (supplied.length !== (algorithm === "SHA-256" ? 32 : 20)) return false;
  return crypto.subtle.verify("HMAC", key, supplied, body);
}

export async function ensureBloggerWebSubSubscription(
  db: WebSubDB,
  appCryptoSecret: string,
  userId: string,
  blogId: string,
): Promise<{ supported: boolean; subscribed: boolean; reason?: string }> {
  if (!appCryptoSecret) return { supported: false, subscribed: false, reason: "crypto_unavailable" };
  let prior: WebSubSubscription | null = null;
  try { prior = await db.prepare("SELECT user_id,blog_id,topic_url,hub_url,lease_expires_at,subscription_state,updated_at,last_error_code FROM blogger_websub_subscriptions WHERE user_id=? AND blog_id=?").bind(userId, blogId).first<WebSubSubscription>(); }
  catch { return { supported: false, subscribed: false, reason: "subscription_schema_unavailable" }; }
  if (prior?.subscription_state === "active" && prior.lease_expires_at && Date.parse(prior.lease_expires_at) > Date.now() + 172800000) return { supported: true, subscribed: true };
  if (prior?.subscription_state === "pending" && prior.updated_at && Date.parse(prior.updated_at.replace(" ", "T") + "Z") > Date.now() - 600000) return { supported: true, subscribed: false, reason: "verification_pending" };
  if (prior?.subscription_state === "unsupported" && prior.updated_at && Date.parse(prior.updated_at.replace(" ", "T") + "Z") > Date.now() - 86400000) return { supported: false, subscribed: false, reason: prior.last_error_code || "websub_not_advertised" };
  if (prior?.subscription_state === "retry" && prior.updated_at && Date.parse(prior.updated_at.replace(" ", "T") + "Z") > Date.now() - 300000) return { supported: false, subscribed: false, reason: prior.last_error_code || "retry_backoff" };
  const recordProbe = async (state: "retry" | "unsupported", reason: string) => {
    await db.prepare("INSERT INTO blogger_websub_subscriptions(user_id,blog_id,topic_url,hub_url,subscription_state,last_error_code,updated_at) VALUES(?,?,NULL,NULL,?,?,CURRENT_TIMESTAMP) ON CONFLICT(user_id,blog_id) DO UPDATE SET subscription_state=excluded.subscription_state,last_error_code=excluded.last_error_code,updated_at=CURRENT_TIMESTAMP").bind(userId, blogId, state, reason).run();
    return { supported: state !== "unsupported", subscribed: false, reason };
  };
  const feed = new URL("https://www.blogger.com/feeds/" + encodeURIComponent(blogId) + "/posts/default");
  feed.searchParams.set("alt", "atom");
  let response: Response;
  try {
    response = await fetch(feed.href, { headers: { accept: "application/atom+xml, application/xml, text/xml" }, redirect: "manual", signal: AbortSignal.timeout(8000) });
  } catch { return recordProbe("retry", "feed_discovery_failed"); }
  if (!response.ok) return recordProbe("retry", "feed_discovery_http_" + response.status);
  const xml = await response.text();
  if (xml.length > 2 * 1024 * 1024) return recordProbe("retry", "feed_too_large");
  const discovered = atomLinks(xml);
  if (!discovered) return recordProbe("unsupported", "websub_not_advertised");

  const existing = prior?.topic_url === discovered.topic ? prior : await db.prepare("SELECT user_id,blog_id,topic_url,hub_url,lease_expires_at,subscription_state FROM blogger_websub_subscriptions WHERE topic_url=? AND user_id=? AND blog_id=?").bind(discovered.topic, userId, blogId).first<WebSubSubscription>();
  if (existing?.subscription_state === "active" && existing.lease_expires_at && Date.parse(existing.lease_expires_at) > Date.now() + 172800000 && existing.hub_url === discovered.hub) return { supported: true, subscribed: true };

  const verifyToken = await derive(appCryptoSecret, "verify", userId, blogId);
  const secret = await derive(appCryptoSecret, "signature", userId, blogId);
  const callback = new URL("https://api.blueski.top/api/blogger/websub");
  callback.searchParams.set("topic", discovered.topic);
  callback.searchParams.set("user", userId);
  callback.searchParams.set("blog", blogId);
  await db.prepare("INSERT INTO blogger_websub_subscriptions(user_id,blog_id,topic_url,hub_url,subscription_state,updated_at) VALUES(?,?,?,?, 'pending',CURRENT_TIMESTAMP) ON CONFLICT(user_id,blog_id) DO UPDATE SET topic_url=excluded.topic_url,hub_url=excluded.hub_url,subscription_state='pending',updated_at=CURRENT_TIMESTAMP").bind(userId, blogId, discovered.topic, discovered.hub).run();

  const form = new URLSearchParams({
    "hub.mode": "subscribe",
    "hub.topic": discovered.topic,
    "hub.callback": callback.href,
    "hub.verify": "async",
    "hub.verify_token": verifyToken,
    "hub.secret": secret,
    "hub.lease_seconds": "864000",
  });
  try {
    const hubResponse = await fetch(discovered.hub, { method: "POST", headers: { "content-type": "application/x-www-form-urlencoded" }, body: form, redirect: "manual", signal: AbortSignal.timeout(8000) });
    if (!hubResponse.ok) {
      await db.prepare("UPDATE blogger_websub_subscriptions SET subscription_state='retry',last_error_code=?,updated_at=CURRENT_TIMESTAMP WHERE topic_url=? AND user_id=?").bind("hub_http_" + hubResponse.status, discovered.topic, userId).run();
      return { supported: true, subscribed: false, reason: "hub_http_" + hubResponse.status };
    }
    return { supported: true, subscribed: false, reason: "verification_pending" };
  } catch {
    await db.prepare("UPDATE blogger_websub_subscriptions SET subscription_state='retry',last_error_code='hub_request_failed',updated_at=CURRENT_TIMESTAMP WHERE topic_url=? AND user_id=?").bind(discovered.topic, userId).run();
    return { supported: true, subscribed: false, reason: "hub_request_failed" };
  }
}

export async function handleBloggerWebSubRequest(
  request: Request,
  db: WebSubDB,
  appCryptoSecret: string,
  notify: (userId: string, blogId: string) => Promise<void>,
): Promise<Response> {
  const url = new URL(request.url);
  const topic = url.searchParams.get("topic") || "";
  const userId = url.searchParams.get("user") || "";
  const blogId = url.searchParams.get("blog") || "";
  if (!topic || topic.length > 2048 || !userId || userId.length > 128 || !blogId || blogId.length > 128 || !appCryptoSecret) return new Response("Invalid subscription", { status: 400 });
  const row = await db.prepare("SELECT user_id,blog_id,topic_url,hub_url,lease_expires_at,subscription_state FROM blogger_websub_subscriptions WHERE topic_url=? AND user_id=? AND blog_id=?").bind(topic, userId, blogId).first<WebSubSubscription>();
  if (!row) return new Response("Unknown topic", { status: 404 });
  const verifyToken = await derive(appCryptoSecret, "verify", row.user_id, row.blog_id);
  const signatureSecret = await derive(appCryptoSecret, "signature", row.user_id, row.blog_id);

  if (request.method === "GET") {
    const mode = url.searchParams.get("hub.mode") || "";
    const suppliedTopic = url.searchParams.get("hub.topic") || "";
    const suppliedToken = url.searchParams.get("hub.verify_token") || "";
    const challenge = url.searchParams.get("hub.challenge") || "";
    if (!challenge || suppliedTopic !== row.topic_url || suppliedToken !== verifyToken || !["subscribe", "unsubscribe"].includes(mode)) return new Response("Verification rejected", { status: 403 });
    if (mode === "subscribe") {
      const lease = Math.max(3600, Math.min(2592000, Number(url.searchParams.get("hub.lease_seconds") || 864000) || 864000));
      await db.prepare("UPDATE blogger_websub_subscriptions SET subscription_state='active',lease_expires_at=datetime('now',?),last_error_code=NULL,updated_at=CURRENT_TIMESTAMP WHERE topic_url=? AND user_id=? AND blog_id=?").bind("+" + lease + " seconds", row.topic_url, row.user_id, row.blog_id).run();
    } else {
      await db.prepare("UPDATE blogger_websub_subscriptions SET subscription_state='expired',lease_expires_at=NULL,updated_at=CURRENT_TIMESTAMP WHERE topic_url=? AND user_id=? AND blog_id=?").bind(row.topic_url, row.user_id, row.blog_id).run();
    }
    return new Response(challenge, { status: 200, headers: { "content-type": "text/plain; charset=utf-8", "cache-control": "no-store" } });
  }

  if (request.method !== "POST") return new Response("Method not allowed", { status: 405, headers: { allow: "GET, POST" } });
  if (row.subscription_state !== "active" || (row.lease_expires_at && Date.parse(row.lease_expires_at) <= Date.now())) return new Response("Subscription inactive", { status: 410 });
  const length = Number(request.headers.get("content-length") || 0);
  if (length > 1024 * 1024) return new Response("Notification too large", { status: 413 });
  const reader = request.body?.getReader();
  if (!reader) return new Response("Empty notification", { status: 400 });
  const chunks: Uint8Array[] = []; let total = 0;
  while (true) { const part = await reader.read(); if (part.done) break; total += part.value.byteLength; if (total > 1024 * 1024) { await reader.cancel(); return new Response("Notification too large", { status: 413 }); } chunks.push(part.value); }
  const bytes = new Uint8Array(total); let offset = 0; for (const chunk of chunks) { bytes.set(chunk, offset); offset += chunk.byteLength; }
  const signature = request.headers.get("x-hub-signature-256") || request.headers.get("x-hub-signature") || "";
  if (!(await signatureMatches(signatureSecret, bytes, signature))) return new Response("Invalid notification signature", { status: 401 });
  await db.prepare("UPDATE blogger_websub_subscriptions SET wake_pending=1,wake_sequence=wake_sequence+1,last_notification_at=CURRENT_TIMESTAMP,last_error_code=NULL,updated_at=CURRENT_TIMESTAMP WHERE topic_url=? AND user_id=? AND blog_id=? AND subscription_state='active'").bind(row.topic_url, row.user_id, row.blog_id).run();
  await notify(row.user_id, row.blog_id);
  return new Response("Accepted", { status: 202, headers: { "cache-control": "no-store" } });
}
