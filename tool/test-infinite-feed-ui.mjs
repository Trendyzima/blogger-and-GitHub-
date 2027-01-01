import { readFileSync } from "node:fs";
import assert from "node:assert/strict";

const app = readFileSync(new URL("../src/main.tsx", import.meta.url), "utf8");
const styles = readFileSync(new URL("../src/x-social-experience.css", import.meta.url), "utf8");
const videoStyles = readFileSync(new URL("../src/video-experience.css", import.meta.url), "utf8");
const monetization = readFileSync(new URL("../src/monetization.tsx", import.meta.url), "utf8");
assert.match(app, /feedSentinelRef=React\.useRef/);
assert.match(app, /new IntersectionObserver/);
assert.match(app, /rootMargin:"900px 0px"/);
assert.match(app, /loadBloggerFeedBatch\(30,feedCursor,API_BASE\)/);
assert.match(app, /new Set\(current\.map\(post=>post\.url\)\)/, "Appended pages must deduplicate by canonical post URL");
assert.match(app, /setFeedCursor\(r\.nextStartIndex\)/, "Pagination must advance using the server cursor");
assert.match(app, /setFeedCursor\(current=>Math\.max\(current,r\.nextStartIndex\)\)/, "Refreshing the first page must not advance the append cursor by the number of newly inserted posts");
assert.match(app, /feed-infinite-retry/, "A failed request must expose a deliberate retry without restoring manual pagination");
assert.doesNotMatch(app, /posts\.length>0\?<span className=\\?"feed-infinite-end\\?"/, "The Home feed must remain open-ended instead of claiming the community is caught up");
assert.doesNotMatch(app, /Load more posts/, "The Home feed must not render the manual Load more posts control");
assert.match(styles, /feed-infinite-sentinel/);
assert.match(styles, /prefers-reduced-motion:reduce/);
console.log("PASS: automatic cursor-based infinite feed, URL deduplication, retry, open-ended scrolling and reduced-motion loading UI");


// Reels scroll inside their own viewport, so pagination must observe a sentinel inside that same scroll root.
assert.match(app, /videoFeedScrollerRef=React\.useRef/);
assert.match(app, /videoFeedSentinelRef=React\.useRef/);
assert.match(app, /root,rootMargin:"1200px 0px"/);
assert.match(app, /data-testid="video-feed-sentinel"/);
assert.match(app, /Loading more videos/);
assert.doesNotMatch(app, /activePages=\["home","posts","videos"/, "The document-level observer must not own the nested Reels scroller");
assert.match(videoStyles, /short-video-infinite-sentinel/);

assert.match(app, /scroller\.scrollHeight-scroller\.scrollTop-scroller\.clientHeight<Math\.max\(1200,scroller\.clientHeight\*2\)/, "Reels must prefetch even if nested IntersectionObserver is unavailable or delayed");

 
// Community and Q&A directories use their existing server cursors for automatic
// scroll pagination, while retaining explicit controls as an accessible fallback.
assert.match(app, /communitySentinelRef=React\.useRef/);
assert.match(app, /questionSentinelRef=React\.useRef/);
assert.match(app, /page!=="communities"\|\|!communityHasMore\|\|communityLoadingMore/);
assert.match(app, /page!=="questions"\|\|selectedQuestion\|\|!questionHasMore\|\|questionLoadingMore/);
assert.match(app, /void loadMoreCommunities\(\)/);
assert.match(app, /void loadMoreQuestions\(\)/);
assert.match(app, /data-testid="community-pagination"/);
assert.match(app, /data-testid="question-pagination"/);
assert.match(app, /More communities will load as you scroll/);
assert.match(app, /More questions will load as you scroll/);

 
// Nested conversation threads also continue automatically with their stable
// (created_at,id) cursor and keep a manual fallback for assistive/legacy clients.
assert.match(app, /replySentinelRef=React\.useRef/);
assert.match(app, /!expanded\|\|!hasMore\|\|loading/);
assert.match(app, /void load\(true\)/);
assert.match(app, /data-testid="thread-reply-pagination"/);
assert.match(app, /More replies will load as you scroll/);

 
// Creator catalogue uses the API's opaque cursor and loads another page before
// the user reaches the end, without removing its explicit accessible fallback.
assert.match(monetization, /catalogueSentinelRef=React\.useRef/);
assert.match(monetization, /!catalogueHasMore\|\|catalogueLoadingMore\|\|catalogueLoadError\|\|loading/);
assert.match(monetization, /rootMargin:"900px 0px"/);
assert.match(monetization, /void loadMoreCatalogue\(\)/);
assert.match(monetization, /data-testid="monetization-catalogue-pagination"/);
assert.match(monetization, /More eligible content will load as you scroll/);
assert.match(monetization, /Load more articles and videos/);
assert.match(monetization, /!catalogueHasMore\|\|catalogueLoadingMore\|\|catalogueLoadError\|\|loading/);
assert.match(monetization, /catalogueLoadError\?catalogueLoadError/);
assert.match(monetization, /catalogueLoadError\?"Retry loading content"/);

 
// A failed page request pauses automatic observation to avoid a hot retry loop;
// the visible Retry/Load more control remains available to the user.
assert.match(app, /!communityHasMore\|\|communityLoadingMore\|\|communityLoadError/);
assert.match(app, /!questionHasMore\|\|questionLoadingMore\|\|questionLoadError/);
assert.match(app, /!expanded\|\|!hasMore\|\|loading\|\|loadError/);
assert.match(app, /communityLoadError\?"Retry"/);
assert.match(app, /questionLoadError\?"Retry"/);
assert.match(monetization, /!catalogueHasMore\|\|catalogueLoadingMore\|\|catalogueLoadError\|\|loading/);
assert.match(monetization, /catalogueSentinelRef/);
assert.match(monetization, /More eligible content will load as you scroll/);
assert.match(monetization, /Load more articles and videos/);
