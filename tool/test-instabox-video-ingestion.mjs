import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const source = readFileSync(new URL("../worker/index.ts", import.meta.url), "utf8");
const sourcesRouteStart = source.indexOf('if(p==="/api/internal/video-discovery/sources"&&r.method==="GET"){');\nconst routeStart = source.indexOf('if(p==="/api/internal/video-discovery/candidates"&&r.method==="POST"){');
const routeEnd = source.indexOf('if(p==="/api/videos/sync"&&r.method==="POST"){', routeStart);
assert.notEqual(sourcesRouteStart, -1, "Main must expose the authenticated source-list route");\nassert.notEqual(routeStart, -1, "Main must expose the internal candidate-ingestion route");
assert.ok(routeEnd > routeStart, "internal route must end before the member-facing manual sync route");
const route = source.slice(routeStart, routeEnd);

assert.ok(source.includes("VIDEO_INGESTION_TOKEN?:string"), "worker token must be a server-side binding");\nassert.ok(source.includes("async function isAuthorizedVideoIngestionRequest"), "both internal worker routes must share the server-side token verifier");\nassert.ok(source.includes("blogger_video_sync_state sync_state"), "source selection must rotate by Main sync checkpoint to avoid starving later blogs");\nassert.ok(source.includes("sources.push({blog_id:row.blog_id,feed_url:feedUrl.toString()})"), "source list must expose only blog IDs and public Atom feed URLs");
assert.ok(route.includes('r.headers.get("authorization")'), "worker route must require bearer authorization");
assert.ok(route.includes('crypto.subtle.digest("SHA-256"'), "bearer comparison must not use a plain early-exit string comparison");
assert.ok(route.includes("readBoundedRequestBody(r,256*1024)"), "request body must be bounded");
assert.ok(route.includes('payload?.schema!=="testagram.video-discovery-candidates.v1"'), "unknown candidate schema must fail closed");
assert.ok(route.includes("payload.media_bytes_downloaded!==0"), "worker must not submit copied media bytes");
assert.ok(route.includes("connected_blogs cb JOIN oauth_credentials oc"), "Main must resolve candidate blog IDs against connected member grants");
assert.ok(route.includes("upper(cb.role) IN ('ADMIN','AUTHOR')"), "Main must require a writable Blogger role");
assert.ok(route.includes("COALESCE(privacy.is_private,0)=0"), "private profiles must not enter public discovery");
assert.ok(route.includes("syncPublicCreatorContent(e,row.user_id,true,row.blog_id)"), "Main must re-fetch candidate blogs through its own Blogger sync");
assert.ok(source.includes("async function syncPublicCreatorContent(e:Env,onlyUserId?:string,forceRefresh=false,onlyBlogId?:string)"), "existing sync engine must support a scoped blog refresh");
assert.ok(source.includes("p==='/api/public/videos'") || source.includes('p==="/api/public/videos"'), "permanent public video feed must remain in Main");
assert.ok(source.includes('ctx.waitUntil(syncPublicCreatorContent(e)') || source.includes('syncPublicCreatorContent(e).then'), "Main's existing scheduled Blogger sync must remain the fallback");
console.log("Main InstaBox video-ingestion boundary passed: authenticated bounded candidates are revalidated by Main; durable catalogue and scheduled sync remain Main-owned.");
