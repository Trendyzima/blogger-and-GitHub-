import test from "node:test";
import assert from "node:assert/strict";
import { corsHeaders, isAllowedOrigin, withCorsResponse } from "../worker/cors.ts";

const app = "https://testagram.site";
const legacy = "https://blueski.top";

test("allows only the configured production origins", () => {
  assert.equal(isAllowedOrigin("https://testagram.site", app), true);
  assert.equal(isAllowedOrigin("https://www.testagram.site", app), true);
  assert.equal(isAllowedOrigin("https://blueski.top", app), true);
  assert.equal(isAllowedOrigin("https://www.blueski.top", app), true);
  assert.equal(isAllowedOrigin("https://preview.testagram.site", app), false);
  assert.equal(isAllowedOrigin("https://blueski.top.attacker.example", app), false);
  assert.equal(isAllowedOrigin("null", app), false);
  assert.equal(isAllowedOrigin("https://www.testagram.site", legacy), true);
  assert.equal(isAllowedOrigin("http://testagram.site", app), false);
  assert.equal(isAllowedOrigin("https://testagram.site.evil", app), false);
  assert.equal(isAllowedOrigin("https://user@testagram.site", app), false);
  assert.equal(isAllowedOrigin("https://testagram.site/path", app), false);
});

test("preflight grants only the requested supported method and headers", () => {
  const request = new Request("https://api.blueski.top/api/posts", {
    method: "OPTIONS",
    headers: {
      Origin: app,
      "Access-Control-Request-Method": "POST",
      "Access-Control-Request-Headers": "content-type, x-csrf-token",
    },
  });
  const headers = corsHeaders(request, app);
  assert.equal(headers.get("access-control-allow-origin"), app);
  assert.equal(headers.get("access-control-allow-credentials"), "true");
  assert.equal(headers.get("access-control-allow-methods"), "POST");
  assert.equal(headers.get("access-control-allow-headers"), "content-type, x-csrf-token");
  assert.match(headers.get("vary") || "", /Origin/i);
});

test("preflight independently authorizes each supported method without widening it", () => {
  for (const method of ["GET", "HEAD", "POST", "PUT", "PATCH", "DELETE"]) {
    const request = new Request("https://api.blueski.top/api", {
      method: "OPTIONS",
      headers: { Origin: app, "Access-Control-Request-Method": method },
    });
    const headers = corsHeaders(request, app);
    assert.equal(headers.get("access-control-allow-origin"), app);
    assert.equal(headers.get("access-control-allow-methods"), method);
  }
});

test("rejects untrusted origins, methods, and requested headers", () => {
  const untrusted = new Request("https://api.example/api", {
    method: "OPTIONS",
    headers: { Origin: "https://evil.example", "Access-Control-Request-Method": "POST" },
  });
  assert.equal(corsHeaders(untrusted, app).has("access-control-allow-origin"), false);

  const badMethod = new Request("https://api.example/api", {
    method: "OPTIONS",
    headers: { Origin: app, "Access-Control-Request-Method": "TRACE" },
  });
  assert.equal(corsHeaders(badMethod, app).has("access-control-allow-origin"), false);

  const badHeader = new Request("https://api.example/api", {
    method: "OPTIONS",
    headers: {
      Origin: app,
      "Access-Control-Request-Method": "POST",
      "Access-Control-Request-Headers": "content-type, x-evil-header",
    },
  });
  assert.equal(corsHeaders(badHeader, app).has("access-control-allow-origin"), false);
});

test("merges Vary without discarding existing cache dimensions", () => {
  const request = new Request("https://api.example/api", { headers: { Origin: app } });
  const response = withCorsResponse(
    new Response("ok", { headers: { Vary: "Accept-Encoding" } }),
    request,
    app,
  );
  assert.match(response.headers.get("vary") || "", /Accept-Encoding/i);
  assert.match(response.headers.get("vary") || "", /Origin/i);
  assert.equal(response.headers.get("access-control-allow-origin"), app);
});

test("does not emit wildcard credentialed CORS permissions", () => {
  const request = new Request("https://api.example/api", { headers: { Origin: app } });
  const headers = corsHeaders(request, app);
  assert.notEqual(headers.get("access-control-allow-origin"), "*");
  assert.equal(headers.get("access-control-allow-credentials"), "true");
});
