import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const runtime = readFileSync("worker/federation.ts", "utf8");
const worker = readFileSync("worker/index.ts", "utf8");
const legacyImporter = readFileSync("worker/federated-media-ingestion.ts", "utf8");

assert.match(runtime, /Federated media stays on its originating server/);
assert.match(runtime, /return json\(\{error:.*\},410\)/);
assert.doesNotMatch(runtime, /enqueueFederatedMediaImportJobs/);
assert.doesNotMatch(runtime, /loadVerifiedImportedMedia/);
assert.doesNotMatch(worker, /dispatchFederatedMediaImportJobs/);
assert.doesNotMatch(worker, /reconcileFederatedMediaImportJobs/);
assert.doesNotMatch(worker, /deliverFederatedImageToBlogger/);
assert.match(legacyImporter, /export async function fetchBloggerImportImage/);
assert.match(runtime, /storage:"remote-reference",importRequired:false/);
assert.doesNotMatch(runtime, /CURATED_FEDERATION_INSTANCE_DOMAINS/);
assert.match(runtime, /User-directed discovery accepts public domains beyond the seed directory/);
assert.match(runtime, /isPublicFederationDomain/);
const discoveryStart = runtime.indexOf('if (path === "/api/federation/instances"');
const discoveryEnd = runtime.indexOf('if (path === "/api/federation/resolve"', discoveryStart);
assert.ok(discoveryStart >= 0 && discoveryEnd > discoveryStart, "authenticated instance discovery handler must be present");
const discoveryHandler = runtime.slice(discoveryStart, discoveryEnd);
assert.match(discoveryHandler, /services.current\(\)/);
assert.match(discoveryHandler, /rateLimitScoped/);
assert.match(discoveryHandler, /isPublicFederationDomain\(domain\)/);
assert.doesNotMatch(discoveryHandler, /CURATED_FEDERATION_INSTANCE_DOMAINS/);

console.log("Federated media rehosting is disabled; legacy importer is inert and no longer wired into the Worker.");
