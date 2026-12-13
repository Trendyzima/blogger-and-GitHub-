import assert from "node:assert/strict";
import fs from "node:fs";

const card = fs.readFileSync("src/federated-feed-card.tsx", "utf8");
const app = fs.readFileSync("src/main.tsx", "utf8");
const worker = fs.readFileSync("worker/index.ts", "utf8");
const runtime = fs.readFileSync("worker/federation.ts", "utf8");
const ingestion = fs.readFileSync("worker/federated-media-ingestion.ts", "utf8");
const policy = fs.readFileSync("docs/FEDIVERSE_MEDIA_INGESTION.md", "utf8");

assert.match(card, /I have permission to redistribute and re-host this media/);
assert.match(card, /Import media to Blogger/);
assert.match(card, /onImportMedia\(post, true\)/);
assert.match(app, /\/api\/federation\/media\/import/);
assert.match(app, /rightsConfirmed/);
assert.match(app, /\/api\/federation\/media\/import-status/);
assert.match(card, /useEffect/);
assert.match(card, /Blogger verification in progress/);
assert.match(card, /Blogger-hosted attachment\(s\) verified/);
assert.match(runtime, /\/api\/federation\/media\/import-status/);
assert.match(runtime, /\/api\/federation\/media\/import/);
assert.match(runtime, /loadVerifiedImportedMedia/);
assert.match(runtime, /applyVerifiedImportedMedia/);
assert.match(runtime, /storage:"blogger",importRequired:false,importStatus:"verified"/);
assert.match(ingestion, /source_media_url=\? AND source_media_type=\?/);
assert.match(ingestion, /redirect:\s*"error"/);
assert.match(ingestion, /BLOGGER_MAIL2BLOGGER_MAX_BYTES/);
assert.match(ingestion, /rights_confirmed_at IS NOT NULL/);
assert.match(ingestion, /isBloggerMediaUrl\(String\(row\.media_url/);
assert.match(ingestion, /reconcileFederatedMediaImportJobs/);
assert.match(worker, /async function reconcileFederatedBloggerUploads/);
assert.match(worker, /f\.status='uploading' AND u\.ingestion_method='mail2blogger'/);
assert.match(worker, /reconcileMail2BloggerUploadJob\(e,String\(row\.owner_id\),token,row\)/);
assert.match(worker, /reconcileFederatedBloggerUploads\(e\)/);
assert.match(policy, /Never persist media bytes in D1, KV, Durable Objects, Cache API, R2 or Worker static assets/);
assert.match(policy, /Followers-only, private, encrypted, direct-message, private-community/);

console.log("Fediverse media import UI and runtime contract: all checks passed");
