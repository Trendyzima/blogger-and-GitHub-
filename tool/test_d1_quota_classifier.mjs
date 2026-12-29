import assert from "node:assert/strict";
import test from "node:test";
import { classifyD1QuotaFailure, isD1WriteCapacityError } from "../worker/d1-quota.ts";

const readLimit = "Your account has exceeded D1's free tier daily row read limit. Upgrade to a paid plan or wait until tomorrow (midnight UTC) to continue.";
const writeLimit = "Your account has exceeded D1's free tier daily row write limit. Upgrade to a paid plan or wait until tomorrow (midnight UTC) to continue.";

test("classifies exact daily D1 read and write limits independently", () => {
  assert.equal(classifyD1QuotaFailure(new Error(readLimit)), "rows_read");
  assert.equal(classifyD1QuotaFailure(new Error(writeLimit)), "rows_written");
  assert.equal(classifyD1QuotaFailure("D1_ERROR: " + readLimit), "rows_read");
  assert.equal(classifyD1QuotaFailure("D1_ERROR: " + writeLimit), "rows_written");
});

test("only write exhaustion can enter the existing reaction journal", () => {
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
