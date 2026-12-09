import { readFileSync } from "node:fs";
import assert from "node:assert/strict";

const app = readFileSync(new URL("../src/main.tsx", import.meta.url), "utf8");
const styles = readFileSync(new URL("../src/x-social-experience.css", import.meta.url), "utf8");
assert.match(app, /feedSentinelRef=React\\.useRef/);
assert.match(app, /new IntersectionObserver/);
assert.match(app, /rootMargin:"900px 0px"/);
assert.match(app, /loadBloggerFeedBatch\\(30,feedCursor,API_BASE\\)/);
assert.match(app, /new Set\\(current\\.map\\(post=>post\\.url\\)\\)/, "Appended pages must deduplicate by canonical post URL");
assert.match(app, /setFeedCursor\\(r\\.nextStartIndex\\)/, "Pagination must advance using the server cursor");
assert.match(app, /feed-infinite-retry/, "A failed request must expose a deliberate retry without restoring manual pagination");
assert.match(app, /feed-infinite-end/, "The feed must expose a terminal end state");
assert.doesNotMatch(app, /Load more posts/, "The Home feed must not render the manual Load more posts control");
assert.match(styles, /feed-infinite-sentinel/);
assert.match(styles, /prefers-reduced-motion:reduce/);
console.log("PASS: automatic cursor-based infinite feed, URL deduplication, retry, terminal state and reduced-motion loading UI");
