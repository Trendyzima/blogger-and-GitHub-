import assert from "node:assert/strict";
import fs from "node:fs";

const card = fs.readFileSync("src/federated-feed-card.tsx", "utf8");
const app = fs.readFileSync("src/main.tsx", "utf8");
const worker = fs.readFileSync("worker/index.ts", "utf8");
const runtime = fs.readFileSync("worker/federation.ts", "utf8");
const federationUi = fs.readFileSync("src/federation.tsx", "utf8");

assert.match(card, /function safeHttpsUrl/);
assert.match(card, /src=\{item\.url\}/);
assert.match(card, /ORIGIN-HOSTED MEDIA/);
assert.match(card, /does not import, proxy, cache or re-host these bytes/);
assert.doesNotMatch(card, /onImportMedia/);
assert.doesNotMatch(card, /Import media to Blogger/);
assert.doesNotMatch(card, /rightsConfirmed/);
assert.doesNotMatch(app, /importFederatedMedia/);
assert.doesNotMatch(app, /onImportMedia=/);
assert.doesNotMatch(app, /onImportStatus=/);
assert.doesNotMatch(app, /onVerifyNativeMedia=/);
assert.match(runtime, /Federated media stays on its originating server/);
assert.match(runtime, /return json\(\{error:.*\},410\)/);
assert.doesNotMatch(runtime, /loadVerifiedImportedMedia/);
assert.doesNotMatch(runtime, /applyVerifiedImportedMedia/);
assert.doesNotMatch(worker, /dispatchFederatedMediaImportJobs/);
assert.doesNotMatch(worker, /reconcileFederatedMediaImportJobs/);
assert.match(federationUi, /Fediverse instance discovery/);
assert.match(federationUi, /Discover instance/);
assert.match(federationUi, /Peer discovery is bounded to 15 suggestions per checked instance/);
assert.doesNotMatch(federationUi, /15 curated Fediverse instances/);
assert.match(federationUi, /Reachable now/);
assert.match(federationUi, /REMOTE ACTIVITYPUB IDENTITY/);
assert.match(federationUi, /Canonical actor:/);

console.log("Federated origin-media UI and no-rehosting contract: all checks passed");
