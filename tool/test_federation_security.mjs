import test from "node:test";
import assert from "node:assert/strict";
import { ACTIVITYPUB_POST_CONTENT_TYPE, activityResponseContentType, discoverFederationInstance, handleFederationRequest, isActivityPubContentType, readBoundedRequestBody, isPublicFederationDnsAddress, resolveRemoteHostPublicly } from "../worker/federation.ts";
import { readFileSync } from "node:fs";

const federationWorker = readFileSync(new URL("../worker/federation.ts", import.meta.url), "utf8");
const federationSettings = readFileSync(new URL("../src/federation.tsx", import.meta.url), "utf8");
import { signHttpRequest, verifyHttpSignature } from "@testagram/federation";

function dnsFixtureResponse(url) {
  if (!url.startsWith("https://cloudflare-dns.com/dns-query?")) return null;
  const type = new URL(url).searchParams.get("type");
  const Answer = type === "AAAA"
    ? [{ type: 28, data: "2606:4700:4700::1111", TTL: 30 }]
    : [{ type: 1, data: "93.184.216.34", TTL: 30 }];
  return new Response(JSON.stringify({ Status: 0, Answer }), {
    status: 200, headers: { "content-type": "application/dns-json" }
  });
}

test("DNS address classification rejects private, reserved, mapped and documentation ranges", () => {
  for (const address of ["93.184.216.34","1.1.1.1","2606:4700:4700::1111","2001:4860:4860::8888"]) {
    assert.equal(isPublicFederationDnsAddress(address), true, address);
  }
  for (const address of [
    "0.0.0.0","10.0.0.1","100.64.0.1","127.0.0.1","169.254.169.254","172.16.0.1",
    "192.0.2.1","192.168.1.1","198.18.0.1","198.51.100.1","203.0.113.1","224.0.0.1","240.0.0.1",
    "::","::1","::ffff:127.0.0.1","fc00::1","fe80::1","ff02::1","2001:db8::1","2002:0808:0808::1","3fff::1"
  ]) assert.equal(isPublicFederationDnsAddress(address), false, address);
});

test("remote DNS preflight validates every A and AAAA answer and fails closed", async () => {
  const mockResolver = (answers) =>
    async (input) => {
      const type=new URL(String(input)).searchParams.get("type");
      const Status=type==="A"?(answers.statusA??0):(answers.statusAAAA??0);
      const Answer=(type==="A"?answers.A:answers.AAAA)||[];
      return new Response(JSON.stringify({Status,Answer}),{status:200,headers:{"content-type":"application/dns-json"}});
    };
  const publicResult=await resolveRemoteHostPublicly("public-dns-fixture.example.net",mockResolver({
    A:[{type:1,data:"93.184.216.34",TTL:60}],
    AAAA:[{type:28,data:"2606:4700:4700::1111",TTL:60}]
  }));
  assert.deepEqual(publicResult.addresses,["93.184.216.34","2606:4700:4700::1111"]);
  await assert.rejects(
    () => resolveRemoteHostPublicly("private-a-fixture.example.net",mockResolver({
      A:[{type:1,data:"10.0.0.8",TTL:60}],AAAA:[]
    })),
    /private or reserved address/
  );
  await assert.rejects(
    () => resolveRemoteHostPublicly("mixed-aaaa-fixture.example.net",mockResolver({
      A:[{type:1,data:"93.184.216.34",TTL:60}],AAAA:[{type:28,data:"fd00::8",TTL:60}]
    })),
    /private or reserved address/
  );
  await assert.rejects(
    () => resolveRemoteHostPublicly("nxdomain-fixture.example.net",mockResolver({
      A:[],AAAA:[],statusA:3,statusAAAA:3
    })),
    /did not resolve cleanly/
  );
  await assert.rejects(
    () => resolveRemoteHostPublicly("empty-dns-fixture.example.net",mockResolver({A:[],AAAA:[]})),
    /no public A or AAAA address/
  );
  await assert.rejects(
    () => resolveRemoteHostPublicly("bad-family-fixture.example.net",mockResolver({
      A:[{type:1,data:"2606:4700:4700::1111",TTL:60}],AAAA:[]
    })),
    /address family did not match/
  );
});

test("all untrusted federation fetch paths preflight DNS and retain manual redirects", () => {
  assert.match(federationWorker,/await resolveRemoteHostPublicly\(new URL\(url\)\.hostname\)/);
  assert.match(federationWorker,/await resolveRemoteHostPublicly\(new URL\(inbox\)\.hostname\)/);
  assert.match(federationWorker,/redirect: "manual"/);
  const fetchJsonStart=federationWorker.indexOf("async function fetchJson(");
  const fetchJsonEnd=federationWorker.indexOf("async function resolveRemoteActor",fetchJsonStart);
  assert.ok(fetchJsonStart>=0&&fetchJsonEnd>fetchJsonStart,"shared remote JSON fetch helper must be present");
  const fetchJsonSource=federationWorker.slice(fetchJsonStart,fetchJsonEnd);
  assert.match(fetchJsonSource,/await resolveRemoteHostPublicly\(new URL\(url\)\.hostname\)/);
  assert.match(fetchJsonSource,/redirect:\s*"manual"/);
  assert.match(fetchJsonSource,/if \(!response\.ok\)/);
});

test("bounded request reader accepts bodies within the exact byte limit", async () => {
  const body = new Uint8Array([1, 2, 3, 4]);
  const request = new Request("https://blueski.top/inbox", { method: "POST", body });
  assert.deepEqual(await readBoundedRequestBody(request, 4), body);
});

test("bounded request reader cancels chunked bodies as soon as they exceed the limit", async () => {
  let cancelled = false;
  const stream = new ReadableStream({
    start(controller) {
      controller.enqueue(new Uint8Array([1, 2, 3]));
      controller.enqueue(new Uint8Array([4, 5, 6]));
      controller.enqueue(new Uint8Array([7, 8, 9]));
    },
    cancel() { cancelled = true; }
  });
  const request = { headers: new Headers(), body: stream };
  await assert.rejects(() => readBoundedRequestBody(request, 5), /too large/);
  assert.equal(cancelled, true);
});

test("bounded request reader rejects oversized declared bodies before reading", async () => {
  let cancelled = false;
  const stream = new ReadableStream({ cancel() { cancelled = true; } });
  const request = { headers: new Headers({ "content-length": "999999" }), body: stream };
  await assert.rejects(() => readBoundedRequestBody(request, 10), /too large/);
  assert.equal(cancelled, true);
});

test("bounded request reader rejects malformed or mismatched Content-Length", async () => {
  const invalid = { headers: new Headers({ "content-length": "-1" }), body: new ReadableStream() };
  await assert.rejects(() => readBoundedRequestBody(invalid, 10), /Content-Length/);
  const mismatch = { headers: new Headers({ "content-length": "2" }), body: new ReadableStream({
    start(controller) { controller.enqueue(new Uint8Array([1, 2, 3])); controller.close(); }
  }) };
  await assert.rejects(() => readBoundedRequestBody(mismatch, 10), /does not match/);
});


test("Authorized Fetch GET signatures verify with an empty request body", async () => {
  const pair = await crypto.subtle.generateKey({
    name: "RSASSA-PKCS1-v1_5", modulusLength: 2048, publicExponent: new Uint8Array([1,0,1]), hash: "SHA-256"
  }, true, ["sign", "verify"]);
  const toPem = (bytes, label) => `-----BEGIN ${label}-----\n${btoa(String.fromCharCode(...new Uint8Array(bytes))).match(/.{1,64}/g).join("\n")}\n-----END ${label}-----`;
  const privateKeyPem = toPem(await crypto.subtle.exportKey("pkcs8", pair.privateKey), "PRIVATE KEY");
  const publicKeyPem = toPem(await crypto.subtle.exportKey("spki", pair.publicKey), "PUBLIC KEY");
  const url = "https://mastodon.social/users/authorized-fetch";
  const signed = await signHttpRequest({url,method:"GET",bodyBytes:new Uint8Array(),keyId:"https://api.blueski.top/ap/actors/member-1#main-key",privateKeyPem});
  const request = new Request(url,{method:"GET",headers:{Host:"mastodon.social",Date:signed.date,Signature:signed.signature}});
  const verified = await verifyHttpSignature({request,bodyBytes:new Uint8Array(),publicKeyPem});
  assert.equal(verified.valid,true);
  assert.equal(verified.actorId,"https://api.blueski.top/ap/actors/member-1");
});

 
test("ActivityPub inbox accepts protocol media types and rejects generic JSON", () => {
  assert.equal(isActivityPubContentType("application/activity+json"), true);
  assert.equal(isActivityPubContentType("application/activity+json; charset=utf-8"), true);
  assert.equal(isActivityPubContentType('application/ld+json; profile="https://www.w3.org/ns/activitystreams"'), true);
  assert.equal(isActivityPubContentType("application/ld+json; charset=utf-8; profile=https://www.w3.org/ns/activitystreams"), true);
  assert.equal(isActivityPubContentType("application/ld+json"), false);
  assert.equal(isActivityPubContentType("application/json"), false);
  assert.equal(isActivityPubContentType(null), false);
});

 
test("outbound ActivityPub deliveries use the normative JSON-LD ActivityStreams media type", () => {
  assert.equal(ACTIVITYPUB_POST_CONTENT_TYPE, 'application/ld+json; profile="https://www.w3.org/ns/activitystreams"');
  assert.ok(federationWorker.includes('"content-type":ACTIVITYPUB_POST_CONTENT_TYPE'));
  assert.equal((federationWorker.match(/"content-type":ACTIVITYPUB_POST_CONTENT_TYPE/g) || []).length, 2, "legacy-signature and RFC 9421 deliveries must use the same protocol media type");
});

 
test("ActivityPub GET responses honor the profiled JSON-LD Accept media type", () => {
  assert.equal(activityResponseContentType('application/ld+json; profile="https://www.w3.org/ns/activitystreams"'), ACTIVITYPUB_POST_CONTENT_TYPE);
  assert.equal(activityResponseContentType("application/activity+json"), "application/activity+json");
  assert.equal(activityResponseContentType("application/activity+json, application/ld+json; profile=\"https://www.w3.org/ns/activitystreams\""), ACTIVITYPUB_POST_CONTENT_TYPE);
  assert.equal(activityResponseContentType(null), "application/activity+json");
  assert.ok(federationWorker.includes('accept = ACTIVITYPUB_POST_CONTENT_TYPE + ", " + ACTIVITY_JSON + ", application/json"'));
  assert.ok(federationWorker.includes("const headers = new Headers({ accept });"));
  assert.ok(federationWorker.includes("function activityJson(value: unknown, accept: string | null, status = 200)"));
  assert.ok(federationWorker.includes('headers.set("vary", "Accept")'));
  assert.ok(federationWorker.includes("if (!collection) {"), "actor response branch must remain explicit");
  assert.ok(federationWorker.includes("cachePublicDiscoveryResponse(request, activityJson(actor, accept)"), "public actor responses must use the short-lived Accept-aware edge cache");
  assert.ok(federationWorker.includes('type:"OrderedCollection", totalItems:items.length, orderedItems:items }, request.headers.get("accept"))'));
  assert.ok(federationWorker.includes('totalItems:(rows.results||[]).length, orderedItems:(rows.results||[]).map(x=>JSON.parse(x.activity_json || "{}")) }, request.headers.get("accept"))'));
});

test("ActivityPub inbox GET is write-only and advertises its accepted method", () => {
  assert.ok(federationWorker.includes('headers.set("allow", "POST")'));
  assert.ok(federationWorker.includes('if (collection === "inbox")'));
});

test("remote actor resolution requests WebFinger JRD and validates Mastodon/Misskey actor identity", async () => {
  const originalFetch = globalThis.fetch;
  const requests = [];
  const actors = {
    "mastodon.social": {
      id: "https://mastodon.social/users/alice",
      type: "Person",
      preferredUsername: "alice",
      inbox: "https://mastodon.social/users/alice/inbox",
      endpoints: { sharedInbox: "https://mastodon.social/inbox" },
      publicKey: { id: "https://mastodon.social/users/alice#main-key", owner: "https://mastodon.social/users/alice", publicKeyPem: "-----BEGIN PUBLIC KEY-----\\nfixture\\n-----END PUBLIC KEY-----" },
      url: "https://mastodon.social/@alice"
    },
    "misskey.io": {
      id: "https://misskey.io/users/alice123",
      type: "Person",
      preferredUsername: "alice",
      inbox: "https://misskey.io/users/alice123/inbox",
      publicKey: { id: "https://misskey.io/users/alice123#main-key", owner: "https://misskey.io/users/alice123", publicKeyPem: "-----BEGIN PUBLIC KEY-----\\nfixture\\n-----END PUBLIC KEY-----" },
      url: "https://misskey.io/@alice"
    }
  };
  globalThis.fetch = async (input, init = {}) => {
    const url = String(input);
    const dnsResponse = dnsFixtureResponse(url);
    if (dnsResponse) return dnsResponse;
    requests.push({ url, accept: new Headers(init.headers).get("accept") });
    const domain = new URL(url).hostname;
    const actor = actors[domain];
    if (url.includes("/.well-known/webfinger")) {
      const resource = new URL(url).searchParams.get("resource");
      return new Response(JSON.stringify({
        subject: domain === "spoof.social" ? "acct:mallory@spoof.social" : resource,
        links: [{ rel: "self", type: "application/activity+json", href: actor?.id || "https://spoof.social/users/mallory" }]
      }), { headers: { "content-type": "application/jrd+json" } });
    }
    if (actor && url === actor.id) {
      return new Response(JSON.stringify(actor), { headers: { "content-type": "application/activity+json" } });
    }
    throw new Error("Unexpected remote fetch: " + url);
  };
  try {
    for (const [handle, expectedActor] of [
      ["alice@mastodon.social", actors["mastodon.social"]],
      ["alice@misskey.io", actors["misskey.io"]]
    ]) {
      const response = await handleFederationRequest(
        new Request("https://api.testagram.example/api/federation/resolve?handle=" + encodeURIComponent(handle)),
        {},
        { current: async () => null }
      );
      assert.equal(response?.status, 200);
      const result = await response.json();
      assert.equal(result.actorUrl, expectedActor.id);
      assert.equal(result.profileUrl, expectedActor.url);
    }
    const mismatchedSubject = await handleFederationRequest(
      new Request("https://api.testagram.example/api/federation/resolve?handle=alice%40spoof.social"),
      {},
      { current: async () => null }
    );
    assert.equal(mismatchedSubject?.status, 404, "a JRD subject for another account must be rejected");
    assert.ok(!requests.some(item => item.url === "https://spoof.social/users/mallory"),
      "a mismatched WebFinger subject must be rejected before actor dereferencing");
    const webfingerRequests = requests.filter(item => item.url.includes("/.well-known/webfinger"));
    assert.equal(webfingerRequests.length, 3);
    assert.ok(webfingerRequests.every(item => item.accept.includes("application/jrd+json")),
      "WebFinger requests must advertise RFC 7033 JRD");
    const actorRequests = requests.filter(item => !item.url.includes("/.well-known/webfinger"));
    assert.equal(actorRequests.length, 2);
    assert.ok(actorRequests.every(item => item.accept.includes("application/activity+json")),
      "actor dereferencing must advertise ActivityPub JSON");
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test("Mastodon instance discovery is bounded, authenticated, and reads public instance metadata", () => {
  assert.ok(federationWorker.includes('path === "/api/federation/instances"'));
  assert.ok(federationWorker.includes('federation-instance-discovery:'));
  assert.ok(federationWorker.includes('base+"api/v2/instance"'));
  assert.ok(federationWorker.includes('base+"api/v1/instance"'));
  assert.ok(federationWorker.includes('base+".well-known/nodeinfo"'));
  assert.ok(federationWorker.includes('base+"api/v1/instance/peers"'));
  assert.ok(federationWorker.includes('redirect: "manual"'));
  assert.ok(federationWorker.includes('slice(0,15)'));
  assert.ok(federationSettings.includes("CURATED_INSTANCE_CANDIDATES"),"retain the starter-instance suggestions manifest in the UI");
  assert.ok(!federationWorker.includes("if(!SEED_FEDERATION_INSTANCE_DOMAINS.includes(domain))"),"the starter list must not gate explicit instance discovery");
  assert.ok(federationWorker.includes("isPublicFederationDomain(domain)"),"every explicit instance lookup must pass public-domain validation");
  assert.ok(federationSettings.includes("instanceCandidates"),"safe peer suggestions must be rendered in the instance directory");
  assert.ok(federationSettings.includes("Discovered peer"),"peer instances must be distinguishable from starter candidates");
  assert.ok(federationWorker.includes('valid public instance domain'));
});

test("Mastodon discovery rejects IP literals, malformed domains and local hostnames", async () => {
  await assert.rejects(() => discoverFederationInstance("8.8.8.8"), /valid public instance domain|IP literals|DNS hostnames/);
  await assert.rejects(() => discoverFederationInstance("localhost"), /valid public instance domain|Unsafe remote hostname/);
  await assert.rejects(() => discoverFederationInstance("bad_domain.example"), /valid public instance domain|Unsafe remote hostname/);
  await assert.rejects(() => discoverFederationInstance("service.example"), /valid public instance domain|Unsafe remote hostname/, "RFC 2606 example domains are reserved and must never be probed");
  await assert.rejects(() => discoverFederationInstance("user@example.social"), /Enter an instance domain/);
});

test("an explicitly entered non-seed public instance is discoverable without peer crawling", async () => {
  const originalFetch = globalThis.fetch;
  const requests = [];
  globalThis.fetch = async input => {
    const url = String(input);
    const dnsResponse = dnsFixtureResponse(url);
    if (dnsResponse) return dnsResponse;
    requests.push(url);
    if (url.endsWith("/api/v2/instance")) return new Response(JSON.stringify({
      domain:"peer.social", title:"Peer Social", description:"Public instance"
    }), {headers:{"content-type":"application/json"}});
    if (url.endsWith("/.well-known/nodeinfo")) return new Response(JSON.stringify({links:[]}),
      {headers:{"content-type":"application/json"}});
    if (url.endsWith("/api/v1/instance/peers")) return new Response(JSON.stringify(["other.social"]),
      {headers:{"content-type":"application/json"}});
    throw new Error("Unexpected non-seed discovery request: "+url);
  };
  try {
    const direct = await discoverFederationInstance("peer.social");
    assert.equal(direct.domain,"peer.social");
    assert.equal(direct.title,"Peer Social");
    assert.ok(requests.every(url=>new URL(url).hostname==="peer.social"),
      "all metadata requests must stay on the explicitly selected instance");
    assert.equal(requests.some(url=>new URL(url).hostname==="other.social"),false,
      "peer metadata must never be recursively crawled or probed without a separate user selection");

    const response = await handleFederationRequest(
      new Request("https://api.testagram.example/api/federation/instances?domain=peer.social"),
      {},
      {current:async()=>({id:"member-1",display_name:"Member"}),rateLimitScoped:async()=>false}
    );
    assert.equal(response?.status,200);
    assert.equal((await response.json()).instance.domain,"peer.social");
  } finally { globalThis.fetch = originalFetch; }
});

test("an explicitly selected non-starter public peer can be discovered without recursive crawling", async () => {
  const originalFetch = globalThis.fetch;
  const requests = [];
  globalThis.fetch = async input => {
    const url = String(input);
    const dnsResponse = dnsFixtureResponse(url);
    if (dnsResponse) return dnsResponse;
    requests.push(url);
    if (url.endsWith("/api/v2/instance")) return new Response(JSON.stringify({
      domain:"peer.social", title:"Peer Social", version:"4.4.0"
    }), {headers:{"content-type":"application/json"}});
    return new Response("{}", {status:404,headers:{"content-type":"application/json"}});
  };
  try {
    const direct = await discoverFederationInstance("peer.social");
    assert.equal(direct.domain,"peer.social");
    const response = await handleFederationRequest(
      new Request("https://api.testagram.example/api/federation/instances?domain=peer.social"),
      {},
      {current:async()=>({id:"member-1",display_name:"Member"}),rateLimitScoped:async()=>false}
    );
    assert.equal(response?.status,200);
    const payload = await response.json();
    assert.equal(payload.instance.domain,"peer.social");
    assert.ok(requests.every(url=>new URL(url).hostname==="peer.social"));
  } finally { globalThis.fetch = originalFetch; }
});

test("Mastodon discovery reads instance metadata and exposes bounded safe peer domains without crawling them", async () => {
  const originalFetch = globalThis.fetch;
  const requests = [];
  globalThis.fetch = async (input) => {
    const url = String(input);
    const dnsResponse = dnsFixtureResponse(url);
    if (dnsResponse) return dnsResponse;
    requests.push(url);
    if (url.endsWith("/api/v2/instance")) return new Response(JSON.stringify({
      domain:"mastodon.social", title:"Mastodon Example", description:"<p>Public server</p>",
      usage:{users:{active_month:300}}, version:"4.3.0", languages:["en"]
    }), {headers:{"content-type":"application/json"}});
    if (url.endsWith("/.well-known/nodeinfo")) return new Response(JSON.stringify({links:[
      {rel:"https://attacker.example/nodeinfo",href:"https://attacker.example/nodeinfo"},
      {rel:"http://nodeinfo.diaspora.software/ns/schema/2.1",href:"https://mastodon.social/nodeinfo/2.1"}
    ]}), {headers:{"content-type":"application/json"}});
    if (url.endsWith("/nodeinfo/2.1")) return new Response(JSON.stringify({
      software:{name:"mastodon",version:"4.3.0"},metadata:{nodeName:"Mastodon Example"}
    }), {headers:{"content-type":"application/json"}});
    if (url.endsWith("/api/v1/instance/peers")) return new Response(JSON.stringify([
      "misskey.io","peer.social","localhost","127.0.0.1","bad_domain.example","another-peer.org"
    ]), {headers:{"content-type":"application/json"}});
    throw new Error("Unexpected discovery request: "+url);
  };
  try {
    const result = await discoverFederationInstance("mastodon.social");
    assert.equal(result.domain,"mastodon.social");
    assert.equal(result.software,"mastodon");
    assert.equal(result.users,null,"Mastodon v2 does not expose the legacy v1 total-user counter");
    assert.equal(result.activeMonth,300,"Mastodon v2 usage.users.active_month must be normalized");
    assert.equal(result.statuses,null,"Do not invent a v2 status count");
    assert.equal(result.description,"Public server");
    assert.deepEqual(result.peers,["misskey.io","peer.social","another-peer.org"],"safe public peers outside the starter list must remain discoverable");
    assert.ok(requests.every(url=>new URL(url).hostname==="mastodon.social"));
    assert.ok(!requests.some(url=>url.includes("attacker.example")));
  } finally { globalThis.fetch = originalFetch; }
});

test("Instance discovery is available to signed-in users before they enable their own federated identity", () => {
  const discovery = federationSettings.indexOf('federation-instance-discovery');
  const enableGate = federationSettings.indexOf("{settings?.enabled&&<>");
  assert.ok(discovery >= 0 && enableGate >= 0 && discovery < enableGate);
});

test("Mastodon instance discovery route enforces authentication, scoped rate limits and valid public domains", async () => {
  const unauthenticated = await handleFederationRequest(
    new Request("https://api.testagram.example/api/federation/instances?domain=mastodon.social"),
    {},
    {current:async()=>null}
  );
  assert.equal(unauthenticated?.status,401);
  const throttled = await handleFederationRequest(
    new Request("https://api.testagram.example/api/federation/instances?domain=mastodon.social"),
    {},
    {current:async()=>({id:"member-1",display_name:"Member"}),rateLimitScoped:async()=>true}
  );
  assert.equal(throttled?.status,429);
  const invalidDomain = await handleFederationRequest(
    new Request("https://api.testagram.example/api/federation/instances?domain=127.0.0.1"),
    {},
    {current:async()=>({id:"member-1",display_name:"Member"}),rateLimitScoped:async()=>false}
  );
  assert.equal(invalidDomain?.status,400);
  const missingDomain = await handleFederationRequest(
    new Request("https://api.testagram.example/api/federation/instances"),
    {},
    {current:async()=>({id:"member-1",display_name:"Member"}),rateLimitScoped:async()=>false}
  );
  assert.equal(missingDomain?.status,400);
});
