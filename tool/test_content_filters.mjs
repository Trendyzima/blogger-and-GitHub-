import test from "node:test";
import assert from "node:assert/strict";
import { DEFAULT_MUTE_CONTEXTS, isKeywordMuted, mutedTermsForContext, normalizeKeywordMuteRule } from "../src/content-filters.mjs";

test("legacy keyword mutes normalize to all supported contexts", () => {
  const rule = normalizeKeywordMuteRule({ keyword: "  #Spoilers ", created_at: "2026-12-01T00:00:00.000Z" });
  assert.equal(rule.keyword, "#spoilers");
  assert.deepEqual(rule.contexts, DEFAULT_MUTE_CONTEXTS);
  assert.equal(rule.wholeWord, false);
  assert.equal(rule.expiresAt, null);
});

test("context selection isolates matching to chosen surfaces", () => {
  const rule = normalizeKeywordMuteRule({ keyword: "spoiler", contexts_json: '["home","public"]' });
  assert.equal(isKeywordMuted("A SPOILER is here", [rule], "home"), true);
  assert.equal(isKeywordMuted("A spoiler is here", [rule], "public"), true);
  assert.equal(isKeywordMuted("A spoiler is here", [rule], "notifications"), false);
});

test("whole-word mode does not match inside larger words", () => {
  const rule = normalizeKeywordMuteRule({ keyword: "cat", contexts: ["home"], whole_word: 1 });
  assert.equal(isKeywordMuted("The cat sat down.", [rule], "home"), true);
  assert.equal(isKeywordMuted("A concatenate operation", [rule], "home"), false);
  assert.equal(isKeywordMuted("cat-like behaviour", [rule], "home"), true);
});

test("expiry excludes expired rules and retains future rules", () => {
  const now = Date.parse("2026-12-14T12:00:00.000Z");
  const expired = normalizeKeywordMuteRule({ keyword: "old", contexts: ["home"], expires_at: "2026-12-14T11:59:00.000Z" });
  const future = normalizeKeywordMuteRule({ keyword: "new", contexts: ["home"], expires_at: "2026-12-14T12:01:00.000Z" });
  assert.equal(isKeywordMuted("old topic", [expired], "home", now), false);
  assert.equal(isKeywordMuted("new topic", [future], "home", now), true);
  assert.deepEqual(mutedTermsForContext([expired, future], "home", now), ["new"]);
});

test("matching normalizes unicode and case without leaking between contexts", () => {
  const rule = normalizeKeywordMuteRule({ keyword: "café", contexts: ["search"] });
  assert.equal(isKeywordMuted("Cafe\u0301 society", [rule], "search"), true);
  assert.equal(isKeywordMuted("café society", [rule], "home"), false);
});

import { readFileSync } from "node:fs";
const worker = readFileSync(new URL("../worker/index.ts", import.meta.url), "utf8");
const schema = readFileSync(new URL("../worker/schema.sql", import.meta.url), "utf8");
const migration = readFileSync(new URL("../worker/migrations/20261214_contextual_keyword_filters.sql", import.meta.url), "utf8");
const settings = readFileSync(new URL("../src/main.tsx", import.meta.url), "utf8");

test("Worker persists validated contexts, whole-word mode and bounded expiry", () => {
  assert.match(worker, /muted_keyword_rules/);
  assert.match(worker, /contexts_json/);
  assert.match(worker, /whole_word/);
  assert.match(worker, /expires_at/);
  assert.match(worker, /allowedContexts/);
  assert.match(worker, /Date\.now\(\)\+365\*24\*60\*60\*1000/);
  assert.match(worker, /ON CONFLICT\(user_id,keyword\) DO UPDATE/);
});

test("legacy keyword mutes migrate idempotently into the contextual rules table", () => {
  assert.match(schema, /CREATE TABLE IF NOT EXISTS muted_keyword_rules/);
  assert.match(migration, /INSERT OR IGNORE INTO muted_keyword_rules/);
  assert.match(migration, /FROM muted_keywords/);
  assert.match(migration, /CREATE INDEX IF NOT EXISTS idx_muted_keyword_rules_expiry/);
});

test("Settings exposes all filter contexts, whole-word matching and automatic expiry", () => {
  assert.match(settings, /MUTE_CONTEXTS\.map\(context/);
  assert.match(settings, /Match whole words only/);
  assert.match(settings, /After 90 days/);
  assert.match(settings, /isKeywordMuted\(.*"notifications"/);
  assert.match(settings, /isKeywordMuted\(.*"conversations"/);
  assert.match(settings, /mutedTermsForContext\(mutedKeywords,"media"\)/);
});
