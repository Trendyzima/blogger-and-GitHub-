import assert from "node:assert/strict";
import test from "node:test";
import { readFileSync } from "node:fs";
import { classifyD1QuotaFailure, isD1ReadCapacityError, isD1WriteCapacityError } from "../worker/d1-quota.ts";
import { oauthD1ReadQuotaFallback } from "../worker/rate-limit-fallback.ts";

const readLimit = "Your account has exceeded D1's free tier daily row read limit. Upgrade to a paid plan or wait until tomorrow (midnight UTC) to continue.";
const writeLimit = "Your account has exceeded D1's free tier daily row write limit. Upgrade to a paid plan or wait until tomorrow (midnight UTC) to continue.";

test("classifies exact daily D1 read and write limits independently", () => {
  assert.equal(classifyD1QuotaFailure(new Error(readLimit)), "rows_read");
  assert.equal(classifyD1QuotaFailure(new Error(writeLimit)), "rows_written");
  assert.equal(classifyD1QuotaFailure("D1_ERROR: " + readLimit), "rows_read");
  assert.equal(classifyD1QuotaFailure("D1_ERROR: " + writeLimit), "rows_written");
});

test("read exhaustion is retryable capacity pressure and never enters the write journal", () => {
  assert.equal(isD1ReadCapacityError(new Error(readLimit)), true);
  assert.equal(isD1ReadCapacityError(new Error(writeLimit)), false);
  assert.equal(isD1WriteCapacityError(new Error(readLimit)), false);
  assert.equal(isD1WriteCapacityError(new Error(writeLimit)), true);
  assert.equal(isD1WriteCapacityError(new Error("D1_ERROR: database is busy")), false);
});

test("does not turn unrelated D1 and Worker failures into quota takeover", () => {
  for (const value of [
    "D1_ERROR: database is busy",
    "D1_ERROR: no such table: users",
    "SQLITE_CONSTRAINT: unique constraint failed",
    "fetch failed",
    "Worker CPU time limit exceeded",
    "Your account has exceeded D1's free tier daily row write limit due to unrelated text"
  ]) assert.equal(classifyD1QuotaFailure(value), null, value);
});

test("numeric capacity signals require resource-specific corroboration", () => {
  assert.equal(classifyD1QuotaFailure("D1_ERROR: 7500 daily row reads quota"), "rows_read");
  assert.equal(classifyD1QuotaFailure("D1_ERROR: 7500 daily row writes quota"), "rows_written");
  assert.equal(classifyD1QuotaFailure("D1_ERROR: 7500"), null);
  assert.equal(classifyD1QuotaFailure("D1_ERROR: 7500 daily quota exhausted"), null);
  assert.equal(classifyD1QuotaFailure("D1_ERROR: 7501 over capacity"), "rows_written");
  assert.equal(classifyD1QuotaFailure("D1_ERROR: 7501"), null);
});


test("Google OAuth admission is edge-limited and does not consume D1 quota", () => {
  const worker = readFileSync(new URL("../worker/index.ts", import.meta.url), "utf8");
  const start = worker.indexOf("async function rateLimited");
  const end = worker.indexOf("async function reconcileMediaUploadJobs", start);
  assert.ok(start >= 0 && end > start, "rate limiter function boundaries found");
  const limiter = worker.slice(start, end);
  assert.ok(limiter.includes('scope.startsWith("federation")?e.FEDERATION_RATE_LIMITER:scope.startsWith("blogger:")?e.BLOGGER_RATE_LIMITER:e.API_RATE_LIMITER'), "OAuth uses the shared API edge limiter while federation and Blogger retain dedicated bindings");
  assert.ok(limiter.includes('const capacity=scope.startsWith("federation")?60:scope.startsWith("blogger:")?20:90'), "edge admission capacity is explicitly bounded by service class");
  assert.ok(limiter.includes("return localAuthQuotaRateLimit(scope,subject,limit,windowSeconds,now)"), "edge limiter failure falls back to bounded isolate admission, not D1 counters");
  assert.ok(worker.includes('rateLimited(r,e,"oauth:start",1,60)'), "web and mobile OAuth start use the edge limiter");
  assert.ok(worker.includes('rateLimited(r,e,"oauth:callback",1,60)'), "OAuth callback uses the edge limiter");
  assert.match(worker,/if\(isD1ReadCapacityError\(error\)\).*status:503/s,"outbox read-quota exhaustion is returned as retryable HTTP 503");
  assert.ok(worker.includes("Google OAuth admission is edge-enforced so D1 quota exhaustion cannot disable sign-in admission"), "the D1 independence is documented");
});
test("Blogger discovery stays rate-limited but does not fail closed on D1 daily read or write exhaustion", async () => {
  const calls = [];
  const limiter = { limit: async input => { calls.push(input); return { success: true }; } };
  const digest = async value => "digest:" + value;
  for (const error of [new Error(readLimit), new Error(writeLimit)]) {
    assert.equal(await oauthD1ReadQuotaFallback({
      scope: "blogger:refresh", error, subject: "member-1", now: 240,
      limiter, digest
    }), false);
  }
  assert.equal(calls.length, 2);
  assert.ok(calls.every(call => call.delta === 20));
  assert.ok(calls.every(call => call.key.includes("blogger:refresh:d1-quota|member-1|2")));
  assert.equal(await oauthD1ReadQuotaFallback({
    scope: "blogger:refresh", error: new Error("D1_ERROR: database is busy"),
    subject: "member-1", now: 240, limiter, digest
  }), null, "unrelated database failures remain fail-closed");
});

test("Blogger refresh uses its dedicated shared edge limiter and bounded local fallback", () => {
  const worker = readFileSync(new URL("../worker/index.ts", import.meta.url), "utf8");
  const start = worker.indexOf("async function rateLimited");
  const end = worker.indexOf("async function reconcileMediaUploadJobs", start);
  const limiter = worker.slice(start, end);
  assert.ok(limiter.includes('scope.startsWith("blogger:")?e.BLOGGER_RATE_LIMITER:e.API_RATE_LIMITER'));
  assert.match(worker, /rateLimited\(r,e,"blogger:refresh",10,60,me\.id\)/);
});
