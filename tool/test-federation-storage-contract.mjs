import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

const worker = await readFile(new URL('../worker/index.ts', import.meta.url), 'utf8');
const federation = await readFile(new URL('../worker/federation.ts', import.meta.url), 'utf8');
const settings = await readFile(new URL('../src/federation.tsx', import.meta.url), 'utf8');
const wrangler = await readFile(new URL('../wrangler.toml', import.meta.url), 'utf8');

const imageRoute = worker.slice(worker.indexOf('if(p.startsWith("/media/")'), worker.indexOf('if(p==="/api/upload"'));
assert.match(imageRoute, /storage_provider='blogger'/, 'media lookup must only resolve Blogger-backed assets');
assert.match(imageRoute, /cache-control":"no-store"/, 'Blogger image responses must not be persisted in Cloudflare cache');
assert.doesNotMatch(imageRoute, /caches\.default|cache\.put|cacheTtlByStatus/, 'media binaries must not be cached in Cloudflare');
assert.match(worker, /storage_provider\) VALUES\([\s\S]*?'blogger'/, 'media registry must record Blogger as the binary provider');
assert.match(worker, /Blogger API v3 does not document a supported binary media-upload operation[\s\S]*?},501\)/, 'unsupported binary upload must remain fail-closed until the isolated Blogger probe passes');
assert.doesNotMatch(wrangler, /r2_buckets|bucket_name\s*=|MEDIA_BUCKET/i, 'production Worker must not bind a Cloudflare R2 media bucket');
assert.match(federation, /INSERT OR IGNORE INTO federation_objects\(object_id,actor_url,attributed_to,content_html,content_text,canonical_url,published_at,in_reply_to,visibility,attachments_json\)/, 'inbound ActivityPub Create Notes must be persisted for feed injection');
assert.match(federation, /FROM federation_objects o JOIN federation_remote_actors a[\s\S]*?JOIN federation_follows f ON f\.remote_actor_url=o\.actor_url/, 'following timeline must read imported remote objects from D1');
assert.match(federation, /storage:"remote-reference",importRequired:true/, 'remote attachments must retain origin and import-required provenance');
assert.match(settings, /REMOTE MEDIA · Origin-hosted preview · Not yet imported into Blogger/, 'UI must distinguish remote previews from Blogger-imported media');
assert.match(settings, /Cloudflare R2 and D1 are not media-binary destinations/, 'UI must clearly state the Blogger-only binary policy');
console.log('Federation ingestion and Blogger-only media storage contract passed.');
