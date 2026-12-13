import test from "node:test";
import assert from "node:assert/strict";
import { buildNote, buildCreate, buildFollow } from "@testagram/federation";
import { bindStableActorIdentity, buildStableUndo, filterWebFingerLinks, handleFederationRequest, parseLocalWebFingerResource, parseLocalWebFingerTarget, webfingerJson } from "../worker/federation.ts";
import { readFileSync } from "node:fs";
const federationUi = readFileSync(new URL("../src/federation.tsx", import.meta.url), "utf8");

const federationOrigin = "https://api.flixnet.testagram.site";
const stableActorUrl = federationOrigin + "/ap/actors/user_immutable_123";
const legacyActorUrl = federationOrigin + "/@trendy";

test("published Create uses the immutable Testagram actor everywhere", () => {
  const note = buildNote({
    origin: federationOrigin,
    username: "trendy",
    postId: "blog-1-post-1",
    content: "<p>Testagram post</p>",
    published: "2026-12-06T10:00:00.000Z",
    canonicalUrl: "https://example.blogspot.com/2026/12/post.html"
  });
  const create = bindStableActorIdentity(
    buildCreate({ origin: federationOrigin, username: "trendy", activityId: "create-1", note }),
    stableActorUrl
  );

  assert.equal(create.actor, stableActorUrl);
  assert.equal(create.object.attributedTo, stableActorUrl);
  assert.deepEqual(create.cc, [stableActorUrl + "/followers"]);
  assert.deepEqual(create.object.cc, [stableActorUrl + "/followers"]);
  assert.deepEqual(create.to, [ "https://www.w3.org/ns/activitystreams#Public" ]);
});

test("outbound Follow uses the immutable Testagram actor", () => {
  const follow = bindStableActorIdentity(
    buildFollow({
      origin: federationOrigin,
      username: "trendy",
      activityId: "follow-1",
      targetActor: "https://mastodon.example/users/alice"
    }),
    stableActorUrl
  );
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
  const apiOrigin = "https://api.flixnet.testagram.site";
  assert.equal(parseLocalWebFingerResource("acct:alice@api.flixnet.testagram.site", apiOrigin), "alice", "controlled API alias remains supported");
  assert.equal(parseLocalWebFingerResource("acct:alice@API.FLIXNET.TESTAGRAM.SITE", apiOrigin), "alice");
  assert.equal(parseLocalWebFingerResource("acct:alice@testagram.site", apiOrigin), "alice", "canonical public handle is the default app-origin identity");
  assert.equal(parseLocalWebFingerResource("acct:alice@testagram.site", apiOrigin, "https://testagram.site"), "alice", "public Fediverse handle resolves through the API Worker");
  assert.deepEqual(parseLocalWebFingerTarget("acct:alice@api.flixnet.testagram.site", apiOrigin), {
    username: "alice", host: "api.flixnet.testagram.site", handle: "alice@api.flixnet.testagram.site"
  });
  assert.deepEqual(parseLocalWebFingerTarget("acct:alice@testagram.site", apiOrigin, "https://testagram.site"), {
    username: "alice", host: "testagram.site", handle: "alice@testagram.site"
  });
  assert.equal(parseLocalWebFingerTarget("acct:alice@evil.example", apiOrigin), null);
  assert.equal(parseLocalWebFingerResource("acct:alice@api.flixnet.testagram.site", apiOrigin, "https://testagram.site"), "alice", "legacy API-host alias remains resolvable");
  const federationRuntime = readFileSync(new URL("../worker/federation.ts", import.meta.url), "utf8");
  assert.ok(federationRuntime.includes("parseLocalWebFingerTarget(resource, origin(env), publicOrigin(env))"));
  assert.ok(federationRuntime.includes('const handle = profile.username + "@" + target.host'));
  assert.equal(parseLocalWebFingerResource("acct:alice@www.testagram.site", apiOrigin, "https://testagram.site"), null, "www is not a second canonical handle domain");
  assert.equal(parseLocalWebFingerResource("acct:alice@evil.example", apiOrigin), null);
  assert.equal(parseLocalWebFingerResource("acct:../admin@api.flixnet.testagram.site", apiOrigin), null);
  assert.equal(parseLocalWebFingerResource("not-an-acct-resource", apiOrigin), null);
  assert.equal(parseLocalWebFingerResource("acct:alice@api.flixnet.testagram.site", "http://api.flixnet.testagram.site"), null);
});

 
test("WebFinger JRD responses expose CORS and filter requested relations", async () => {
  const response = webfingerJson({ subject: "acct:alice@api.flixnet.testagram.site" });
  assert.equal(response.status, 200);
  assert.equal(response.headers.get("content-type"), "application/jrd+json");
  assert.equal(response.headers.get("access-control-allow-origin"), "*");
  assert.equal(response.headers.get("vary"), "rel");
  const links = [
    { rel: "self", type: "application/activity+json", href: "https://api.flixnet.testagram.site/ap/actors/alice12345" },
    { rel: "http://webfinger.net/rel/profile-page", type: "text/html", href: "https://testagram.site/@alice" }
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
  assert.equal(body.openRegistrations, false);
  assert.deepEqual(body.usage, { users: { total: 3 }, localPosts: 11 });
  assert.equal(body.metadata.nodeName, "Testagram");
  assert.match(query, /federation_accounts/);
  assert.match(query, /federation_local_objects/);
  assert.match(query, /member_profile_controls/);
  assert.match(query, /COALESCE\(pc\.is_private, 0\) = 0/);
});
