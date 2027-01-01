import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const journal = readFileSync("worker/d1-journal.ts", "utf8");
const video = readFileSync("worker/video-ingest-vps.ts", "utf8");
const worker = readFileSync("worker/index.ts", "utf8");
const deploy = readFileSync(".github/workflows/deploy-worker.yml", "utf8");

test("D1 journal requests sign exact method, path, timestamp, nonce and body digest", () => {
  assert.match(journal, /D1_JOURNAL_HMAC_KEY\?: string/);
  assert.match(journal, /new TextEncoder\(\)\.encode\(env\.D1_JOURNAL_HMAC_KEY \|\| ""\)\.length < 32/);
  assert.match(journal, /const canonical = \[method\.toUpperCase\(\), path, timestamp, nonce, bodyDigest\]\.join\("\\n"\)/);
  assert.match(journal, /"X-Testagram-Signature": signature/);
  assert.match(journal, /journalAccessHeaders\(env, "POST", url\.pathname, body\)/);
});

test("video manifest and acknowledgement requests use the same signed wire contract", () => {
  assert.match(video, /VIDEO_INGEST_HMAC_KEY\?: string/);
  assert.match(video, /accessHeaders\(env, "POST", url\.pathname, body\)/);
  assert.match(video, /accessHeaders\(env, "DELETE", url\.pathname, ""\)/);
  assert.match(video, /"X-Testagram-Signature": signature/);
  assert.match(video, /export async function verifyVpsIngestAccessToken\([\s\S]*?request: Request,[\s\S]*?body: string/);
  assert.match(video, /const canonical = \[request\.method\.toUpperCase\(\), path, timestamp, nonce, bodyDigest\]\.join\("\\n"\)/);
  assert.match(video, /return constantTimeEqual\(expectedSignature, suppliedSignature\)/);
});

test("wake acknowledgements verify the signed raw request body before state mutation", () => {
  assert.match(worker, /VIDEO_INGEST_HMAC_KEY\?:string/);
  assert.match(worker, /const body=await r\.text\(\);[\s\S]*?verifyVpsIngestAccessToken\(e,r,body\)/);
  assert.match(worker, /if\(!valid\)return json\(\{error:"Invalid wake acknowledgment credentials"\},401\)/);
});

test("deploy secret inventory treats HMAC keys as mandatory members of each optional lane", () => {
  assert.match(deploy, /D1_JOURNAL_HMAC_KEY: \$\{\{ secrets\.D1_JOURNAL_HMAC_KEY \}\}/);
  assert.match(deploy, /VIDEO_INGEST_HMAC_KEY: \$\{\{ secrets\.VIDEO_INGEST_HMAC_KEY \}\}/);
  assert.match(deploy, /VPS_SECRET_NAMES=\(VIDEO_INGEST_URL VIDEO_INGEST_ACCESS_CLIENT_ID VIDEO_INGEST_ACCESS_CLIENT_SECRET VIDEO_INGEST_HMAC_KEY\)/);
  assert.match(deploy, /D1_JOURNAL_NAMES=\(D1_JOURNAL_ENABLED D1_JOURNAL_URL D1_JOURNAL_ACCESS_CLIENT_ID D1_JOURNAL_ACCESS_CLIENT_SECRET D1_JOURNAL_HMAC_KEY\)/);
});
