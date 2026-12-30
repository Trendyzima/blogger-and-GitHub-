import assert from "node:assert/strict";
import { lookup } from "node:dns/promises";

const apiOrigin = new URL(process.env.TESTAGRAM_API_ORIGIN || "https://api.blueski.top");
const publicOrigin = new URL(process.env.TESTAGRAM_PUBLIC_ORIGIN || "https://blueski.top");
assert.equal(apiOrigin.protocol, "https:", "live federation smoke tests require HTTPS");
assert.equal(publicOrigin.protocol, "https:", "canonical public federation discovery requires HTTPS");

async function request(url, init = {}) {
  const headers = {
    "user-agent": "Testagram-Federation-Release-Smoke/1.0 (+https://blueski.top)",
    ...(init.headers || {})
  };
  return fetch(url, {
    redirect: "manual",
    signal: AbortSignal.timeout(15000),
    ...init,
    headers
  });
}

async function jsonBody(response, label) {
  const text = await response.text();
  let value;
  try { value = JSON.parse(text); }
  catch { throw new Error(label + " did not return JSON (HTTP " + response.status + "): " + text.slice(0, 240)); }
  return value;
}

async function expectStatus(response, status, label) {
  if (response.status !== status) {
    const body = (await response.clone().text()).slice(0, 240);
    assert.equal(response.status, status, label + " expected HTTP " + status + " but received " + response.status + "; response=" + body);
  }
}

async function verifyRemoteInstance(handle, domain) {
  const resource = "acct:" + handle;
  const webfingerUrl = "https://" + domain + "/.well-known/webfinger?resource=" + encodeURIComponent(resource);
  const webfingerResponse = await request(webfingerUrl, { headers: { accept: "application/jrd+json" } });
  await expectStatus(webfingerResponse, 200, domain + " WebFinger");
  assert.match(webfingerResponse.headers.get("content-type") || "", /application\/jrd\+json/i);
  const jrd = await jsonBody(webfingerResponse, domain + " WebFinger");
  assert.equal(jrd.subject, resource);
  const self = (jrd.links || []).find(link => link.rel === "self" && typeof link.href === "string" &&
    (String(link.type || "").includes("activity+json") || String(link.type || "").includes("ld+json")));
  assert.ok(self, domain + " WebFinger must publish an ActivityPub self link");
  const actorResponse = await request(self.href, {
    redirect: "follow",
    headers: { accept: 'application/activity+json, application/ld+json; profile="https://www.w3.org/ns/activitystreams"' }
  });
  // Some otherwise-public federation servers now require signed GET requests
  // for actor documents or temporarily rate-limit unauthenticated fetches.
  // WebFinger has already established the canonical actor URL; do not fail the
  // entire Testagram release on a third party's fetch policy. Local federation
  // signature and resolver behavior remain covered by the dedicated tests.
  let actor = null;
  if ([401, 403, 429].includes(actorResponse.status)) {
    process.stdout.write("SKIP remote actor document: " + domain + " returned HTTP " + actorResponse.status + " after successful WebFinger; remote fetch policy requires authorization or retry.\n");
  } else {
    await expectStatus(actorResponse, 200, domain + " actor document");
    assert.match(actorResponse.headers.get("content-type") || "", /json/i);
    actor = await jsonBody(actorResponse, domain + " actor document");
    assert.equal(actor.id, self.href);
    assert.ok(typeof actor.inbox === "string" && actor.inbox.startsWith("https://"));
    const keys = Array.isArray(actor.publicKey) ? actor.publicKey : actor.publicKey ? [actor.publicKey] : [];
    assert.ok(keys.some(key => key.owner === actor.id && typeof key.id === "string" && typeof key.publicKeyPem === "string"),
      domain + " actor must publish a public key owned by its actor ID");
  }

  // The resolver signs remote actor fetches with the authenticated member's
  // Testagram actor key. An anonymous release runner has no such identity, so
  // only exercise this live path when a dedicated smoke bearer is configured.
  const smokeToken = process.env.TESTAGRAM_FEDERATION_SMOKE_TOKEN || "";
  if (!smokeToken) {
    process.stdout.write("SKIP live Testagram resolver: no dedicated signed-fetch smoke identity is configured; WebFinger and public actor checks completed.\n");
    return;
  }
  const resolverUrl = new URL("/api/federation/resolve", apiOrigin);
  resolverUrl.searchParams.set("handle", handle);
  const resolverResponse = await request(resolverUrl, {
    headers: { authorization: "Bearer " + smokeToken }
  });
  await expectStatus(resolverResponse, 200, "Testagram resolver for " + resource);
  const resolved = await jsonBody(resolverResponse, "Testagram resolver for " + resource);
  assert.equal(resolved.actorUrl, actor?.id || self.href, "Testagram must resolve the same canonical actor ID as remote WebFinger");
  assert.ok(resolved.profileUrl.startsWith("https://"));
  process.stdout.write("PASS authenticated live resolver: " + resource + " -> " + resolved.actorUrl + "\n");
}

async function verifyAuthenticatedFederationPanel() {
  const smokeToken = process.env.TESTAGRAM_FEDERATION_SMOKE_TOKEN || "";
  if (!smokeToken) {
    process.stdout.write("SKIP authenticated federation panel endpoints: no dedicated smoke identity is configured.\n");
    return;
  }
  const endpoints = [
    ["/api/federation/settings", "settings"],
    ["/api/federation/follow-requests", "requests"],
    ["/api/federation/feed?limit=5", "posts"],
    ["/api/federation/published", "posts"]
  ];
  const responses = await Promise.all(endpoints.map(async ([path]) => ({
    path,
    response: await request(new URL(path, apiOrigin), {
      headers: { authorization: "Bearer " + smokeToken, accept: "application/json" }
    })
  })));
  for (const { path, response } of responses) {
    await expectStatus(response, 200, "authenticated federation panel " + path);
    const body = await jsonBody(response, "authenticated federation panel " + path);
    const endpoint = endpoints.find(([candidate]) => candidate === path);
    if (endpoint[1] === "settings") {
      assert.equal(typeof body.enabled, "boolean", "federation settings must return an enabled flag");
      assert.equal(typeof body.acceptFollowRequests, "boolean", "federation settings must return follow policy");
    } else {
      const field = endpoint[1];
      assert.ok(Array.isArray(body[field]), path + " must return an array in " + field);
    }
  }
  process.stdout.write("PASS authenticated federation panel: settings, follow requests, remote feed and published posts all returned valid HTTP 200 responses.\n");
}

async function verifyLiveIngestedRemotePost() {
  const smokeToken = process.env.TESTAGRAM_FEDERATION_SMOKE_TOKEN || "";
  const expectedPostId = process.env.TESTAGRAM_FEDERATION_SMOKE_REMOTE_POST_ID || "";
  const expectedActorUrl = process.env.TESTAGRAM_FEDERATION_SMOKE_REMOTE_ACTOR_URL || "";
  if (!smokeToken || !expectedPostId || !expectedActorUrl) {
    process.stdout.write("SKIP live remote-post ingestion assertion: configure the dedicated federation smoke token, expected remote post ID and remote actor URL. No writes were performed.\n");
    return;
  }
  const discoveryUrl = new URL("/api/federation/discovery", apiOrigin);
  discoveryUrl.searchParams.set("limit", "100");
  discoveryUrl.searchParams.set("offset", "0");
  const response = await request(discoveryUrl, {
    headers: { authorization: "Bearer " + smokeToken }
  });
  await expectStatus(response, 200, "authenticated live federated discovery");
  const body = await jsonBody(response, "authenticated live federated discovery");
  assert.ok(Array.isArray(body.posts), "federated discovery must return a posts array");
  const post = body.posts.find(item =>
    item.id === expectedPostId || item.objectId === expectedPostId || item.url === expectedPostId);
  assert.ok(post, "expected remote post has not been ingested into the signed-in follower's eligible feed");
  assert.equal(post.source, "federation", "the expected item must be remote federated content");
  assert.equal(post.actorUrl, expectedActorUrl, "remote content must retain its canonical actor identity");
  assert.ok(typeof post.url === "string" && post.url.startsWith("https://"), "remote post must retain its canonical HTTPS URL");
  process.stdout.write("PASS live remote-post ingestion: " + expectedPostId + " from " + expectedActorUrl + " is visible in the authenticated federated discovery feed.\n");
}

async function verifyPrivateDnsEgress() {
  const smokeToken = process.env.TESTAGRAM_FEDERATION_SMOKE_TOKEN || "";
  if (!smokeToken) {
    process.stdout.write("SKIP private-DNS egress smoke: no dedicated authenticated federation identity is configured.\n");
    return;
  }
  const probeHost = "127.0.0.1.nip.io";
  let resolved;
  try { resolved = await lookup(probeHost, { family: 4 }); }
  catch {
    process.stdout.write("SKIP private-DNS egress smoke: the external loopback test hostname could not be resolved by the release runner.\n");
    return;
  }
  if (resolved.address !== "127.0.0.1") {
    process.stdout.write("SKIP private-DNS egress smoke: the test hostname did not resolve to the expected loopback address.\n");
    return;
  }
  const discoveryUrl = new URL("/api/federation/instances", apiOrigin);
  discoveryUrl.searchParams.set("domain", probeHost);
  const response = await request(discoveryUrl, {
    headers: { authorization: "Bearer " + smokeToken }
  });
  assert.equal(response.status, 422,
    "a public DNS hostname resolving to loopback must be rejected by the deployed Worker egress boundary");
  const body = await jsonBody(response, "private-DNS egress rejection");
  assert.ok(typeof body.error === "string" && !body.instance,
    "a private-DNS target must never be returned as a discovered federation instance");
  process.stdout.write("PASS private-DNS egress guard: deployed Worker rejected " + probeHost + " after the release runner confirmed it resolves to 127.0.0.1.\n");
}

async function main() {
  const health = await request(new URL("/health", apiOrigin));
  await expectStatus(health, 200, "Testagram Worker health");
  const healthBody = await jsonBody(health, "Testagram Worker health");
  assert.equal(healthBody.ok, true);
  assert.equal(healthBody.service, "blueski-api");

  const capabilities = await request(new URL("/api/capabilities", apiOrigin));
  await expectStatus(capabilities, 200, "Testagram API capabilities");
  assert.equal((await jsonBody(capabilities, "API capabilities")).service, "testagram-api");

  const webfingerBase = new URL("/.well-known/webfinger", apiOrigin);
  const missingResource = await request(webfingerBase);
  await expectStatus(missingResource, 400, "WebFinger missing resource");
  assert.match(missingResource.headers.get("content-type") || "", /application\/jrd\+json/i);
  assert.equal(missingResource.headers.get("access-control-allow-origin"), "*");

  const unknownResourceUrl = new URL(webfingerBase);
  unknownResourceUrl.searchParams.set("resource", "acct:smoke_probe_unknown@api.blueski.top");
  const unknownResource = await request(unknownResourceUrl);
  await expectStatus(unknownResource, 404, "WebFinger unknown API-host account");
  assert.match(unknownResource.headers.get("content-type") || "", /application\/jrd\+json/i);
  assert.equal(unknownResource.headers.get("vary"), "rel");

  const publicWebfingerUrl = new URL("/.well-known/webfinger", publicOrigin);
  publicWebfingerUrl.searchParams.set("resource", "acct:smoke_probe_unknown@blueski.top");
  const publicWebfinger = await request(publicWebfingerUrl, { headers: { accept: "application/jrd+json" } });
  await expectStatus(publicWebfinger, 404, "Canonical blueski.top WebFinger");
  assert.match(publicWebfinger.headers.get("content-type") || "", /application\/jrd\+json/i);
  assert.equal(publicWebfinger.headers.get("access-control-allow-origin"), "*");
  assert.equal(publicWebfinger.headers.get("vary"), "rel");
  const publicWebfingerBody = await jsonBody(publicWebfinger, "Canonical blueski.top WebFinger");
  assert.equal(publicWebfingerBody.error, "Federated account not found");

  const nodeInfoDiscovery = await request(new URL("/.well-known/nodeinfo", apiOrigin));
  await expectStatus(nodeInfoDiscovery, 200, "NodeInfo discovery");
  const discovery = await jsonBody(nodeInfoDiscovery, "NodeInfo discovery");
  const nodeInfoLink = (discovery.links || []).find(link =>
    link.rel === "http://nodeinfo.diaspora.software/ns/schema/2.0" && typeof link.href === "string");
  assert.ok(nodeInfoLink, "NodeInfo discovery must publish schema 2.0");
  assert.equal(new URL(nodeInfoLink.href).origin, apiOrigin.origin, "NodeInfo target must remain on the API Worker origin");
  const nodeInfoResponse = await request(nodeInfoLink.href);
  await expectStatus(nodeInfoResponse, 200, "NodeInfo 2.0 document");
  const nodeInfo = await jsonBody(nodeInfoResponse, "NodeInfo 2.0 document");
  assert.equal(nodeInfo.version, "2.0");
  assert.equal(nodeInfo.software?.name, "testagram");
  assert.ok(nodeInfo.protocols?.includes("activitypub"));
  assert.equal(nodeInfo.openRegistrations, true, "Google OAuth self-registration is open");
  assert.ok(Number.isSafeInteger(nodeInfo.usage?.users?.total) && nodeInfo.usage.users.total >= 0);
  assert.ok(Number.isSafeInteger(nodeInfo.usage?.localPosts) && nodeInfo.usage.localPosts >= 0);

  const publicNodeInfoDiscovery = await request(new URL("/.well-known/nodeinfo", publicOrigin));
  await expectStatus(publicNodeInfoDiscovery, 200, "Canonical blueski.top NodeInfo discovery");
  const publicDiscovery = await jsonBody(publicNodeInfoDiscovery, "Canonical blueski.top NodeInfo discovery");
  const publicNodeInfoLink = (publicDiscovery.links || []).find(link =>
    link.rel === "http://nodeinfo.diaspora.software/ns/schema/2.0" && typeof link.href === "string");
  assert.ok(publicNodeInfoLink, "Canonical blueski.top NodeInfo must publish schema 2.0");
  assert.equal(new URL(publicNodeInfoLink.href).origin, apiOrigin.origin, "NodeInfo schema document remains on the API Worker origin");
  assert.equal(publicNodeInfoDiscovery.headers.get("access-control-allow-origin"), "*");

  const unknownActorId = "smoke_actor_0001";
  const unknownActor = await request(new URL("/ap/actors/" + unknownActorId, apiOrigin), {
    headers: { accept: 'application/ld+json; profile="https://www.w3.org/ns/activitystreams"' }
  });
  await expectStatus(unknownActor, 404, "unknown actor must not disclose account data");

  const inbox = new URL("/ap/actors/" + unknownActorId + "/inbox", apiOrigin);
  const unsupportedType = await request(inbox, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ type: "Follow" })
  });
  await expectStatus(unsupportedType, 415, "inbox must reject generic JSON before signature processing");

  const unsignedActivity = {
    "@context": "https://www.w3.org/ns/activitystreams",
    id: "https://smoke.invalid/activities/follow-1",
    type: "Follow",
    actor: "https://smoke.invalid/actors/smoke",
    object: new URL("/ap/actors/" + unknownActorId, apiOrigin).href
  };
  const unsigned = await request(inbox, {
    method: "POST",
    headers: { "content-type": 'application/ld+json; profile="https://www.w3.org/ns/activitystreams"' },
    body: JSON.stringify(unsignedActivity)
  });
  await expectStatus(unsigned, 401, "inbox must reject unsigned ActivityPub POST before persistence");

  await verifyRemoteInstance("Gargron@mastodon.social", "mastodon.social");
  await verifyRemoteInstance("syuilo@misskey.io", "misskey.io");
  await verifyAuthenticatedFederationPanel();
  await verifyLiveIngestedRemotePost();
  await verifyPrivateDnsEgress();

  process.stdout.write("PASS read-only Testagram federation smoke checks; no follows, posts, D1 writes or route changes were performed.\n");
}

main().catch(error => {
  process.stderr.write("FAIL live federation smoke: " + (error instanceof Error ? error.stack || error.message : String(error)) + "\n");
  process.exitCode = 1;
});
