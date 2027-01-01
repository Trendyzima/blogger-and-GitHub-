export type ServiceEventEnvelope = {
  version: 1;
  id: string;
  producer: "main";
  type: string;
  created_at: string;
  correlation_id: string;
  data: Record<string, string | number>;
};

export type ServiceEventEnv = {
  SERVICE_WEBHOOK_CONSUMERS?: string;
};

type ConsumerConfig = {
  endpoint: string;
  active_key_id: string;
  keys: Record<string, string>;
};

type ServiceEventRow = {
  event_id: string;
  event_type: string;
  canonical_payload: string;
  payload_sha256: string;
  consumer_id: string;
  lease_generation: number;
  attempt: number;
};

const MAX_ATTEMPTS = 12;
const LEASE_SECONDS = 45;
const MAX_ACK_BYTES = 8192;
const ID = /^evt_[a-f0-9]{32}$/;
const CORRELATION = /^[A-Za-z0-9._:-]{1,128}$/;
const EVENT_TYPES = new Set([
  "identity.profile.updated","identity.relationship.changed","blogger.post.published","blogger.post.deleted",
  "media.video.indexed","media.origin.verified","federation.activity.accepted","federation.delivery.updated",
  "cdn.compatibility.verified","feed.ranking.completed","community.note.published","notification.delivery.updated",
  "commerce.order.updated","search.index.updated","automation.job.completed","lifecycle.retention.completed",
  "client.sync.completed","blogger.blogs.reconcile.queued","blogger.blogs.reconcile.applied",
  "blogger.blogs.reconcile.rejected","continuity.d1.quota.observed","continuity.vps.job.accepted",
  "continuity.vps.job.acknowledged","continuity.vps.job.expired","continuity.replay.completed",
  "continuity.failback.verified"
]);

function validEventData(data: Record<string, string | number>): boolean {
  const entries = Object.entries(data);
  if (entries.length < 1 || entries.length > 14) return false;
  return entries.every(([key, value]) => {
    switch (key) {
      case "resource_ref":
      case "owner_ref":
      case "trace_id":
        return typeof value === "string" && value.length >= 1 && value.length <= 128 && /^[a-zA-Z0-9._:-]+$/.test(value);
      case "resource_url":
        return typeof value === "string" && value.length <= 2048 && /^https:\/\//.test(value);
      case "status":
        return typeof value === "string" && ["pending","accepted","queued","processing","published","verified","delivered","completed","deleted","rejected","failed","dead_letter"].includes(value);
      case "reason_code":
        return typeof value === "string" && /^[a-z0-9._-]{1,128}$/.test(value);
      case "count":
        return typeof value === "number" && Number.isInteger(value) && value >= 0 && value <= 1000000;
      case "duration_ms":
        return typeof value === "number" && Number.isInteger(value) && value >= 0 && value <= 600000;
      case "source_revision":
        return typeof value === "string" && /^[a-f0-9]{40}$/.test(value);
      case "visibility":
        return typeof value === "string" && ["public","unlisted","private","unknown"].includes(value);
      case "attempt":
        return typeof value === "number" && Number.isInteger(value) && value >= 0 && value <= 32;
      case "expires_at":
        return typeof value === "string" && Number.isFinite(Date.parse(value));
      case "instance_domain_hash":
        return typeof value === "string" && /^[a-f0-9]{64}$/.test(value);
      case "media_kind":
        return typeof value === "string" && ["image","video","audio","document"].includes(value);
      default:
        return false;
    }
  });
}
const SHA256 = /^[a-f0-9]{64}$/;
const SAFE_CONSUMER = /^[a-z][a-z0-9-]{1,47}$/;

function stable(value: unknown): string {
  if (Array.isArray(value)) return "[" + value.map(stable).join(",") + "]";
  if (value && typeof value === "object") {
    const entries = Object.entries(value as Record<string, unknown>).sort(([a], [b]) => a.localeCompare(b));
    return "{" + entries.map(([key, item]) => JSON.stringify(key) + ":" + stable(item)).join(",") + "}";
  }
  return JSON.stringify(value);
}

function hex(bytes: ArrayBuffer): string {
  return Array.from(new Uint8Array(bytes), byte => byte.toString(16).padStart(2, "0")).join("");
}

async function sha256(value: string): Promise<string> {
  return hex(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(value)));
}

function parseConsumers(env: ServiceEventEnv): Record<string, ConsumerConfig> {
  let value: unknown;
  try { value = JSON.parse(env.SERVICE_WEBHOOK_CONSUMERS || "{}"); }
  catch { throw new Error("service_webhook_consumer_config_invalid"); }
  if (!value || typeof value !== "object" || Array.isArray(value)) throw new Error("service_webhook_consumer_config_invalid");
  const result = value as Record<string, ConsumerConfig>;
  for (const [id, consumer] of Object.entries(result)) {
    if (!SAFE_CONSUMER.test(id) || !consumer || typeof consumer.endpoint !== "string" ||
        typeof consumer.active_key_id !== "string" || !consumer.keys || typeof consumer.keys !== "object") {
      throw new Error("service_webhook_consumer_config_invalid");
    }
    const endpoint = new URL(consumer.endpoint);
    if (endpoint.protocol !== "https:" || endpoint.username || endpoint.password || endpoint.hash) {
      throw new Error("service_webhook_endpoint_invalid");
    }
    if (!consumer.keys[consumer.active_key_id]) throw new Error("service_webhook_active_key_missing");
    for (const secret of Object.values(consumer.keys)) {
      if (typeof secret !== "string" || new TextEncoder().encode(secret).length < 32) {
        throw new Error("service_webhook_key_invalid");
      }
    }
  }
  return result;
}

export function hasConfiguredServiceEventConsumer(env: ServiceEventEnv, consumerId: string): boolean {
  try { return Object.prototype.hasOwnProperty.call(parseConsumers(env), consumerId); }
  catch (error) {
    console.error("Service event consumer configuration invalid; lifecycle delivery disabled", error instanceof Error ? error.message : "unknown");
    return false;
  }
}

async function hmac(secret: string, message: string): Promise<string> {
  const key = await crypto.subtle.importKey("raw", new TextEncoder().encode(secret), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  return hex(await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(message)));
}

function constantTimeEqual(a: string, b: string): boolean {
  if (!/^[a-f0-9]{64}$/i.test(a) || !/^[a-f0-9]{64}$/i.test(b)) return false;
  let diff = 0;
  for (let i = 0; i < 64; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}

/** Call with the product mutation statements so mutation + event + recipient rows commit in one D1 batch. */
export type ServiceEventAdmissionGuard = { sql: string; bindings: unknown[] };

export async function admitServiceEvent(
  db: D1Database,
  mutationStatements: D1PreparedStatement[],
  event: ServiceEventEnvelope,
  consumers: string[],
  now = Math.floor(Date.now() / 1000),
  admissionGuard?: ServiceEventAdmissionGuard
): Promise<{ event_id: string; payload_sha256: string; admitted: boolean }> {
  const eventKeys = Object.keys(event).sort().join(",");
  const createdAt = Date.parse(event.created_at);
  if (eventKeys !== "correlation_id,created_at,data,id,producer,type,version" ||
      event.version !== 1 || !ID.test(event.id) || event.producer !== "main" ||
      !EVENT_TYPES.has(event.type) || !CORRELATION.test(event.correlation_id) || !Number.isFinite(createdAt) ||
      Math.abs(now - Math.floor(createdAt / 1000)) > 300 || !validEventData(event.data) ||
      new TextEncoder().encode(stable(event)).length > 16 * 1024) {
    throw new Error("service_event_invalid");
  }
  const uniqueConsumers = [...new Set(consumers)].sort();
  if (!uniqueConsumers.length || uniqueConsumers.length > 10 || uniqueConsumers.some(id => !SAFE_CONSUMER.test(id))) {
    throw new Error("service_event_consumers_invalid");
  }
  const canonical = stable(event);
  const digest = await sha256(canonical);
  const eventInsert = admissionGuard
    ? db.prepare("INSERT INTO platform_service_events(event_id,event_type,producer,schema_version,canonical_payload,payload_sha256,created_at,expires_at) SELECT ?,?,?,?,?,?,?,? WHERE " + admissionGuard.sql + " ON CONFLICT(event_id) DO NOTHING")
        .bind(event.id, event.type, event.producer, event.version, canonical, digest, now, now + 7 * 86400, ...admissionGuard.bindings)
    : db.prepare("INSERT INTO platform_service_events(event_id,event_type,producer,schema_version,canonical_payload,payload_sha256,created_at,expires_at) VALUES(?,?,?,?,?,?,?,?) ON CONFLICT(event_id) DO NOTHING")
        .bind(event.id, event.type, event.producer, event.version, canonical, digest, now, now + 7 * 86400);
  const statements = [
    ...mutationStatements,
    eventInsert,
    ...uniqueConsumers.map(consumer => db.prepare("INSERT INTO platform_service_event_deliveries(event_id,consumer_id,state,next_attempt_at) SELECT ?,?,'pending',? WHERE EXISTS(SELECT 1 FROM platform_service_events WHERE event_id=?) ON CONFLICT(event_id,consumer_id) DO NOTHING").bind(event.id, consumer, now, event.id))
  ];
  await db.batch(statements);
  const stored = await db.prepare("SELECT payload_sha256 FROM platform_service_events WHERE event_id=?").bind(event.id).first<{ payload_sha256: string }>();
  if (!stored) {
    if (admissionGuard) return { event_id: event.id, payload_sha256: digest, admitted: false };
    throw new Error("service_event_id_digest_conflict");
  }
  if (stored.payload_sha256 !== digest) throw new Error("service_event_id_digest_conflict");
  return { event_id: event.id, payload_sha256: digest, admitted: true };
}

export async function deliverOneServiceEvent(db: D1Database, env: ServiceEventEnv, consumerId: string, now = Math.floor(Date.now() / 1000)): Promise<"delivered" | "idle" | "retry" | "dead_letter"> {
  const config = parseConsumers(env)[consumerId];
  if (!config) throw new Error("service_webhook_consumer_not_configured");
  const row = await db.prepare(`
    UPDATE platform_service_event_deliveries
    SET state='leased', lease_generation=lease_generation+1, lease_until=?, attempt=attempt+1, updated_at=?
    WHERE rowid=(SELECT d.rowid FROM platform_service_event_deliveries d
      WHERE d.consumer_id=? AND d.attempt<${MAX_ATTEMPTS}
      AND ((d.state IN ('pending','retry') AND d.next_attempt_at<=?) OR (d.state='leased' AND d.lease_until<=?))
      ORDER BY d.next_attempt_at,d.created_at LIMIT 1)
    RETURNING event_id,consumer_id,lease_generation,attempt
  `).bind(now + LEASE_SECONDS, now, consumerId, now, now).first<{event_id:string;consumer_id:string;lease_generation:number;attempt:number}>();
  if (!row) return "idle";
  const event = await db.prepare("SELECT event_type,canonical_payload,payload_sha256 FROM platform_service_events WHERE event_id=?").bind(row.event_id).first<{event_type:string;canonical_payload:string;payload_sha256:string}>();
  if (!event || !SHA256.test(event.payload_sha256) || await sha256(event.canonical_payload) !== event.payload_sha256) {
    await db.prepare("UPDATE platform_service_event_deliveries SET state='dead_letter',last_error_code='stored_digest_invalid',lease_until=NULL,updated_at=? WHERE event_id=? AND consumer_id=? AND lease_generation=?")
      .bind(now,row.event_id,consumerId,row.lease_generation).run();
    return "dead_letter";
  }
  const keyId = config.active_key_id;
  const secret = config.keys[keyId];
  const timestamp = String(now);
  const path = new URL(config.endpoint).pathname + new URL(config.endpoint).search;
  const signature = await hmac(secret, ["POST",path,timestamp,row.event_id,event.payload_sha256,String(row.lease_generation)].join("\n"));
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 5000);
  let retryAfterSeconds = 0;
  try {
    const response = await fetch(config.endpoint, {
      method:"POST", redirect:"manual", signal:controller.signal,
      headers:{"Content-Type":"application/json","Cache-Control":"no-store","X-Testagram-Event-Id":row.event_id,
        "X-Testagram-Event-Digest":event.payload_sha256,"X-Testagram-Timestamp":timestamp,
        "X-Testagram-Key-Id":keyId,"X-Testagram-Lease-Generation":String(row.lease_generation),"X-Testagram-Signature":signature},
      body:event.canonical_payload
    });
    if (response.status === 429 || response.status >= 500) {
      const retryAfter = response.headers.get("Retry-After") || "";
      const seconds = Number(retryAfter);
      retryAfterSeconds = Number.isFinite(seconds) && seconds > 0
        ? Math.min(86400, Math.ceil(seconds))
        : retryAfter
          ? (() => { const dateMs = Date.parse(retryAfter); return Number.isFinite(dateMs) ? Math.max(0, Math.min(86400, Math.ceil((dateMs - now * 1000) / 1000))) : 0; })()
          : 0;
      throw new Error("consumer_retryable_http");
    }
    if (!response.ok) throw new Error("ack_invalid");
    const reader = response.body?.getReader();
    let text = "";
    if (reader) {
      const chunks: Uint8Array[] = [];
      let size = 0;
      while (true) {
        const part = await reader.read();
        if (part.done) break;
        size += part.value.byteLength;
        if (size > MAX_ACK_BYTES) { await reader.cancel().catch(() => {}); throw new Error("ack_invalid"); }
        chunks.push(part.value);
      }
      const bytes = new Uint8Array(size);
      let offset = 0;
      for (const chunk of chunks) { bytes.set(chunk, offset); offset += chunk.byteLength; }
      try { text = new TextDecoder("utf-8", { fatal: true, ignoreBOM: true }).decode(bytes); }
      catch { throw new Error("ack_invalid"); }
    }
    let ack: {event_id?:string;payload_sha256?:string;lease_generation?:number;timestamp?:number};
    try { ack = JSON.parse(text) as typeof ack; }
    catch { throw new Error("ack_invalid"); }
    const ackKeyId = response.headers.get("X-Testagram-Ack-Key-Id") || "";
    const ackSignature = response.headers.get("X-Testagram-Ack-Signature") || "";
    const ackSecret = config.keys[ackKeyId];
    const ackTimestamp = Number(ack.timestamp);
    const ackCanonical = ["ack",String(ack.event_id||""),String(ack.payload_sha256||""),String(ack.lease_generation||""),String(ack.timestamp||"")].join("\n");
    const validAck = response.ok && ack.event_id===row.event_id && ack.payload_sha256===event.payload_sha256 &&
      ack.lease_generation===row.lease_generation && Number.isSafeInteger(ackTimestamp) && Math.abs(now-ackTimestamp)<=300 &&
      !!ackSecret && constantTimeEqual(ackSignature,await hmac(ackSecret,ackCanonical));
    if (!validAck) throw new Error("ack_invalid");
    const updated = await db.prepare("UPDATE platform_service_event_deliveries SET state='acknowledged',ack_digest=?,ack_key_id=?,lease_until=NULL,last_error_code=NULL,terminal_at=?,updated_at=? WHERE event_id=? AND consumer_id=? AND state='leased' AND lease_generation=? AND lease_until>=?")
      .bind(event.payload_sha256,ackKeyId,now,now,row.event_id,consumerId,row.lease_generation,now).run();
    if (!updated.meta.changes) return "retry";
    return "delivered";
  } catch (error) {
    const permanent = error instanceof Error && error.message === "ack_invalid";
    const nextState = permanent || row.attempt >= MAX_ATTEMPTS ? "dead_letter" : "retry";
    const baseDelay = Math.min(3600, 5 * (2 ** Math.min(Math.max(0, row.attempt - 1), 9)));
    const jitter = (parseInt(row.event_id.replace(/-/g, "").slice(0, 6), 16) + row.attempt * 17 || 0) % Math.max(1, Math.ceil(baseDelay * 0.2));
    const delay = Math.max(retryAfterSeconds, baseDelay + jitter);
    await db.prepare("UPDATE platform_service_event_deliveries SET state=?,next_attempt_at=?,lease_until=NULL,last_error_code=?,terminal_at=CASE WHEN ?='dead_letter' THEN ? ELSE NULL END,updated_at=? WHERE event_id=? AND consumer_id=? AND state='leased' AND lease_generation=?")
      .bind(nextState,now+delay,permanent?"ack_invalid":"delivery_retryable",nextState,now,now,row.event_id,consumerId,row.lease_generation).run();
    return nextState;
  } finally { clearTimeout(timer); }
}

export async function serviceEventOutboxMetrics(db: D1Database): Promise<{pending:number;retrying:number;leased:number;dead_letter:number;acknowledged:number;queued:number;acknowledgment_failures:number;oldest_pending_age_seconds:number}> {
  const rows = await db.prepare("SELECT state,COUNT(*) AS count,MIN(created_at) AS oldest,SUM(CASE WHEN last_error_code='ack_invalid' THEN 1 ELSE 0 END) AS ack_failures FROM platform_service_event_deliveries GROUP BY state").all<{state:string;count:number;oldest:number|null;ack_failures:number}>();
  const result = {pending:0,retrying:0,leased:0,dead_letter:0,acknowledged:0,queued:0,acknowledgment_failures:0,oldest_pending_age_seconds:0};
  const now = Math.floor(Date.now()/1000);
  for (const row of rows.results || []) {
    const count = Number(row.count||0);
    result.acknowledgment_failures += Number(row.ack_failures||0);
    if (row.state === "retry") result.retrying = count;
    else if (row.state in result) (result as any)[row.state] = count;
    if (["pending","retry","leased"].includes(row.state)) { result.queued += count; if (row.oldest) result.oldest_pending_age_seconds=Math.max(result.oldest_pending_age_seconds,now-Number(row.oldest)); }
  }
  return result;
}


/** Bounded scheduled dispatcher. D1 remains the durable source. */
export async function dispatchServiceEventOutbox(db: D1Database, env: ServiceEventEnv): Promise<void> {
  const consumers = Object.keys(parseConsumers(env)).sort();
  for (const consumer of consumers) {
    for (let batch = 0; batch < 5; batch++) {
      const result = await deliverOneServiceEvent(db, env, consumer);
      if (result === "idle") break;
    }
  }
  await purgeAcknowledgedServiceEvents(db);
  const metrics = await serviceEventOutboxMetrics(db);
  console.info("Service event outbox metrics", JSON.stringify(metrics));
}


export async function purgeAcknowledgedServiceEvents(db: D1Database, now = Math.floor(Date.now()/1000)): Promise<number> {
  await db.prepare("DELETE FROM platform_service_event_deliveries WHERE state='dead_letter' AND terminal_at IS NOT NULL AND terminal_at<=?").bind(now - 30 * 86400).run();
  const result = await db.prepare("DELETE FROM platform_service_events WHERE expires_at<=? AND NOT EXISTS(SELECT 1 FROM platform_service_event_deliveries d WHERE d.event_id=platform_service_events.event_id AND d.state<>'acknowledged')").bind(now).run();
  return Number(result.meta.changes || 0);
}
