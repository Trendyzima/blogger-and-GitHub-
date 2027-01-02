/**
 * Direct Blogger route: browser -> Google Identity Services -> Blogger API.
 *
 * No Blueski Worker, Cloudflare Worker, or Instabox endpoint participates in
 * publishing or reading posts. The caller must obtain the linked Blogger
 * identity from the canonical account authority before requesting a token.
 * OAuth access tokens are held in memory only and never persisted.
 */
export const BLOGGER_API_BASE = "https://www.googleapis.com/blogger/v3";
export const BLOGGER_SCOPE = "https://www.googleapis.com/auth/blogger";

type GoogleTokenResponse = { access_token?: string; expires_in?: number; error?: string; error_description?: string };
type GoogleTokenClient = { requestAccessToken(options?: { prompt?: string; hint?: string }): void };
declare global {
  interface Window {
    google?: { accounts?: { oauth2?: { initTokenClient(options: {
      client_id: string; scope: string; callback(response: GoogleTokenResponse): void;
      error_callback?(error: { type?: string; message?: string }): void;
    }): GoogleTokenClient } } };
  }
}
export type LinkedBloggerIdentity = { sub: string; email: string };
export type BloggerPost = {
  kind?: string; id: string; blog?: { id?: string }; title?: string; content?: string;
  url?: string; published?: string; updated?: string; labels?: string[];
  customMetaData?: string; author?: { id?: string; displayName?: string; url?: string; image?: { url?: string } };
  images?: Array<{ url?: string }>; status?: string;
};
type BloggerListResponse = { items?: BloggerPost[]; nextPageToken?: string; error?: { message?: string } };
export type DirectPublishInput = { blogId: string; title: string; content: string; labels?: string[]; draft?: boolean; idempotencyKey: string };
export type DirectPublishResult = { post: BloggerPost; duplicate: boolean };
export type DirectPublishOptions = {
  allowInsert?: boolean;
  beforeInsert?: () => Promise<boolean>;
  onProviderFailure?: (providerStatus: number, providerErrorCode: string) => Promise<void>;
};
class BloggerApiError extends Error {
  readonly status: number;
  readonly providerErrorCode: string;

  constructor(status: number, providerErrorCode: string, message: string) {
    super(message);
    this.name = "BloggerApiError";
    this.status = status;
    this.providerErrorCode = providerErrorCode;
  }
}
type CachedBloggerToken = { token: string; expiresAt: number };
const directBloggerTokens = new Map<string, CachedBloggerToken>();

let gisLoad: Promise<void> | null = null;
function loadGoogleIdentityServices(): Promise<void> {
  if (window.google?.accounts?.oauth2) return Promise.resolve();
  if (gisLoad) return gisLoad;
  const loading = new Promise<void>((resolve, reject) => {
    const existing = document.querySelector<HTMLScriptElement>('script[data-blueski-google-identity="true"]');
    const script = existing || document.createElement("script");
    const loaded = () => window.google?.accounts?.oauth2 ? resolve() : reject(new Error("Google Identity Services did not initialize."));
    const failed = () => reject(new Error("Google sign-in could not be loaded. Check your connection and retry."));
    script.addEventListener("load", loaded, { once: true });
    script.addEventListener("error", failed, { once: true });
    if (!existing) {
      script.src = "https://accounts.google.com/gsi/client";
      script.async = true;
      script.defer = true;
      script.dataset.blueskiGoogleIdentity = "true";
      document.head.appendChild(script);
    }
  }).catch(error => { gisLoad = null; throw error; });
  gisLoad = loading;
  return loading;
}

export async function requestDirectBloggerAccessToken(clientId: string, identity: LinkedBloggerIdentity): Promise<string> {
  if (!clientId.trim() || !identity.sub.trim() || !identity.email.trim()) throw new Error("A configured Google OAuth client and verified linked Blogger identity are required.");
  await loadGoogleIdentityServices();
  const cached = directBloggerTokens.get(identity.sub);
  if (cached && cached.expiresAt > Date.now() + 60_000) return cached.token;
  const oauth = window.google?.accounts?.oauth2;
  if (!oauth) throw new Error("Google authorization is unavailable.");
  const granted = await new Promise<{ token: string; expiresIn: number }>((resolve, reject) => {
    const client = oauth.initTokenClient({
      client_id: clientId,
      scope: BLOGGER_SCOPE + " openid email profile",
      callback: response => response.access_token ? resolve({ token: response.access_token, expiresIn: Math.max(60, Math.min(Number(response.expires_in) || 3600, 3600)) }) : reject(new Error(response.error_description || response.error || "Google did not grant Blogger access.")),
      error_callback: error => reject(new Error(error.message || "Google authorization was interrupted.")),
    });
    client.requestAccessToken({ prompt: "", hint: identity.email });
  });
  const token = granted.token;
  const profile = await bloggerRequest<{ sub?: string; email?: string; email_verified?: boolean }>(
    "/v1/userinfo", token, "https://openidconnect.googleapis.com"
  );
  if (profile.sub !== identity.sub || profile.email?.trim().toLowerCase() !== identity.email.trim().toLowerCase() || profile.email_verified !== true) {
    throw new Error("The authorized Google account does not match the Blogger identity linked to this Blueski account. No post was published.");
  }
  directBloggerTokens.set(identity.sub, { token, expiresAt: Date.now() + Math.max(60, granted.expiresIn - 60) * 1000 });
  return token;
}

export function clearDirectBloggerToken(googleSubject: string): void {
  directBloggerTokens.delete(googleSubject);
}

async function bloggerRequest<T>(path: string, token: string, base = BLOGGER_API_BASE, init: RequestInit = {}): Promise<T> {
  const response = await fetch(base + path, {
    ...init,
    headers: { accept: "application/json", authorization: "Bearer " + token, ...(init.body ? { "content-type": "application/json" } : {}), ...init.headers },
    cache: "no-store",
  });
  const payload = await response.json().catch(() => ({})) as T & { error?: { message?: string } };
  if (!response.ok) {
    const retryAfter = response.headers.get("retry-after");
    const message = response.status === 429
      ? "Blogger's shared Google API quota is rate-limited. Switching publishing routes cannot bypass this quota." + (retryAfter ? " Retry-After: " + retryAfter + "." : " Retry the same operation after the quota window resets.")
      : payload.error?.message || (response.status === 401 ? "Blogger authorization expired. Reconnect your Blogger account." : response.status === 403 ? "Google denied access to this Blogger blog." : "Blogger API request failed (" + response.status + ").");
    const providerErrorCode = String((payload as any)?.error?.errors?.[0]?.reason || (payload as any)?.error?.status || "blogger_api_rejected").replace(/[^A-Za-z0-9_.-]/g, "").slice(0, 80) || "blogger_api_rejected";
    throw new BloggerApiError(response.status, providerErrorCode, message);
  }
  return payload;
}

function parseMeta(post: BloggerPost): Record<string, unknown> {
  try { const value = JSON.parse(post.customMetaData || "{}"); return value && typeof value === "object" && !Array.isArray(value) ? value : {}; }
  catch { return {}; }
}

/**
 * Blogger does not expose a server-enforced idempotency-key parameter.
 * We persist our operation key in Blogger's customMetaData and search the
 * complete paginated post list before retrying. If pagination is incomplete,
 * fail closed rather than risk inserting a second post.
 */
async function publishDirectToBloggerOnce(token: string, input: DirectPublishInput, options: DirectPublishOptions = {}): Promise<DirectPublishResult> {
  const blogId = input.blogId.trim(), key = input.idempotencyKey.trim();
  if (!token || !blogId || !key || key.length > 160) throw new Error("A valid Blogger token, destination blog and idempotency key are required.");
  if (!input.title.trim() || !input.content.trim() || input.title.length > 300 || input.content.length > 500000) throw new Error("The post needs a title and content within Blogger's supported limits.");
  let pageToken = "", pages = 0, duplicate: BloggerPost | null = null;
  do {
    const query = new URLSearchParams({ maxResults: "100", fetchBodies: "false" });
    query.append("status", "LIVE");
    query.append("status", "DRAFT");
    query.append("status", "SCHEDULED");
    if (pageToken) query.set("pageToken", pageToken);
    const page = await bloggerRequest<BloggerListResponse>("/blogs/" + encodeURIComponent(blogId) + "/posts?" + query.toString(), token);
    for (const candidate of page.items || []) {
      if (parseMeta(candidate).blueskiPublishKey !== key) continue;
      if (duplicate && duplicate.id !== candidate.id) {
        throw new Error("Blogger contains multiple posts with this Blueski operation key. Publication is paused for manual reconciliation to prevent further duplicates.");
      }
      duplicate = candidate;
    }
    pageToken = page.nextPageToken || "";
    pages++;
    if (pages >= 100 && pageToken) throw new Error("Blogger returned more than 10,000 posts. Retry from Blogger after checking the post list; Blueski stopped to avoid duplicate publication.");
  } while (pageToken);
  if (duplicate) {
    let reconciled = duplicate;
    if (!input.draft && !duplicate.published && String(duplicate.status || "").toUpperCase() !== "LIVE") {
      reconciled = await bloggerRequest<BloggerPost>(
        "/blogs/" + encodeURIComponent(blogId) + "/posts/" + encodeURIComponent(duplicate.id) + "/publish",
        token, BLOGGER_API_BASE, { method: "POST" },
      );
      if (!reconciled.id || reconciled.id !== duplicate.id ||
          (reconciled.blog?.id && reconciled.blog.id !== blogId) ||
          (!reconciled.published && String(reconciled.status || "").toUpperCase() !== "LIVE")) {
        throw new Error("Blogger did not confirm the existing draft was published. Retry reconciliation with the same operation key; do not insert another post.");
      }
    }
    return { post: reconciled, duplicate: true };
  }
  if (options.allowInsert === false) throw new Error("Blogger has not yet confirmed the earlier direct publishing attempt. No second insert was made; retry reconciliation with the same operation key.");
  if (options.beforeInsert && !(await options.beforeInsert())) throw new Error("Another direct publishing attempt already claimed this provider operation. No second Blogger insert was made.");

  const customMetaData = JSON.stringify({ blueskiPublishKey: key, blueskiPublisher: "blueski-fusion-v1" });
  const body = { kind: "blogger#post", blog: { id: blogId }, title: input.title.trim(), content: input.content,
    labels: Array.from(new Set((input.labels || []).map(label => label.trim()).filter(Boolean))).slice(0, 20),
    customMetaData };
  let post: BloggerPost;
  try {
    post = await bloggerRequest<BloggerPost>("/blogs/" + encodeURIComponent(blogId) + "/posts" + (input.draft ? "?isDraft=true" : ""), token, BLOGGER_API_BASE, {
      method: "POST", body: JSON.stringify(body),
    });
  } catch (error) {
    // Only a definitive 4xx provider response (never a timeout, 408, or 5xx)
    // can release the exact claimed provider attempt for safe retry.
    if (error instanceof BloggerApiError && error.status >= 400 && error.status < 500 && error.status !== 408) {
      // A provider rejection is retryable only after Main durably records the
      // exact providerAttemptId. If that acknowledgement fails, surface it and
      // keep the D1 claim fenced rather than pretending the failure was saved.
      await options.onProviderFailure?.(error.status, error.providerErrorCode);
    }
    throw error;
  }
  if (!post.id || !post.url || (post.blog?.id && post.blog.id !== blogId)) throw new Error("Blogger returned an incomplete post identity or URL. Check Blogger before retrying.");
  return { post, duplicate: false };
}

const directPublishInFlight = new Map<string, Promise<DirectPublishResult>>();

/** Serialize retries in this tab and, where supported, across same-origin tabs. */
export async function publishDirectToBlogger(token: string, input: DirectPublishInput, options: DirectPublishOptions = {}): Promise<DirectPublishResult> {
  const name = "blueski-blogger-publish:" + input.blogId.trim() + ":" + input.idempotencyKey.trim();
  if (typeof navigator !== "undefined" && navigator.locks?.request) {
    return navigator.locks.request(name, () => publishDirectToBloggerOnce(token, input, options));
  }
  const existing = directPublishInFlight.get(name);
  if (existing) return existing;
  const pending = publishDirectToBloggerOnce(token, input, options);
  directPublishInFlight.set(name, pending);
  try { return await pending; }
  finally { if (directPublishInFlight.get(name) === pending) directPublishInFlight.delete(name); }
}

export async function listDirectBloggerPosts(token: string, blogId: string, pageToken = "", pageSize = 50): Promise<{ posts: BloggerPost[]; nextPageToken: string }> {
  if (!token || !blogId.trim()) throw new Error("A Blogger token and blog ID are required.");
  const query = new URLSearchParams({ maxResults: String(Math.max(1, Math.min(100, Math.floor(pageSize)))), fetchBodies: "true", orderBy: "PUBLISHED" });
  if (pageToken) query.set("pageToken", pageToken);
  const page = await bloggerRequest<BloggerListResponse>("/blogs/" + encodeURIComponent(blogId) + "/posts?" + query.toString(), token);
  return { posts: (page.items || []).filter(post => !!post.id && !!(post.blog?.id || blogId)), nextPageToken: page.nextPageToken || "" };
}

export type DirectBloggerFeedPost = {
  provider: "blogger"; id: string; sourceBlogId: string; title: string; html: string;
  author: string; authorUrl: string; authorImage?: string; published: string; url: string;
  labels: string[]; image?: string; images: string[]; commentsUrl: string;
};
export type DirectBloggerFeedBatch = { posts: DirectBloggerFeedPost[]; nextPageTokens: Record<string, string> };

function isSafeBloggerMediaUrl(value: string): boolean {
  try {
    const url = new URL(value), host = url.hostname.toLowerCase();
    return url.protocol === "https:" && !url.username && !url.password && !url.port &&
      (host === "blogger.googleusercontent.com" || host.endsWith(".blogger.googleusercontent.com") ||
       host === "bp.blogspot.com" || host.endsWith(".bp.blogspot.com"));
  } catch { return false; }
}
function sanitizeDirectBloggerHtml(value: string): string {
  if (typeof DOMParser === "undefined") return value.replace(/<\s*(script|style|object|embed|form|svg|math|iframe)\b[^>]*>[\s\S]*?<\/\s*\1\s*>/gi, "");
  const parsed = new DOMParser().parseFromString(value, "text/html");
  parsed.querySelectorAll("script,style,object,embed,form,svg,math,meta,link,base,noscript").forEach(node => node.remove());
  const allowed = new Set(["P","BR","STRONG","B","EM","I","U","S","UL","OL","LI","BLOCKQUOTE","H2","H3","A","IMG","VIDEO","TRACK","IFRAME"]);
  const attributes = new Set(["href","src","alt","title","controls","playsinline","target","rel","allow","allowfullscreen","kind","srclang","label","default"]);
  for (const element of Array.from(parsed.body.querySelectorAll("*"))) {
    if (!allowed.has(element.tagName)) { element.replaceWith(parsed.createTextNode(element.textContent || "")); continue; }
    for (const attr of Array.from(element.attributes)) {
      const name = attr.name.toLowerCase(), value = attr.value;
      if (!attributes.has(name) || name.startsWith("on")) { element.removeAttribute(attr.name); continue; }
      if (name === "href") {
        try { const url = new URL(value); if (url.protocol !== "https:" || url.username || url.password || url.port) element.removeAttribute(attr.name); }
        catch { element.removeAttribute(attr.name); }
      }
      if (name === "src") {
        let safe = false;
        if (element.tagName === "IMG" || element.tagName === "VIDEO") safe = isSafeBloggerMediaUrl(value);
        else if (element.tagName === "IFRAME") safe = isSafeBloggerVideoEmbed(value);
        else if (element.tagName === "TRACK") { try { const url = new URL(value); safe = url.protocol === "https:" && !url.username && !url.password && !url.port && url.pathname.toLowerCase().endsWith(".vtt"); } catch {} }
        if (!safe) element.removeAttribute(attr.name);
      }
      if (name === "target" && value !== "_blank") element.removeAttribute(attr.name);
    }
    if (element.tagName === "A" && element.hasAttribute("target")) element.setAttribute("rel","noopener noreferrer");
    if (element.tagName === "IFRAME") {
      element.setAttribute("sandbox","allow-scripts allow-same-origin allow-presentation");
      element.setAttribute("loading","lazy");
    }
  }
  return parsed.body.innerHTML;
}
function isSafeBloggerVideoEmbed(value: string): boolean {
  try {
    const url = new URL(value);
    return url.protocol === "https:" && !url.username && !url.password && !url.port &&
      ((url.hostname === "www.blogger.com" && url.pathname === "/video.g" && (url.searchParams.get("token") || "").length >= 8) ||
       (url.hostname === "www.youtube-nocookie.com" && /^\/embed\/[A-Za-z0-9_-]{11}$/.test(url.pathname)));
  } catch { return false; }
}

function toDirectFeedPost(blogId: string, post: BloggerPost): DirectBloggerFeedPost | null {
  if (!post.id || (post.blog?.id && post.blog.id !== blogId) || !post.url) return null;
  try { const url = new URL(post.url); if (url.protocol !== "https:" || url.username || url.password || url.port) return null; }
  catch { return null; }
  const html = sanitizeDirectBloggerHtml(post.content || "");
  const media = typeof DOMParser !== "undefined" ? new DOMParser().parseFromString(html, "text/html") : null;
  const images = Array.from(new Set([
    ...(post.images || []).map(item => item.url || ""),
    ...Array.from(media?.querySelectorAll("img[src]") || []).map(node => node.getAttribute("src") || ""),
  ].filter(isSafeBloggerMediaUrl))).slice(0, 10);
  return {
    provider: "blogger", id: blogId + ":" + post.id, sourceBlogId: blogId,
    title: post.title?.trim() || "Untitled update", html,
    author: post.author?.displayName || "Blogger member", authorUrl: post.author?.url || post.url,
    authorImage: post.author?.image?.url, published: post.published || post.updated || "",
    url: post.url, labels: Array.isArray(post.labels) ? post.labels.filter(Boolean) : [],
    image: images[0], images, commentsUrl: post.url + "#comment-form",
  };
}

/** Read each member-owned blog directly from Blogger, then merge on canonical source identity. */
export async function loadDirectBloggerFeed(
  token: string, blogIds: string[], pageTokens: Record<string, string> = {}, pageSize = 50,
): Promise<DirectBloggerFeedBatch> {
  const uniqueBlogIds = Array.from(new Set(blogIds.map(id => id.trim()).filter(Boolean)));
  if (uniqueBlogIds.length > 50) throw new Error("This direct sync supports up to 50 connected blogs per request. Sync in smaller batches.");
  const batches = await Promise.all(uniqueBlogIds.map(async blogId => ({
    blogId, page: await listDirectBloggerPosts(token, blogId, pageTokens[blogId] || "", pageSize),
  })));
  const posts = dedupeBloggerPosts(batches.flatMap(({ blogId, page }) =>
    page.posts.map(post => toDirectFeedPost(blogId, post)).filter((post): post is DirectBloggerFeedPost => !!post)
  ));
  posts.sort((a, b) => Date.parse(b.published || "") - Date.parse(a.published || ""));
  return {
    posts,
    nextPageTokens: Object.fromEntries(batches.filter(batch => batch.page.nextPageToken).map(batch => [batch.blogId, batch.page.nextPageToken])),
  };
}

/** Merge direct Blogger reads with indexed feed rows by immutable Blogger identity and canonical URL. */
export function dedupeBloggerPosts<T extends { id?: string; blogId?: string; sourceBlogId?: string; blog?: { id?: string }; url?: string }>(posts: T[]): T[] {
  const seen = new Set<string>(), result: T[] = [];
  for (const post of posts) {
    const blogId = post.blogId || post.sourceBlogId || post.blog?.id || "";
    const normalizedPostId = blogId && post.id?.startsWith(blogId + ":") ? post.id.slice(blogId.length + 1) : post.id;
    const identity = blogId && normalizedPostId ? "blogger:" + blogId + ":" + normalizedPostId : "";
    let url = "";
    try { if (post.url) { const parsed = new URL(post.url); parsed.hash = ""; url = parsed.href.replace(/\/$/, ""); } } catch { /* invalid URLs do not form a canonical key */ }
    const identityKey = identity ? "blogger:" + identity : "";
    const urlKey = url ? "url:" + url : "";
    if ((identityKey && seen.has(identityKey)) || (urlKey && seen.has(urlKey))) continue;
    if (identityKey) seen.add(identityKey);
    if (urlKey) seen.add(urlKey);
    result.push(post);
  }
  return result;
}
