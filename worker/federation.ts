import { extractBloggerMediaAttachments } from "./federation-media.ts";
import {
  ACTIVITYSTREAMS_PUBLIC,
  buildActor,
  buildNote,
  buildCreate,
  buildUpdate,
  buildFollow,
  signHttpRequest,
  signHttpMessageRequest,
  verifyHttpSignature,
  getSignatureKeyId,
  validateInboundActivity,
  requireHttpsUrl
} from "@testagram/federation";

// Fifteen starter suggestions for the UI; this set is not an authorization or discovery allowlist.
// Discovery is open to any syntactically valid public HTTPS Fediverse host. Every outbound URL still passes safeRemoteUrl; peer lists are bounded and never followed recursively.
// These are UI suggestions only, never an allowlist. User-directed discovery accepts
// any public ActivityPub-compatible domain that passes the outbound URL guard.
export const SEED_FEDERATION_INSTANCE_DOMAINS = [
  "mastodon.social","pixelfed.social","pixelfed.tokyo","lemmy.world","infosec.exchange",
  "mstdn.jp","mstdn.social","mas.to","hachyderm.io","misskey.io","fosstodon.org",
  "misskey.design","social.vivaldi.net","fedibird.com","wirtube.de"
] as const;

interface FederationEnv {
  DB: D1Database;
  BLOGGER_CLIENT_ID: string;
  BLOGGER_CLIENT_SECRET: string;
  APP_CRYPTO_SECRET?: string;
  FEDERATION_ORIGIN?: string;
  APP_ORIGIN?: string;
  PUBLIC_HANDLE_ORIGIN?: string;
  FEDERATION_DELIVERY_QUEUE?: { send(message: { kind: "federation.delivery.wake"; version: 1 }): Promise<void> };
  FEDERATION_RELAY_URL?: string;
  FEDERATION_RELAY_HMAC_KEY?: string;
  FEDERATION_RELAY_ACCESS_CLIENT_ID?: string;
  FEDERATION_RELAY_ACCESS_CLIENT_SECRET?: string;
  VIDEO_INGEST_HMAC_KEY?: string;
  VIDEO_INGEST_ACCESS_CLIENT_ID?: string;
  VIDEO_INGEST_ACCESS_CLIENT_SECRET?: string;
}
interface FederationDeliveryQueueMessage {
  body: unknown;
  ack: () => void;
  retry: (options?: { delaySeconds?: number }) => void;
}
interface FederationUser { id: string; display_name: string; }
interface FederationServices {
  current: () => Promise<FederationUser | null>;
  encrypt: (value: string) => Promise<string>;
  decrypt: (value: string) => Promise<string>;
  accessToken: (userId: string) => Promise<string>;
  notify: (userId: string, actorId: string | null, kind: string, entityKey: string) => Promise<void>;
  rateLimit?: () => Promise<boolean>;
  rateLimitScoped?: (scope:string,limit:number,windowSeconds:number) => Promise<boolean>;
  invalidateFeedEngagementCounts?: (postKeys:string[]) => Promise<void>;
}
interface LocalProfile {
  user_id: string; username: string; display_name: string; bio: string; avatar_url: string | null;
  is_private: number; enabled: number; actor_url: string; public_key_pem: string;
  private_key_encrypted: string; key_id: string; accept_follow_requests: number;
}
interface RemoteActor {
  id: string; type: string; preferredUsername?: string; name?: string; summary?: string;
  inbox?: string; endpoints?: { sharedInbox?: string };
  publicKey?: { id?: string; owner?: string; publicKeyPem?: string } | Array<{ id?: string; owner?: string; publicKeyPem?: string }>;
  icon?: { url?: string } | null;
  url?: string;
}
const PUBLIC = ACTIVITYSTREAMS_PUBLIC;
const ACTIVITY_JSON = "application/activity+json";
export const ACTIVITYPUB_POST_CONTENT_TYPE = 'application/ld+json; profile="https://www.w3.org/ns/activitystreams"';
/** Prefer the profiled JSON-LD representation when an ActivityPub client requests it. */
export function activityResponseContentType(accept: string | null): string {
  if (!accept) return ACTIVITY_JSON;
  const requestsProfiledJsonLd = accept.split(",").some(range => {
    const [rawType, ...parameters] = range.split(";");
    if (rawType.trim().toLowerCase() !== "application/ld+json") return false;
    const profileParameter = parameters.find(parameter => parameter.trim().toLowerCase().startsWith("profile="));
    if (!profileParameter) return false;
    const rawProfile = profileParameter.trim().slice("profile=".length).trim();
    const profile = rawProfile.startsWith('"') && rawProfile.endsWith('"') ? rawProfile.slice(1, -1) : rawProfile;
    return profile === "https://www.w3.org/ns/activitystreams";
  });
  return requestsProfiledJsonLd ? ACTIVITYPUB_POST_CONTENT_TYPE : ACTIVITY_JSON;
}

const MAX_ACTIVITY_BYTES = 256 * 1024;
const te = new TextEncoder();
const json = (value: unknown, status = 200, type = "application/json") =>
  new Response(JSON.stringify(value), { status, headers: { "content-type": type, "cache-control": "no-store", "x-content-type-options": "nosniff" } });

/** WebFinger is a cross-origin discovery resource and must expose its JRD to browsers. */
export function webfingerJson(value: unknown, status = 200): Response {
  const response = json(value, status, "application/jrd+json");
  const headers = new Headers(response.headers);
  headers.set("access-control-allow-origin", "*");
  headers.set("vary", "rel");
  return new Response(response.body, { status: response.status, statusText: response.statusText, headers });
}

/** ActivityPub documents vary by Accept and must not be cached across representations. */
function activityJson(value: unknown, accept: string | null, status = 200): Response {
  const response = json(value, status, activityResponseContentType(accept));
  const headers = new Headers(response.headers);
  headers.set("vary", "Accept");
  return new Response(response.body, { status: response.status, statusText: response.statusText, headers });
}

/**
 * Cache successful public discovery documents only in the local Worker Cache API.
 * Every actor/WebFinger request revalidates current D1 visibility before lookup;
 * returned responses are externally no-store. Local deletion is best-effort and
 * is never treated as global privacy-revocation proof.
 * Synthetic cache-key variants keep ActivityPub Accept representations apart.
 */
function publicDiscoveryCacheKey(request: Request, variant = ""): Request {
  const keyUrl = new URL(request.url);
  if (variant) keyUrl.searchParams.set("__testagram_ap_variant", variant);
  return new Request(keyUrl.toString(), { method: "GET" });
}
function noStoreDiscoveryResponse(response: Response): Response {
  const headers = new Headers(response.headers);
  headers.set("cache-control", "no-store");
  headers.set("cloudflare-cdn-cache-control", "no-store");
  headers.set("pragma", "no-cache");
  return new Response(response.body, { status: response.status, statusText: response.statusText, headers });
}
async function readPublicDiscoveryCache(request: Request, variant = ""): Promise<Response | null> {
  if (request.method !== "GET" || typeof caches === "undefined") return null;
  const cached = await caches.default.match(publicDiscoveryCacheKey(request, variant));
  return cached ? noStoreDiscoveryResponse(cached) : null;
}
async function cachePublicDiscoveryResponse(request: Request, response: Response, variant = "", ttlSeconds = 20): Promise<Response> {
  if (!response.ok || request.method !== "GET" || typeof caches === "undefined") return noStoreDiscoveryResponse(response);
  const key = publicDiscoveryCacheKey(request, variant);
  const cache = caches.default;
  const cached = await cache.match(key);
  if (cached) return noStoreDiscoveryResponse(cached);
  const headers = new Headers(response.headers);
  headers.set("cache-control", "public, max-age=" + ttlSeconds);
  const cacheable = new Response(response.body, { status: response.status, statusText: response.statusText, headers });
  await cache.put(key, cacheable.clone());
  return noStoreDiscoveryResponse(cacheable);
}

export function filterWebFingerLinks<T extends { rel: string }>(links: T[], requestedRelations: string[]): T[] {
  return requestedRelations.length ? links.filter(link => requestedRelations.includes(link.rel)) : links;
}
const id = (prefix = "fed") => prefix + "_" + Array.from(crypto.getRandomValues(new Uint8Array(16)), x => x.toString(16).padStart(2, "0")).join("");
const origin = (env: FederationEnv) => {
  const value = env.FEDERATION_ORIGIN || "https://api.blueski.top";
  return new URL(requireHttpsUrl(value, "federation origin")).origin;
};
const publicOrigin = (env: FederationEnv) => new URL(requireHttpsUrl(env.PUBLIC_HANDLE_ORIGIN || "https://blueski.top", "public federation handle origin")).origin;
const actorUrl = (env: FederationEnv, userId: string) => origin(env) + "/ap/actors/" + encodeURIComponent(userId);

// Undo must use the same actor identifier as the original activity. Accept the
// former username alias only for legacy rows created before stable-ID binding.
export function buildStableUndo({ federationOrigin, stableActorUrl, username, activityId, originalActivity }: {
  federationOrigin: string; stableActorUrl: string; username: string; activityId: string; originalActivity: any;
}) {
  const base = new URL(requireHttpsUrl(federationOrigin, "federation origin")).origin;
  const legacyActorUrl = base + "/@" + encodeURIComponent(username);
  if (!originalActivity || !["Follow", "Like", "Announce"].includes(originalActivity.type) ||
      ![stableActorUrl, legacyActorUrl].includes(originalActivity.actor)) {
    throw new TypeError("Undo must reference an activity owned by this Testagram account");
  }
  return {
    "@context": "https://www.w3.org/ns/activitystreams",
    id: base + "/ap/activities/" + encodeURIComponent(activityId),
    type: "Undo",
    actor: originalActivity.actor,
    object: originalActivity
  };
}
const pem = (bytes: ArrayBuffer, label: string) => {
  const raw = btoa(String.fromCharCode(...new Uint8Array(bytes)));
  return `-----BEGIN ${label}-----\n${raw.match(/.{1,64}/g)?.join("\n") || raw}\n-----END ${label}-----`;
};
function safeRemoteUrl(value: string, label: string): string {
  const url = new URL(requireHttpsUrl(value, label));
  if (url.username || url.password) throw new TypeError("Remote URLs must not contain credentials");
  // DNS treats a terminal root dot as equivalent to the undotted hostname.
  // Normalize it before local/reserved-name checks so localhost. and *.local.
  // cannot bypass the outbound-request guard.
  const host = url.hostname.toLowerCase().replace(/\.$/, "");
  url.hostname = host; // Canonicalize accepted FQDNs too, so host-based throttles cannot be bypassed with a trailing dot.
  if (url.port && url.port !== "443") throw new TypeError("Unsafe remote port");
  const parts = host.split(".");
  const ipv4 = parts.length === 4 && parts.every(x => /^\d{1,3}$/.test(x)) ? parts.map(Number) : null;
  if (ipv4) {
    const [a,b,c] = ipv4;
    if (ipv4.some(x => x > 255) || a === 0 || a === 10 || a === 127 || a >= 224 ||
        (a === 169 && b === 254) || (a === 172 && b >= 16 && b <= 31) ||
        (a === 192 && (b === 168 || b === 0 && c === 0 || b === 0 && c === 2)) ||
        (a === 100 && b >= 64 && b <= 127) || (a === 198 && (b === 18 || b === 19 || b === 51 && c === 100)) ||
        (a === 203 && b === 0 && c === 113)) throw new TypeError("Private or reserved remote IP");
  }
  if (ipv4) throw new TypeError("Remote federation URLs must use DNS hostnames, not IP literals");
  if (host === "localhost" || host.endsWith(".localhost") || host.endsWith(".local") ||
      host.endsWith(".internal") || host.endsWith(".test") || host.endsWith(".invalid") || host.endsWith(".example") ||
      host.endsWith(".onion") || host.includes(":")) throw new TypeError("Unsafe remote hostname");
  return url.href;
}

type FederationDnsAnswer = {type?:number;data?:string;TTL?:number};
type FederationDnsResponse = {Status?:number;Answer?:FederationDnsAnswer[]};
const federationDnsCache = new Map<string,{expiresAt:number;addresses:string[]}>();

function ipv4Octets(value:string):number[]|null {
  const parts=value.split(".");
  if(parts.length!==4||parts.some(part=>!/^\d{1,3}$/.test(part)))return null;
  const octets=parts.map(Number);
  return octets.every(part=>part>=0&&part<=255)?octets:null;
}
function ipv4Number(value:string):number|null {
  const parts=ipv4Octets(value);
  return parts?((parts[0]*256+parts[1])*256+parts[2])*256+parts[3]:null;
}
function ipv4InCidr(value:string,network:string,prefix:number):boolean {
  const address=ipv4Number(value),base=ipv4Number(network);
  if(address===null||base===null)return false;
  const mask=prefix===0?0:(0xffffffff<<(32-prefix))>>>0;
  return ((address>>>0)&mask)===((base>>>0)&mask);
}
export function isPublicFederationDnsAddress(value:string):boolean {
  if(ipv4Octets(value)){
    const blocked:[string,number][]=[
      ["0.0.0.0",8],["10.0.0.0",8],["100.64.0.0",10],["127.0.0.0",8],
      ["169.254.0.0",16],["172.16.0.0",12],["192.0.0.0",24],["192.0.2.0",24],
      ["192.88.99.0",24],["192.168.0.0",16],["198.18.0.0",15],
      ["198.51.100.0",24],["203.0.113.0",24],["224.0.0.0",4],["240.0.0.0",4]
    ];
    return !blocked.some(([network,prefix])=>ipv4InCidr(value,network,prefix));
  }
  let raw=value.toLowerCase().replace(/^\[|\]$/g,"");
  if(raw.includes("%"))return false;
  if(raw.includes(".")){
    const split=raw.lastIndexOf(":");
    if(split<0)return false;
    const octets=ipv4Octets(raw.slice(split+1));
    if(!octets)return false;
    raw=raw.slice(0,split)+":"+((octets[0]<<8)|octets[1]).toString(16)+":"+((octets[2]<<8)|octets[3]).toString(16);
  }
  const halves=raw.split("::");
  if(halves.length>2)return false;
  const left=halves[0]?halves[0].split(":"):[];
  const right=halves.length===2&&halves[1]?halves[1].split(":"):[];
  const words=halves.length===2
    ? [...left,...Array(Math.max(0,8-left.length-right.length)).fill("0"),...right]
    : left;
  if(words.length!==8||words.some(word=>! /^[0-9a-f]{1,4}$/.test(word)))return false;
  const first=parseInt(words[0],16),second=parseInt(words[1],16);
  // Only global-unicast 2000::/3 is eligible. Exclude protocol assignments,
  // 6to4 and documentation ranges even though some sit inside that aggregate.
  if(first<0x2000||first>0x3fff)return false;
  if(first===0x2001&&second<=0x01ff)return false;
  if(first===0x2001&&second===0x0db8)return false;
  if(first===0x2002)return false;
  if(first===0x3fff&&second<=0x0fff)return false;
  return true;
}

export async function resolveRemoteHostPublicly(hostname:string,fetcher:typeof fetch=fetch):Promise<{addresses:string[];ttlSeconds:number}> {
  const host=hostname.toLowerCase().replace(/\.$/,"");
  if(!host||host.includes(":")||!host.includes("."))throw new TypeError("Remote host must be a public DNS hostname");
  const cached=federationDnsCache.get(host);
  if(cached&&cached.expiresAt>Date.now())return {addresses:[...cached.addresses],ttlSeconds:Math.max(1,Math.ceil((cached.expiresAt-Date.now())/1000))};
  const query=async(type:"A"|"AAAA")=>{
    const url="https://cloudflare-dns.com/dns-query?name="+encodeURIComponent(host)+"&type="+type;
    const response=await fetcher(url,{headers:{accept:"application/dns-json"},redirect:"manual",cache:"no-store",signal:AbortSignal.timeout(5000)});
    if(!response.ok||response.status>=300&&response.status<400)throw new Error("Federation DNS preflight failed");
    const payload=await response.json() as FederationDnsResponse;
    if(payload.Status!==0)throw new TypeError("Remote host did not resolve cleanly");
    return payload.Answer||[];
  };
  const [aRecords,aaaaRecords]=await Promise.all([query("A"),query("AAAA")]);
  const records=[...aRecords,...aaaaRecords].filter(record=>record.type===1||record.type===28);
  const addresses=records.map(record=>String(record.data||"")).filter(Boolean);
  if(!addresses.length)throw new TypeError("Remote host has no public A or AAAA address");
  if(records.some(record=>record.type===1?!ipv4Octets(String(record.data||"")):ipv4Octets(String(record.data||""))!==null))
    throw new TypeError("Remote DNS answer address family did not match its record type");
  if(addresses.some(address=>!isPublicFederationDnsAddress(address)))throw new TypeError("Remote host resolves to a private or reserved address");
  const ttlValues=records.map(record=>Number.isFinite(Number(record.TTL))?Number(record.TTL):30);
  const ttlSeconds=Math.max(0,Math.min(30,...ttlValues));
  if(ttlSeconds>0)federationDnsCache.set(host,{expiresAt:Date.now()+ttlSeconds*1000,addresses});
  return {addresses:[...addresses],ttlSeconds};
}

export function federationDeliveryDomain(value: string): string {
  return new URL(safeRemoteUrl(value, "delivery inbox")).hostname.toLowerCase();
}

export function federationRetryDelaySeconds(attempt: number, random: () => number = Math.random): number {
  const normalizedAttempt = Math.max(1, Math.floor(Number.isFinite(attempt) ? attempt : 1));
  const base = Math.min(21600, 30 * Math.pow(2, Math.min(normalizedAttempt - 1, 10)));
  const sample = Math.min(0.999999, Math.max(0, Number(random()) || 0));
  const jitterWindow = Math.max(1, Math.floor(base * 0.2));
  return Math.min(21600, base + Math.floor(sample * (jitterWindow + 1)));
}

type RemoteFetchSigner = { keyId:string; privateKeyPem:string };
async function fetchJson(
  urlValue: string,
  maxBytes = 65536,
  signer?:RemoteFetchSigner,
  accept = ACTIVITYPUB_POST_CONTENT_TYPE + ", " + ACTIVITY_JSON + ", application/json"
): Promise<any> {
  const url = safeRemoteUrl(urlValue, "remote actor URL");
  // Preflight every A/AAAA answer. The deployed Workers global fetch layer also blocks private/reserved targets at connection time,
  // closing DNS-rebinding races between this lookup and the actual outbound connection.
  await resolveRemoteHostPublicly(new URL(url).hostname);
  const headers = new Headers({ accept });
  if (signer) {
    // Mastodon instances with Authorized Fetch require signed GET requests for
    // actor documents. Sign the empty GET body with the requesting Testagram actor.
    const signed = await signHttpRequest({url,method:"GET",bodyBytes:new Uint8Array(),keyId:signer.keyId,privateKeyPem:signer.privateKeyPem});
    headers.set("Date",signed.date);
    if(signed.digest)headers.set("Digest",signed.digest);
    headers.set("Signature",signed.signature);
  }
  let response = await fetch(url, {
    headers,
    redirect: "manual",
    signal: AbortSignal.timeout(10000)
  });
  if(signer&&(response.status===400||response.status===401)){
    // Mastodon 4.7+ can fall back to RFC9421 when legacy draft signatures fail.
    const modern=await signHttpMessageRequest({url,method:"GET",bodyBytes:new Uint8Array(),keyId:signer.keyId,privateKeyPem:signer.privateKeyPem});
    const modernHeaders=new Headers({accept:ACTIVITYPUB_POST_CONTENT_TYPE+", "+ACTIVITY_JSON+", application/json"});
    if(modern.contentDigest)modernHeaders.set("Content-Digest",modern.contentDigest);
    modernHeaders.set("Signature-Input",modern.signatureInput);
    modernHeaders.set("Signature",modern.signature);
    response=await fetch(url,{headers:modernHeaders,redirect: "manual",signal:AbortSignal.timeout(10000)});
  }
  if (!response.ok) throw new Error(`Remote server returned HTTP ${response.status}`);
  const type = (response.headers.get("content-type") || "").toLowerCase();
  if (!type.includes("json")) throw new TypeError("Remote actor did not return JSON");
  const lengthHeader = response.headers.get("content-length");
  if (lengthHeader !== null) {
    const length = Number(lengthHeader);
    if (!Number.isSafeInteger(length) || length < 0 || length > maxBytes) {
      await response.body?.cancel();
      throw new TypeError("Remote response has an invalid or excessive Content-Length");
    }
  }
  if (!response.body) throw new TypeError("Remote response has no body");
  const reader = response.body.getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;
  try {
    while (true) {
      const part = await reader.read();
      if (part.done) break;
      total += part.value.byteLength;
      if (total > maxBytes) {
        await reader.cancel("Remote response exceeded its byte limit");
        throw new TypeError("Remote response is too large");
      }
      chunks.push(part.value);
    }
  } finally {
    reader.releaseLock();
  }
  const bytes = new Uint8Array(total);
  let offset = 0;
  for (const chunk of chunks) { bytes.set(chunk, offset); offset += chunk.byteLength; }
  return JSON.parse(new TextDecoder("utf-8", { fatal: true, ignoreBOM: false }).decode(bytes));
}
function keyFromActor(actor: RemoteActor, keyId: string) {
  const keys = Array.isArray(actor.publicKey) ? actor.publicKey : actor.publicKey ? [actor.publicKey] : [];
  const key = keys.find(x => x.id === keyId && x.owner === actor.id && typeof x.publicKeyPem === "string");
  if (!key || key.publicKeyPem!.length > 8192) throw new TypeError("The signing key is not owned by the claimed actor");
  return key;
}
async function resolveRemoteActor(actorValue: string, expectedKeyId?: string, signer?:RemoteFetchSigner): Promise<{ actor: RemoteActor; key?: { id?: string; owner?: string; publicKeyPem?: string }; inbox: string }> {
  const actorId = safeRemoteUrl(actorValue, "remote actor ID");
  const actor = await fetchJson(actorId,65536,signer) as RemoteActor;
  if (!actor || actor.id !== actorId || actor.type !== "Person" && actor.type !== "Service" && actor.type !== "Application" && actor.type !== "Organization") {
    throw new TypeError("Invalid ActivityPub actor document");
  }
  const actorHost = new URL(actorId).hostname.toLowerCase();
  const inbox = safeRemoteUrl(actor.inbox || "", "remote inbox");
  const shared = actor.endpoints?.sharedInbox ? safeRemoteUrl(actor.endpoints.sharedInbox, "remote shared inbox") : "";
  if (new URL(inbox).hostname.toLowerCase() !== actorHost || (shared && new URL(shared).hostname.toLowerCase() !== actorHost)) throw new TypeError("Remote inbox must be on the actor origin");
  const keys = Array.isArray(actor.publicKey) ? actor.publicKey : actor.publicKey ? [actor.publicKey] : [];
  const key = expectedKeyId ? keyFromActor(actor, expectedKeyId) : keys.find(x => x.owner === actor.id && typeof x.publicKeyPem === "string");
  if (!key || !key.id || !key.publicKeyPem) throw new TypeError("Remote actor has no usable public key");
  return { actor, key, inbox: shared || inbox };
}
async function resolveActorInput(value: string, signer?:RemoteFetchSigner): Promise<{ actor: RemoteActor; key?: { id?: string; owner?: string; publicKeyPem?: string }; inbox: string }> {
  const input = value.trim();
  let handle = "";
  if (/^acct:/i.test(input) || /^@?[A-Za-z0-9_.-]{1,100}@[A-Za-z0-9.-]{1,253}$/.test(input)) {
    const normalized = input.replace(/^acct:/i,"").replace(/^@/,"");
    const match = /^([A-Za-z0-9_.-]{1,100})@([A-Za-z0-9.-]{1,253})$/i.exec(normalized);
    if (!match) throw new TypeError("Use @username@server, acct:username@server, or a remote profile URL");
    handle = match[1] + "@" + match[2].toLowerCase();
  } else {
    const profileUrl = new URL(safeRemoteUrl(input, "remote profile URL"));
    const mastodonProfile = /^\/@([A-Za-z0-9_.-]{1,100})\/?$/.exec(profileUrl.pathname);
    if (mastodonProfile) handle = mastodonProfile[1] + "@" + profileUrl.hostname;
  }
  if (!handle) return resolveRemoteActor(safeRemoteUrl(input, "remote actor URL"),undefined,signer);
  const domain = handle.split("@")[1];
  const webfingerUrl = "https://" + domain + "/.well-known/webfinger?resource=" + encodeURIComponent("acct:" + handle);
  const document = await fetchJson(webfingerUrl, 32768, undefined, "application/jrd+json, application/json");
  const subject = /^acct:([^@]+)@([^@]+)$/i.exec(String(document?.subject || ""));
  const [expectedUsername, expectedDomain] = handle.split("@");
  if (!subject || subject[1].toLowerCase() !== expectedUsername.toLowerCase() ||
      subject[2].toLowerCase() !== expectedDomain.toLowerCase()) {
    throw new TypeError("Remote WebFinger subject does not match the requested account");
  }
  const links = Array.isArray(document.links) ? document.links : [];
  const self = links.find((link:any) => link?.rel === "self" && typeof link.href === "string" &&
    (String(link.type || "").includes("activity+json") || String(link.type || "").includes("ld+json")));
  if (!self) throw new TypeError("Remote WebFinger did not publish an ActivityPub actor link");
  return resolveRemoteActor(safeRemoteUrl(self.href, "WebFinger actor URL"),undefined,signer);
}
function isPublicFederationDomain(value:string):boolean{
  const domain=value.toLowerCase();
  const labels=domain.split(".");
  if(domain.length>253||labels.length<2||labels.some(label=>label.length<1||label.length>63||!/^[a-z0-9](?:[a-z0-9-]*[a-z0-9])?$/i.test(label))||labels.every(label=>/^[0-9]+$/.test(label)))return false;
  try{return new URL(safeRemoteUrl("https://"+domain,"instance domain")).hostname.toLowerCase()===domain;}catch{return false;}
}
export type DiscoveredFederationInstance = {
  domain:string; url:string; software:string|null; version:string|null; title:string;
  description:string; users:number|null; activeMonth:number|null; statuses:number|null;
  languages:string[]; peers:string[]; discoveredAt:string; healthStatus:"reachable";
};
/** Probe one explicitly requested public Fediverse instance. This is bounded, user-directed discovery, not an open-ended crawler. */
export async function discoverFederationInstance(input:string):Promise<DiscoveredFederationInstance>{
  const raw=input.trim().replace(/^https?:\/\//i,"").replace(/\/$/,"");
  if(!raw||raw.length>253||/[\/@?#]/.test(raw))throw new TypeError("Enter an instance domain such as mastodon.social");
  const base=safeRemoteUrl("https://"+raw,"Fediverse instance");
  const parsed=new URL(base),domain=parsed.hostname.toLowerCase();
  if(!isPublicFederationDomain(domain)||parsed.pathname!=="/"||parsed.port&&parsed.port!=="443")throw new TypeError("Enter a valid public instance domain without a path or port");
  let instance:any=null;
  for(const endpoint of [base+"api/v2/instance",base+"api/v1/instance"]){
    try{instance=await fetchJson(endpoint,131072);if(instance&&typeof instance==="object"&&(instance.domain||instance.title||instance.stats))break;instance=null}catch{}
  }
  let software:string|null=null,version:string|null=String(instance?.version||"").slice(0,80)||null,nodeInfo:any=null;
  try{
    const discovery=await fetchJson(base+".well-known/nodeinfo",32768);
    const links=Array.isArray(discovery.links)?discovery.links:[];
    const supportedRels=[
      "http://nodeinfo.diaspora.software/ns/schema/2.1",
      "http://nodeinfo.diaspora.software/ns/schema/2.0",
      "http://nodeinfo.diaspora.software/ns/schema/1.1",
      "http://nodeinfo.diaspora.software/ns/schema/1.0"
    ];
    const link=supportedRels.map(rel=>links.find((x:any)=>x?.rel===rel&&typeof x?.href==="string")).find(Boolean);
    if(link){
      const nodeUrl=safeRemoteUrl(link.href,"NodeInfo endpoint");
      if(new URL(nodeUrl).hostname.toLowerCase()===domain){
        nodeInfo=await fetchJson(nodeUrl,65536);
        software=String(nodeInfo?.software?.name||"").slice(0,80)||null;
        version=String(nodeInfo?.software?.version||instance?.version||"").slice(0,80)||null;
      }
    }
  }catch{}
  let peers:string[]=[];
  try{
    const rawPeers=await fetchJson(base+"api/v1/instance/peers",65536);
    if(Array.isArray(rawPeers))peers=Array.from(new Set(rawPeers.slice(0,500).filter((x:any)=>typeof x==="string"&&isPublicFederationDomain(x)).map((x:string)=>x.trim().toLowerCase()))).slice(0,15);
  }catch{}
  if(!instance&&!nodeInfo)throw new Error("The server did not publish reachable Mastodon or NodeInfo metadata; it is not marked as a healthy discovery candidate");
  const stats=instance?.stats||{};
  const activeMonth=stats.active_month??instance?.usage?.users?.active_month??nodeInfo?.usage?.users?.activeMonth;
  const description=String(instance?.description||instance?.short_description||nodeInfo?.metadata?.description||"").replace(/<[^>]*>/g," ").replace(/\s+/g," ").trim().slice(0,1000);
  const languages=Array.isArray(instance?.languages)?instance.languages.filter((x:any)=>typeof x==="string").slice(0,20):[];
  return {
    domain,url:base,software:software||(instance?.version?"mastodon":null),version,
    title:String(instance?.title||instance?.domain||nodeInfo?.metadata?.nodeName||domain).slice(0,160),
    description,users:Number.isFinite(Number(stats.user_count))?Number(stats.user_count):null,
    activeMonth:activeMonth!==undefined&&activeMonth!==null&&Number.isFinite(Number(activeMonth))?Number(activeMonth):null,
    statuses:Number.isFinite(Number(stats.status_count))?Number(stats.status_count):null,
    languages,peers,discoveredAt:new Date().toISOString(),healthStatus:"reachable"
  };
}

async function saveRemoteActor(env: FederationEnv, actor: RemoteActor, key: { id?: string; owner?: string; publicKeyPem?: string }, inbox: string) {
  const url = new URL(actor.id);
  const icon = typeof actor.icon?.url === "string" ? safeRemoteUrl(actor.icon.url, "remote avatar") : null;
  await env.DB.prepare(`INSERT INTO federation_remote_actors(actor_url,preferred_username,domain,inbox_url,shared_inbox_url,public_key_id,public_key_pem,display_name,summary,avatar_url,fetched_at,disabled)
    VALUES(?,?,?,?,?,?,?,?,?,?,CURRENT_TIMESTAMP,0)
    ON CONFLICT(actor_url) DO UPDATE SET preferred_username=excluded.preferred_username,domain=excluded.domain,inbox_url=excluded.inbox_url,shared_inbox_url=excluded.shared_inbox_url,public_key_id=excluded.public_key_id,public_key_pem=excluded.public_key_pem,display_name=excluded.display_name,summary=excluded.summary,avatar_url=excluded.avatar_url,fetched_at=CURRENT_TIMESTAMP,disabled=0`)
    .bind(actor.id, String(actor.preferredUsername || "").slice(0, 100), url.hostname, safeRemoteUrl(actor.inbox || inbox, "remote inbox"),
      actor.endpoints?.sharedInbox ? safeRemoteUrl(actor.endpoints.sharedInbox, "remote shared inbox") : null,
      key.id, key.publicKeyPem, String(actor.name || actor.preferredUsername || "").slice(0, 160),
      String(actor.summary || "").slice(0, 2000), icon).run();
}
function plainText(html: string) {
  return html.replace(/<\s*(script|style|iframe|object|svg|form)[^>]*>[\s\S]*?<\/\s*\1\s*>/gi, " ")
    .replace(/<[^>]*>/g, " ").replace(/&nbsp;/gi, " ").replace(/&amp;/gi, "&")
    .replace(/&lt;/gi, "<").replace(/&gt;/gi, ">").replace(/&quot;/gi, '"')
    .replace(/&#39;|&apos;/gi, "'").replace(/\s+/g, " ").trim().slice(0, 20000);
}
function sanitizeHtml(html: string) {
  return html.slice(0, 20000)
    .replace(/<\s*(script|style|iframe|object|embed|form|svg|math)[^>]*>[\s\S]*?<\/\s*\1\s*>/gi, "")
    .replace(/<(script|style|iframe|object|embed|form|svg|math)\b[^>]*\/?\s*>/gi, "")
    .replace(/\s+on[a-z]+\s*=\s*("[^"]*"|'[^']*'|[^\s>]+)/gi, "")
    .replace(/\s+(?:style|src|srcset|poster|background|xlink:href|formaction|srcdoc)\s*=\s*("[^"]*"|'[^']*'|[^\s>]+)/gi, "")
    .replace(/\s+href\s*=\s*("|')(?!https?:\/\/)[\s\S]*?\1/gi, "")
    .replace(/\s+href\s*=\s*(?!["'])(?!https?:\/\/)[^\s>]+/gi, "")
    .replace(/<\/?(?!p\b|br\b|a\b|span\b|strong\b|em\b|b\b|i\b|u\b|blockquote\b|ul\b|ol\b|li\b|h[1-6]\b|code\b|pre\b)[a-z][^>]*>/gi, "");
}
function isPublicAddressed(value: any) {
  const addresses = [...(Array.isArray(value?.to) ? value.to : []), ...(Array.isArray(value?.cc) ? value.cc : [])];
  return addresses.includes(PUBLIC);
}
function attachmentRefs(note: any) {
  const source=Array.isArray(note.attachment)?note.attachment:
    note.attachment&&typeof note.attachment==="object"?[note.attachment]:[];
  return source.slice(0, 20).flatMap((item: any) => {
    if (!item || typeof item !== "object" || !["Image", "Video", "Audio", "Document"].includes(item.type)) return [];
    const rawUrl=Array.isArray(item.url)
      ? item.url.find((entry:any)=>typeof entry==="string"||(entry&&typeof entry.href==="string"))
      : item.url;
    const urlValue=typeof rawUrl==="string"?rawUrl:rawUrl&&typeof rawUrl.href==="string"?rawUrl.href:"";
    try {
      const url = safeRemoteUrl(urlValue, "remote attachment");
      return [{ type: item.type, url, mediaType: String(item.mediaType || "").slice(0, 100), name: String(item.name || "").slice(0, 200) }];
    } catch { return []; }
  });
}

async function localProfile(env: FederationEnv, username: string): Promise<LocalProfile | null> {
  return env.DB.prepare(`SELECT u.id AS user_id,p.username,u.display_name,p.bio,COALESCE(pb.avatar_url,u.avatar_url) AS avatar_url,COALESCE(c.is_private,0) AS is_private,
    COALESCE(f.enabled,0) AS enabled,COALESCE(f.actor_url,'') AS actor_url,COALESCE(f.public_key_pem,'') AS public_key_pem,
    COALESCE(f.private_key_encrypted,'') AS private_key_encrypted,COALESCE(f.key_id,'') AS key_id,
    COALESCE(f.accept_follow_requests,1) AS accept_follow_requests
    FROM social_profiles p JOIN users u ON u.id=p.user_id
    LEFT JOIN member_profile_controls c ON c.user_id=u.id
    LEFT JOIN member_profile_branding pb ON pb.user_id=u.id
    LEFT JOIN federation_accounts f ON f.user_id=u.id
    WHERE lower(p.username)=lower(?) LIMIT 1`).bind(username).first<LocalProfile>();
}
async function localProfileById(env: FederationEnv, userId: string): Promise<LocalProfile | null> {
  const sql = "SELECT u.id AS user_id,p.username,u.display_name,p.bio,COALESCE(pb.avatar_url,u.avatar_url) AS avatar_url,COALESCE(c.is_private,0) AS is_private,COALESCE(f.enabled,0) AS enabled,COALESCE(f.actor_url,'') AS actor_url,COALESCE(f.public_key_pem,'') AS public_key_pem,COALESCE(f.private_key_encrypted,'') AS private_key_encrypted,COALESCE(f.key_id,'') AS key_id,COALESCE(f.accept_follow_requests,1) AS accept_follow_requests FROM users u JOIN social_profiles p ON p.user_id=u.id LEFT JOIN member_profile_controls c ON c.user_id=u.id LEFT JOIN member_profile_branding pb ON pb.user_id=u.id LEFT JOIN federation_accounts f ON f.user_id=u.id WHERE u.id=? LIMIT 1";
  return env.DB.prepare(sql).bind(userId).first<LocalProfile>();
}
async function localAccount(env: FederationEnv, userId: string) {
  return env.DB.prepare(`SELECT f.*,p.username,p.bio,u.display_name,COALESCE(c.is_private,0) AS is_private
    FROM federation_accounts f JOIN social_profiles p ON p.user_id=f.user_id
    JOIN users u ON u.id=f.user_id LEFT JOIN member_profile_controls c ON c.user_id=f.user_id
    WHERE f.user_id=?`).bind(userId).first<any>();
}
async function remoteFetchSignerForUser(env:FederationEnv,userId:string,services:FederationServices):Promise<RemoteFetchSigner|undefined>{
  const account=await localAccount(env,userId);
  if(!account?.enabled||Number(account.is_private)||!account.key_id||!account.private_key_encrypted)return undefined;
  return {keyId:String(account.key_id),privateKeyPem:await services.decrypt(String(account.private_key_encrypted))};
}
async function remoteFetchSignerForInbound(env:FederationEnv,request:Request,body:Uint8Array,services:FederationServices):Promise<RemoteFetchSigner|undefined>{
  let activity:any;
  try{activity=JSON.parse(new TextDecoder("utf-8",{fatal:true,ignoreBOM:false}).decode(body));}catch{return undefined;}
  const candidateActors:string[]=[];
  const addActor=(value:unknown)=>{
    if(typeof value!=="string")return;
    const candidate=value.replace(/\/followers\/?$/,"" );
    if(candidate.startsWith(origin(env)+"/ap/actors/"))candidateActors.push(candidate);
  };
  const actorInbox=/^\/ap\/actors\/([^/]+)\/inbox$/.exec(new URL(request.url).pathname);
  if(actorInbox){try{addActor(actorUrl(env,decodeURIComponent(actorInbox[1])));}catch{}}
  if(activity?.type==="Follow")addActor(activity.object);
  if(["Accept","Reject"].includes(activity?.type)&&activity.object?.type==="Follow")addActor(activity.object.object);
  if(activity?.type==="Undo"&&activity.object?.type==="Follow")addActor(activity.object.object);
  for(const address of [...(Array.isArray(activity?.to)?activity.to:[]),...(Array.isArray(activity?.cc)?activity.cc:[]),...(Array.isArray(activity?.object?.to)?activity.object.to:[]),...(Array.isArray(activity?.object?.cc)?activity.object.cc:[])])addActor(address);
  for(const candidate of [...new Set(candidateActors)]){
    const row=await env.DB.prepare("SELECT user_id FROM federation_accounts WHERE actor_url=? AND enabled=1 LIMIT 1").bind(candidate).first<{user_id:string}>();
    if(row){const signer=await remoteFetchSignerForUser(env,row.user_id,services);if(signer)return signer;}
  }
  const objectIds=[activity?.object,activity?.object?.id,activity?.object?.object]
    .flatMap(value=>typeof value==="string"?[value]:value&&typeof value.id==="string"?[value.id]:[]);
  for(const objectId of [...new Set(objectIds)]){
    const owner=await env.DB.prepare("SELECT user_id FROM federation_local_objects WHERE object_id=? UNION SELECT user_id FROM federation_local_replies WHERE object_id=? LIMIT 1").bind(objectId,objectId).first<{user_id:string}>();
    if(owner){const signer=await remoteFetchSignerForUser(env,owner.user_id,services);if(signer)return signer;}
  }
  // Shared-inbox deliveries often address Public plus a followers collection.
  // Use a local actor who actually follows the sending remote actor, never an
  // unrelated member identity, for Authorized Fetch on the actor document.
  if(typeof activity?.actor==="string"){
    const follower=await env.DB.prepare(`SELECT f.local_user_id AS user_id FROM federation_follows f
      JOIN federation_accounts a ON a.user_id=f.local_user_id
      LEFT JOIN member_profile_controls c ON c.user_id=f.local_user_id
      WHERE f.remote_actor_url=? AND f.direction IN ('outbound','inbound') AND f.status='accepted' AND a.enabled=1 AND COALESCE(c.is_private,0)=0 LIMIT 1`)
      .bind(activity.actor).first<{user_id:string}>();
    if(follower)return remoteFetchSignerForUser(env,follower.user_id,services);
  }
  return undefined;
}
async function wakeFederationDeliveryQueue(env: FederationEnv) {
  if (!env.FEDERATION_DELIVERY_QUEUE) return false;
  try {
    // The queue carries only a wake-up hint. D1 remains the durable source of truth;
    // no post body, actor identity, inbox URL, credential or signing material is copied.
    await env.FEDERATION_DELIVERY_QUEUE.send({ kind: "federation.delivery.wake", version: 1 });
    return true;
  } catch (error) {
    // A failed wake-up must never roll back or fail local publishing. The existing
    // scheduled D1 sweep remains the recovery path until queue delivery resumes.
    console.warn("Federation queue wake failed; durable D1 delivery remains queued", error instanceof Error ? error.name : "unknown");
    return false;
  }
}

async function enqueue(env: FederationEnv, userId: string, activity: any, inbox: string) {
  const safeInbox = safeRemoteUrl(inbox, "delivery inbox");
  const inserted = await env.DB.prepare(`INSERT OR IGNORE INTO federation_delivery_jobs(id,local_user_id,activity_id,inbox_url,payload_json,status,next_attempt_at)
    VALUES(?,?,?,?,?,'pending',?)`).bind(id("fdj"), userId, activity.id, safeInbox, JSON.stringify(activity), Math.floor(Date.now()/1000)).run();
  if (Number(inserted.meta?.changes || 0) === 1) await wakeFederationDeliveryQueue(env);
}
async function reserveFederationDomainSlot(env: FederationEnv, domain: string, now: number) {
  // One atomic insert enforces a true rolling 60-second budget across all
  // concurrent cron invocations, rather than resetting on a fixed window edge.
  const reservation = await env.DB.prepare(`INSERT INTO federation_domain_delivery_attempts(domain,attempted_at)
    SELECT ?, ?
    WHERE (SELECT COUNT(*) FROM federation_domain_delivery_attempts
      WHERE domain=? AND attempted_at>?) < 5`)
    .bind(domain, now, domain, now - 60).run();
  if (Number(reservation.meta?.changes || 0) === 1) return { allowed: true, retryAt: now };
  const oldest = await env.DB.prepare(`SELECT MIN(attempted_at) AS oldest_attempt_at
    FROM federation_domain_delivery_attempts WHERE domain=? AND attempted_at>?`)
    .bind(domain, now - 60).first<{oldest_attempt_at:number|null}>();
  return {
    allowed: false,
    retryAt: Math.max(now + 1, Number(oldest?.oldest_attempt_at ?? now) + 60)
  };
}

async function deliverToFollowers(env: FederationEnv, userId: string, activity: any) {
  const rows = await env.DB.prepare(`SELECT inbox_url FROM federation_follows
    WHERE local_user_id=? AND direction='inbound' AND status='accepted' ORDER BY created_at LIMIT 500`).bind(userId).all<{inbox_url:string}>();
  const unique = Array.from(new Set((rows.results || []).map(x => x.inbox_url)));
  if (!unique.length) return 0;
  const payload = JSON.stringify(activity);
  const now = Math.floor(Date.now()/1000);
  // D1 batch reduces per-follower network/Worker overhead while preserving the
  // UNIQUE(activity_id,inbox_url) idempotency guard for duplicate publications.
  const statements = unique.map(inbox => env.DB.prepare(`INSERT OR IGNORE INTO federation_delivery_jobs
    (id,local_user_id,activity_id,inbox_url,payload_json,status,next_attempt_at)
    VALUES(?,?,?,?,?,'pending',?)`).bind(id("fdj"), userId, activity.id, safeRemoteUrl(inbox, "delivery inbox"), payload, now));
  let insertedCount = 0;
  for (let offset = 0; offset < statements.length; offset += 100) {
    const results = await env.DB.batch(statements.slice(offset, offset + 100));
    insertedCount += results.reduce((total, result) => total + Number(result.meta?.changes || 0), 0);
  }
  if (insertedCount > 0) await wakeFederationDeliveryQueue(env);
  return insertedCount;
}
async function remoteThreadInboxes(env: FederationEnv, seeds: string[]) {
  const uniqueSeeds = Array.from(new Set(seeds.filter(Boolean))).slice(0, 8);
  if (!uniqueSeeds.length) return [] as string[];
  const seedSql = uniqueSeeds.map(() => "SELECT ? AS object_id,0 AS depth").join(" UNION ALL ");
  const rows = await env.DB.prepare(`WITH RECURSIVE thread(object_id,depth) AS (
      ${seedSql}
      UNION
      SELECT o.object_id,t.depth+1 FROM federation_objects o JOIN thread t ON o.in_reply_to=t.object_id
      WHERE o.deleted=0 AND t.depth<12
    )
    SELECT DISTINCT a.inbox_url FROM federation_objects o JOIN thread t ON t.object_id=o.object_id
    JOIN federation_remote_actors a ON a.actor_url=o.actor_url
    WHERE o.deleted=0 LIMIT 100`).bind(...uniqueSeeds).all<{inbox_url:string}>();
  return Array.from(new Set((rows.results || []).map(x => x.inbox_url)));
}
async function hasPendingRevocation(env: FederationEnv, userId: string) {
  return !!(await env.DB.prepare("SELECT 1 FROM federation_delivery_jobs WHERE local_user_id=? AND status IN ('pending','retry','sending') AND json_extract(payload_json,'$.type') IN ('Delete','Undo') LIMIT 1").bind(userId).first());
}
async function actorDocument(env: FederationEnv, profile: LocalProfile) {
  const actor = buildActor({ origin: origin(env), username: profile.username, actorUrl: profile.actor_url, displayName: profile.display_name,
    summary: profile.bio || "", publicKeyPem: profile.public_key_pem, iconUrl: profile.avatar_url || undefined }) as any;
  actor.id = profile.actor_url;
  actor.url = profile.actor_url;
  actor.inbox = profile.actor_url + "/inbox";
  actor.outbox = profile.actor_url + "/outbox";
  actor.followers = profile.actor_url + "/followers";
  actor.following = profile.actor_url + "/following";
  actor.endpoints = { sharedInbox: origin(env) + "/inbox" };
  const retired = await env.DB.prepare("SELECT key_id,public_key_pem FROM federation_actor_key_history WHERE user_id=? AND expires_at>CURRENT_TIMESTAMP ORDER BY created_at DESC LIMIT 9").bind(profile.user_id).all<{key_id:string;public_key_pem:string}>();
  actor.publicKey = [
    { id: profile.key_id || profile.actor_url + "#main-key", owner: profile.actor_url, publicKeyPem: profile.public_key_pem },
    ...(retired.results || []).map(key => ({ id:key.key_id, owner:profile.actor_url, publicKeyPem:key.public_key_pem }))
  ];
  return actor;
}

/** Publish a fresh actor document after a member changes public profile metadata. */
export async function publishLocalActorProfileUpdate(env: FederationEnv, userId: string) {
  const profile = await localProfileById(env,userId);
  if (!profile || !profile.enabled || profile.is_private || !profile.actor_url) return { queued:0, skipped:true };
  const actor = await actorDocument(env,profile);
  const activity = buildUpdate({ origin:origin(env), username:profile.username, actorUrl:profile.actor_url, activityId:id("update"), object:actor });
  const queued = await deliverToFollowers(env,userId,activity);
  if (typeof caches !== "undefined") {
    const request = new Request(profile.actor_url,{method:"GET"});
    const variants = ["default",ACTIVITY_JSON,ACTIVITYPUB_POST_CONTENT_TYPE];
    await Promise.all(variants.map(variant=>caches.default.delete(publicDiscoveryCacheKey(request,variant))));
  }
  return { queued, skipped:false, actorUrl:profile.actor_url };
}

async function revokeFederationAccount(env: FederationEnv, userId: string, account: any, invalidateFeedEngagementCounts?: (postKeys:string[])=>Promise<void>) {
  const interactions = await env.DB.prepare("SELECT i.activity_json,a.inbox_url FROM federation_local_interactions i JOIN federation_objects o ON o.object_id=i.object_id JOIN federation_remote_actors a ON a.actor_url=o.actor_url WHERE i.local_user_id=?").bind(userId).all<any>();
  for (const interaction of interactions.results || []) {
    const undo = { "@context":"https://www.w3.org/ns/activitystreams",id:origin(env)+"/ap/activities/undo-"+id(),type:"Undo",actor:account.actor_url,object:JSON.parse(interaction.activity_json),to:[PUBLIC] };
    await enqueue(env,userId,undo,interaction.inbox_url);
  }
  await env.DB.prepare("DELETE FROM federation_local_interactions WHERE local_user_id=?").bind(userId).run();
  const followers = await env.DB.prepare("SELECT inbox_url FROM federation_follows WHERE local_user_id=? AND direction=? AND status=?").bind(userId,"inbound","accepted").all<{inbox_url:string}>();
  const inboxes = Array.from(new Set((followers.results||[]).map(x=>x.inbox_url)));
  const objects = await env.DB.prepare("SELECT object_id FROM federation_local_objects WHERE user_id=? UNION SELECT object_id FROM federation_local_replies WHERE user_id=?").bind(userId,userId).all<{object_id:string}>();
  for (const object of objects.results||[]) {
    const activity = { '@context':'https://www.w3.org/ns/activitystreams',id:origin(env)+'/ap/activities/'+id('delete'),type:'Delete',actor:account.actor_url,object:object.object_id,to:[PUBLIC] };
    for (const inbox of inboxes) await enqueue(env,userId,activity,inbox);
  }
  const outbound = await env.DB.prepare("SELECT remote_actor_url,inbox_url,follow_activity_json FROM federation_follows WHERE local_user_id=? AND direction=? AND status IN (?,?)").bind(userId,"outbound","pending","accepted").all<any>();
  for (const follow of outbound.results||[]) {
    if (!follow.follow_activity_json) continue;
    try {
      const undo = buildStableUndo({federationOrigin:origin(env),stableActorUrl:account.actor_url,username:account.username,activityId:id('undo'),originalActivity:JSON.parse(follow.follow_activity_json)});
      await enqueue(env,userId,undo,follow.inbox_url);
    } catch { /* malformed legacy follow state is retained for audit; no unsafe activity is emitted */ }
  }
  const localPostKeys=await env.DB.prepare("SELECT post_key FROM federation_local_objects WHERE user_id=?").bind(userId).all<{post_key:string}>();
  await env.DB.batch([
    env.DB.prepare("DELETE FROM federation_remote_likes WHERE object_id IN (SELECT object_id FROM federation_local_objects WHERE user_id=? UNION SELECT object_id FROM federation_local_replies WHERE user_id=?)").bind(userId,userId),
    env.DB.prepare("DELETE FROM federation_local_objects WHERE user_id=?").bind(userId),
    env.DB.prepare("DELETE FROM federation_local_replies WHERE user_id=?").bind(userId),
    env.DB.prepare("UPDATE federation_follows SET status=? ,updated_at=CURRENT_TIMESTAMP WHERE local_user_id=?").bind("undone",userId),
    env.DB.prepare("UPDATE federation_accounts SET enabled=0,updated_at=CURRENT_TIMESTAMP WHERE user_id=?").bind(userId)
  ]);
  await invalidateFeedEngagementCounts?.((localPostKeys.results||[]).map(row=>row.post_key));
}
export async function reconcilePrivateFederationAccounts(env: FederationEnv, invalidateFeedEngagementCounts?: (postKeys:string[])=>Promise<void>) {
  const rows = await env.DB.prepare("SELECT f.user_id FROM federation_accounts f JOIN member_profile_controls c ON c.user_id=f.user_id WHERE f.enabled=1 AND c.is_private=1").all<{user_id:string}>();
  for (const row of rows.results||[]) {
    const account = await localAccount(env,row.user_id);
    if (account) await revokeFederationAccount(env,row.user_id,account,invalidateFeedEngagementCounts);
  }
}

async function generateAccount(env: FederationEnv, userId: string, services: FederationServices, enabled: boolean) {
  const existing = await localAccount(env, userId);
  const profile = await env.DB.prepare(`SELECT p.username,COALESCE(c.is_private,0) AS is_private
    FROM social_profiles p LEFT JOIN member_profile_controls c ON c.user_id=p.user_id WHERE p.user_id=?`).bind(userId).first<any>();
  if (!profile) throw new Error("Link a Testagram username before enabling federation");
  if (enabled && Number(profile.is_private)) throw new Error("Private profiles cannot enable public federation");
  if (!existing && enabled) {
    const pair = await crypto.subtle.generateKey({ name:"RSASSA-PKCS1-v1_5", modulusLength:2048, publicExponent:new Uint8Array([1,0,1]), hash:"SHA-256" }, true, ["sign","verify"]) as CryptoKeyPair;
    const publicKeyPem = pem(await crypto.subtle.exportKey("spki", pair.publicKey) as ArrayBuffer, "PUBLIC KEY");
    const privateKeyPem = pem(await crypto.subtle.exportKey("pkcs8", pair.privateKey) as ArrayBuffer, "PRIVATE KEY");
    const actor = actorUrl(env, userId);
    await env.DB.prepare(`INSERT OR IGNORE INTO federation_accounts(user_id,enabled,actor_url,public_key_pem,private_key_encrypted,key_id)
      VALUES(?,1,?,?,?,?)`).bind(userId, actor, publicKeyPem, await services.encrypt(privateKeyPem), actor + "#main-key").run();
  } else if (existing) {
    if (enabled) await env.DB.prepare("UPDATE federation_accounts SET enabled=1,updated_at=CURRENT_TIMESTAMP WHERE user_id=?").bind(userId).run();
    else await revokeFederationAccount(env,userId,existing,services.invalidateFeedEngagementCounts);
  }
  return localAccount(env, userId);
}
class FederationAuthenticationError extends Error {
  constructor(message:string){super(message);this.name="FederationAuthenticationError"}
}
async function resolveSignedActor(env:FederationEnv,request: Request, body: Uint8Array,services:FederationServices) {
  let keyId:string;
  try{keyId=safeRemoteUrl(getSignatureKeyId(request), "signature key ID")}
  catch{throw new FederationAuthenticationError("Missing or malformed ActivityPub signature")}
  const actorId = new URL(keyId).href.split("#")[0];
  const signer=await remoteFetchSignerForInbound(env,request,body,services);
  const resolved = await resolveRemoteActor(actorId, keyId, signer);
  let verified:{valid:boolean;actorId:string};
  try{verified=await verifyHttpSignature({ request, bodyBytes: body, publicKeyPem: resolved.key!.publicKeyPem! })}
  catch{throw new FederationAuthenticationError("ActivityPub signature verification failed")}
  if (!verified.valid || verified.actorId !== resolved.actor.id) throw new FederationAuthenticationError("ActivityPub signature verification failed");
  return { actor: resolved.actor, key: resolved.key!, inbox: resolved.inbox };
}
async function queueAccept(env: FederationEnv, local: LocalProfile, remote: RemoteActor, remoteInbox: string, original: any) {
  const activity = {
    "@context": "https://www.w3.org/ns/activitystreams",
    id: origin(env) + "/ap/activities/" + id("accept"),
    type: "Accept",
    actor: local.actor_url,
    object: original
  };
  await enqueue(env, local.user_id, activity, remoteInbox);
}
export async function readBoundedRequestBody(request: Request, maxBytes = MAX_ACTIVITY_BYTES): Promise<Uint8Array> {
  const header=request.headers.get("content-length");
  let declared:number|null=null;
  if(header!==null){
    if(!/^\d+$/.test(header)){await request.body?.cancel();throw new TypeError("Invalid Content-Length")}
    declared=Number(header);
    if(!Number.isSafeInteger(declared)||declared<0||declared>maxBytes){await request.body?.cancel();throw new RangeError("Activity is too large")}
  }
  if(!request.body)return new Uint8Array();
  const reader=request.body.getReader(),chunks:Uint8Array[]=[];let total=0;
  try{
    while(true){
      const part=await reader.read();if(part.done)break;
      total+=part.value.byteLength;
      if(total>maxBytes){await reader.cancel("Activity exceeded the byte limit");throw new RangeError("Activity is too large")}
      chunks.push(part.value);
    }
  }finally{reader.releaseLock()}
  if(declared!==null&&declared!==total)throw new TypeError("Content-Length does not match the received body");
  const bytes=new Uint8Array(total);let offset=0;
  for(const chunk of chunks){bytes.set(chunk,offset);offset+=chunk.byteLength}
  return bytes;
}
/**
 * Resolve a local acct: resource only when its domain is the configured
 * federation origin. WebFinger and the actor document must share one host.
 */
export type LocalWebFingerTarget = { username: string; handle: string; host: string };

/**
 * Resolve a local acct: resource only when its domain is one of the explicitly
 * configured identity hosts. Preserve the requested host in the JRD subject:
 * API-host aliases and the future public-domain handle must not be conflated.
 */
export function parseLocalWebFingerTarget(
  resource: string,
  federationOrigin: string,
  publicHandleOrigin = "https://blueski.top"
): LocalWebFingerTarget | null {
  const match = /^acct:([A-Za-z0-9_.-]{3,64})@([A-Za-z0-9.-]{1,253})$/i.exec(String(resource || ""));
  if (!match) return null;
  try {
    const federationHost = new URL(requireHttpsUrl(federationOrigin, "federation origin")).hostname.toLowerCase();
    const publicHost = new URL(requireHttpsUrl(publicHandleOrigin, "public handle origin")).hostname.toLowerCase();
    const host = match[2].toLowerCase();
    if (host !== federationHost && host !== publicHost) return null;
    const username = match[1];
    return { username, host, handle: username + "@" + host };
  } catch {
    return null;
  }
}

export function parseLocalWebFingerResource(
  resource: string,
  federationOrigin: string,
  publicHandleOrigin = "https://blueski.top"
): string | null {
  return parseLocalWebFingerTarget(resource, federationOrigin, publicHandleOrigin)?.username ?? null;
}

/** ActivityPub inbox POSTs must use one of the media types defined by the protocol. */
export function isActivityPubContentType(value: string | null): boolean {
  if (!value) return false;
  const [rawType, ...parameters] = value.split(";");
  const mediaType = rawType.trim().toLowerCase();
  if (mediaType === "application/activity+json") return true;
  if (mediaType !== "application/ld+json") return false;
  const profileParameter = parameters.find(parameter => parameter.trim().toLowerCase().startsWith("profile="));
  if (!profileParameter) return false;
  const rawProfile = profileParameter.trim().slice("profile=".length).trim();
  const profile = rawProfile.startsWith('"') && rawProfile.endsWith('"') ? rawProfile.slice(1, -1) : rawProfile;
  return profile === "https://www.w3.org/ns/activitystreams";
}

async function processInbound(env: FederationEnv, request: Request, services: FederationServices) {
  if (services.rateLimit && await services.rateLimit()) return json({ error: "Federation inbox rate limit exceeded" },429);
  if (!isActivityPubContentType(request.headers.get("content-type"))) {
    return json({ error: "ActivityPub inbox requires application/activity+json or application/ld+json with the ActivityStreams profile." },415);
  }
  let bytes:Uint8Array;
  try{bytes=await readBoundedRequestBody(request,MAX_ACTIVITY_BYTES)}
  catch{return json({error:"Activity body exceeds its byte limit or has an invalid Content-Length"},413)}
  let verified;
  try{verified=await resolveSignedActor(env,request,bytes,services)}
  catch(error){if(error instanceof FederationAuthenticationError)return json({error:error.message},401);throw error}
  let activity: any;
  try { activity = JSON.parse(new TextDecoder("utf-8",{fatal:true,ignoreBOM:false}).decode(bytes)); } catch { return json({ error: "Invalid ActivityPub JSON" }, 400); }
  try { validateInboundActivity(activity); } catch (error) { return json({ error: error instanceof Error ? error.message : "Invalid activity" }, 400); }
  if (activity.actor !== verified.actor.id) return json({ error: "Signed actor does not match activity actor" }, 401);
  if (activity.type === "Create" && activity.object?.type === "Note") {
    const published = new Date(activity.object.published || Date.now());
    if (!Number.isFinite(published.getTime())) return json({ error: "Invalid Note publication date" }, 400);
  }
  await saveRemoteActor(env, verified.actor, verified.key, verified.inbox);
  // Scope the deduplication key by the authenticated actor to prevent cross-actor ID preemption.
  const activityKey = verified.actor.id + "\n" + activity.id;
  const inserted = await env.DB.prepare("INSERT OR IGNORE INTO federation_activities(activity_id,actor_url,activity_type,object_id,payload_json) VALUES(?,?,?,?,?)")
    .bind(activityKey, verified.actor.id, activity.type, typeof activity.object === "string" ? activity.object : activity.object?.id || null, JSON.stringify(activity)).run();
  if (Number(inserted.meta?.changes || 0) !== 1) return json({ received: true, duplicate: true }, 202);
  try {
    if (activity.type === "Follow") {
      const target = String(activity.object || "");
      const localAccountRow = await env.DB.prepare("SELECT user_id FROM federation_accounts WHERE actor_url=? AND enabled=1").bind(target).first<{user_id:string}>();
      const local = localAccountRow ? await localProfileById(env,localAccountRow.user_id) : null;
      if (!local || !local.enabled || local.actor_url !== target) return json({ received: true, ignored: true }, 202);
      const blocked = await env.DB.prepare("SELECT 1 FROM federation_remote_blocks WHERE local_user_id=? AND actor_url=?").bind(local.user_id, verified.actor.id).first();
      if (blocked) return json({ received: true, ignored: true }, 202);
      const accepted = !local.is_private && !!local.accept_follow_requests;
      await env.DB.prepare(`INSERT INTO federation_follows(local_user_id,remote_actor_url,direction,status,inbox_url)
        VALUES(?,?, 'inbound',?,?) ON CONFLICT(local_user_id,remote_actor_url,direction)
        DO UPDATE SET status=excluded.status,inbox_url=excluded.inbox_url,updated_at=CURRENT_TIMESTAMP`)
        .bind(local.user_id, verified.actor.id, accepted ? "accepted" : "pending", verified.inbox).run();
      if (accepted) await queueAccept(env, local, verified.actor, verified.inbox, activity);
      else await services.notify(local.user_id, null, "federation_follow_request", verified.actor.id);
    } else if (activity.type === "Accept" || activity.type === "Reject") {
      const follow = activity.object;
      const local = await env.DB.prepare("SELECT user_id,actor_url FROM federation_accounts WHERE actor_url=? AND enabled=1").bind(follow.actor).first<{user_id:string;actor_url:string}>();
      if (local && follow.object === verified.actor.id) {
        await env.DB.prepare("UPDATE federation_follows SET status=?,updated_at=CURRENT_TIMESTAMP WHERE local_user_id=? AND remote_actor_url=? AND direction='outbound' AND status='pending'")
          .bind(activity.type === "Accept" ? "accepted" : "rejected",local.user_id,verified.actor.id).run();
      }
    } else if (activity.type === "Undo") {
      const object = activity.object;
      if (object?.type === "Follow") {
        const target = String(object.object || "");
        const local = await env.DB.prepare("SELECT user_id FROM federation_accounts WHERE actor_url=?").bind(target).first<{user_id:string}>();
        if (local) await env.DB.prepare("UPDATE federation_follows SET status='undone',updated_at=CURRENT_TIMESTAMP WHERE local_user_id=? AND remote_actor_url=? AND direction='inbound'").bind(local.user_id, verified.actor.id).run();
      } else if (object?.type === "Like") {
        const target=typeof object.object==="string"?object.object:object.object?.id;
        const localObject=target?await env.DB.prepare("SELECT object_id,post_key,1 AS local_post FROM federation_local_objects WHERE object_id=? OR canonical_url=? UNION SELECT object_id,post_key,0 AS local_post FROM federation_local_replies WHERE object_id=? LIMIT 1").bind(target,target,target).first<{object_id:string;post_key:string;local_post:number}>():null;
        const removed=await env.DB.prepare("DELETE FROM federation_remote_likes WHERE actor_url=? AND object_id=?").bind(verified.actor.id,localObject?.object_id||target).run();
        if(Number(removed.meta?.changes||0)>0&&localObject?.local_post)await services.invalidateFeedEngagementCounts?.([localObject.post_key]);
      } else if (object?.type === "Announce") {
        const target=typeof object.object==="string"?object.object:object.object?.id;
        const localObject=target?await env.DB.prepare("SELECT object_id,post_key FROM federation_local_objects WHERE object_id=? OR canonical_url=? LIMIT 1").bind(target,target).first<{object_id:string;post_key:string}>():null;
        if(localObject){
          const removed=await env.DB.prepare("DELETE FROM federation_remote_local_announces WHERE actor_url=? AND object_id=?").bind(verified.actor.id,localObject.object_id).run();
          if(Number(removed.meta?.changes||0)>0)await services.invalidateFeedEngagementCounts?.([localObject.post_key]);
        }else if(target)await env.DB.prepare("DELETE FROM federation_remote_announces WHERE actor_url=? AND object_id=?").bind(verified.actor.id,target).run();
      }
    } else if (activity.type === "Create") {
      const note = activity.object;
      if (note.type !== "Note" || !isPublicAddressed(note)) return json({ received: true, ignored: true }, 202);
      const followed = await env.DB.prepare("SELECT 1 FROM federation_follows WHERE remote_actor_url=? AND direction='outbound' AND status='accepted' LIMIT 1").bind(verified.actor.id).first();
      const replyTarget = typeof note.inReplyTo === "string" ? safeRemoteUrl(note.inReplyTo,"reply target") : "";
      const localPost = replyTarget ? await env.DB.prepare("SELECT owner_id FROM blogger_post_owners WHERE post_key=? UNION SELECT user_id AS owner_id FROM federation_local_objects WHERE object_id=? OR canonical_url=? UNION SELECT user_id AS owner_id FROM federation_local_replies WHERE object_id=? LIMIT 1").bind(replyTarget,replyTarget,replyTarget,replyTarget).first<{owner_id:string}>() : null;
      if (localPost) {
        const ownerFederation = await env.DB.prepare("SELECT f.enabled,COALESCE(c.is_private,0) AS is_private FROM federation_accounts f LEFT JOIN member_profile_controls c ON c.user_id=f.user_id WHERE f.user_id=?").bind(localPost.owner_id).first<{enabled:number;is_private:number}>();
        if (!ownerFederation?.enabled || ownerFederation.is_private) return json({ received: true, ignored: true }, 202);
        const blocked = await env.DB.prepare("SELECT 1 FROM federation_remote_blocks WHERE local_user_id=? AND actor_url=?").bind(localPost.owner_id,verified.actor.id).first();
        if (blocked) return json({ received: true, ignored: true }, 202);
      }
      if (!followed && !localPost) return json({ received: true, ignored: true }, 202);
      const published = new Date(note.published || Date.now());
      if (!Number.isFinite(published.getTime())) return json({ error: "Invalid Note publication date" }, 400);
      const html = sanitizeHtml(String(note.content || ""));
      const attachments = attachmentRefs(note);
      await env.DB.prepare(`INSERT OR IGNORE INTO federation_objects(object_id,actor_url,attributed_to,content_html,content_text,canonical_url,published_at,in_reply_to,visibility,attachments_json)
        VALUES(?,?,?,?,?,?,?,?,?,?)`).bind(note.id, verified.actor.id, verified.actor.id, html, plainText(html),
        typeof note.url === "string" ? safeRemoteUrl(note.url, "remote post URL") : null,
        published.toISOString(), replyTarget || null, "public", JSON.stringify(attachments)).run();
      if (localPost && localPost.owner_id) await services.notify(localPost.owner_id, null, "federation_reply", note.id);
    } else if (activity.type === "Update" && activity.object?.type === "Note") {
      const note = activity.object;
      const objectId = safeRemoteUrl(String(note.id || ""), "updated Note id");
      const existing = await env.DB.prepare("SELECT object_id FROM federation_objects WHERE object_id=? AND actor_url=? AND deleted=0")
        .bind(objectId, verified.actor.id).first<{object_id:string}>();
      if (!existing) return json({ received:true, ignored:true, reason:"unknown-or-unowned-object" },202);
      const followed = await env.DB.prepare("SELECT 1 FROM federation_follows WHERE remote_actor_url=? AND direction='outbound' AND status='accepted' LIMIT 1")
        .bind(verified.actor.id).first();
      const replyTarget = typeof note.inReplyTo === "string" ? safeRemoteUrl(note.inReplyTo,"updated reply target") : "";
      const localPost = replyTarget ? await env.DB.prepare("SELECT owner_id FROM blogger_post_owners WHERE post_key=? UNION SELECT user_id AS owner_id FROM federation_local_objects WHERE object_id=? OR canonical_url=? UNION SELECT user_id AS owner_id FROM federation_local_replies WHERE object_id=? LIMIT 1")
        .bind(replyTarget,replyTarget,replyTarget,replyTarget).first<{owner_id:string}>() : null;
      if (!followed && !localPost) return json({ received:true, ignored:true },202);
      const html = sanitizeHtml(String(note.content || ""));
      const attachments = attachmentRefs(note);
      if (!isPublicAddressed(note)) {
        // A remote author may change a previously public Note to followers-only.
        // Immediately remove its public material from Testagram's federated feed.
        await env.DB.prepare("UPDATE federation_objects SET visibility='followers',content_html='',content_text='',attachments_json='[]' WHERE object_id=? AND actor_url=?")
          .bind(objectId,verified.actor.id).run();
      } else {
        const canonicalUrl = typeof note.url === "string" ? safeRemoteUrl(note.url,"updated remote post URL") : null;
        await env.DB.prepare("UPDATE federation_objects SET content_html=?,content_text=?,canonical_url=COALESCE(?,canonical_url),in_reply_to=COALESCE(?,in_reply_to),visibility='public',attachments_json=?,deleted=0 WHERE object_id=? AND actor_url=?")
          .bind(html,plainText(html),canonicalUrl,replyTarget || null,JSON.stringify(attachments),objectId,verified.actor.id).run();
      }
    } else if (activity.type === "Delete") {
      const objectId = typeof activity.object === "string" ? activity.object : activity.object?.id;
      if (objectId) {
        // A Delete may only reconcile an object owned by the authenticated actor.
        // Never let an unrelated server erase reactions or boosts on another actor's post.
        const ownedObject = await env.DB.prepare("SELECT object_id FROM federation_objects WHERE object_id=? AND actor_url=? AND deleted=0").bind(objectId,verified.actor.id).first<{object_id:string}>();
        if (ownedObject) {
          const localInteractions = await env.DB.prepare("SELECT local_user_id,activity_json FROM federation_local_interactions WHERE object_id=?").bind(objectId).all<any>();
          for (const interaction of localInteractions.results || []) {
            const local = await localAccount(env,interaction.local_user_id);
            if (local) await enqueue(env,interaction.local_user_id,{"@context":"https://www.w3.org/ns/activitystreams",id:origin(env)+"/ap/activities/undo-"+id(),type:"Undo",actor:local.actor_url,object:JSON.parse(interaction.activity_json),to:[verified.actor.id]},verified.inbox);
          }
          await env.DB.batch([
            env.DB.prepare("UPDATE federation_objects SET deleted=1,content_html='',content_text='',attachments_json='[]' WHERE object_id=? AND actor_url=?").bind(objectId,verified.actor.id),
            env.DB.prepare("DELETE FROM federation_remote_likes WHERE object_id=?").bind(objectId),
            env.DB.prepare("DELETE FROM federation_remote_announces WHERE object_id=?").bind(objectId),
            env.DB.prepare("DELETE FROM federation_local_interactions WHERE object_id=?").bind(objectId)
          ]);
        }
      }
    } else if (activity.type === "Like") {
      const objectId = typeof activity.object === "string" ? activity.object : activity.object?.id;
      const localObject = objectId ? await env.DB.prepare("SELECT object_id,user_id,post_key,1 AS local_post FROM federation_local_objects WHERE object_id=? OR canonical_url=? UNION SELECT object_id,user_id,post_key,0 AS local_post FROM federation_local_replies WHERE object_id=? LIMIT 1").bind(objectId,objectId,objectId).first<{object_id:string;user_id:string;post_key:string;local_post:number}>() : null;
      if (localObject) {
        const blocked = await env.DB.prepare("SELECT 1 FROM federation_remote_blocks WHERE local_user_id=? AND actor_url=?").bind(localObject.user_id,verified.actor.id).first();
        if (!blocked) {
          const savedLike = await env.DB.prepare("INSERT OR IGNORE INTO federation_remote_likes(object_id,actor_url,activity_id) VALUES(?,?,?)").bind(localObject.object_id, verified.actor.id, activity.id).run();
          if (Number(savedLike.meta?.changes || 0) === 1) {
            if(localObject.local_post)await services.invalidateFeedEngagementCounts?.([localObject.post_key]);
            await services.notify(localObject.user_id,null,"like",localObject.object_id);
          }
        }
      }
    } else if (activity.type === "Announce") {
      const objectId = typeof activity.object === "string" ? activity.object : activity.object?.id;
      const localObject = objectId ? await env.DB.prepare("SELECT object_id,user_id,post_key FROM federation_local_objects WHERE object_id=? OR canonical_url=? LIMIT 1").bind(objectId,objectId).first<{object_id:string;user_id:string;post_key:string}>() : null;
      if(localObject){
        const blocked=await env.DB.prepare("SELECT 1 FROM federation_remote_blocks WHERE local_user_id=? AND actor_url=?").bind(localObject.user_id,verified.actor.id).first();
        if(!blocked){
          const saved=await env.DB.prepare("INSERT OR IGNORE INTO federation_remote_local_announces(activity_id,actor_url,object_id) VALUES(?,?,?)").bind(activity.id,verified.actor.id,localObject.object_id).run();
          if(Number(saved.meta?.changes||0)===1){
            await services.invalidateFeedEngagementCounts?.([localObject.post_key]);
            await services.notify(localObject.user_id,null,"repost",localObject.object_id);
          }
        }
      }else{
        const followed = await env.DB.prepare("SELECT 1 FROM federation_follows WHERE remote_actor_url=? AND direction='outbound' AND status='accepted' LIMIT 1").bind(verified.actor.id).first();
        const object = objectId ? await env.DB.prepare("SELECT object_id FROM federation_objects WHERE object_id=? AND deleted=0 AND visibility='public'").bind(objectId).first() : null;
        if (followed && object) await env.DB.prepare("INSERT OR IGNORE INTO federation_remote_announces(activity_id,actor_url,object_id) VALUES(?,?,?)").bind(activity.id,verified.actor.id,objectId).run();
      }
    }
    } catch (error) {
    // Do not permanently poison ActivityPub deduplication when a transient DB or notification failure interrupts processing.
    await env.DB.prepare("DELETE FROM federation_activities WHERE activity_id=? AND actor_url=?").bind(activityKey,verified.actor.id).run();
    throw error;
  }
  return json({ received: true }, 202);
}
async function publishLocalPost(env: FederationEnv, user: FederationUser, postKey: string, services: FederationServices) {
  const account = await localAccount(env, user.id);
  if (!account || !account.enabled || account.is_private) throw new Error("Enable federation on a public profile first");
  const owner = await env.DB.prepare("SELECT blog_id,blogger_post_id,post_key FROM blogger_post_owners WHERE post_key=? AND owner_id=?").bind(postKey, user.id).first<any>();
  let nativePost:any=null;
  let post:any=null;
  let canonicalUrl:string;
  let rawContent:string;
  if(owner){
    const token=await services.accessToken(user.id);
    const blogResponse=await fetch(`https://www.googleapis.com/blogger/v3/blogs/${encodeURIComponent(owner.blog_id)}?view=ADMIN`,{headers:{authorization:"Bearer "+token},signal:AbortSignal.timeout(10000)});
    if(!blogResponse.ok)throw new Error("Blogger could not verify the connected blog visibility");
    const blog=await blogResponse.json() as any;
    if(blog.isPrivate===true)throw new Error("Private Blogger blogs cannot be federated publicly");
    const response=await fetch(`https://www.googleapis.com/blogger/v3/blogs/${encodeURIComponent(owner.blog_id)}/posts/${encodeURIComponent(owner.blogger_post_id)}?fetchBody=true`,{headers:{authorization:"Bearer "+token},signal:AbortSignal.timeout(10000)});
    if(!response.ok)throw new Error("Blogger could not verify the canonical post");
    post=await response.json() as any;
    if(post.status!=="LIVE"||!post.url||!post.content)throw new Error("Only published Blogger posts can be federated");
    canonicalUrl=requireHttpsUrl(post.url,"canonical Blogger post URL");
    rawContent=String(post.content);
  }else{
    nativePost=await env.DB.prepare("SELECT id,title,content_html,published_at FROM testagram_native_posts WHERE post_key=? AND owner_id=? AND status='published'").bind(postKey,user.id).first<any>();
    if(!nativePost)throw new Error("Only a published post owned by your account can be federated");
    canonicalUrl=requireHttpsUrl(postKey,"canonical Testagram post URL");
    rawContent=String(nativePost.content_html||"");
    post={published:nativePost.published_at,content:rawContent};
  }
  const existing = await env.DB.prepare("SELECT object_id,content_html,canonical_url,activity_json FROM federation_local_objects WHERE user_id=? AND post_key=?").bind(user.id,postKey).first<{object_id:string;content_html:string;canonical_url:string;activity_json:string}>();
  const html = sanitizeHtml(rawContent);
  const note = buildNote({ origin: origin(env), username: account.username, actorUrl: account.actor_url, postId: owner ? owner.blog_id + "-" + owner.blogger_post_id + "-" + id("revision") : String(nativePost.id),
    content: html, published: post.published || new Date().toISOString(), canonicalUrl,
    hashtags: [...(Array.isArray(post.labels) ? post.labels : []), ...Array.from(rawContent.matchAll(/(?:^|[^\p{L}\p{N}_])#([\p{L}\p{N}_]{2,64})/gu), match => match[1])] }) as any;
  const registeredMedia = owner ? await env.DB.prepare("SELECT media_url,mime_type FROM media_assets WHERE owner_id=? AND blog_id=? ORDER BY created_at DESC LIMIT 200").bind(user.id,owner.blog_id).all<{media_url:string;mime_type:string}>() : {results:[] as Array<{media_url:string;mime_type:string}>};
  const knownMimeByUrl = Object.fromEntries((registeredMedia.results||[]).map(item=>[item.media_url,item.mime_type]));
  note.attachment = extractBloggerMediaAttachments(rawContent,knownMimeByUrl);
  if (existing) {
    if (existing.content_html === html && existing.canonical_url === canonicalUrl) {
      // Reuse the last Update ID to safely fill any delivery jobs that failed
      // after the object snapshot was saved. The unique activity/inbox key makes
      // this idempotent for recipients that already received it.
      let recipientsQueued=0;
      try{const previous=JSON.parse(existing.activity_json);if(previous.type==="Update")recipientsQueued=await deliverToFollowers(env,user.id,previous);}catch{}
      return { published:false, alreadyPublished:true, objectId:existing.object_id, recipientsQueued };
    }
    // Preserve the original Note ID so Mastodon edits the existing status rather
    // than displaying a second post. Updates are built directly (not through
    // buildCreate), so bind Note attribution and followers to the immutable actor.
    note.attributedTo = account.actor_url;
    note.cc = [account.actor_url + "/followers"];
    note.id = existing.object_id;
    note.updated = new Date().toISOString();
    const activity = buildUpdate({ origin:origin(env), username:account.username, actorUrl:account.actor_url, activityId:id("update"), object:note });
    await env.DB.prepare("UPDATE federation_local_objects SET content_html=?,canonical_url=?,activity_json=? WHERE user_id=? AND post_key=? AND object_id=?")
      .bind(html,canonicalUrl,JSON.stringify(activity),user.id,postKey,existing.object_id).run();
    const recipientsQueued = await deliverToFollowers(env,user.id,activity);
    return { published:false, updated:true, objectId:existing.object_id, recipientsQueued };
  }
  const activity = buildCreate({ origin: origin(env), username: account.username, actorUrl: account.actor_url, activityId: id("create"), note });
  const stored = await env.DB.prepare(`INSERT OR IGNORE INTO federation_local_objects(object_id,user_id,post_key,content_html,canonical_url,published_at,activity_json)
    VALUES(?,?,?,?,?,?,?)`).bind(note.id, user.id, postKey, html, canonicalUrl, note.published, JSON.stringify(activity)).run();
  if (Number(stored.meta?.changes||0)!==1) return { published:false, alreadyPublished:true, objectId:note.id };
  await deliverToFollowers(env, user.id, activity);
  return { published: true, objectId: note.id, recipientsQueued: true, mediaStorage: owner ? "blogger" : "testagram" };
}

const FEDERATION_RELAY_MAX_REQUEST_BYTES = 16 * 1024;
const FEDERATION_RELAY_MAX_TTL_SECONDS = 15 * 60;
const FEDERATION_RELAY_LEASE_SECONDS = 90;
const FEDERATION_RELAY_MAX_ATTEMPT = 4;

function relayConstantTimeEqual(left: string, right: string): boolean {
  if (left.length !== right.length) return false;
  let diff = 0;
  for (let i = 0; i < left.length; i++) diff |= left.charCodeAt(i) ^ right.charCodeAt(i);
  return diff === 0;
}
function relayHex(bytes: Uint8Array): string {
  return Array.from(bytes, value => value.toString(16).padStart(2, "0")).join("");
}
async function relaySha256Hex(value: Uint8Array): Promise<string> {
  return relayHex(new Uint8Array(await crypto.subtle.digest("SHA-256", value)));
}
async function authenticateFederationRelayRequest(request: Request, env: FederationEnv, body: Uint8Array): Promise<boolean> {
  const secret = env.FEDERATION_RELAY_HMAC_KEY || "";
  const accessId = env.FEDERATION_RELAY_ACCESS_CLIENT_ID || "";
  const accessSecret = env.FEDERATION_RELAY_ACCESS_CLIENT_SECRET || "";
  if (secret.length < 32 || !accessId || !accessSecret) return false;
  if (!relayConstantTimeEqual(request.headers.get("CF-Access-Client-Id") || "", accessId) ||
      !relayConstantTimeEqual(request.headers.get("CF-Access-Client-Secret") || "", accessSecret)) return false;
  const timestamp = request.headers.get("X-Testagram-Timestamp") || "";
  const nonce = request.headers.get("X-Testagram-Nonce") || "";
  const signature = request.headers.get("X-Testagram-Signature") || "";
  if (!/^[0-9]{10}$/.test(timestamp) || !/^[A-Za-z0-9_-]{16,128}$/.test(nonce) || !/^[a-f0-9]{64}$/.test(signature)) return false;
  const unix = Number(timestamp);
  const now = Math.floor(Date.now() / 1000);
  if (!Number.isSafeInteger(unix) || Math.abs(now - unix) > 300) return false;
  const url = new URL(request.url);
  if (url.search) return false;
  const digest = await relaySha256Hex(body);
  const canonical = [request.method.toUpperCase(), url.pathname, timestamp, nonce, digest].join("\n");
  const key = await crypto.subtle.importKey("raw", te.encode(secret), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  const expected = relayHex(new Uint8Array(await crypto.subtle.sign("HMAC", key, te.encode(canonical))));
  if (!relayConstantTimeEqual(expected, signature)) return false;
  const nonceHash = await relaySha256Hex(te.encode(nonce));
  await env.DB.prepare("DELETE FROM federation_relay_request_nonces WHERE expires_at<=?").bind(now).run();
  const inserted = await env.DB.prepare("INSERT OR IGNORE INTO federation_relay_request_nonces(nonce_hash,expires_at) VALUES(?,?)")
    .bind(nonceHash, now + 300).run();
  return Number(inserted.meta?.changes || 0) === 1;
}
function relayJson(value: unknown, status = 200): Response {
  return json(value, status);
}
function relayNoContent(): Response {
  return new Response(null, { status: 204, headers: { "cache-control": "no-store", "x-content-type-options": "nosniff" } });
}
function validRelayAck(value: any, jobId: string): boolean {
  if (!value || typeof value !== "object" || Array.isArray(value)) return false;
  const allowed = new Set(["version", "job_id", "delivery_id", "idempotency_key", "lease_token", "outcome", "attempt", "acknowledged_at", "http_status"]);
  if (Object.keys(value).some(key => !allowed.has(key))) return false;
  if (value.version !== 1 || value.job_id !== jobId || typeof value.delivery_id !== "string" ||
      typeof value.idempotency_key !== "string" || !/^[A-Za-z0-9._:-]{1,160}$/.test(value.idempotency_key) ||
      typeof value.lease_token !== "string" || !/^[a-f0-9]{64}$/.test(value.lease_token) ||
      !["delivered", "retry", "dead", "expired"].includes(value.outcome) ||
      !Number.isInteger(value.attempt) || value.attempt < 0 || value.attempt > FEDERATION_RELAY_MAX_ATTEMPT ||
      typeof value.acknowledged_at !== "string" || !Number.isFinite(Date.parse(value.acknowledged_at))) return false;
  if (value.http_status !== undefined && (!Number.isInteger(value.http_status) || value.http_status < 0 || value.http_status > 599)) return false;
  const status = Number(value.http_status || 0);
  if (value.outcome === "delivered" && !(status >= 200 && status < 300)) return false;
  if (value.outcome === "retry" && status !== 0 && status !== 408 && status !== 425 && status !== 429 && status < 500) return false;
  if (value.outcome === "dead" && status !== 0 && (status < 400 || status >= 500 || status === 408 || status === 425 || status === 429)) return false;
  return true;
}
async function federationRelayExecutionEnvelope(env: FederationEnv, jobId: string, decrypt: (value: string) => Promise<string>): Promise<Response> {
  const now = Math.floor(Date.now() / 1000);
  const row = await env.DB.prepare(`SELECT j.id,j.local_user_id,j.activity_id,j.inbox_url,j.payload_json,j.attempts,
      j.status,j.relay_job_id,j.relay_lease_token,j.relay_lease_expires_at,
      a.private_key_encrypted,a.key_id,a.enabled,COALESCE(c.is_private,0) AS is_private
    FROM federation_delivery_jobs j
    JOIN federation_accounts a ON a.user_id=j.local_user_id
    LEFT JOIN member_profile_controls c ON c.user_id=a.user_id
    WHERE j.relay_job_id=? LIMIT 1`).bind(jobId).first<any>();
  if (!row) return relayJson({ error: "Relay job not found" }, 404);
  if (row.status !== "sending" || Number(row.relay_lease_expires_at || 0) <= now ||
      typeof row.relay_lease_token !== "string" || !/^[a-f0-9]{64}$/.test(row.relay_lease_token)) {
    return relayJson({ error: "Relay lease is stale or fenced" }, 409);
  }
  let activity: any;
  try { activity = JSON.parse(row.payload_json); } catch { return relayJson({ error: "Queued activity is invalid" }, 409); }
  if (activity?.id !== row.activity_id || !activity?.actor) return relayJson({ error: "Queued activity identity mismatch" }, 409);
  if ((!row.enabled || row.is_private) && !["Delete", "Undo"].includes(activity?.type)) return relayJson({ error: "Federation account is disabled or private" }, 409);
  const attempt = Number(row.attempts || 0) - 1;
  if (!Number.isInteger(attempt) || attempt < 0 || attempt > FEDERATION_RELAY_MAX_ATTEMPT) return relayJson({ error: "Relay attempt is outside its bounded contract" }, 409);
  let inbox: string;
  try { inbox = safeRemoteUrl(row.inbox_url, "delivery inbox"); } catch { return relayJson({ error: "Remote inbox is not eligible for relay" }, 409); }
  try {
    const privateKeyPem = await decrypt(row.private_key_encrypted);
    const bodyBytes = te.encode(row.payload_json);
    const legacy = await signHttpRequest({ url: inbox, method: "POST", bodyBytes, keyId: row.key_id, privateKeyPem });
    const modern = await signHttpMessageRequest({ url: inbox, method: "POST", bodyBytes, keyId: row.key_id, privateKeyPem });
    if (!legacy.digest || !legacy.signature || !modern.contentDigest || !modern.signatureInput || !modern.signature) {
      return relayJson({ error: "Main could not create complete ActivityPub signatures" }, 503);
    }
    return relayJson({
      version: 1,
      job_id: jobId,
      delivery_id: row.id,
      lease_token: row.relay_lease_token,
      attempt,
      lease_expires_at: new Date(Number(row.relay_lease_expires_at) * 1000).toISOString(),
      inbox_url: inbox,
      method: "POST",
      headers: {
        "content-type": ACTIVITYPUB_POST_CONTENT_TYPE,
        date: legacy.date,
        digest: legacy.digest,
        signature: legacy.signature
      },
      fallback_headers: {
        "content-type": ACTIVITYPUB_POST_CONTENT_TYPE,
        "content-digest": modern.contentDigest,
        "signature-input": modern.signatureInput,
        signature: modern.signature
      },
      body: row.payload_json
    });
  } catch {
    return relayJson({ error: "Main could not prepare the authorized ActivityPub request" }, 503);
  }
}
async function acknowledgeFederationRelayJob(env: FederationEnv, jobId: string, ack: any): Promise<Response> {
  if (!validRelayAck(ack, jobId)) return relayJson({ error: "Invalid relay acknowledgment" }, 400);
  const now = Math.floor(Date.now() / 1000);
  const acknowledgedAt = Math.floor(Date.parse(ack.acknowledged_at) / 1000);
  if (Math.abs(now - acknowledgedAt) > 300) return relayJson({ error: "Relay acknowledgment timestamp expired" }, 400);
  const row = await env.DB.prepare(`SELECT id,status,relay_job_id,relay_lease_token,relay_lease_expires_at,attempts,last_status
    FROM federation_delivery_jobs WHERE relay_job_id=? LIMIT 1`).bind(jobId).first<any>();
  if (!row) return relayJson({ error: "Relay job not found" }, 404);
  const expectedIdempotency = "federation:" + row.id;
  if (ack.delivery_id !== row.id || ack.idempotency_key !== expectedIdempotency ||
      !relayConstantTimeEqual(String(row.relay_lease_token || ""), ack.lease_token) ||
      ack.attempt !== Number(row.attempts || 0) - 1) return relayJson({ error: "Relay acknowledgment does not match the active D1 lease" }, 409);
  const mappedStatus = ack.outcome === "delivered" ? "delivered" : ack.outcome === "dead" ? "dead" : "retry";
  if (row.status === mappedStatus && Number(row.last_status || 0) === Number(ack.http_status || 0)) return relayNoContent();
  if (row.status !== "sending" || Number(row.relay_lease_expires_at || 0) <= now) return relayJson({ error: "Relay lease is stale or expired" }, 409);
  const delay = mappedStatus === "retry" ? (ack.outcome === "expired" ? 30 : federationRetryDelaySeconds(ack.attempt + 1, () => 0)) : 0;
  const lastError = mappedStatus === "delivered" ? null : mappedStatus === "dead" ? "Remote inbox permanently rejected the ActivityPub delivery" : "Optional federation relay reported a retryable delivery failure";
  const updated = await env.DB.prepare(`UPDATE federation_delivery_jobs
    SET status=?,next_attempt_at=?,last_status=?,last_error=?,relay_lease_expires_at=NULL,updated_at=CURRENT_TIMESTAMP
    WHERE id=? AND status='sending' AND relay_job_id=? AND relay_lease_token=? AND relay_lease_expires_at>?`)
    .bind(mappedStatus, now + delay, Number(ack.http_status || 0), lastError, row.id, jobId, ack.lease_token, now).run();
  if (Number(updated.meta?.changes || 0) !== 1) return relayJson({ error: "Relay lease changed before acknowledgment commit" }, 409);
  if (mappedStatus === "retry") {
    try { await wakeFederationDeliveryQueue(env); } catch { /* D1 is durable; the scheduled sweep remains the retry path. */ }
  }
  return relayNoContent();
}
export async function handleFederationRelayRequest(
  request: Request,
  env: FederationEnv,
  decrypt: (value: string) => Promise<string>
): Promise<Response | null> {
  const url = new URL(request.url);
  const match = url.pathname.match(/^\/v1\/relay\/jobs\/([A-Za-z0-9_-]{1,128})\/(execution|ack)$/);
  if (!match) return null;
  if (url.hostname !== "api.blueski.top" || url.search) return relayJson({ error: "Invalid federation relay endpoint" }, 400);
  const [, jobId, action] = match;
  const expectedMethod = action === "execution" ? "GET" : "POST";
  if (request.method !== expectedMethod) return relayJson({ error: "Method not allowed" }, 405);
  let body: Uint8Array;
  try {
    body = await readBoundedRequestBody(request, FEDERATION_RELAY_MAX_REQUEST_BYTES);
  } catch (error) {
    if (error instanceof RangeError) return relayJson({ error: "Relay request too large" }, 413);
    return relayJson({ error: "Invalid relay request body" }, 400);
  }
  if (action === "execution" && body.byteLength !== 0) return relayJson({ error: "Execution request body must be empty" }, 400);
  const ackMediaType = (request.headers.get("content-type") || "").split(";", 1)[0].trim().toLowerCase();
  if (action === "ack" && ackMediaType !== "application/json") {
    return relayJson({ error: "Relay acknowledgment must use application/json" }, 415);
  }
  try {
    if (!await authenticateFederationRelayRequest(request, env, body)) return relayJson({ error: "Relay authentication failed" }, 401);
  } catch {
    return relayJson({ error: "Relay authentication unavailable" }, 503);
  }
  if (action === "execution") return federationRelayExecutionEnvelope(env, jobId, decrypt);
  let ack: any;
  try { ack = JSON.parse(new TextDecoder().decode(body)); } catch { return relayJson({ error: "Invalid acknowledgment JSON" }, 400); }
  return acknowledgeFederationRelayJob(env, jobId, ack);
}

export async function handleFederationRequest(request: Request, env: FederationEnv, services: FederationServices): Promise<Response | null> {
  const url = new URL(request.url);
  const path = url.pathname;
  if (path === "/api/federation/instances" && request.method === "GET") {
    const user=await services.current();if(!user)return json({error:"Sign in required"},401);
    if(services.rateLimitScoped&&await services.rateLimitScoped("federation-instance-discovery:"+user.id,8,60))return json({error:"Instance discovery is refreshing too quickly. Please wait a moment."},429);
    const domain=(url.searchParams.get("domain")||"").trim().toLowerCase();
    if(!domain)return json({error:"Provide a public Fediverse instance domain to discover"},400);
    if(domain.length>253||/[\\/@?#]/.test(domain))return json({error:"Enter a valid public instance domain without a path, credentials or query"},400);
    if(!isPublicFederationDomain(domain))return json({error:"Enter a valid public Fediverse instance domain"},400);
    // User-directed discovery accepts public domains beyond the seed directory.
    // safeRemoteUrl blocks private/reserved destinations; rate limiting and bounded
    // metadata/peer responses prevent this endpoint becoming an unbounded crawler.
    try{
      const instance=await discoverFederationInstance(domain);
      const suggested=SEED_FEDERATION_INSTANCE_DOMAINS.includes(domain as typeof SEED_FEDERATION_INSTANCE_DOMAINS[number]);
      return json({instance:{...instance,suggested}});
    }
    catch(error){return json({error:error instanceof Error?error.message:"This instance could not be discovered"},422);}
  }
  if (path === "/api/federation/resolve" && request.method === "GET") {
    if (services.rateLimitScoped && await services.rateLimitScoped("federation-actor-lookup", 20, 60)) {
      return json({ error: "Account lookup is refreshing too quickly. Please wait a moment." }, 429);
    }
    const handle = (url.searchParams.get("handle") || "").trim().replace(/^@/, "");
    if (!/^[A-Za-z0-9_.-]{1,100}@[A-Za-z0-9.-]{1,253}$/.test(handle)) {
      return json({ error: "Use a Fediverse handle such as @username@server." }, 400);
    }
    try {
      const viewer=services.current?await services.current():null;
      const signer=viewer?await remoteFetchSignerForUser(env,viewer.id,services):undefined;
      const resolved = await resolveActorInput(handle,signer);
      const actorUrl = safeRemoteUrl(resolved.actor.id, "resolved actor URL");
      const candidate = typeof resolved.actor.url === "string" ? resolved.actor.url : actorUrl;
      const profileUrl = safeRemoteUrl(candidate, "resolved profile URL");
      return json({
        handle,
        actorUrl,
        profileUrl,
        name: String(resolved.actor.name || resolved.actor.preferredUsername || handle).slice(0, 120)
      });
    } catch (error) {
      // Keep client responses generic while leaving a bounded diagnostic for
      // Cloudflare logs; never log remote response bodies, keys or credentials.
      console.warn("ActivityPub remote account resolution failed", error instanceof Error ? error.message.slice(0, 160) : "unknown");
      return json({ error: "This Fediverse account could not be resolved." }, 404);
    }
  }
  if (path === "/.well-known/nodeinfo" && request.method === "GET") {
    return new Response(JSON.stringify({
      links: [{
        rel: "http://nodeinfo.diaspora.software/ns/schema/2.0",
        href: `${origin(env)}/nodeinfo/2.0`,
      }],
    }), {
      status: 200,
      headers: {
        "content-type": "application/json; charset=utf-8",
        "access-control-allow-origin": "*",
        "cache-control": "public, max-age=300",
        "x-content-type-options": "nosniff",
      },
    });
  }

  if (path === "/nodeinfo/2.0" && request.method === "GET") {
    const stats = await env.DB.prepare(`
      SELECT
        (
          SELECT COUNT(*)
          FROM federation_accounts fa
          JOIN social_profiles sp ON sp.user_id = fa.user_id
          LEFT JOIN member_profile_controls pc ON pc.user_id = fa.user_id
          WHERE fa.enabled = 1 AND COALESCE(pc.is_private, 0) = 0
        ) AS users,
        (
          SELECT COUNT(*)
          FROM federation_local_objects flo
          JOIN federation_accounts fa ON fa.user_id = flo.user_id
          JOIN social_profiles sp ON sp.user_id = flo.user_id
          LEFT JOIN member_profile_controls pc ON pc.user_id = flo.user_id
          WHERE fa.enabled = 1 AND COALESCE(pc.is_private, 0) = 0
        ) AS local_posts
    `).first<{ users: number; local_posts: number }>();

    return new Response(JSON.stringify({
      version: "2.0",
      software: {
        name: "testagram",
        version: "unknown",
      },
      protocols: ["activitypub"],
      services: {
        inbound: [],
        outbound: [],
      },
      openRegistrations: true,
      usage: {
        users: { total: Number(stats?.users || 0) },
        localPosts: Number(stats?.local_posts || 0),
      },
      metadata: {
        nodeName: "Testagram",
        nodeDescription: "Member-opt-in federation for public profiles and posts. Private profiles and content are excluded.",
      },
    }), {
      status: 200,
      headers: {
        "content-type": "application/json; charset=utf-8",
        "access-control-allow-origin": "*",
        "cache-control": "public, max-age=300",
        "x-content-type-options": "nosniff",
      },
    });
  }

  if (path === "/.well-known/webfinger" && request.method === "GET") {
    const resource = url.searchParams.get("resource") || "";
    if (!resource) return webfingerJson({ error: "resource parameter is required" }, 400);
    const target = parseLocalWebFingerTarget(resource, origin(env), publicOrigin(env));
    if (!target) return webfingerJson({ error: "Unknown WebFinger resource" }, 404);
    const profile = await localProfile(env, target.username);
    if (!profile || !profile.enabled || profile.is_private) return webfingerJson({ error: "Federated account not found" }, 404);
    const cachedDiscovery = await readPublicDiscoveryCache(request, "webfinger");
    if (cachedDiscovery) return cachedDiscovery;
    const handle = profile.username + "@" + target.host;
    const links = [{ rel: "self", type: ACTIVITY_JSON, href: profile.actor_url }, { rel: "self", type: ACTIVITYPUB_POST_CONTENT_TYPE, href: profile.actor_url }];
    const requestedRelations = url.searchParams.getAll("rel").filter(Boolean);
    const response = webfingerJson({ subject: "acct:" + handle, aliases: [profile.actor_url],
      links: filterWebFingerLinks(links, requestedRelations) }, 200);
    return cachePublicDiscoveryResponse(request, response, "webfinger", 20);
  }
  const actorMatch = /^\/ap\/actors\/([A-Za-z0-9_-]{8,128})(?:\/(inbox|outbox|followers|following))?$/.exec(path);
  if (actorMatch && request.method === "GET") {
    const accept = request.headers.get("accept");
    const profile = await localProfileById(env, actorMatch[1]);
    if (!profile) return json({ error: "Actor not found" }, 404);
    const revoking = (!profile.enabled || !!profile.is_private) && await hasPendingRevocation(env,profile.user_id);
    if ((!profile.enabled || profile.is_private) && !revoking) return json({ error: "Actor not found" }, 404);
    const collection = actorMatch[2];
    if (revoking && collection) return json({ error: "Actor collection unavailable during revocation" }, 404);
    // Revalidate current D1 privacy/enablement before consulting the local cache.
    // Cache deletion is POP-local and cannot be the privacy-revocation authority.
    if (!collection && !revoking) {
      const cachedActor = await readPublicDiscoveryCache(request, accept || "default");
      if (cachedActor) return cachedActor;
    }
    const actor = await actorDocument(env, profile);
    if (revoking) { actor.name = "Testagram account"; actor.summary = ""; }
    if (!collection) {
      const accept = request.headers.get("accept");
      return cachePublicDiscoveryResponse(request, activityJson(actor, accept), accept || "default", 20);
    }
    if (collection === "inbox") { const response = json({ error: "Inbox is write-only" }, 405); const headers = new Headers(response.headers); headers.set("allow", "POST"); return new Response(response.body, { status: response.status, statusText: response.statusText, headers }); }
    if (collection === "followers" || collection === "following") {
      const direction = collection === "followers" ? "inbound" : "outbound";
      const rows = await env.DB.prepare("SELECT remote_actor_url FROM federation_follows WHERE local_user_id=? AND direction=? AND status='accepted' ORDER BY created_at DESC LIMIT 1000").bind(profile.user_id, direction).all<{remote_actor_url:string}>();
      const items = (rows.results || []).map(x => x.remote_actor_url);
      return activityJson({ "@context":"https://www.w3.org/ns/activitystreams", id: profile.actor_url + "/" + collection,
        type:"OrderedCollection", totalItems:items.length, orderedItems:items }, request.headers.get("accept"));
    }
    const rows = await env.DB.prepare("SELECT activity_json,published_at FROM federation_local_objects WHERE user_id=? UNION ALL SELECT activity_json,json_extract(activity_json,'$.object.published') AS published_at FROM federation_local_replies WHERE user_id=? ORDER BY published_at DESC LIMIT 40").bind(profile.user_id,profile.user_id).all<any>();
    return activityJson({ "@context":"https://www.w3.org/ns/activitystreams", id:profile.actor_url+"/outbox", type:"OrderedCollection",
      totalItems:(rows.results||[]).length, orderedItems:(rows.results||[]).map(x=>JSON.parse(x.activity_json || "{}")) }, request.headers.get("accept"));
  }
  if ((path === "/inbox" || /^\/ap\/actors\/[A-Za-z0-9_-]{8,128}\/inbox$/.test(path)) && request.method === "POST") {
    return processInbound(env, request, services);
  }
  if (path === "/api/federation/settings" && request.method === "GET") {
    const user = await services.current(); if (!user) return json({ error:"Sign in required" },401);
    const account = await localAccount(env,user.id);
    return json({ enabled:!!account?.enabled, acceptFollowRequests:account ? !!account.accept_follow_requests : true,
      actorUrl:account?.enabled ? account.actor_url : null,
      webfingerHandle:account?.enabled ? account.username + "@" + new URL(publicOrigin(env)).hostname : null,
      mediaStorage:"blogger", metadataStorage:"cloudflare-d1" });
  }
  if (path === "/api/federation/settings" && request.method === "POST") {
    const user = await services.current(); if (!user) return json({ error:"Sign in required" },401);
    let body: { enabled?: boolean; acceptFollowRequests?: boolean };
    try { body = await request.json() as { enabled?: boolean; acceptFollowRequests?: boolean }; }
    catch { return json({ error:"Request body must be valid JSON" },400); }
    if (typeof body.enabled !== "boolean") return json({ error:"enabled must be a boolean" },400);
    let account;
    try {
      // The account insert is idempotent under concurrent first-time enable
      // requests; the winning keypair remains canonical for this immutable user.
      account = await generateAccount(env,user.id,services,body.enabled);
    } catch (error) {
      const message = error instanceof Error ? error.message : "Unknown federation settings failure";
      if (/Private profiles cannot enable public federation|Link a Testagram username before enabling federation/.test(message)) {
        return json({ error:message },409);
      }
      const requestId = id("federr");
      console.error("Testagram federation settings update failed", {
        requestId,
        errorName:error instanceof Error ? error.name : "unknown",
        message:message.slice(0,180)
      });
      return json({ error:"Federation settings could not be updated", requestId },500);
    }
    if (typeof body.acceptFollowRequests === "boolean" && account) {
      await env.DB.prepare("UPDATE federation_accounts SET accept_follow_requests=?,updated_at=CURRENT_TIMESTAMP WHERE user_id=?").bind(body.acceptFollowRequests?1:0,user.id).run();
    }
    const updated = await localAccount(env,user.id);
    return json({ enabled:!!updated?.enabled, actorUrl:updated?.enabled?updated.actor_url:null,
      webfingerHandle:updated?.enabled ? updated.username + "@" + new URL(publicOrigin(env)).hostname : null,
      acceptFollowRequests:updated?!!updated.accept_follow_requests:true, mediaStorage:"blogger", metadataStorage:"cloudflare-d1" });
  }
  if ((path === "/api/federation/media/import-status" && request.method === "GET") || (path === "/api/federation/media/import" && request.method === "POST") || (path === "/api/federation/media/complete" && request.method === "POST")) {
    return json({error:"Federated media stays on its originating server. Importing or re-hosting remote media is disabled."},410);
  }
  if (path === "/api/federation/discovery" && request.method === "GET") {
    const user = await services.current();
    if (!user) return json({ error:"Sign in required" },401);
    if (services.rateLimitScoped && await services.rateLimitScoped("federation-discovery:"+user.id,30,60)) {
      return json({ error:"Federated discovery is refreshing too quickly. Please wait a moment." },429);
    }
    const requestedLimit = Number(url.searchParams.get("limit") || 24);
    const limit = Number.isFinite(requestedLimit) ? Math.min(100,Math.max(1,Math.floor(requestedLimit))) : 24;
    const requestedOffset = Number(url.searchParams.get("offset") || 0);
    const offset = Number.isFinite(requestedOffset) ? Math.min(50000,Math.max(0,Math.floor(requestedOffset))) : 0;
    const rows = await env.DB.prepare(`WITH candidates AS (
      SELECT o.object_id AS id,
        COALESCE(NULLIF(o.canonical_url,''),o.object_id) AS url,
        o.content_text AS title,
        o.published_at AS published,
        o.attachments_json,
        a.avatar_url,
        COALESCE(NULLIF(a.display_name,''),NULLIF(a.preferred_username,''),a.domain) AS author,
        a.preferred_username,
        a.domain,
        o.actor_url,
        EXISTS(SELECT 1 FROM federation_follows mine
          WHERE mine.local_user_id=? AND mine.remote_actor_url=o.actor_url
            AND mine.direction='outbound' AND mine.status='accepted') AS personalized,
        (SELECT COUNT(*) FROM federation_remote_likes l WHERE l.object_id=o.object_id)
          +(SELECT COUNT(*) FROM federation_local_interactions i WHERE i.object_id=o.object_id AND i.interaction_type='Like') AS likes,
        (SELECT COUNT(*) FROM federation_objects reply WHERE reply.in_reply_to IN (o.object_id,COALESCE(NULLIF(o.canonical_url,''),o.object_id)) AND reply.deleted=0 AND reply.visibility='public')
          +(SELECT COUNT(*) FROM federation_local_replies local_reply WHERE local_reply.post_key IN (o.object_id,COALESCE(NULLIF(o.canonical_url,''),o.object_id))) AS replies,
        (SELECT COUNT(DISTINCT announce.actor_url) FROM federation_remote_announces announce WHERE announce.object_id=o.object_id)
          +(SELECT COUNT(*) FROM federation_local_interactions i WHERE i.object_id=o.object_id AND i.interaction_type='Announce') AS reposts,
        EXISTS(SELECT 1 FROM federation_local_interactions mine WHERE mine.local_user_id=? AND mine.object_id=o.object_id AND mine.interaction_type='Like') AS liked,
        EXISTS(SELECT 1 FROM federation_local_interactions mine WHERE mine.local_user_id=? AND mine.object_id=o.object_id AND mine.interaction_type='Announce') AS boosted,
        ROW_NUMBER() OVER(PARTITION BY o.actor_url ORDER BY o.published_at DESC,o.object_id) AS actor_rank,
        ROW_NUMBER() OVER(PARTITION BY a.domain ORDER BY o.published_at DESC,o.object_id) AS domain_rank,
        ROW_NUMBER() OVER(PARTITION BY COALESCE(NULLIF(o.canonical_url,''),o.object_id)
          ORDER BY o.published_at DESC,o.object_id) AS duplicate_rank
      FROM federation_objects o
      JOIN federation_remote_actors a ON a.actor_url=o.actor_url
      WHERE o.deleted=0
        AND o.visibility='public'
        AND o.in_reply_to IS NULL
        AND length(trim(o.content_text)) BETWEEN 24 AND 5000
        AND datetime(o.published_at)>=datetime('now','-30 days')
        AND a.disabled=0
        AND EXISTS(SELECT 1 FROM federation_follows trust
          WHERE trust.remote_actor_url=o.actor_url
            AND trust.direction='outbound' AND trust.status='accepted')
        AND NOT EXISTS(SELECT 1 FROM federation_moderation m
          WHERE m.object_id=o.object_id AND m.action='hidden')
        AND NOT EXISTS(SELECT 1 FROM federation_remote_blocks b
          WHERE b.local_user_id=? AND b.actor_url=o.actor_url)
    )
    SELECT * FROM candidates
    WHERE actor_rank<=4 AND domain_rank<=20 AND duplicate_rank=1
    ORDER BY published DESC,id DESC
    LIMIT ? OFFSET ?`).bind(user.id,user.id,user.id,user.id,limit+1,offset).all<any>();
    const pageRows = rows.results || [];
    const hasMore = pageRows.length > limit;
    const posts = pageRows.slice(0,limit).flatMap((row) => {
      try {
        let remoteUrl = "";
        for (const candidate of [row.url,row.id]) {
          if (!candidate) continue;
          try { remoteUrl = safeRemoteUrl(String(candidate), "remote post URL"); break; } catch { remoteUrl = ""; }
        }
        if (!remoteUrl) return [];
        const remoteActorUrl = safeRemoteUrl(String(row.actor_url || ""), "remote actor URL");
        const actorHost = new URL(remoteActorUrl).hostname.toLowerCase();
        const domain = String(row.domain || actorHost).toLowerCase();
        if (domain !== actorHost) return [];
        const title = String(row.title || "");
        const labels = [...new Set(Array.from(title.matchAll(/#([A-Za-z0-9_]{2,64})/g), (match) => String(match[1] || "").toLowerCase()).filter(Boolean))].slice(0,12);
        const username = String(row.preferred_username || "unknown").replace(/^@+/, "");
        let avatarUrl = "";
        if (row.avatar_url) { try { avatarUrl = safeRemoteUrl(String(row.avatar_url), "remote actor avatar"); } catch { avatarUrl = ""; } }
        let rawAttachments:any[] = [];
        try { rawAttachments = JSON.parse(String(row.attachments_json || "[]")); } catch { rawAttachments = []; }
        const attachments = attachmentRefs({ attachment: rawAttachments }).map((item:any) => ({ ...item, storage:"remote-reference", importRequired:false }));
        return [{
          id: String(row.id || remoteUrl),
          title,
          labels,
          published: String(row.published || ""),
          personalized: !!Number(row.personalized),
          source: "federation" as const,
          actorUrl: remoteActorUrl,
          avatarUrl,
          attachments,
          objectId: String(row.id || ""),
          likes: Number(row.likes || 0),
          replies: Number(row.replies || 0),
          reposts: Number(row.reposts || 0),
          liked: !!Number(row.liked),
          boosted: !!Number(row.boosted),
          author: String(row.author || username || domain),
          handle: "@"+username+"@"+domain,
          url: remoteUrl
        }];
      } catch {
        return [];
      }
    });
    const response = json({ posts, count:posts.length, limit, offset, hasMore, nextOffset:hasMore?offset+limit:null });
    response.headers.set("cache-control","private, no-store");
    return response;
  }
  if (path === "/api/federation/keys/rotate" && request.method === "POST") {
    const user = await services.current(); if (!user) return json({ error:"Sign in required" },401);
    const account = await localAccount(env,user.id);
    if (!account?.enabled || account.is_private) return json({ error:"Enable federation on a public profile before rotating its signing key" },409);
    if (services.rateLimitScoped && await services.rateLimitScoped("federation-key-rotation:"+user.id,2,3600)) return json({ error:"Signing keys can be rotated at most twice per hour" },429);
    const pair = await crypto.subtle.generateKey({ name:"RSASSA-PKCS1-v1_5", modulusLength:2048, publicExponent:new Uint8Array([1,0,1]), hash:"SHA-256" }, true, ["sign","verify"]) as CryptoKeyPair;
    const publicKeyPem = pem(await crypto.subtle.exportKey("spki",pair.publicKey) as ArrayBuffer,"PUBLIC KEY");
    const privateKeyPem = pem(await crypto.subtle.exportKey("pkcs8",pair.privateKey) as ArrayBuffer,"PRIVATE KEY");
    const nextKeyId = account.actor_url + "#" + id("key");
    await env.DB.batch([
      env.DB.prepare("INSERT INTO federation_actor_key_history(key_id,user_id,public_key_pem,expires_at) VALUES(?,?,?,datetime('now','+30 days'))").bind(account.key_id,user.id,account.public_key_pem),
      env.DB.prepare("UPDATE federation_accounts SET public_key_pem=?,private_key_encrypted=?,key_id=?,updated_at=CURRENT_TIMESTAMP WHERE user_id=? AND key_id=?").bind(publicKeyPem,await services.encrypt(privateKeyPem),nextKeyId,user.id,account.key_id),
      env.DB.prepare("DELETE FROM federation_actor_key_history WHERE user_id=? AND expires_at<=CURRENT_TIMESTAMP").bind(user.id)
    ]);
    const updated = await localAccount(env,user.id);
    let actorUpdateQueued=0;
    try {
      const profile=await localProfileById(env,user.id);
      if(profile){
        const actor=await actorDocument(env,profile);
        const activity=buildUpdate({origin:origin(env),username:updated.username,actorUrl:updated.actor_url,activityId:id("update"),object:actor});
        actorUpdateQueued=await deliverToFollowers(env,user.id,activity);
      }
    } catch { actorUpdateQueued=0; }
    return json({ rotated:true,actorUrl:updated.actor_url,keyId:updated.key_id,previousKeyAcceptedUntil:new Date(Date.now()+30*86400000).toISOString(),stableActorIdentity:true,actorUpdateQueued });
  }
  if (path === "/api/federation/follow" && (request.method === "POST" || request.method === "DELETE")) {
    const user = await services.current(); if (!user) return json({ error:"Sign in required" },401);
    const account = await localAccount(env,user.id);
    if (!account?.enabled) return json({ error:"Enable federation first" },409);
    const body = await request.json() as { actorUrl?: string };
    if (!body.actorUrl) return json({ error:"actorUrl is required" },400);
    if (request.method === "POST") {
      const signer=await remoteFetchSignerForUser(env,user.id,services);
      const resolved = await resolveActorInput(body.actorUrl,signer);
      const resolvedActorId = resolved.actor.id;
      if (resolvedActorId === account.actor_url) return json({ error:"You cannot follow your own actor" },400);
      await saveRemoteActor(env,resolved.actor,resolved.key!,resolved.inbox);
      const blocked = await env.DB.prepare("SELECT 1 FROM federation_remote_blocks WHERE local_user_id=? AND actor_url=?").bind(user.id,resolvedActorId).first();
      if (blocked) return json({ error:"This remote account is blocked" },403);
      const activity = buildFollow({ origin:origin(env),username:account.username,actorUrl:account.actor_url,activityId:id("follow"),targetActor:resolvedActorId });
      await env.DB.prepare(`INSERT INTO federation_follows(local_user_id,remote_actor_url,direction,status,inbox_url,follow_activity_json)
        VALUES(?,?,'outbound','pending',?,?) ON CONFLICT(local_user_id,remote_actor_url,direction)
        DO UPDATE SET status='pending',inbox_url=excluded.inbox_url,follow_activity_json=excluded.follow_activity_json,updated_at=CURRENT_TIMESTAMP`)
        .bind(user.id,resolvedActorId,resolved.inbox,JSON.stringify(activity)).run();
      await enqueue(env,user.id,activity,resolved.inbox);
      return json({ following:false,pending:true,actor:resolved.actor },202);
    }
    const actorId = safeRemoteUrl(body.actorUrl,"remote actor URL");
    const prior = await env.DB.prepare("SELECT inbox_url,follow_activity_json FROM federation_follows WHERE local_user_id=? AND remote_actor_url=? AND direction='outbound'").bind(user.id,actorId).first<any>();
    if (!prior) return json({ following:false });
    const interactions = await env.DB.prepare("SELECT object_id,activity_json FROM federation_local_interactions WHERE local_user_id=? AND object_id IN (SELECT object_id FROM federation_objects WHERE actor_url=?)").bind(user.id,actorId).all<any>();
    for (const interaction of interactions.results || []) {
      const undo = { "@context":"https://www.w3.org/ns/activitystreams",id:origin(env)+"/ap/activities/undo-"+id(),type:"Undo",actor:account.actor_url,object:JSON.parse(interaction.activity_json),to:[actorId] };
      await enqueue(env,user.id,undo,prior.inbox_url);
    }
    await env.DB.prepare("DELETE FROM federation_local_interactions WHERE local_user_id=? AND object_id IN (SELECT object_id FROM federation_objects WHERE actor_url=?)").bind(user.id,actorId).run();
    if (prior.follow_activity_json) {
      const undo = buildStableUndo({federationOrigin:origin(env),stableActorUrl:account.actor_url,username:account.username,activityId:id("undo"),originalActivity:JSON.parse(prior.follow_activity_json)});
      await enqueue(env,user.id,undo,prior.inbox_url);
    }
    await env.DB.prepare("DELETE FROM federation_follows WHERE local_user_id=? AND remote_actor_url=? AND direction='outbound'").bind(user.id,actorId).run();
    return json({ following:false });
  }
  if (path === "/api/federation/publish" && request.method === "POST") {
    const user = await services.current(); if (!user) return json({ error:"Sign in required" },401);
    const body = await request.json() as { postKey?:string };
    if (!body.postKey || body.postKey.length > 2048) return json({ error:"postKey is required" },400);
    try { return json(await publishLocalPost(env,user,body.postKey,services),201); }
    catch (error) { return json({ error:error instanceof Error?error.message:"Unable to federate post" },409); }
  }
  if (path === "/api/federation/follow-requests" && request.method === "GET") {
    const user = await services.current(); if (!user) return json({ error:"Sign in required" },401);
    const rows = await env.DB.prepare(`SELECT f.remote_actor_url,f.created_at,a.display_name,a.preferred_username,a.domain,a.avatar_url
      FROM federation_follows f JOIN federation_remote_actors a ON a.actor_url=f.remote_actor_url
      WHERE f.local_user_id=? AND f.direction='inbound' AND f.status='pending' ORDER BY f.created_at DESC LIMIT 100`).bind(user.id).all<any>();
    return json({ requests:rows.results||[] });
  }
  if (path === "/api/federation/follow-requests/respond" && request.method === "POST") {
    const user = await services.current(); if (!user) return json({ error:"Sign in required" },401);
    const body = await request.json() as { actorUrl?:string; decision?:string };
    if (!body.actorUrl || !["accept","reject"].includes(body.decision||"")) return json({ error:"actorUrl and an accept/reject decision are required" },400);
    const account = await localAccount(env,user.id);
    if (!account?.enabled || account.is_private) return json({ error:"Federation must be enabled on a public profile to accept remote follows" },409);
    const pending = await env.DB.prepare("SELECT inbox_url FROM federation_follows WHERE local_user_id=? AND remote_actor_url=? AND direction='inbound' AND status='pending'").bind(user.id,body.actorUrl).first<{inbox_url:string}>();
    if (!pending) return json({ error:"Pending follow request not found" },404);
    const followRow = await env.DB.prepare("SELECT payload_json FROM federation_activities WHERE actor_url=? AND activity_type='Follow' AND (json_extract(payload_json,'$.object')=? OR json_extract(payload_json,'$.object.id')=?) ORDER BY received_at DESC LIMIT 1").bind(body.actorUrl,account.actor_url,account.actor_url).first<{payload_json:string}>();
    if (!followRow) return json({ error:"Original signed Follow activity is unavailable" },409);
    const original = JSON.parse(followRow.payload_json);
    const activity = { "@context":"https://www.w3.org/ns/activitystreams",
      id:origin(env)+"/ap/activities/"+id(body.decision==="accept"?"accept":"reject"),
      type:body.decision==="accept"?"Accept":"Reject",actor:account.actor_url,object:original };
    await enqueue(env,user.id,activity,pending.inbox_url);
    await env.DB.prepare("UPDATE federation_follows SET status=?,updated_at=CURRENT_TIMESTAMP WHERE local_user_id=? AND remote_actor_url=? AND direction='inbound'").bind(body.decision==="accept"?"accepted":"rejected",user.id,body.actorUrl).run();
    return json({ decision:body.decision,queued:true });
  }
  if (path === "/api/federation/published" && request.method === "GET") {
    const user = await services.current(); if (!user) return json({ error:"Sign in required" },401);
    const rows = await env.DB.prepare("SELECT post_key,object_id,canonical_url,published_at FROM federation_local_objects WHERE user_id=? ORDER BY published_at DESC LIMIT 100").bind(user.id).all<any>();
    return json({ posts:rows.results||[] });
  }
  if (path === "/api/federation/unpublish" && request.method === "POST") {
    const user = await services.current(); if (!user) return json({ error:"Sign in required" },401);
    const body = await request.json() as { postKey?:string };
    if (!body.postKey) return json({ error:"postKey is required" },400);
    const account = await localAccount(env,user.id);
    if (!account?.enabled) return json({ error:"Enable federation first" },409);
    const item = await env.DB.prepare("SELECT object_id FROM federation_local_objects WHERE user_id=? AND post_key=?").bind(user.id,body.postKey).first<{object_id:string}>();
    if (!item) return json({ error:"This post has not been federated" },404);
    const activity = { "@context":"https://www.w3.org/ns/activitystreams",id:origin(env)+"/ap/activities/"+id("delete"),
      type:"Delete",actor:account.actor_url,object:item.object_id,to:[PUBLIC] };
    await deliverToFollowers(env,user.id,activity);
    const replies = await env.DB.prepare("SELECT object_id FROM federation_local_replies WHERE user_id=? AND post_key=?").bind(user.id,body.postKey).all<{object_id:string}>();
    for (const reply of replies.results || []) {
      const replyDelete = { "@context":"https://www.w3.org/ns/activitystreams",id:origin(env)+"/ap/activities/"+id("delete"),type:"Delete",actor:account.actor_url,object:reply.object_id,to:[PUBLIC] };
      await deliverToFollowers(env,user.id,replyDelete);
      const participants = await remoteThreadInboxes(env,[reply.object_id]);
      for (const inbox of participants) await enqueue(env,user.id,replyDelete,inbox);
    }
    await env.DB.batch([env.DB.prepare("DELETE FROM federation_local_objects WHERE user_id=? AND post_key=?").bind(user.id,body.postKey),env.DB.prepare("DELETE FROM federation_local_replies WHERE user_id=? AND post_key=?").bind(user.id,body.postKey)]);
    return json({ deleted:true,deliveryQueued:true,replyDeletesQueued:(replies.results||[]).length });
  }
  if (path === "/api/federation/block" && (request.method === "POST" || request.method === "DELETE")) {
    const user = await services.current(); if (!user) return json({ error:"Sign in required" },401);
    const account = await localAccount(env,user.id);
    const body = await request.json() as { actorUrl?:string };
    if (!body.actorUrl) return json({ error:"actorUrl is required" },400);
    const actorId = safeRemoteUrl(body.actorUrl,"remote actor URL");
    if (request.method === "POST") {
      const known = await env.DB.prepare("SELECT actor_url FROM federation_remote_actors WHERE actor_url=?").bind(actorId).first();
      if (!known) {
        const signer=account?.enabled?await remoteFetchSignerForUser(env,user.id,services):undefined;
        const resolved = await resolveRemoteActor(actorId,undefined,signer);
        await saveRemoteActor(env,resolved.actor,resolved.key!,resolved.inbox);
      }
      const interactions = await env.DB.prepare("SELECT i.object_id,i.activity_json,a.inbox_url FROM federation_local_interactions i JOIN federation_objects o ON o.object_id=i.object_id JOIN federation_remote_actors a ON a.actor_url=o.actor_url WHERE i.local_user_id=? AND o.actor_url=?").bind(user.id,actorId).all<any>();
      for (const interaction of interactions.results || []) {
        const undo = { "@context":"https://www.w3.org/ns/activitystreams",id:origin(env)+"/ap/activities/undo-"+id(),type:"Undo",actor:account.actor_url,object:JSON.parse(interaction.activity_json),to:[actorId] };
        await enqueue(env,user.id,undo,interaction.inbox_url);
      }
      await env.DB.prepare("DELETE FROM federation_local_interactions WHERE local_user_id=? AND object_id IN (SELECT object_id FROM federation_objects WHERE actor_url=?)").bind(user.id,actorId).run();
      const outbound = await env.DB.prepare("SELECT inbox_url,follow_activity_json FROM federation_follows WHERE local_user_id=? AND remote_actor_url=? AND direction='outbound' AND status IN ('pending','accepted')").bind(user.id,actorId).first<any>();
      if (outbound?.follow_activity_json) {
        const undo = buildStableUndo({federationOrigin:origin(env),stableActorUrl:account.actor_url,username:account.username,activityId:id("undo"),originalActivity:JSON.parse(outbound.follow_activity_json)});
        await enqueue(env,user.id,undo,outbound.inbox_url);
      }
      await env.DB.batch([
        env.DB.prepare("INSERT OR IGNORE INTO federation_remote_blocks(local_user_id,actor_url) VALUES(?,?)").bind(user.id,actorId),
        env.DB.prepare("UPDATE federation_follows SET status='undone',updated_at=CURRENT_TIMESTAMP WHERE local_user_id=? AND remote_actor_url=?").bind(user.id,actorId)
      ]);
      return json({ blocked:true });
    }
    await env.DB.prepare("DELETE FROM federation_remote_blocks WHERE local_user_id=? AND actor_url=?").bind(user.id,actorId).run();
    return json({ blocked:false });
  }
  if (path === "/api/federation/replies" && request.method === "POST") {
    const user = await services.current(); if (!user) return json({error:"Sign in required"},401);
    if (services.rateLimitScoped && await services.rateLimitScoped("federation-replies:"+user.id,10,60)) return json({error:"Federated replies are being sent too quickly. Please wait a moment."},429);
    let body:{objectId?:string;content?:string};
    try {
      const bytes=await readBoundedRequestBody(request,16*1024);
      body=JSON.parse(new TextDecoder().decode(bytes)) as {objectId?:string;content?:string};
    } catch(error) {
      return json({error:error instanceof RangeError?"Reply request is too large":"A valid bounded JSON reply is required"},400);
    }
    const objectId=typeof body.objectId==="string"?safeRemoteUrl(body.objectId,"remote reply target"):"";
    const content=typeof body.content==="string"?body.content.trim():"";
    if(!objectId||!content||content.length>5000)return json({error:"A followed public remote post and a reply of 1–5000 characters are required"},400);
    const result=await publishReplyToRemote(env,user.id,objectId,content);
    if(!result.published)return json({error:result.reason==="remote-post-unavailable"?"Remote post is unavailable, blocked, hidden, or not from an accepted follow":result.reason==="federation-disabled"?"Enable federation on a public profile first":result.reason==="invalid-content"?"Reply text must contain 1–5000 characters":"The reply could not be queued"},result.reason==="remote-post-unavailable"?404:409);
    return json(result,202);
  }
  if (path === "/api/federation/interactions" && (request.method === "POST" || request.method === "DELETE")) {
    const user = await services.current(); if (!user) return json({ error:"Sign in required" },401);
    const account = await localAccount(env,user.id); if (!account?.enabled || account.is_private) return json({ error:"Enable federation on a public profile first" },409);
    const body = await request.json() as { objectId?:string; type?:string };
    const objectId = body.objectId || "", type = body.type || "";
    if (!objectId || objectId.length > 2048 || !["Like","Announce"].includes(type)) return json({ error:"A valid remote objectId and Like or Announce type are required" },400);
    const remote = await env.DB.prepare("SELECT o.object_id,o.actor_url,a.inbox_url FROM federation_objects o JOIN federation_remote_actors a ON a.actor_url=o.actor_url JOIN federation_follows f ON f.remote_actor_url=o.actor_url AND f.local_user_id=? AND f.direction='outbound' AND f.status='accepted' WHERE o.object_id=? AND o.deleted=0 AND o.visibility='public' AND NOT EXISTS(SELECT 1 FROM federation_remote_blocks b WHERE b.local_user_id=? AND b.actor_url=o.actor_url)").bind(user.id,objectId,user.id).first<any>();
    if (!remote) return json({ error:"Remote post is unavailable, blocked, or not from an account you follow" },404);
    if (request.method === "POST") {
      const activity = { "@context":"https://www.w3.org/ns/activitystreams", id:origin(env)+"/ap/activities/"+id(type.toLowerCase()), type, actor:account.actor_url, object:objectId, ...(type === "Announce" ? {to:[PUBLIC],cc:[remote.actor_url]} : {to:[remote.actor_url]}) };
      const saved = await env.DB.prepare("INSERT OR IGNORE INTO federation_local_interactions(local_user_id,object_id,interaction_type,activity_id,activity_json) VALUES(?,?,?,?,?)").bind(user.id,objectId,type,activity.id,JSON.stringify(activity)).run();
      if (Number(saved.meta?.changes || 0) === 1) await enqueue(env,user.id,activity,remote.inbox_url);
      return json({ active:true,queued:Number(saved.meta?.changes || 0) === 1 });
    }
    const prior = await env.DB.prepare("SELECT activity_json FROM federation_local_interactions WHERE local_user_id=? AND object_id=? AND interaction_type=?").bind(user.id,objectId,type).first<{activity_json:string}>();
    if (!prior) return json({ active:false,queued:false });
    const original = JSON.parse(prior.activity_json);
    const undo = { "@context":"https://www.w3.org/ns/activitystreams", id:origin(env)+"/ap/activities/undo-"+id(), type:"Undo", actor:account.actor_url, object:original, to:[remote.actor_url] };
    await enqueue(env,user.id,undo,remote.inbox_url);
    await env.DB.prepare("DELETE FROM federation_local_interactions WHERE local_user_id=? AND object_id=? AND interaction_type=?").bind(user.id,objectId,type).run();
    return json({ active:false,queued:true });
  }
  if (path === "/api/federation/feed" && request.method === "GET") {
    const user = await services.current(); if (!user) return json({ error:"Sign in required" },401);
    const limit = Math.max(1,Math.min(50,Number(url.searchParams.get("limit")||20)));
    const objectId = (url.searchParams.get("objectId") || "").trim().slice(0,2048);
    const rows = await env.DB.prepare(`SELECT o.object_id,o.actor_url,o.attributed_to,o.content_text,o.canonical_url,o.published_at,o.in_reply_to,o.attachments_json,
      a.display_name,a.preferred_username,a.domain,(SELECT COUNT(*) FROM federation_remote_likes l WHERE l.object_id=o.object_id) AS likes,
      EXISTS(SELECT 1 FROM federation_local_interactions i WHERE i.local_user_id=? AND i.object_id=o.object_id AND i.interaction_type='Like') AS liked,
      EXISTS(SELECT 1 FROM federation_local_interactions i WHERE i.local_user_id=? AND i.object_id=o.object_id AND i.interaction_type='Announce') AS boosted
      FROM federation_objects o JOIN federation_remote_actors a ON a.actor_url=o.actor_url
      JOIN federation_follows f ON f.remote_actor_url=o.actor_url AND f.local_user_id=? AND f.direction='outbound' AND f.status='accepted'
      WHERE o.deleted=0 AND o.visibility='public' AND a.disabled=0 AND NOT EXISTS(SELECT 1 FROM federation_moderation m WHERE m.object_id=o.object_id AND m.action='hidden') AND NOT EXISTS(SELECT 1 FROM federation_remote_blocks b WHERE b.local_user_id=? AND b.actor_url=o.actor_url) AND (?='' OR o.object_id=?) ORDER BY o.published_at DESC LIMIT ?`).bind(user.id,user.id,user.id,user.id,objectId,objectId,limit).all<any>();
    const boosts = await env.DB.prepare(`SELECT o.object_id,o.actor_url,o.attributed_to,o.content_text,o.canonical_url,o.published_at,o.in_reply_to,o.attachments_json,a.display_name,a.preferred_username,a.domain,r.actor_url AS boosted_by,r.activity_id AS boost_activity_id,r.created_at AS boosted_at,EXISTS(SELECT 1 FROM federation_local_interactions i WHERE i.local_user_id=? AND i.object_id=o.object_id AND i.interaction_type='Like') AS liked,EXISTS(SELECT 1 FROM federation_local_interactions i WHERE i.local_user_id=? AND i.object_id=o.object_id AND i.interaction_type='Announce') AS boosted FROM federation_remote_announces r JOIN federation_objects o ON o.object_id=r.object_id JOIN federation_remote_actors a ON a.actor_url=o.actor_url JOIN federation_follows f ON f.remote_actor_url=r.actor_url AND f.local_user_id=? AND f.direction='outbound' AND f.status='accepted' WHERE o.deleted=0 AND o.visibility='public' AND (?='' OR o.object_id=?) AND NOT EXISTS(SELECT 1 FROM federation_moderation m WHERE m.object_id=o.object_id AND m.action='hidden') AND NOT EXISTS(SELECT 1 FROM federation_remote_blocks b WHERE b.local_user_id=? AND (b.actor_url=o.actor_url OR b.actor_url=r.actor_url)) ORDER BY r.created_at DESC LIMIT ?`).bind(user.id,user.id,user.id,user.id,objectId,objectId,limit).all<any>();
    const mapAttachments=(row:any)=>{
      let raw:any[]=[];try{raw=JSON.parse(String(row.attachments_json||"[]"))}catch{}
      return attachmentRefs({attachment:raw}).map((item:any)=>({...item,storage:"remote-reference",importRequired:false}));
    };
    const posts = (rows.results||[]).map(x=>({...x,kind:"post",attachments:mapAttachments(x)}));
    const boosted = (boosts.results||[]).map(x=>({...x,kind:"boost",attachments:mapAttachments(x)}));
    return json({ posts:[...posts,...boosted].sort((a:any,b:any)=>String(b.boosted_at||b.published_at).localeCompare(String(a.boosted_at||a.published_at))).slice(0,limit) });
  }
  return null;
}

export async function publishLocalReply(env: FederationEnv, userId: string, commentId: string, postKey: string, body: string, parentReplyId?: string, attachments: Array<{type:"Image"|"Video";mediaType:string;url:string;name:string;width?:number;height?:number}> = []) {
  const account = await localAccount(env, userId);
  if (!account || !account.enabled || account.is_private) return { published: false, reason: "federation-disabled" };
  const parent = await env.DB.prepare("SELECT object_id,canonical_url FROM federation_local_objects WHERE user_id=(SELECT owner_id FROM blogger_post_owners WHERE post_key=?) AND post_key=?")
    .bind(postKey, postKey).first<{object_id:string;canonical_url:string}>();
  if (!parent) return { published: false, reason: "post-not-shared" };
  let directParentObjectId=parent.object_id;
  if(parentReplyId){const directParent=await env.DB.prepare("SELECT object_id FROM federation_local_replies WHERE id=? AND post_key=?").bind(parentReplyId,postKey).first<{object_id:string}>();if(directParent?.object_id)directParentObjectId=directParent.object_id}
  const content = body.replace(/&/g,"&amp;").replace(/</g,"&lt;").replace(/>/g,"&gt;").replace(/\n/g,"<br>");
  const objectId = origin(env) + "/ap/objects/" + id("reply");
  const activity = {
    "@context": "https://www.w3.org/ns/activitystreams",
    id: origin(env) + "/ap/activities/" + id("create"),
    type: "Create", actor: account.actor_url,
    to: [PUBLIC], cc: [account.actor_url + "/followers"],
    object: { id: objectId, type: "Note", attributedTo: account.actor_url,
      content, mediaType: "text/html", published: new Date().toISOString(),
      inReplyTo: directParentObjectId, url: parent.canonical_url,
      ...(attachments.length?{attachment:attachments.slice(0,4)}:{}),
      to: [PUBLIC], cc: [account.actor_url + "/followers"] }
  };
  const saved = await env.DB.prepare("INSERT OR IGNORE INTO federation_local_replies(id,object_id,user_id,post_key,activity_json) VALUES(?,?,?,?,?)")
    .bind(commentId,objectId,userId,postKey,JSON.stringify(activity)).run();
  if (Number(saved.meta?.changes || 0) === 1) {
    await deliverToFollowers(env,userId,activity);
    const participants = await remoteThreadInboxes(env,[parent.object_id,directParentObjectId,parent.canonical_url,postKey]);
    for (const inbox of participants) await enqueue(env,userId,activity,inbox);
  }
  return { published: Number(saved.meta?.changes || 0) === 1, objectId };
}

export async function publishReplyToRemote(env: FederationEnv, userId: string, remoteObjectId: string, body: string) {
  const account=await localAccount(env,userId);
  if(!account||!account.enabled||account.is_private)return {published:false,reason:"federation-disabled"};
  const content=String(body||"").trim();
  if(!content||content.length>5000)return {published:false,reason:"invalid-content"};
  const target=safeRemoteUrl(remoteObjectId,"remote reply target");
  if(!target)return {published:false,reason:"invalid-target"};
  const parent=await env.DB.prepare(`WITH RECURSIVE chain(object_id,actor_url,canonical_url,in_reply_to,depth) AS (
    SELECT o.object_id,o.actor_url,o.canonical_url,o.in_reply_to,0 FROM federation_objects o
    JOIN federation_remote_actors a ON a.actor_url=o.actor_url AND a.disabled=0
    WHERE o.object_id=? AND o.deleted=0 AND o.visibility='public'
      AND NOT EXISTS(SELECT 1 FROM federation_moderation m WHERE m.object_id=o.object_id AND m.action='hidden')
      AND NOT EXISTS(SELECT 1 FROM federation_remote_blocks b WHERE b.local_user_id=? AND b.actor_url=o.actor_url)
    UNION ALL
    SELECT p.object_id,p.actor_url,p.canonical_url,p.in_reply_to,chain.depth+1
    FROM federation_objects p JOIN federation_remote_actors pa ON pa.actor_url=p.actor_url AND pa.disabled=0
    JOIN chain ON p.object_id=chain.in_reply_to OR p.canonical_url=chain.in_reply_to
    WHERE chain.depth<12 AND p.deleted=0 AND p.visibility='public'
      AND NOT EXISTS(SELECT 1 FROM federation_moderation m WHERE m.object_id=p.object_id AND m.action='hidden')
      AND NOT EXISTS(SELECT 1 FROM federation_remote_blocks b WHERE b.local_user_id=? AND b.actor_url=p.actor_url)
  )
  SELECT chain.object_id,chain.actor_url,chain.canonical_url,a.inbox_url,a.domain,
    COALESCE((SELECT object_id FROM chain WHERE in_reply_to IS NULL ORDER BY depth DESC LIMIT 1),chain.object_id) AS root_object_id
  FROM chain JOIN federation_remote_actors a ON a.actor_url=chain.actor_url WHERE chain.depth=0`)
    .bind(target,userId,userId).first<{object_id:string;actor_url:string;canonical_url:string|null;inbox_url:string;domain:string;root_object_id:string}>();
  if(!parent)return {published:false,reason:"remote-post-unavailable"};
  const acceptedFollow=await env.DB.prepare("SELECT 1 AS accepted FROM federation_follows WHERE local_user_id=? AND remote_actor_url=? AND direction='outbound' AND status='accepted' LIMIT 1")
    .bind(userId,parent.actor_url).first();
  if(!acceptedFollow)return {published:false,reason:"remote-post-unavailable"};
  const replyId=id("reply"),objectId=origin(env)+"/ap/objects/"+replyId;
  const escaped=content.replace(/&/g,"&amp;").replace(/</g,"&lt;").replace(/>/g,"&gt;").replace(/\n/g,"<br>");
  const activity={
    "@context":"https://www.w3.org/ns/activitystreams",
    id:origin(env)+"/ap/activities/"+id("create"),
    type:"Create",actor:account.actor_url,to:[PUBLIC],cc:[account.actor_url+"/followers",parent.actor_url],
    object:{id:objectId,type:"Note",attributedTo:account.actor_url,content:escaped,mediaType:"text/html",
      published:new Date().toISOString(),inReplyTo:parent.object_id,url:objectId,
      to:[PUBLIC],cc:[account.actor_url+"/followers",parent.actor_url]}
  };
  const saved=await env.DB.prepare("INSERT OR IGNORE INTO federation_local_replies(id,object_id,user_id,post_key,activity_json) VALUES(?,?,?,?,?)")
    .bind(replyId,objectId,userId,parent.root_object_id,JSON.stringify(activity)).run();
  if(Number(saved.meta?.changes||0)!==1)return {published:false,reason:"duplicate"};
  await deliverToFollowers(env,userId,activity);
  const participants=await remoteThreadInboxes(env,[parent.root_object_id,parent.object_id,parent.canonical_url||""]);
  for(const inbox of new Set([parent.inbox_url,...participants]))await enqueue(env,userId,activity,inbox);
  return {published:true,replyId,objectId,rootObjectId:parent.root_object_id,queued:true};
}

export async function deleteLocalReply(env: FederationEnv, userId: string, commentId: string) {
  const saved = await env.DB.prepare("SELECT object_id,post_key FROM federation_local_replies WHERE id=? AND user_id=?").bind(commentId,userId).first<{object_id:string;post_key:string}>();
  if (!saved) return { deleted:false, federated:false };
  const account = await localAccount(env,userId);
  if (account) {
    const activity = { "@context":"https://www.w3.org/ns/activitystreams",id:origin(env)+"/ap/activities/"+id("delete"),type:"Delete",actor:account.actor_url,object:saved.object_id,to:[PUBLIC] };
    const followerRecipients = await deliverToFollowers(env,userId,activity);
    const participants = await remoteThreadInboxes(env,[saved.post_key,saved.object_id]);
    for (const inbox of participants) await enqueue(env,userId,activity,inbox);
    await env.DB.prepare("DELETE FROM federation_local_replies WHERE id=? AND user_id=?").bind(commentId,userId).run();
    return { deleted:true, federated:followerRecipients+participants.length>0 };
  }
  await env.DB.prepare("DELETE FROM federation_local_replies WHERE id=? AND user_id=?").bind(commentId,userId).run();
  return { deleted:true, federated:false };
}


function federationRelayNonceSchemaMissing(error: unknown): boolean {
  const message = String(error || "").toLowerCase();
  return (message.includes("no such table") && message.includes("federation_relay_request_nonces")) ||
    (message.includes("no such column") && (message.includes("nonce_hash") || message.includes("expires_at")));
}
function federationRelaySchemaMissing(error: unknown): boolean {
  const message = String(error || "").toLowerCase();
  return message.includes("no such column") &&
    (message.includes("relay_job_id") || message.includes("relay_lease_token") || message.includes("relay_lease_expires_at"));
}
type FederationRelayOfferResult = "accepted" | "held" | "direct";
async function isFederationRelayAvailable(env: FederationEnv): Promise<boolean> {
  const relayUrl = env.FEDERATION_RELAY_URL || "";
  const hmacSecret = env.FEDERATION_RELAY_HMAC_KEY || "";
  const accessId = env.FEDERATION_RELAY_ACCESS_CLIENT_ID || "";
  const accessSecret = env.FEDERATION_RELAY_ACCESS_CLIENT_SECRET || "";
  if (!relayUrl || hmacSecret.length < 32 || !accessId || !accessSecret) return false;
  if ((env.VIDEO_INGEST_HMAC_KEY && relayConstantTimeEqual(hmacSecret, env.VIDEO_INGEST_HMAC_KEY)) ||
      (env.VIDEO_INGEST_ACCESS_CLIENT_ID && relayConstantTimeEqual(accessId, env.VIDEO_INGEST_ACCESS_CLIENT_ID)) ||
      (env.VIDEO_INGEST_ACCESS_CLIENT_SECRET && relayConstantTimeEqual(accessSecret, env.VIDEO_INGEST_ACCESS_CLIENT_SECRET))) return false;
  let origin: URL;
  try {
    origin = new URL(relayUrl);
    if (origin.protocol !== "https:" || origin.hostname !== "ingest.blueski.top" || origin.port ||
        origin.username || origin.password || (origin.pathname !== "/" && origin.pathname !== "")) return false;
  } catch { return false; }
  const timestamp = String(Math.floor(Date.now() / 1000));
  const nonce = relayHex(crypto.getRandomValues(new Uint8Array(24)));
  const body = new Uint8Array();
  const digest = await relaySha256Hex(body);
  const canonical = ["GET", "/v1/relay/healthz", timestamp, nonce, digest].join("\n");
  const key = await crypto.subtle.importKey("raw", te.encode(hmacSecret), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  const signature = relayHex(new Uint8Array(await crypto.subtle.sign("HMAC", key, te.encode(canonical))));
  try {
    const response = await fetch(new URL("/v1/relay/healthz", origin).toString(), {
      method: "GET",
      redirect: "manual",
      signal: AbortSignal.timeout(2500),
      headers: {
        "CF-Access-Client-Id": accessId,
        "CF-Access-Client-Secret": accessSecret,
        "X-Testagram-Timestamp": timestamp,
        "X-Testagram-Nonce": nonce,
        "X-Testagram-Signature": signature
      }
    });
    const mediaType = (response.headers.get("content-type") || "").split(";", 1)[0].trim().toLowerCase();
    return response.status === 200 && mediaType === "application/json";
  } catch {
    return false;
  }
}
async function offerFederationRelayJob(env: FederationEnv, job: any, attempt: number, now: number, nonceSchemaAvailable: boolean, relayAvailable: boolean): Promise<FederationRelayOfferResult> {
  const relayUrl = env.FEDERATION_RELAY_URL || "";
  const hmacSecret = env.FEDERATION_RELAY_HMAC_KEY || "";
  const accessId = env.FEDERATION_RELAY_ACCESS_CLIENT_ID || "";
  const accessSecret = env.FEDERATION_RELAY_ACCESS_CLIENT_SECRET || "";
  if (!nonceSchemaAvailable || !relayAvailable || !relayUrl || hmacSecret.length < 32 || !accessId || !accessSecret ||
      (env.VIDEO_INGEST_HMAC_KEY && relayConstantTimeEqual(hmacSecret, env.VIDEO_INGEST_HMAC_KEY)) ||
      (env.VIDEO_INGEST_ACCESS_CLIENT_ID && relayConstantTimeEqual(accessId, env.VIDEO_INGEST_ACCESS_CLIENT_ID)) ||
      (env.VIDEO_INGEST_ACCESS_CLIENT_SECRET && relayConstantTimeEqual(accessSecret, env.VIDEO_INGEST_ACCESS_CLIENT_SECRET)) ||
      attempt < 1 || attempt > FEDERATION_RELAY_MAX_ATTEMPT + 1) return "direct";
  let origin: URL;
  try {
    origin = new URL(relayUrl);
    if (origin.protocol !== "https:" || origin.hostname !== "ingest.blueski.top" || origin.port ||
        origin.username || origin.password || (origin.pathname !== "/" && origin.pathname !== "")) return "direct";
  } catch { return "direct"; }
  const jobId = crypto.randomUUID();
  const leaseToken = relayHex(crypto.getRandomValues(new Uint8Array(32)));
  const leaseExpiresAt = now + FEDERATION_RELAY_LEASE_SECONDS;
  const offer = {
    version: 1,
    id: jobId,
    delivery_id: String(job.id),
    activity_id: String(job.activity_id),
    idempotency_key: "federation:" + String(job.id),
    lease_token: leaseToken,
    created_at: new Date(now * 1000).toISOString(),
    expires_at: new Date((now + FEDERATION_RELAY_MAX_TTL_SECONDS) * 1000).toISOString(),
    attempt: attempt - 1
  };
  let claimed: any;
  try {
    claimed = await env.DB.prepare("UPDATE federation_delivery_jobs SET relay_job_id=?,relay_lease_token=?,relay_lease_expires_at=?,updated_at=CURRENT_TIMESTAMP WHERE id=? AND status='sending' AND relay_lease_token IS NULL")
      .bind(jobId, leaseToken, leaseExpiresAt, job.id).run();
  } catch (error) {
    if (federationRelaySchemaMissing(error)) return "direct";
    throw error;
  }
  if (Number(claimed.meta?.changes || 0) !== 1) return "held";
  const body = te.encode(JSON.stringify(offer));
  const timestamp = String(now);
  const nonce = relayHex(crypto.getRandomValues(new Uint8Array(24)));
  const digest = await relaySha256Hex(body);
  const canonical = ["POST", "/v1/relay/jobs", timestamp, nonce, digest].join("\n");
  const key = await crypto.subtle.importKey("raw", te.encode(hmacSecret), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  const signature = relayHex(new Uint8Array(await crypto.subtle.sign("HMAC", key, te.encode(canonical))));
  try {
    const response = await fetch(new URL("/v1/relay/jobs", origin).toString(), {
      method: "POST",
      redirect: "manual",
      signal: AbortSignal.timeout(5000),
      headers: {
        "content-type": "application/json",
        "CF-Access-Client-Id": accessId,
        "CF-Access-Client-Secret": accessSecret,
        "X-Testagram-Timestamp": timestamp,
        "X-Testagram-Nonce": nonce,
        "X-Testagram-Signature": signature
      },
      body
    });
    if (response.status === 200 || response.status === 202) return "accepted";
    if ([400, 401, 404, 405, 413, 415, 429].includes(response.status)) {
      const cleared = await env.DB.prepare("UPDATE federation_delivery_jobs SET relay_job_id=NULL,relay_lease_token=NULL,relay_lease_expires_at=NULL WHERE id=? AND status='sending' AND relay_job_id=? AND relay_lease_token=?")
        .bind(job.id, jobId, leaseToken).run();
      return Number(cleared.meta?.changes || 0) === 1 ? "direct" : "held";
    }
    // A timeout or 5xx may have occurred after the VPS durably accepted the
    // offer. Keep the lease fenced; never race it with a direct POST.
    return "held";
  } catch {
    return "held";
  }
}

export async function dispatchFederationJobs(env: FederationEnv, decrypt: (value: string) => Promise<string>) {
  const now = Math.floor(Date.now()/1000);
  let relayNonceSchemaAvailable = Boolean(env.FEDERATION_RELAY_URL);
  if (relayNonceSchemaAvailable) {
    try {
      await env.DB.prepare("SELECT nonce_hash,expires_at FROM federation_relay_request_nonces LIMIT 0").all();
    } catch (error) {
      if (federationRelayNonceSchemaMissing(error)) relayNonceSchemaAvailable = false;
      else throw error;
    }
  }
  const relayAvailable = relayNonceSchemaAvailable ? await isFederationRelayAvailable(env) : false;
  let claimedCount = 0;
  let dueRows: any[] = [];
  try {
    const due = await env.DB.prepare(`SELECT j.id,j.local_user_id,j.activity_id,j.inbox_url,j.payload_json,j.attempts,
        a.private_key_encrypted,a.key_id,a.enabled,COALESCE(c.is_private,0) AS is_private
      FROM federation_delivery_jobs j JOIN federation_accounts a ON a.user_id=j.local_user_id LEFT JOIN member_profile_controls c ON c.user_id=a.user_id
      WHERE ((j.status IN ('pending','retry') AND j.next_attempt_at<=?)
         OR (j.status='sending' AND j.updated_at<datetime('now','-5 minutes'))
         OR (j.status='sending' AND j.relay_job_id IS NOT NULL AND j.relay_lease_expires_at<=?))
        AND (j.relay_lease_expires_at IS NULL OR j.relay_lease_expires_at<=?)
      ORDER BY j.created_at LIMIT 25`).bind(now,now,now).all<any>();
    dueRows = due.results || [];
  } catch (error) {
    if (!federationRelaySchemaMissing(error)) throw error;
    // Keep the original direct dispatcher operational until the additive relay migration is applied.
    const legacyDue = await env.DB.prepare(`SELECT j.id,j.local_user_id,j.activity_id,j.inbox_url,j.payload_json,j.attempts,
        a.private_key_encrypted,a.key_id,a.enabled,COALESCE(c.is_private,0) AS is_private
      FROM federation_delivery_jobs j JOIN federation_accounts a ON a.user_id=j.local_user_id LEFT JOIN member_profile_controls c ON c.user_id=a.user_id
      WHERE ((j.status IN ('pending','retry') AND j.next_attempt_at<=?)
         OR (j.status='sending' AND j.updated_at<datetime('now','-5 minutes')))
      ORDER BY j.created_at LIMIT 25`).bind(now).all<any>();
    dueRows = legacyDue.results || [];
  }
  for (const job of dueRows) {
    let claim: any;
    try {
      claim = await env.DB.prepare(`UPDATE federation_delivery_jobs SET status='sending',attempts=attempts+1,
          relay_job_id=NULL,relay_lease_token=NULL,relay_lease_expires_at=NULL,updated_at=CURRENT_TIMESTAMP
        WHERE id=? AND (((status IN ('pending','retry') AND next_attempt_at<=?) OR (status='sending' AND updated_at<datetime('now','-5 minutes'))
          OR (status='sending' AND relay_job_id IS NOT NULL AND relay_lease_expires_at<=?))
          AND (relay_lease_expires_at IS NULL OR relay_lease_expires_at<=?))`).bind(job.id,now,now,now).run();
    } catch (error) {
      if (!federationRelaySchemaMissing(error)) throw error;
      claim = await env.DB.prepare(`UPDATE federation_delivery_jobs SET status='sending',attempts=attempts+1,updated_at=CURRENT_TIMESTAMP
        WHERE id=? AND ((status IN ('pending','retry') AND next_attempt_at<=?) OR (status='sending' AND updated_at<datetime('now','-5 minutes')))`).bind(job.id,now).run();
    }
    if (Number(claim.meta?.changes||0)!==1) continue;
    claimedCount += 1;
    let queuedActivity: any;
    try { queuedActivity = JSON.parse(job.payload_json); } catch { queuedActivity = null; }
    if ((!job.enabled || job.is_private) && !["Delete","Undo"].includes(queuedActivity?.type)) {
      await env.DB.prepare("UPDATE federation_delivery_jobs SET status='dead',last_error='Federation account disabled or private',updated_at=CURRENT_TIMESTAMP WHERE id=?").bind(job.id).run();
      continue;
    }
    const attempt = Number(job.attempts||0)+1;
    const relayOffer = await offerFederationRelayJob(env, job, attempt, Math.floor(Date.now() / 1000), relayNonceSchemaAvailable, relayAvailable);
    if (relayOffer === "accepted" || relayOffer === "held") continue;
    try {
      const inbox = safeRemoteUrl(job.inbox_url,"delivery inbox");
      const domainSlot = await reserveFederationDomainSlot(env, federationDeliveryDomain(inbox), now);
      if (!domainSlot.allowed) {
        await env.DB.prepare(`UPDATE federation_delivery_jobs SET status='retry',attempts=MAX(attempts-1,0),next_attempt_at=?,last_error='Remote-domain delivery budget reached',updated_at=CURRENT_TIMESTAMP WHERE id=? AND status='sending'`)
          .bind(domainSlot.retryAt, job.id).run();
        continue;
      }
      const body = te.encode(job.payload_json);
      const privateKeyPem=await decrypt(job.private_key_encrypted);
      const signature = await signHttpRequest({url:inbox,method:"POST",bodyBytes:body,keyId:job.key_id,privateKeyPem});
      if(!signature.digest)throw new Error("ActivityPub POST signature is missing its body digest");
      await resolveRemoteHostPublicly(new URL(inbox).hostname);
      let response = await fetch(inbox,{method:"POST",redirect: "manual",signal:AbortSignal.timeout(15000),
        headers:{"content-type":ACTIVITYPUB_POST_CONTENT_TYPE,"date":signature.date,"digest":signature.digest,"signature":signature.signature},
        body:job.payload_json});
      if(response.status===400||response.status===401){
        // Keep draft-cavage compatibility first, then retry RFC9421 for modern
        // Mastodon servers that reject the older signature format.
        const modern=await signHttpMessageRequest({url:inbox,method:"POST",bodyBytes:body,keyId:job.key_id,privateKeyPem});
        if(!modern.contentDigest)throw new Error("RFC9421 POST signature is missing Content-Digest");
        response=await fetch(inbox,{method:"POST",redirect: "manual",signal:AbortSignal.timeout(15000),
          headers:{"content-type":ACTIVITYPUB_POST_CONTENT_TYPE,"content-digest":modern.contentDigest,"signature-input":modern.signatureInput,"signature":modern.signature},
          body:job.payload_json});
      }
      if (response.status>=200 && response.status<300) {
        await env.DB.prepare("UPDATE federation_delivery_jobs SET status='delivered',last_status=?,last_error=NULL,updated_at=CURRENT_TIMESTAMP WHERE id=?").bind(response.status,job.id).run();
      } else if (response.status===404 || response.status===410) {
        await env.DB.batch([
          env.DB.prepare("UPDATE federation_delivery_jobs SET status='dead',last_status=?,last_error='Remote inbox is unavailable',updated_at=CURRENT_TIMESTAMP WHERE id=?").bind(response.status,job.id),
          env.DB.prepare("UPDATE federation_follows SET status='undone',updated_at=CURRENT_TIMESTAMP WHERE local_user_id=? AND inbox_url=?").bind(job.local_user_id,inbox)
        ]);
      } else {
        const terminal = attempt>=8, delay = federationRetryDelaySeconds(attempt);
        await env.DB.prepare("UPDATE federation_delivery_jobs SET status=?,next_attempt_at=?,last_status=?,last_error=?,updated_at=CURRENT_TIMESTAMP WHERE id=?")
          .bind(terminal?"dead":"retry",now+delay,response.status,"Remote inbox returned HTTP "+response.status,job.id).run();
      }
    } catch (error) {
      const terminal = attempt>=8, delay = federationRetryDelaySeconds(attempt);
      await env.DB.prepare("UPDATE federation_delivery_jobs SET status=?,next_attempt_at=?,last_status=0,last_error=?,updated_at=CURRENT_TIMESTAMP WHERE id=?")
        .bind(terminal?"dead":"retry",now+delay,error instanceof Error?error.message.slice(0,300):"Delivery failed",job.id).run();
    }
  }
  await env.DB.prepare("DELETE FROM federation_delivery_jobs WHERE status IN ('delivered','dead') AND updated_at<datetime('now','-30 days')").run();
  await env.DB.prepare("DELETE FROM federation_domain_limits WHERE updated_at<datetime('now','-7 days')").run();
  await env.DB.prepare("DELETE FROM federation_domain_delivery_attempts WHERE attempted_at<?").bind(now-86400).run();
  // A full batch may leave more due rows. Emit another payload-free wake hint;
  // the queue consumer and scheduled sweep both claim rows atomically in D1.
  if (claimedCount >= 25) await wakeFederationDeliveryQueue(env);
  return claimedCount;
}

/** Consume payload-free queue wake hints while keeping D1 as the delivery authority. */
export async function consumeFederationDeliveryQueueBatch(
  env: FederationEnv,
  messages: ReadonlyArray<FederationDeliveryQueueMessage>,
  decrypt: (value: string) => Promise<string>
) {
  const accepted = messages.filter(message => {
    const body = message.body as { kind?: unknown; version?: unknown } | null;
    if (!body || typeof body !== "object" || Array.isArray(body)) return false;
    const keys = Object.keys(body);
    return keys.length === 2 && keys.includes("kind") && keys.includes("version") &&
      body.kind === "federation.delivery.wake" && body.version === 1;
  });
  for (const message of messages) if (!accepted.includes(message)) message.ack();
  if (!accepted.length) return { accepted: 0, acknowledgedInvalid: messages.length, retried: 0 };

  try {
    await dispatchFederationJobs(env, decrypt);
    for (const message of accepted) message.ack();
    return { accepted: accepted.length, acknowledgedInvalid: messages.length - accepted.length, retried: 0 };
  } catch (error) {
    for (const message of accepted) message.retry({ delaySeconds: 30 });
    console.error("Federation queue consumer failed; wake messages returned for retry", error instanceof Error ? error.name : "unknown");
    return { accepted: accepted.length, acknowledgedInvalid: messages.length - accepted.length, retried: accepted.length };
  }
}
