import assert from "node:assert/strict";
import test from "node:test";
import { readFileSync } from "node:fs";
import { classifyD1QuotaFailure, isD1ReadCapacityError, isD1WriteCapacityError } from "../worker/d1-quota.ts";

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
  assert.ok(limiter.includes('scope.startsWith("oauth:")||scope.startsWith("write:")||scope.startsWith("unified-search")?e.API_RATE_LIMITER'), "OAuth scopes use the existing Cloudflare API edge limiter");
  assert.ok(limiter.includes('scope.startsWith("oauth:")||scope.startsWith("write:")'), "OAuth limiter capacity is explicitly bounded");
  assert.ok(worker.includes('rateLimited(r,e,"oauth:start",1,60)'), "web and mobile OAuth start use the edge limiter");
  assert.ok(worker.includes('rateLimited(r,e,"oauth:callback",1,60)'), "OAuth callback uses the edge limiter");
  assert.match(worker,/if\(isD1ReadCapacityError\(error\)\).*status:503/s,"outbox read-quota exhaustion is returned as retryable HTTP 503");
  assert.ok(worker.includes("Google OAuth admission is edge-enforced so D1 quota exhaustion cannot disable sign-in admission"), "the D1 independence is documented");
});