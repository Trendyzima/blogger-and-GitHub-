export interface GitHubWebhookEnv {
 DB: D1Database;
 GITHUB_WEBHOOK_SECRET?: string;
 GITHUB_WEBHOOK_ENABLED?: string;
 ACTIONS_RANK_DISPATCH_TOKEN?: string;
 GITHUB_WEBHOOK_CONTROLLED_TEST?: string;
}

const PROJECT_REPOSITORIES = new Set([
 "Trendyzima/blogger-and-GitHub-",
 "Trendyzima/testagram-flutter-client-",
 "Trendyzima/testagram-api",
 "Trendyzima/actions-rank",
 "Trendyzima/federation",
 "Trendyzima/cdn-",
 "Trendyzima/the-algorithm",
 "Trendyzima/communitynotes",
 "Trendyzima/Testagram-backend-",
 "Trendyzima/Testagram-data-centre-",
]);

// GitHub App event names, deliberately broader than the initial 13-event proposal.
// Unknown events are rejected explicitly; adding an event requires adding it here
// and documenting its consumer before subscribing to it in GitHub.
export const GITHUB_WEBHOOK_EVENTS = [
 "branch_protection_rule","check_run","check_suite","code_scanning_alert","commit_comment","create","delete",
 "dependabot_alert","deployment","deployment_protection_rule","deployment_status","discussion",
 "discussion_comment","fork","gollum","installation","installation_repositories",
 "issue_comment","issues","label","marketplace_purchase","member","membership",
 "merge_group","meta","milestone","org_block","organization","package","page_build","ping","project","project_card",
 "project_column","projects_v2","projects_v2_item","public","pull_request",
 "pull_request_review","pull_request_review_comment","pull_request_review_thread",
 "push","registry_package","release","repository","repository_dispatch","repository_ruleset",
 "repository_vulnerability_alert","secret_scanning_alert","security_advisory","sponsorship",
 "star","status","team","team_add","watch","workflow_job","workflow_run",
] as const;

const EVENT_SET = new Set<string>(GITHUB_WEBHOOK_EVENTS);
const MAX_BODY_BYTES = 1_000_000;

export async function readBoundedRequestBody(request: Request, maxBytes = MAX_BODY_BYTES): Promise<Uint8Array | null> {
 if (!Number.isSafeInteger(maxBytes) || maxBytes < 1) throw new RangeError("Invalid request body limit");
 const reader = request.body?.getReader();
 if (!reader) return new Uint8Array();
 const chunks: Uint8Array[] = [];
 let total = 0;
 try {
  while (true) {
   const { done, value } = await reader.read();
   if (done) break;
   if (!value) continue;
   total += value.byteLength;
   if (total > maxBytes) {
    await reader.cancel("request body limit exceeded").catch(() => undefined);
    return null;
   }
   chunks.push(value);
  }
 } finally {
  reader.releaseLock();
 }
 const body = new Uint8Array(total);
 let offset = 0;
 for (const chunk of chunks) {
  body.set(chunk, offset);
  offset += chunk.byteLength;
 }
 return body;
}

function json(body: unknown, status = 200): Response {
 return new Response(JSON.stringify(body), { status, headers: {
  "content-type":"application/json; charset=utf-8",
  "cache-control":"no-store",
  "x-content-type-options":"nosniff",
 }});
}

function safeEqual(a: Uint8Array, b: Uint8Array): boolean {
 if (a.length !== b.length) return false;
 let diff = 0;
 for (let i = 0; i < a.length; i++) diff |= a[i] ^ b[i];
 return diff === 0;
}

function hexBytes(value: string): Uint8Array | null {
 if (!/^[a-f0-9]{64}$/i.test(value)) return null;
 const out = new Uint8Array(32);
 for (let i = 0; i < 32; i++) out[i] = Number.parseInt(value.slice(i * 2, i * 2 + 2), 16);
 return out;
}

export async function verifyGitHubWebhookSignature(
 rawBody: ArrayBuffer,
 signatureHeader: string | null,
 secret: string,
): Promise<boolean> {
 if (!signatureHeader?.startsWith("sha256=")) return false;
 const supplied = hexBytes(signatureHeader.slice(7));
 if (!supplied || !secret) return false;
 const key = await crypto.subtle.importKey(
  "raw", new TextEncoder().encode(secret), { name:"HMAC", hash:"SHA-256" }, false, ["sign"],
 );
 const expected = new Uint8Array(await crypto.subtle.sign("HMAC", key, rawBody));
 return safeEqual(expected, supplied);
}

function repoName(payload: any): string | null {
 const full = payload?.repository?.full_name;
 return typeof full === "string" && full.length <= 200 ? full : null;
}

function allowedProjectAccount(payload: any): boolean {
 // GitHub owner-level events do not all include an installation object.
 // Validate the canonical owner identity from the event's documented envelope.
 const candidates = [
  payload?.installation?.account?.login,
  payload?.organization?.login,
  payload?.marketplace_purchase?.account?.login,
  payload?.account?.login,
 ];
 return candidates.some(login => typeof login === "string" && login.toLowerCase() === "trendyzima");
}

export async function handleGitHubWebhook(request: Request, env: GitHubWebhookEnv): Promise<Response> {
 if (new URL(request.url).pathname !== "/api/webhooks/github") return json({error:"Not found"},404);
 if (request.method !== "POST") return json({error:"Method not allowed"},405);
 if (env.GITHUB_WEBHOOK_ENABLED !== "true") return json({error:"Webhook receiver is not enabled"},503);
 if (!env.GITHUB_WEBHOOK_SECRET || env.GITHUB_WEBHOOK_SECRET.length < 32) {
  return json({error:"Webhook receiver secret is not configured"},503);
 }
 if (!env.ACTIONS_RANK_DISPATCH_TOKEN) {
  return json({error:"Cross-repository dispatch token is missing",code:"dispatch_token_missing"},503);
 }
 if (env.ACTIONS_RANK_DISPATCH_TOKEN.length > 512) {
  return json({error:"Cross-repository dispatch token exceeds the supported length",code:"dispatch_token_length_invalid"},503);
 }
 const contentType = (request.headers.get("content-type") || "").split(";",1)[0].trim().toLowerCase();
 if (contentType !== "application/json") return json({error:"Expected application/json"},415);
 const declaredLength = request.headers.get("content-length");
 if (declaredLength !== null) {
  if (!/^[0-9]+$/.test(declaredLength)) return json({error:"Invalid content length"},400);
  if (Number(declaredLength) > MAX_BODY_BYTES) return json({error:"Payload too large"},413);
 }
 const raw = await readBoundedRequestBody(request);
 if (raw === null) return json({error:"Payload too large"},413);
 if (raw.byteLength === 0) return json({error:"Invalid payload size"},400);
 const rawBuffer = raw.slice().buffer as ArrayBuffer;
 if (!await verifyGitHubWebhookSignature(rawBuffer, request.headers.get("x-hub-signature-256"), env.GITHUB_WEBHOOK_SECRET)) {
  return json({error:"Invalid webhook signature"},401);
 }
 const deliveryId = request.headers.get("x-github-delivery") || "";
 const eventName = request.headers.get("x-github-event") || "";
 if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(deliveryId)) return json({error:"Invalid delivery identifier"},400);
 if (!EVENT_SET.has(eventName)) return json({error:"Unsupported GitHub event",event:eventName},422);
 let payload: any;
 try { payload = JSON.parse(new TextDecoder().decode(raw)); }
 catch { return json({error:"Invalid JSON payload"},400); }

 // GitHub's ping is a handshake, not a project event.
 if (eventName === "ping") return json({ok:true,event:"ping",gateway:"blueski-project-webhook-v1"});

 const repository = repoName(payload);
 if (repository) {
  if (!PROJECT_REPOSITORIES.has(repository)) return json({error:"Repository is outside the Blueski project allowlist"},403);
 } else if (!["installation","installation_repositories","marketplace_purchase","organization","team","team_add"].includes(eventName) || !allowedProjectAccount(payload)) {
  return json({error:"Repository identity is required"},400);
 }

 const action = typeof payload?.action === "string" ? payload.action.slice(0,80) : null;
 const sender = typeof payload?.sender?.login === "string" ? payload.sender.login.slice(0,100) : null;
 const installationId = Number.isSafeInteger(payload?.installation?.id) ? payload.installation.id : null;
 const digest = Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256", rawBuffer)))
  .map(x=>x.toString(16).padStart(2,"0")).join("");
 const receivedAt = new Date().toISOString();
 const eventId = crypto.randomUUID();
 const normalized = JSON.stringify({
  deliveryId,eventId,eventName,action,repository,sender,installationId,digest,receivedAt,
 });
 try {
  // Persist the inbox first, then independently ensure its outbox row exists.
  // This deliberately avoids depending on multi-statement D1 batch behavior:
  // if the second write is interrupted, a retry reuses the immutable inbox row
  // and safely completes the missing outbox insertion.
  const deliveryWrite = await env.DB.prepare(`INSERT OR IGNORE INTO github_webhook_deliveries
   (delivery_id,event_name,repository,action,sender,installation_id,payload_sha256,received_at)
   VALUES(?,?,?,?,?,?,?,?)`).bind(deliveryId,eventName,repository,action,sender,installationId,digest,receivedAt).run();
  const saved = await env.DB.prepare("SELECT delivery_id,payload_sha256 FROM github_webhook_deliveries WHERE delivery_id=?")
   .bind(deliveryId).first<{delivery_id:string;payload_sha256:string}>();
  if (!saved) return json({error:"Webhook persistence failed"},503);
  if (saved.payload_sha256 !== digest) return json({error:"Delivery identifier was reused with a different payload"},409);
  await env.DB.prepare(`INSERT OR IGNORE INTO github_webhook_outbox
   (delivery_id,event_name,repository,event_metadata,status,available_at)
   SELECT delivery_id,event_name,repository,?,'pending',CURRENT_TIMESTAMP
   FROM github_webhook_deliveries WHERE delivery_id=?`).bind(normalized,deliveryId).run();
  const duplicate = Number(deliveryWrite.meta?.changes || 0) === 0;
  const outbox = await env.DB.prepare("SELECT status,event_metadata FROM github_webhook_outbox WHERE delivery_id=?")
   .bind(deliveryId).first<{status:string;event_metadata:string}>();
  if (!outbox) return json({error:"Webhook outbox persistence failed"},503);
  const persistedMetadata = JSON.parse(outbox.event_metadata) as {eventId?:string};
  return json({ok:true,accepted:true,duplicate,event:eventName,deliveryId,eventId:persistedMetadata.eventId,status:outbox.status},202);
 } catch (error) {
  const message = error instanceof Error ? error.message.toLowerCase().replace(/\s+/g," ").trim() : "";
  // D1 daily row-write exhaustion is distinct from a schema or binding
  // defect. Keep a stable code for preview fallback and operator diagnostics.
  const diagnosticCode =
   /no such table/.test(message) ? "schema_table_missing" :
   /no such column/.test(message) ? "schema_column_missing" :
   /foreign key/.test(message) ? "foreign_key_violation" :
   /unique constraint|primary key/.test(message) ? "uniqueness_violation" :
   /database is locked|busy/.test(message) ? "database_busy" :
   /exceeded d1.*daily|daily.*write limit|row write limit|d1.*quota/.test(message) ? "d1_daily_write_limit_exceeded" :
   /too many sql variables/.test(message) ? "sql_variable_limit" :
   /constraint/.test(message) ? "constraint_violation" : "persistence_error";
  const errorName = error instanceof Error ? error.name : "unknown";
  const errorMessage = error instanceof Error ? error.message.slice(0,240).replace(/[\r\n\t]/g," ") : "non_error_throwable";
  console.error("GitHub webhook persistence failed", JSON.stringify({
   errorName,
   diagnosticCode,
   errorMessage,
  }));
  // The preview-only controlled test receives a bounded diagnostic to pinpoint
  // D1/Worker binding failures. Production responses never expose internals.
  return json({
   error:"Webhook persistence unavailable",
   code:diagnosticCode,
   ...(env.GITHUB_WEBHOOK_CONTROLLED_TEST === "true" ? { diagnostic: { errorName, errorMessage } } : {}),
  },503);
 }
}
