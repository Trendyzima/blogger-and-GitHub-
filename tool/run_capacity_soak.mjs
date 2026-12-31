import fs from "node:fs";

const productionHosts = new Set([
  "blueski.top",
  "www.blueski.top",
  "api.blueski.top",
  "testagram.site",
  "www.testagram.site",
]);

function required(name) {
  const value = process.env[name];
  if (!value) throw new Error("Missing required environment variable: " + name);
  return value;
}

function positiveInteger(name, fallback) {
  const raw = process.env[name] ?? String(fallback);
  const value = Number(raw);
  if (!Number.isSafeInteger(value) || value < 1) {
    throw new Error(name + " must be a positive safe integer");
  }
  return value;
}

function sleep(ms) {
  return new Promise(resolve => setTimeout(resolve, ms));
}

function percentile(histogram, total, fraction) {
  if (!total) return 0;
  const target = Math.ceil(total * fraction);
  let seen = 0;
  for (let i = 0; i < histogram.length; i++) {
    seen += histogram[i];
    if (seen >= target) return [50, 100, 250, 500, 1000, 2500, 5000, 10000][i];
  }
  return 10000;
}

if (process.env.BLUESKI_CAPACITY_CONFIRM_STAGING !== "YES") {
  throw new Error("Refusing load: set BLUESKI_CAPACITY_CONFIRM_STAGING=YES only for an isolated staging deployment.");
}

const base = new URL(required("BLUESKI_CAPACITY_BASE_URL"));
if (base.protocol !== "https:" || base.username || base.password || base.search || base.hash || base.pathname !== "/") {
  throw new Error("Capacity target must be a clean HTTPS origin without credentials, path, query or fragment.");
}
if (productionHosts.has(base.hostname) || base.hostname.endsWith(".blueski.top") || base.hostname.endsWith(".testagram.site")) {
  throw new Error("Production Blueski/Testagram domains are explicitly prohibited as load-test targets.");
}
if (!/(?:^|[.-])(staging|preview|sandbox|test)(?:[.-]|$)/i.test(base.hostname)) {
  throw new Error("Target hostname must visibly identify an isolated staging, preview, sandbox or test environment.");
}
const allowedHosts = required("BLUESKI_CAPACITY_ALLOWED_HOSTS").split(",").map(x => x.trim()).filter(Boolean);
if (!allowedHosts.includes(base.hostname)) {
  throw new Error("Target host is not in BLUESKI_CAPACITY_ALLOWED_HOSTS.");
}
const buildSha = required("BLUESKI_CAPACITY_BUILD_SHA");
if (!/^[0-9a-f]{40}$/i.test(buildSha)) throw new Error("BLUESKI_CAPACITY_BUILD_SHA must be a full immutable commit SHA.");

const paths = JSON.parse(process.env.BLUESKI_CAPACITY_PATHS_JSON ||
  '[{"path":"/api/me","auth":true,"eligibleSharedEdge":false},{"path":"/api/public/blogger-feed-revision","auth":false,"eligibleSharedEdge":true}]');
if (!Array.isArray(paths) || paths.length < 1 || paths.some(item =>
  !item || typeof item !== "object" || typeof item.path !== "string" ||
  !item.path.startsWith("/") || item.path.startsWith("//") ||
  item.path.includes("\\") || item.path.includes("#") || item.path.includes("@") ||
  /^[a-z]+:/i.test(item.path) || typeof item.auth !== "boolean" ||
  typeof item.eligibleSharedEdge !== "boolean" || (item.auth && item.eligibleSharedEdge)
)) {
  throw new Error("BLUESKI_CAPACITY_PATHS_JSON must contain {path,auth,eligibleSharedEdge} same-origin GET definitions.");
}
for (const item of paths) {
  const target = new URL(item.path, base);
  if (target.origin !== base.origin) throw new Error("Capacity path escaped the approved staging origin.");
}

const sessions = positiveInteger("BLUESKI_CAPACITY_SESSIONS", 5000);
const tokenPath = required("BLUESKI_CAPACITY_SESSION_TOKENS_JSON");
const sessionTokens = JSON.parse(fs.readFileSync(tokenPath, "utf8"));
if (!Array.isArray(sessionTokens) || sessionTokens.length < sessions ||
    sessionTokens.slice(0, sessions).some(token => typeof token !== "string" || token.length < 24) ||
    new Set(sessionTokens.slice(0, sessions)).size !== sessions) {
  throw new Error("Session token file must contain at least 5,000 unique opaque staging-session tokens.");
}
const cookieName = process.env.BLUESKI_CAPACITY_COOKIE_NAME || "flixnet_session";
if (!/^[A-Za-z0-9_-]{1,64}$/.test(cookieName)) throw new Error("Invalid staging session cookie name.");
const durationSeconds = positiveInteger("BLUESKI_CAPACITY_DURATION_SECONDS", 86400);
const intervalMs = positiveInteger("BLUESKI_CAPACITY_SESSION_INTERVAL_MS", 300000);
const timeoutMs = positiveInteger("BLUESKI_CAPACITY_REQUEST_TIMEOUT_MS", 15000);
const outputPath = process.env.BLUESKI_CAPACITY_REPORT_PATH || "capacity-soak-report.json";
const externalPath = process.env.BLUESKI_CAPACITY_EXTERNAL_METRICS_JSON;

const latencyHistogram = Array(8).fill(0);
const statusCounts = {};
const cfCacheStatusCounts = {};
const executionIds = new Set();
let requests = 0;
let failedRequests = 0;
let missingExecutionIds = 0;
let workerCacheApiHits = 0;
let eligiblePublicRequests = 0;
let eligiblePublicEdgeHits = 0;
let inFlight = 0;
let peakInFlight = 0;

function recordLatency(ms) {
  const bounds = [50, 100, 250, 500, 1000, 2500, 5000];
  const index = bounds.findIndex(bound => ms <= bound);
  latencyHistogram[index < 0 ? 7 : index]++;
}

async function requestOnce(sessionId, sequence) {
  const item = paths[(sessionId + sequence) % paths.length];
  const startedAt = Date.now();
  inFlight++;
  peakInFlight = Math.max(peakInFlight, inFlight);
  try {
    const headers = {
      accept: "application/json",
      "user-agent": "Blueski-Isolated-Capacity-Soak/1",
    };
    if (item.auth) headers.cookie = cookieName + "=" + encodeURIComponent(sessionTokens[sessionId]);
    const response = await fetch(new URL(item.path, base), {
      method: "GET",
      redirect: "manual",
      signal: AbortSignal.timeout(timeoutMs),
      headers,
    });
    await response.arrayBuffer();
    const executionId = response.headers.get("x-blueski-worker-execution-id");
    const cacheStatus = (response.headers.get("cf-cache-status") || "UNKNOWN").toUpperCase();
    const workerCache = response.headers.get("x-testagram-cache") || "";
    statusCounts[response.status] = (statusCounts[response.status] || 0) + 1;
    cfCacheStatusCounts[cacheStatus] = (cfCacheStatusCounts[cacheStatus] || 0) + 1;
    let repeatedExecutionId = false;
    if (executionId) {
      repeatedExecutionId = executionIds.has(executionId);
      executionIds.add(executionId);
    } else {
      // Missing IDs are conservatively counted as Worker invocations, never as bypass.
      missingExecutionIds++;
    }
    if (/(^|_)HIT$/.test(workerCache)) workerCacheApiHits++;
    if (item.eligibleSharedEdge) {
      eligiblePublicRequests++;
      if (cacheStatus === "HIT" && repeatedExecutionId) eligiblePublicEdgeHits++;
    }
    if (response.status >= 300) failedRequests++;
  } catch {
    failedRequests++;
    statusCounts["network_error"] = (statusCounts["network_error"] || 0) + 1;
    if (item.eligibleSharedEdge) eligiblePublicRequests++;
  } finally {
    inFlight--;
    requests++;
    recordLatency(Date.now() - startedAt);
  }
}

const startedAt = Date.now();
const deadline = startedAt + durationSeconds * 1000;
console.log(JSON.stringify({
  event: "capacity_soak_started",
  environment: "isolated-staging",
  targetHost: base.hostname,
  buildSha,
  virtualSessions: sessions,
  authenticatedSessions: sessions,
  durationSeconds,
  intervalMs,
  paths: paths.map(item => ({ path: item.path, auth: item.auth, eligibleSharedEdge: item.eligibleSharedEdge })),
}));

async function runVirtualSession(sessionId) {
  // Each actor has a distinct staging session token. Phase spreading avoids a
  // 5,000-request startup burst while keeping all virtual sessions active.
  const phaseMs = Math.floor(intervalMs * sessionId / sessions);
  await sleep(phaseMs);
  let sequence = 0;
  while (Date.now() < deadline) {
    await requestOnce(sessionId, sequence++);
    const remaining = deadline - Date.now();
    if (remaining <= 0) break;
    await sleep(Math.min(intervalMs, remaining));
  }
}

await Promise.all(Array.from({ length: sessions }, (_, sessionId) => runVirtualSession(sessionId)));

const endedAt = Date.now();
const elapsedSeconds = Math.max(1, Math.round((endedAt - startedAt) / 1000));
const external = externalPath ? JSON.parse(fs.readFileSync(externalPath, "utf8")) : {};
const workerInvocations = executionIds.size + missingExecutionIds;
const measurements = {
  apiRequests: requests,
  authenticatedSessions: sessions,
  workerInvocations,
  workerCacheApiHits,
  d1RowsRead: Number.isFinite(external.d1RowsRead) ? external.d1RowsRead : null,
  d1RowsWritten: Number.isFinite(external.d1RowsWritten) ? external.d1RowsWritten : null,
  eligiblePublicEdgeHits,
  eligiblePublicEdgeMisses: Math.max(0, eligiblePublicRequests - eligiblePublicEdgeHits),
  mediaBytes: Number.isFinite(external.mediaBytes) ? external.mediaBytes : null,
  bloggerRequests: Number.isFinite(external.bloggerRequests) ? external.bloggerRequests : null,
  p95LatencyMs: percentile(latencyHistogram, requests, 0.95),
  p99LatencyMs: percentile(latencyHistogram, requests, 0.99),
  errorRate: requests ? failedRequests / requests : 1,
};
const report = {
  schemaVersion: 1,
  environment: "isolated-staging",
  sessionMode: "5000-unique-authenticated-staging-sessions",
  buildSha,
  startedAt: new Date(startedAt).toISOString(),
  endedAt: new Date(endedAt).toISOString(),
  durationSeconds: elapsedSeconds,
  peakConcurrentSessions: sessions,
  peakInFlightRequests: peakInFlight,
  virtualSessionModel: "5,000 distinct authenticated staging sessions; each cycles through configured public/private GETs at the configured interval",
  targetHost: base.hostname,
  paths: paths.map(item => ({ path: item.path, auth: item.auth, eligibleSharedEdge: item.eligibleSharedEdge })),
  measurements,
  diagnostics: {
    uniqueWorkerExecutionIds: executionIds.size,
    missingWorkerExecutionIds: missingExecutionIds,
    eligiblePublicRequests,
    cfCacheStatusCounts,
    statusCounts,
    latencyHistogramUpperBoundsMs: [50, 100, 250, 500, 1000, 2500, 5000, 10000],
    latencyHistogram,
    externalMetricsProvided: Boolean(externalPath),
  },
};
fs.writeFileSync(outputPath, JSON.stringify(report, null, 2) + "\n", { mode: 0o600 });
console.log(JSON.stringify({
  event: "capacity_soak_completed",
  outputPath,
  durationSeconds: elapsedSeconds,
  virtualSessions: sessions,
  authenticatedSessions: sessions,
  requests,
  workerInvocations,
  workerCacheApiHits,
  eligiblePublicEdgeHits,
  eligiblePublicEdgeMisses: measurements.eligiblePublicEdgeMisses,
  peakInFlightRequests: peakInFlight,
  p95LatencyMs: measurements.p95LatencyMs,
  p99LatencyMs: measurements.p99LatencyMs,
  errorRate: measurements.errorRate,
  externalMetricsProvided: Boolean(externalPath),
}));
