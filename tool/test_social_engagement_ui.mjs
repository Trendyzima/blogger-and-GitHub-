import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const app = readFileSync("src/main.tsx", "utf8");
const mediaOrchestrator = readFileSync("src/media-upload-orchestrator.ts", "utf8");
const mediaPicker = readFileSync("src/BloggerMediaPicker.tsx", "utf8");
const styles = readFileSync("src/quality-polish.css", "utf8");
const worker = readFileSync("worker/index.ts", "utf8");
const schema = readFileSync("worker/schema.sql", "utf8");
const federation = readFileSync("worker/federation.ts", "utf8");
const federationUi = readFileSync("src/federation.tsx", "utf8");
const federatedCard = readFileSync("src/federated-feed-card.tsx", "utf8");

test("feed actions use durable server-backed reaction, repost and bookmark APIs", () => {
  for (const route of ["/api/reactions", "/api/reposts", "/api/bookmarks"]) {
    assert.ok(app.includes(route), `frontend missing ${route}`);
    assert.ok(worker.includes(`p==="${route}"`), `Worker missing ${route}`);
  }
  assert.match(schema, /CREATE TABLE IF NOT EXISTS reactions\(/);
  assert.match(schema, /CREATE TABLE IF NOT EXISTS reposts\(/);
  assert.match(schema, /CREATE TABLE IF NOT EXISTS saved_posts\(/);
});

test("like, repost and bookmark mutations are optimistic, serialized and rolled back on failure", () => {
  assert.match(app, /socialActionLocks=React\.useRef\(new Set<string>\(\)\)/);
  assert.match(app, /socialActionLocks\.current\.has\(key\)/);
  assert.match(app, /socialActionLocks\.current\.delete\(key\)/);
  assert.match(app, /setReactionState\(v=>\(\{\.\.\.v,\[p\.url\]:\{count:Math\.max\(0,current\.count\+/);
  assert.match(app, /setRepostState\(v=>\(\{\.\.\.v,\[p\.url\]:\{count:Math\.max\(0,current\.count\+/);
  assert.match(app, /setSaved\(v=>removing\?/);
  assert.match(app, /setNotice\(e instanceof Error\?e\.message/);
});

test("homepage engagement hydration uses URL-safe small batches and preserves successful partial results", () => {
  assert.match(app, /\/api\/feed\/engagement\?postKeys=/);
  assert.match(app, /posts\.map\(p=>p\.url\)/);
  assert.match(app, /pending\.length>=20/);
  assert.match(app, /url\.length>7000/);
  assert.match(app, /offset\+=4/);
  assert.match(app, /Promise\.allSettled/);
  assert.match(app, /fillMissing\(data\.comments,0\)/);
  assert.match(app, /revisionSnapshot/);
  assert.match(app, /engagementAccountRevision/);
  assert.match(app, /keepUnchanged\(data\.reactions\)/);
  assert.match(app, /markEngagementMutation\(p\.url\)/);
  assert.match(app, /refreshEngagementForPost/);
  assert.match(app, /entry\.source==="federation"\?Number\(entry\.post\.likes\|\|0\)/);
  assert.match(app, /Could not refresh a feed engagement batch/);
  assert.match(worker, /slice\(0,100\)/);
  assert.match(worker, /FROM reactions WHERE reaction='like'/);
  assert.match(worker, /FROM reposts WHERE post_key IN/);
});

test("feed controls expose accessible state and descriptive labels", () => {
  assert.match(app, /aria-pressed=\{!!reactionState\[p\.url\]\?\.liked\}/);
  assert.match(app, /aria-pressed=\{!!repostState\[p\.url\]\?\.reposted\}/);
  assert.match(app, /aria-pressed=\{isSaved\}/);
  assert.match(app, /aria-label=\{\(isSaved\?"Remove bookmark":"Bookmark"\)\+" "\+p\.title\}/);
});

test("media and cards use responsive framing, touch-sized actions and reduced-motion support", () => {
  assert.match(styles, /\.post-media\{aspect-ratio:16\/9/);
  assert.match(styles, /@media\(max-width:640px\)/);
  assert.match(styles, /grid-template-columns:repeat\(4,minmax\(0,1fr\)\)/);
  assert.match(styles, /min-height:42px/);
  assert.match(styles, /@media\(prefers-reduced-motion:reduce\)/);
  assert.match(styles, /\.media-grid img,.app-shell \.media-grid \.media-placeholder/);
  assert.match(styles, /\.post-detail-image,.app-shell \.post-detail-video/);
});

test("Blogger multi-image galleries and external link previews render from parsed post metadata", () => {
  assert.match(app, /p\.images\?\.length/);
  assert.match(app, /p\.linkPreview&&<a className="post-link-preview"/);
  assert.match(app, /target="_blank" rel="noopener noreferrer"/);
  assert.match(styles, /\.post-image-grid/);
  assert.match(styles, /\.post-link-preview/);
  assert.match(styles, /prefers-reduced-motion:reduce/);
});

test("local comments support arbitrarily nested replies, stable pagination and timestamped thread controls", () => {
  assert.match(app, /function ConversationReplyBranch/);
  assert.match(app, /<ConversationReplyBranch rootCommentId=\{rootCommentId\} parentReplyId=\{item.id\}/);
  assert.match(app, /<ConversationReplyBranch rootCommentId=\{c.id\} directCount=/);
  assert.match(app, /aria-expanded=\{expanded\}/);
  assert.match(app, /dateTime=\{item.created_at\}/);
  assert.match(app, /Load more replies/);
  assert.match(worker, /parent_reply_id/);
  assert.match(worker, /WITH RECURSIVE reply_tree/);
  assert.match(worker, /write:comment-replies/);
  assert.match(worker, /nextCursor/);
  assert.match(schema, /idx_social_comment_replies_parent_reply/);
  assert.match(schema, /social_comment_replies_parent_root_insert/);
  assert.match(federation, /parentReplyId/);
  assert.match(federation, /directParentObjectId/);
  assert.match(styles, /\.conversation-thread-children/);
  assert.match(styles, /var\(--tg-surface\)/);
});

test("post action rows expose reply, like, repost, bookmark and quote counts", () => {
  assert.match(worker, /comments:commentCounts/);
  assert.match(worker, /bookmarks:bookmarkCounts/);
  assert.match(worker, /quotes:quoteCounts/);
  assert.match(app, /commentCountState\[p\.url\]/);
  assert.match(app, /bookmarkCountState\[p\.url\]/);
  assert.match(app, /quoteCountState\[p\.url\]/);
  assert.match(app, /reactionState\[p\.url\]\?\.count/);
  assert.match(app, /repostState\[p\.url\]\?\.count/);
  assert.match(app, /post-action-count.*toLocaleString/);
  assert.match(app, /fillMissing\(data\.comments,0\)/);
  assert.match(schema, /idx_saved_posts_post/);
});

test("federated Home cards show reply, like and repost counts with real ActivityPub actions", () => {
  assert.match(federation, /path === "\/api\/federation\/interactions"/);
  assert.match(federation, /AS likes/);
  assert.match(federation, /AS replies/);
  assert.match(federation, /AS reposts/);
  assert.match(federatedCard, /Number\(post\.likes\|\|0\)\.toLocaleString\(\)/);
  assert.match(federatedCard, /Number\(post\.replies\|\|0\)\.toLocaleString\(\)/);
  assert.match(federatedCard, /Number\(post\.reposts\|\|0\)\.toLocaleString\(\)/);
  assert.match(federatedCard, /onClick=\{onLike\}/);
  assert.match(federatedCard, /onClick=\{onRepost\}/);
  assert.match(federatedCard, /onShare: \(\) => void/);
  assert.match(federatedCard, /onClick=\{onShare\}/);
  assert.match(federatedCard, /Reply to federated post/);
  assert.match(app, /shareFederatedPost=async/);
  assert.match(app, /onShare=\{\(\)=>void shareFederatedPost\(entry\.post\)\}/);
  assert.match(app, /toggleFederatedInteraction=async/);
  assert.match(app, /\/api\/federation\/interactions/);
});

test("saved and actor-profile timelines scope federated posts to the member selection",()=>{
  assert.match(app,/eligibleFederatedFeed=federatedFeedBase\.filter\(post=>\(view!=="saved"\|\|saved\.includes\(post\.url\)\)&&\(page!=="profile"\|\|!selectedProfile\|\|post\.actorUrl===selectedProfile\)\)/);
  assert.match(app,/\[shouldMixCommunityFeed,filtered,videoTimelineBase,federatedFeedBase,feedMixWindow,view,saved,page,selectedProfile\]/);
});

test("federated discovery carries safe remote avatars and original media into the Home cards", () => {
  assert.match(federation, /o\.attachments_json/);
  assert.match(federation, /a\.avatar_url/);
  assert.match(federation, /safeRemoteUrl\(String\(row\.avatar_url\), "remote actor avatar"\)/);
  assert.match(federation, /attachmentRefs\(\{ attachment: rawAttachments \}\)/);
  assert.match(federation, /storage:"remote-reference",importRequired:false/);
  assert.match(readFileSync("src/organic-feed.ts", "utf8"), /avatarUrl\?:\s*string/);
  const federatedCard = readFileSync("src/federated-feed-card.tsx", "utf8");
  assert.match(federatedCard, /const avatarUrl = safeHttpsUrl\(post\.avatarUrl \|\| ""\)/);
  assert.match(federatedCard, /federated-post-avatar.*src=\{avatarUrl\}/s);
  assert.match(federatedCard, /title="Remote avatar not loaded"/);
  assert.match(federatedCard, /src=\{avatarUrl\}/);
});

test("aggregate engagement cache keys include per-post D1 revisions", () => {
  assert.match(worker, /feed_engagement_versions/);
  assert.match(worker, /versionMap\.get\(key\)/);
  assert.match(worker, /invalidateFeedEngagementCounts\(e,/);
  assert.match(schema, /feed_engagement_versions/);
});


test("reply threads prevent duplicate writes, stale pagination and silent load failures", () => {
  assert.match(app, /submitLock=React\.useRef\(false\)/);
  assert.match(app, /loadLock=React\.useRef\(false\)/);
  assert.match(app, /requestRevision=React\.useRef\(0\)/);
  assert.match(app, /setLoadError/);
  assert.match(app, /Try again/);
  assert.match(app, /cache:"no-store"/);
  assert.match(app, /incoming\.filter\(item=>!seen\.has\(item\.id\)\)/);
  assert.match(app, /deletedCount=Math\.max\(1,Number\(data\.deletedCount\)\|\|1\)/);
  assert.match(worker, /deletedCount:\(descendants\.results\|\|\[\]\)\.length\|\|1/);
});

test("comment dialog guards overlapping requests and serializes comment creation", () => {
  assert.match(app, /commentRequestRevision=React\.useRef\(0\)/);
  assert.match(app, /commentSubmitLock=React\.useRef\(false\)/);
  assert.match(app, /revision!==commentRequestRevision\.current/);
  assert.match(app, /commentLoading&&/);
  assert.match(app, /commentLoadError&&/);
  assert.match(app, /const closeComments=\(\)=>\{commentRequestRevision\.current\+\+/);
});

test("reply thread typography and social counts remain readable on mobile", () => {
  assert.match(styles, /conversation-thread-content>p\{[^}]*font-size:15px/s);
  assert.match(styles, /conversation-thread-meta\{[^}]*font-size:12\.5px/s);
  assert.match(styles, /thread-compose textarea\{[^}]*font-size:16px/s);
  assert.match(styles, /post-action-count\{font-size:13\.5px!important/);
  assert.match(styles, /comment-row>div>p\{font-size:15px/);
  assert.match(styles, /thread-reply-action/);
});


test("nested social replies support ordered, owner-verified Blogger media attachments", () => {
  assert.match(schema, /CREATE TABLE IF NOT EXISTS social_comment_reply_media/);
  assert.match(schema, /FOREIGN KEY|REFERENCES social_comment_replies\(id\)/);
  assert.match(worker, /mediaAssetIds\?:string\[\]/);
  assert.match(worker, /storage_provider='blogger'/);
  assert.match(worker, /WHERE owner_id=\? AND storage_provider='blogger'/);
  assert.match(worker, /One or more selected media items are unavailable or are not yours/);
  assert.match(worker, /INSERT INTO social_comment_reply_media\(reply_id,media_asset_id,position\)/);
  assert.match(worker, /ORDER BY rm\.reply_id,rm\.position/);
  assert.match(worker, /media:mediaByReply\.get\(row\.id\)\|\|\[\]/);
  assert.match(app, /Your Photos &amp; videos/);
  assert.match(app, /Choose up to four/);
  assert.match(app, /mediaAssetIds:selectedMediaIds/);
  assert.match(app, /conversation-reply-media/);
  assert.match(app, /thread-media-picker-grid/);
  assert.match(styles, /conversation-reply-media-item/);
  assert.match(styles, /thread-media-picker-item\.selected/);
});


test("thread replies use the shared Mail2Blogger image and editor-video picker", () => {
 assert.match(mediaOrchestrator, /\/api\/media\/upload/);
 assert.match(mediaOrchestrator, /\/api\/media\/upload-session/);
 assert.match(mediaOrchestrator, /\/api\/media\/draft-sync/);
 assert.match(mediaOrchestrator, /\/api\/media\/upload-status\?key=/);
 assert.match(app, /purpose="Threaded reply attachment"/);
 assert.match(app, /purpose="Threaded reply video"/);
 assert.doesNotMatch(app, /Synchronize saved draft|Find saved Blogger draft/);
 assert.match(app, /BloggerMediaPicker/);
 assert.match(mediaPicker, /Blogger's web editor/);
 assert.match(mediaPicker, /Open Blogger separately/);
 assert.match(mediaPicker, /prepareBloggerMediaUpload/);
 assert.match(mediaPicker, /verifyBloggerMediaUpload/);
 assert.match(mediaPicker, /onSelect\(asset\)/);
 assert.match(mediaPicker, /Testagram attaches media only after Blogger synchronization, ownership checks and provider verification succeed/);
 assert.match(app, /onMediaAssetsRefresh/);
 assert.match(worker, /binaryUploaded:false/);
 assert.match(worker, /binaryTransfer:"native-editor",binaryCopied:false/);
 assert.match(worker, /gmail\.googleapis\.com\/upload\/gmail\/v1\/users\/me\/messages\/send\?uploadType=media/);
 assert.match(worker, /buildMail2BloggerMimeMessage/);
 assert.match(worker, /storage_provider='blogger'/);
 assert.match(styles, /thread-blogger-upload/);
 assert.match(styles, /thread-compose-context/);
 assert.match(styles, /thread-blogger-storage-note/);
});
test("nested reply reactions are persisted per member and exposed with aggregate counts", () => {
 assert.match(schema, /CREATE TABLE IF NOT EXISTS social_comment_reply_reactions/);
 assert.match(schema, /PRIMARY KEY\(reply_id,user_id\)/);
 assert.match(worker, /write:comment-reply-reactions/);
 assert.match(worker, /user_blocks/);
 assert.match(app, /aria-pressed=\{reaction\.mine\}/);
 assert.match(worker, /api\/comment-reply-reactions/);
 assert.match(worker, /ON CONFLICT\(reply_id,user_id\) DO UPDATE/);
 assert.match(worker, /reactionsByReply/);
 assert.match(worker, /federation_remote_likes l JOIN federation_local_replies/);
 assert.match(worker, /DELETE FROM social_comment_reply_reactions WHERE reply_id IN/);
 assert.match(app, /thread-reply-reaction-picker/);
 assert.match(app, /setReplyReaction/);
 assert.match(styles, /conversation-thread-content>p[^}]*font-size:16px/);
});


test("thread replies provide an integrated Blogger-native upload, verification and attachment flow",()=>{
 const main=app;
 const picker=mediaPicker;
 assert.ok(main.includes("Threaded reply attachment"));
 assert.ok(picker.includes("Prepare Blogger video draft"));
 assert.ok(picker.includes("No media bytes have been uploaded yet"));
 assert.ok(picker.includes("Blogger\'s Insert"));
 assert.ok(picker.includes("pending.mediaType"));
 // For video attachments, the file selected here is not transferred to Blogger; Select the same file in Blogger's native editor.
 assert.ok(picker.includes("Open Blogger separately"));
});

test("federated feed cards support native replies delivered to the followed remote thread",()=>{
  assert.match(federation,/path === "\/api\/federation\/replies" && request\.method === "POST"/);
  assert.match(federation,/export async function publishReplyToRemote/);
  assert.match(federation,/inReplyTo:parent\.object_id/);
  assert.match(federation,/remoteThreadInboxes\(env,\[parent\.root_object_id,parent\.object_id/);
  assert.match(federation,/local_reply\.post_key=o\.object_id/);
  assert.match(federation,/remoteThreadInboxes\(env,\[saved\.post_key,saved\.object_id\]\)/);
  assert.match(federatedCard,/onReply: \(content: string\) => Promise<void>/);
  assert.match(federatedCard,/federated-reply-composer/);
  assert.match(federatedCard,/Send reply/);
  assert.match(app,/replyFederatedPost=async/);
  assert.match(app,/\/api\/federation\/replies/);
  assert.match(app,/onReply=\{content=>replyFederatedPost\(entry\.post,content\)\}/);
});

test("remote actor profiles reuse the full federated social card and follow controls",()=>{
  assert.match(federationUi,/export function FederatedActorProfile/);
  assert.match(federationUi,/<FederatedDiscoveryCard key=\{post\.url\}/);
  assert.match(federationUi,/Follow on Fediverse/);
  assert.match(app,/onLike=\{post=>void toggleFederatedInteraction\(post,"Like"\)\}/);
  assert.match(app,/onReply=\{\(post,content\)=>replyFederatedPost\(post,content\)\}/);
  assert.match(app,/onRepost=\{post=>void toggleFederatedInteraction\(post,"Announce"\)\}/);
  assert.match(app,/onShare=\{post=>void shareFederatedPost\(post\)\}/);
  assert.match(app,/onSave=\{post=>void toggle\(post\.url\)\}/);
});

test("federated short-video cards also provide native reply composition",()=>{
  assert.match(federatedCard,/type FederatedShortVideoProps = \{[\s\S]*?onReply: \(content: string\) => Promise<void>/);
  assert.match(federatedCard,/federated-video-reply-composer/);
  assert.match(federatedCard,/Reply to this federated video/);
  assert.match(app,/onReply=\{content=>replyFederatedPost\(federated,content\)\}/);
});

test("native remote replies enforce actor availability, public visibility, moderation and block boundaries",()=>{
  assert.match(federation,/JOIN federation_remote_actors a ON a\.actor_url=o\.actor_url AND a\.disabled=0/);
  assert.match(federation,/federation_moderation m WHERE m\.object_id=o\.object_id AND m\.action='hidden'/);
  assert.match(federation,/federation_moderation m WHERE m\.object_id=p\.object_id AND m\.action='hidden'/);
  assert.match(federation,/federation_remote_blocks b WHERE b\.local_user_id=\? AND b\.actor_url=o\.actor_url/);
});

test("native replies support public objects from the fifteen curated instances without requiring an explicit follow",()=>{
  assert.match(federation,/CURATED_FEDERATION_INSTANCE_DOMAINS\.has\(String\(parent\.domain\|\|""\)\.toLowerCase\(\)\)/);
  assert.match(federation,/!acceptedFollow && !curatedInstance/);
});
