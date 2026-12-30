import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const source = readFileSync(new URL("../worker/federation.ts", import.meta.url), "utf8");

test("Federation discovery has one authoritative handler", () => {
  const route = 'path === "/api/federation/discovery" && request.method === "GET"';
  assert.equal(source.split(route).length - 1, 1,
    "duplicate discovery handlers can shadow pagination and response semantics");
  const start = source.indexOf(route);
  const end = source.indexOf('if (path === "/api/federation/keys/rotate"', start);
  assert.ok(start >= 0 && end > start, "the discovery handler must precede key rotation");
  const handler = source.slice(start, end);
  for (const token of [
    "services.current()",
    "federation-discovery:",
    "searchParams.get(\"limit\")",
    "searchParams.get(\"offset\")",
    "nextOffset",
    "cache-control",
  ]) {
    assert.ok(handler.includes(token), "discovery handler is missing " + token);
  }
});

test("Federation discovery preserves authentication, rate limiting and bounded pagination", () => {
  const start = source.indexOf('path === "/api/federation/discovery" && request.method === "GET"');
  const end = source.indexOf('if (path === "/api/federation/keys/rotate"', start);
  const handler = source.slice(start, end);
  assert.match(handler, /if\s*\(!user\)\s*return json\(\{\s*error:\s*"Sign in required"\s*\},\s*401\)/);
  assert.match(handler, /Math\.min\(100,\s*Math\.max\(1,/);
  assert.match(handler, /Math\.min\(50000,\s*Math\.max\(0,/);
  assert.match(handler, /return json\(\{\s*error:.*\},\s*429\)/s);
});

const federationUi = readFileSync(new URL("../src/federation.tsx", import.meta.url), "utf8");

test("Federation panel loads each section independently and preserves Worker diagnostics", () => {
  assert.match(federationUi, /Promise\.allSettled\(/,
    "one failed federation endpoint must not prevent the other sections from rendering");
  for (const endpoint of [
    "/api/federation/settings",
    "/api/federation/follow-requests",
    "/api/federation/feed?",
    "/api/federation/published",
  ]) {
    assert.ok(federationUi.includes(endpoint), "federation panel is missing " + endpoint);
  }
  assert.match(federationUi, /payload.diagnosticCode/,
    "the frontend must preserve the Worker diagnostic code");
  assert.match(federationUi, /payload.requestId/,
    "the frontend must preserve the Worker request ID");
  assert.match(federationUi, /HTTP "\+response\.status/,
    "the frontend must preserve the failing HTTP status");
});

test("Live federation smoke covers every authenticated panel endpoint", () => {
  const liveSmoke = readFileSync(new URL("./test_federation_live.mjs", import.meta.url), "utf8");
  for (const endpoint of [
    "/api/federation/settings",
    "/api/federation/follow-requests",
    "/api/federation/feed?limit=5",
    "/api/federation/published",
  ]) {
    assert.ok(liveSmoke.includes(endpoint), "live smoke is missing authenticated panel endpoint " + endpoint);
  }
  assert.match(liveSmoke, /verifyAuthenticatedFederationPanel\(\)/,
    "live smoke must execute the authenticated panel endpoint checks");
});

test("Federation panel defaults to the canonical production API Worker", () => {
  assert.match(federationUi, /VITE_FLIXNET_API_URL \|\| "https:\/\/api\.blueski\.top"/,
    "the production federation panel must not send API requests to the Pages website origin");
});
