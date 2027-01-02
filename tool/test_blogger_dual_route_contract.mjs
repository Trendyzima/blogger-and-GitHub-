
import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { publishBloggerViaVps } from "../worker/video-ingest-vps.ts";

test("authenticated Main profile exposes the public OAuth audience required by direct Route 2", async () => {
  const worker = await readFile(new URL("../worker/index.ts", import.meta.url), "utf8");
  const start = worker.indexOf('if(p==="/api/me")');
  assert.ok(start >= 0, "Main /api/me route must exist");
  const nextRoute = worker.indexOf('\n if(p===', start + 1);
  const meRoute = worker.slice(start, nextRoute > start ? nextRoute : undefined);
  assert.match(worker, /function publicOAuthClientId\(env:Env\):string\|null/);
  assert.match(meRoute, /googleClientId:publicOAuthClientId\(e\)/);
  assert.match(meRoute, /googleSubject:bloggerOnboarding\?\.google_identity_verified_at/);
  assert.match(meRoute, /googleEmail:bloggerOnboarding\?\.google_identity_verified_at\?bloggerOnboarding\.google_email/);
  assert.doesNotMatch(meRoute, /BLOGGER_CLIENT_SECRET|client_secret/);
});


test("hybrid Blogger route signs the exact VPS publish request and preserves the shared operation key", async () => {
  const originalFetch = globalThis.fetch;
  let captured = null;
  globalThis.fetch = async (url, init) => {
    captured = { url: String(url), init };
    return new Response(JSON.stringify({
      id: "123456789012345",
      url: "https://owner.blogspot.com/2027/01/hybrid.html",
      title: "Hybrid post",
      draft: false,
      published: true,
      publishStatus: "succeeded"
    }), { status: 200, headers: { "content-type": "application/json" } });
  };
  try {
    const response = await publishBloggerViaVps({
      BLOGGER_PUBLISH_RELAY_ENABLED: "true",
      BLOGGER_PUBLISH_VPS_URL: "https://ingest.blueski.top/",
      BLOGGER_PUBLISH_ACCESS_CLIENT_ID: "publish-access-client-id",
      BLOGGER_PUBLISH_ACCESS_CLIENT_SECRET: "publish-access-client-secret",
      BLOGGER_PUBLISH_HMAC_KEY: "test-publish-hmac-key-with-more-than-thirty-two-bytes"
    }, {
      access_token: "short-lived-google-token",
      blog_id: "123456789012345",
      idempotency_key: "same-operation-key-123456789",
      title: "Hybrid post",
      content: "<p>Body</p>",
      labels: ["test"],
      draft: false,
      custom_metadata: JSON.stringify({ blueskiPublishKey: "same-operation-key-123456789" })
    });
    assert.equal(response.status, 200);
    assert.equal((await response.json()).publishStatus, "succeeded");
    assert.equal(captured.url, "https://ingest.blueski.top/v1/publish");
    assert.equal(captured.init.method, "POST");
    const body = JSON.parse(captured.init.body);
    assert.equal(body.idempotency_key, "same-operation-key-123456789");
    assert.equal(body.custom_metadata.includes("same-operation-key-123456789"), true);
    assert.ok(captured.init.headers["X-Testagram-Signature"]);
    assert.ok(captured.init.headers["X-Testagram-Nonce"]);
    assert.equal(captured.init.headers["CF-Access-Client-Id"], "publish-access-client-id");
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test("Blogger publishing and video-feed ingestion use isolated signing credentials", async () => {
  const worker = await readFile(new URL("../worker/video-ingest-vps.ts", import.meta.url), "utf8");
  const publishStart = worker.indexOf("export async function publishBloggerViaVps(");
  const publishEnd = worker.indexOf("\n}", publishStart);
  const videoStart = worker.indexOf("export async function requestVpsVideoManifest(");
  const videoEnd = worker.indexOf("\n}", videoStart);
  assert.ok(publishStart >= 0 && publishEnd > publishStart);
  assert.ok(videoStart >= 0 && videoEnd > videoStart);
  const publish = worker.slice(publishStart, publishEnd);
  const video = worker.slice(videoStart, videoEnd);
  assert.match(publish, /bloggerPublishAccessHeaders\(env, "POST", url\.pathname, body\)/);
  assert.doesNotMatch(publish, /(?<!bloggerPublish)accessHeaders\(env, "POST", url\.pathname, body\)/);
  assert.match(video, /accessHeaders\(env, "POST", url\.pathname, body\)/);
  assert.doesNotMatch(video, /bloggerPublishAccessHeaders\(env, "POST", url\.pathname, body\)/);
});

test("hybrid route rejects missing VPS configuration before any network request", async () => {
  await assert.rejects(() => publishBloggerViaVps({}, {
    access_token: "short-lived-google-token",
    blog_id: "123456789012345",
    idempotency_key: "same-operation-key-123456789",
    title: "Hybrid post",
    content: "<p>Body</p>",
    labels: [],
    draft: false,
    custom_metadata: "{}"
  }), /vps_publish_not_configured/);
});

test("hybrid and direct routes share one Blogger custom-metadata operation key", async () => {
  const [worker, direct, composer, transport] = await Promise.all([
    readFile(new URL("../worker/index.ts", import.meta.url), "utf8"),
    readFile(new URL("../src/blogger-direct.ts", import.meta.url), "utf8"),
    readFile(new URL("../src/main.tsx", import.meta.url), "utf8"),
    readFile(new URL("../worker/video-ingest-vps.ts", import.meta.url), "utf8")
  ]);
  assert.match(worker, /root\.blueskiPublishKey=idempotencyKey/);
  assert.match(worker, /publishBloggerViaVps\(e/);
  assert.match(worker, /googleSubject:bloggerOnboarding\?\.google_identity_verified_at/);
  assert.match(worker, /BLOGGER_PUBLISH_RELAY_ENABLED/);
  assert.match(worker, /BLOGGER_PUBLISH_ACCESS_CLIENT_ID/);
  assert.match(worker, /BLOGGER_PUBLISH_HMAC_KEY/);
  assert.match(transport, /bloggerPublishEndpoint\(env, "\/v1\/publish"\)/);
  assert.match(direct, /blueskiPublishKey: key/);
  assert.match(composer, /failureStage==="hybrid_admission"/);
  assert.match(composer, /failureStage==="relay_unavailable"/);
  assert.match(composer, /direct-admit/);
  assert.match(composer, /direct-provider-claim/);
  assert.match(composer, /providerStarted!==true/);
  assert.match(direct, /options\.allowInsert === false/);
  assert.match(direct, /options\.beforeInsert/);
  assert.match(worker, /p==="\/api\/posts\/direct-provider-claim"/);
  assert.match(worker, /failureStage:"direct_provider_started"/);
  assert.match(composer, /labels:\[admission\.publishMarker,\.\.\.postPayload\.labels\.slice\(0,19\)\]/);
  assert.match(worker, /p==="\/api\/posts\/direct-admit"/);
  assert.match(worker, /failureStage:"direct_admission"/);
  assert.match(composer, /r\.json\(\)\.catch\(\(\)=>\(\{\}\)\)/);
  assert.match(composer, /r\.status===429&&d\.failureStage==="hybrid_admission"/);
  assert.match(composer, /failureStage==="relay_unavailable"/);
  assert.doesNotMatch(composer, /canUseDirectRoute[^;]*!d\.failureStage/);
  assert.doesNotMatch(composer, /canUseDirectRoute[^;]*publishStatus==="unknown"/);
});

test("direct Blogger success is verified and committed to the canonical Main ledger", async () => {
  const [worker, composer] = await Promise.all([
    readFile(new URL("../worker/index.ts", import.meta.url), "utf8"),
    readFile(new URL("../src/main.tsx", import.meta.url), "utf8")
  ]);
  assert.match(worker, /p==="\/api\/posts\/direct-reconcile"/);
  assert.match(worker, /lookup\.searchParams\.set\("status",b\.draft\?"DRAFT":"LIVE"\)/);
  assert.doesNotMatch(worker, /lookup\.searchParams\.set\("status",b\.draft\?"draft":"live"\)/);
  assert.match(worker, /attempt\.owner_id!==me\.id\|\|attempt\.blog_id!==blogId/);
  assert.match(worker, /const hybridAdmission=/);
  assert.match(worker, /const directAdmission=\["processing","unknown"\]\.includes\(attempt\.status\)&&failureEvidence\?\.route==="direct"/);
  assert.match(worker, /p==="\/api\/posts\/direct-admit"/);
  assert.match(worker, /failureEvidence\?\.failureStage/);
  assert.match(worker, /directReceiptHash=await digest/);
  assert.match(worker, /verifiedReceiptHash!==failureEvidence\.receiptHash/);
  assert.match(composer, /content:postPayload\.content\.trim\(\)/);
  assert.match(worker, /response_json=NULL,updated_at=\?/);
  assert.match(worker, /response_json=\?,updated_at=\?/);
  assert.match(worker, /status=\? AND response_json=\?/);
  assert.equal((worker.match(/WHERE changes\(\)=1 AND EXISTS\(SELECT 1 FROM publish_requests/g) || []).length, 3);
  assert.match(worker, /metadata\.blueskiPublishKey!==idempotencyKey/);
  assert.match(worker, /status='succeeded',response_json=/);
  assert.match(worker, /INSERT INTO blogger_post_owners[^\n]*SELECT/);
  assert.match(worker, /INSERT INTO blogger_public_posts[^\n]*SELECT/);
  assert.match(worker, /status===\"succeeded\"&&attempt\.response_json/);
  assert.match(composer, /\/api\/posts\/direct-reconcile/);
  assert.match(composer, /postId:directResult\.post\.id/);
  assert.match(composer, /idempotencyKey:publishAttempt\.key/);
});

test("relay throttling is recoverable but Blogger provider failures are not reclassified as relay failures", async () => {
  const worker = await readFile(new URL("../worker/index.ts", import.meta.url), "utf8");
  const transport = await readFile(new URL("../worker/video-ingest-vps.ts", import.meta.url), "utf8");
  assert.match(worker, /const providerFailure=result\.failureStage==="provider"/);
  assert.match(worker, /\[401,403,404\]\.includes\(posted\.status\)&&!providerFailure/);
  assert.match(worker, /\(posted\.status===429&&!providerFailure\)/);
  assert.match(worker, /failureStage:"relay_unavailable"/);
  assert.match(transport, /failureStage: "relay"/);
});

test("provider quota failures and ambiguous hybrid outcomes do not automatically race a direct insert", async () => {
  const [worker, composer] = await Promise.all([
    readFile(new URL("../worker/index.ts", import.meta.url), "utf8"),
    readFile(new URL("../src/main.tsx", import.meta.url), "utf8")
  ]);
  assert.match(worker, /failureStage:"provider"/);
  assert.match(worker, /publishStatus:"unknown"/);
  assert.match(composer, /d\.failureStage==="hybrid_admission"/);
  assert.match(composer, /d\.failureStage==="relay_unavailable"/);
  assert.match(composer, /r\.status===429&&d\.route==="direct"&&d\.failureStage==="provider"/, "only a previously recorded direct-provider quota rejection may resume Route Two");
  assert.doesNotMatch(composer, /r\.status===429&&d\.failureStage==="provider"\s*\)/, "a hybrid Blogger-provider quota rejection must never switch transports");
});

test("direct provider failures are durably fenced and pending receipts retain the same operation key", async () => {
  const [composer, direct] = await Promise.all([
    readFile(new URL("../src/main.tsx", import.meta.url), "utf8"),
    readFile(new URL("../src/blogger-direct.ts", import.meta.url), "utf8"),
  ]);
  assert.match(direct, /recordProviderFailure\?: \(statusCode: number\) => Promise<void>/);
  assert.match(direct, /method === "POST" && response\.status >= 400 && response\.status < 500/);
  assert.match(direct, /response\.status !== 408 && recordProviderFailure/);
  assert.match(composer, /recordProviderFailure:async providerStatus/);
  assert.match(composer, /\/api\/posts\/direct-provider-failure/);
  assert.match(composer, /Number\(d\.upstreamStatus\)===429/);
  const start = composer.indexOf("let receiptPending=false;");
  const end = composer.indexOf("return;", start);
  assert.ok(start >= 0 && end > start);
  const flow = composer.slice(start, end);
  assert.match(flow, /if\(receiptPending\)/);
  assert.match(flow, /Keep the original payload and operation key/);
  assert.ok(flow.indexOf("if(receiptPending)") < flow.indexOf("localStorage.removeItem(publishStorageKey)"), "do not clear the operation key until Main commits the canonical receipt");
});
