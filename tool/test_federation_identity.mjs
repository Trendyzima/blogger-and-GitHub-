import test from "node:test";
import assert from "node:assert/strict";
import { buildNote, buildCreate, buildFollow } from "@testagram/federation";
import { buildStableUndo, filterWebFingerLinks, handleFederationRequest, parseLocalWebFingerResource, parseLocalWebFingerTarget, webfingerJson } from "../worker/federation.ts";
import { readFileSync } from "node:fs";
const federationUi = readFileSync(new URL("../src/federation.tsx", import.meta.url), "utf8");

const federationOrigin = "https://api.blueski.top";
const stableActorUrl = federationOrigin + "/ap/actors/user_immutable_123";
const legacyActorUrl = federationOrigin + "/@trendy";

test("published Create uses the immutable Testagram actor everywhere", () => {
  const note = buildNote({
    origin: federationOrigin,
    username: "trendy",
    actorUrl: stableActorUrl,
    postId: "blog-1-post-1",
    content: "<p>Testagram post</p>",
    published: "2026-12-06T10:00:00.000Z",
    canonicalUrl: "https://example.blogspot.com/2026/12/post.html"
  });
  const create = buildCreate({ origin: federationOrigin, username: "trendy", actorUrl: stableActorUrl, activityId: "create-1", note });

  assert.equal(create.actor, stableActorUrl);
  assert.equal(create.object.attributedTo, stableActorUrl);
  assert.deepEqual(create.cc, [stableActorUrl + "/followers"]);
  assert.deepEqual(create.object.cc, [stableActorUrl + "/followers"]);
  assert.deepEqual(create.to, [ "https://www.w3.org/ns/activitystreams#Public" ]);
});

test("outbound Follow uses the immutable Testagram actor", () => {
  const follow = buildFollow({
    origin: federationOrigin,
    username: "trendy",
    actorUrl: stableActorUrl,
    activityId: "follow-1",
    targetActor: "https://mastodon.example/users/alice"
  });
  assert.equal(follow.actor, stableActorUrl);
  assert.equal(follow.object, "https://mastodon.example/users/alice");
});

test("Undo preserves the exact actor identity used by the original activity", () => {
  const stableFollow = {
    id: federationOrigin + "/ap/activities/follow-2",
    type: "Follow",
    actor: stableActorUrl,
    object: "https://mastodon.example/users/alice"
  };
  const undo = buildStableUndo({
    federationOrigin, stableActorUrl, username: "trendy",
    activityId: "undo-2", originalActivity: stableFollow
  });
  assert.equal(undo.actor, stableActorUrl);
  assert.equal(undo.object, stableFollow);

  const legacyFollow = { ...stableFollow, actor: legacyActorUrl };
  const legacyUndo = buildStableUndo({
    federationOrigin, stableActorUrl, username: "trendy",
    activityId: "undo-legacy", originalActivity: legacyFollow
  });
  assert.equal(legacyUndo.actor, legacyActorUrl);

  assert.throws(() => buildStableUndo({
    federationOrigin, stableActorUrl, username: "trendy",
    activityId: "undo-forged",
    originalActivity: { ...stableFollow, actor: "https://evil.example/actors/mallory" }
  }), /owned by this Testagram account/);
});

 
test("WebFinger handle domain is derived from the configured federation origin", () => {
  const apiOrigin = "https://api.blueski.top";
  assert.equal(parseLocalWebFingerResource("acct:alice@api.blueski.top", apiOrigin), "alice", "controlled API alias remains supported");
  assert.equal(parseLocalWebFingerResource("acct:alice@API.BLUESKI.TOP", apiOrigin), "alice");
  assert.equal(parseLocalWebFingerResource("acct:alice@blueski.top", apiOrigin), "alice", "canonical public handle resolves on blueski.top");
  assert.equal(parseLocalWebFingerResource("acct:alice@blueski.top", apiOrigin, "https://blueski.top"), "alice", "canonical public Fediverse handle resolves through the API Worker");
  assert.deepEqual(parseLocalWebFingerTarget("acct:alice@api.blueski.top", apiOrigin), {
    username: "alice", host: "api.blueski.top", handle: "alice@api.blueski.top"
  });
  assert.deepEqual(parseLocalWebFingerTarget("acct:alice@blueski.top", apiOrigin, "https://blueski.top"), {
    username: "alice", host: "blueski.top", handle: "alice@blueski.top"
  });
  assert.equal(parseLocalWebFingerTarget("acct:alice@evil.example", apiOrigin), null);
  assert.equal(parseLocalWebFingerResource("acct:alice@api.blueski.top", apiOrigin, "https://blueski.top"), "alice", "controlled API host remains resolvable alongside the public handle origin");
  const federationRuntime = readFileSync(new URL("../worker/federation.ts", import.meta.url), "utf8");
  assert.ok(federationRuntime.includes("parseLocalWebFingerTarget(resource, origin(env), publicOrigin(env))"));
  assert.ok(federationRuntime.includes('const handle = profile.username + "@" + target.host'));
  assert.ok(federationRuntime.includes('new URL(publicOrigin(env)).hostname'), "settings must expose the canonical blueski.top handle, not the API hostname");
  assert.ok(!federationRuntime.includes('webfingerHandle:account?.enabled ? account.username + "@" + new URL(origin(env)).hostname'));
  assert.equal(parseLocalWebFingerResource("acct:alice@www.blueski.top", apiOrigin, "https://blueski.top"), null, "www is not a second canonical legacy handle domain");
  assert.equal(parseLocalWebFingerResource("acct:alice@evil.example", apiOrigin), null);
  assert.equal(parseLocalWebFingerResource("acct:../admin@api.blueski.top", apiOrigin), null);
  assert.equal(parseLocalWebFingerResource("not-an-acct-resource", apiOrigin), null);
  assert.equal(parseLocalWebFingerResource("acct:alice@api.blueski.top", "http://api.blueski.top"), null);
});

 
test("WebFinger JRD responses expose CORS and filter requested relations", async () => {
  const response = webfingerJson({ subject: "acct:alice@api.blueski.top" });
  assert.equal(response.status, 200);
  assert.equal(response.headers.get("content-type"), "application/jrd+json");
  assert.equal(response.headers.get("access-control-allow-origin"), "*");
  assert.equal(response.headers.get("vary"), "rel");
  const links = [
    { rel: "self", type: "application/activity+json", href: "https://api.blueski.top/ap/actors/alice12345" },
    { rel: "http://webfinger.net/rel/profile-page", type: "text/html", href: "https://blueski.top/@alice" }
  ];
  assert.deepEqual(filterWebFingerLinks(links, []), links);
  assert.deepEqual(filterWebFingerLinks(links, ["self"]), [links[0]]);
  assert.deepEqual(filterWebFingerLinks(links, ["https://unknown.example/relation"]), []);
});

 
test("Federation UI explains a pending Worker handle rollout instead of showing a broken handle", () => {
  assert.ok(federationUi.includes("Your WebFinger handle will appear after the federation Worker update is deployed."));
  assert.ok(!federationUi.includes("not available"));
});


test("NodeInfo discovery exposes the API-host schema endpoint with public CORS", async () => {
  const response = await handleFederationRequest(
    new Request(`${federationOrigin}/.well-known/nodeinfo`),
    { FEDERATION_ORIGIN: federationOrigin },
    {}
  );
  assert.equal(response.status, 200);
  assert.equal(response.headers.get("content-type"), "application/json; charset=utf-8");
  assert.equal(response.headers.get("access-control-allow-origin"), "*");
  const body = await response.json();
  assert.deepEqual(body.links, [{
    rel: "http://nodeinfo.diaspora.software/ns/schema/2.0",
    href: `${federationOrigin}/nodeinfo/2.0`,
  }]);
});

test("NodeInfo 2.0 reports ActivityPub and aggregate counts without private profiles", async () => {
  let query = "";
  const DB = {
    prepare(sql) {
      query = sql;
      return { first: async () => ({ users: 3, local_posts: 11 }) };
    },
  };
  const response = await handleFederationRequest(
    new Request(`${federationOrigin}/nodeinfo/2.0`),
    { FEDERATION_ORIGIN: federationOrigin, DB },
    {}
  );
  assert.equal(response.status, 200);
  assert.equal(response.headers.get("content-type"), "application/json; charset=utf-8");
  assert.equal(response.headers.get("access-control-allow-origin"), "*");
  const body = await response.json();
  assert.equal(body.version, "2.0");
  assert.equal(body.software.name, "testagram");
  assert.deepEqual(body.protocols, ["activitypub"]);
  assert.deepEqual(body.services, { inbound: [], outbound: [] });
  assert.equal(body.openRegistrations, true);
  assert.deepEqual(body.usage, { users: { total: 3 }, localPosts: 11 });
  assert.equal(body.metadata.nodeName, "Testagram");
  assert.match(query, /federation_accounts/);
  assert.match(query, /federation_local_objects/);
  assert.match(query, /member_profile_controls/);
  assert.match(query, /COALESCE\(pc\.is_private, 0\) = 0/);
});
