import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const index = readFileSync(new URL("../index.html", import.meta.url), "utf8");
const main = readFileSync(new URL("../src/main.tsx", import.meta.url), "utf8");
const blogger = readFileSync(new URL("../src/blogger.ts", import.meta.url), "utf8");
const stylesheet = readFileSync(new URL("../src/style.css", import.meta.url), "utf8");
const feedDirectory = readFileSync(new URL("../src/feed-directory.tsx", import.meta.url), "utf8");
const moderationCenter = readFileSync(new URL("../src/moderation-center.tsx", import.meta.url), "utf8");

test("initial HTML contains a responsive, accessible Testagram shell", () => {
  assert.match(index, /<div id="root">\s*<div class="boot-shell"/);
  assert.match(index, /aria-label="Testagram homepage"/);
  assert.match(index, /href="#\/home"/);
  assert.match(index, /href="#\/explore"/);
  assert.match(index, /href="#\/hashtags"/);
  assert.match(index, /@media\(max-width:850px\)/);
  assert.match(index, /src="\/src\/main\.tsx"/);
});

test("critical CSS has no third-party font @import blocking first paint", () => {
  assert.doesNotMatch(stylesheet, /@import\s+url\(["']https:\/\/fonts\.googleapis\.com/i);
  assert.match(stylesheet, /font-family:[^;]*system-ui/);
});

test("the shared discovery mosaic grid has no competing global column overrides", () => {
  const shared = readFileSync(new URL("../src/unified-discovery-mosaic.css", import.meta.url), "utf8");
  const polish = readFileSync(new URL("../src/world-class-mosaic.css", import.meta.url), "utf8");
  assert.match(shared, /\.app-shell \.trending-discovery \.trending-topic-list\s*\{[^}]*grid-template-columns:repeat\(12,minmax\(0,1fr\)\)/s);
  assert.match(shared, /@media\(max-width:760px\)[\s\S]*?\.app-shell \.trending-discovery \.trending-topic-list[^}]*grid-template-columns:repeat\(6,minmax\(0,1fr\)\)/);
  assert.doesNotMatch(polish, /\.app-shell \.trending-topic-list\s*\{[^}]*grid-template-columns/);
});

test("React mounts App without an application-wide Suspense gate", () => {
  assert.match(main, /createRoot\(rootElement\)\.render\(<React\.StrictMode><App\/><\/React\.StrictMode>\)/);
  assert.doesNotMatch(main.slice(main.lastIndexOf("const rootElement=")), /<React\.Suspense/);
});

test("secondary discovery destinations are split from the initial Home bundle", () => {
  assert.match(main, /const ExploreStudio=React\.lazy\(\(\)=>import\("\.\/explore-studio"\)/);
  assert.match(main, /const FeedDirectory=React\.lazy\(\(\)=>import\("\.\/feed-directory"\)/);
  assert.match(main, /const TrendingDiscovery=React\.lazy\(\(\)=>import\("\.\/trending-discovery"\)/);
  assert.match(main, /page==="explore"\?"Opening Explore…":"Opening discovery…"/);
  assert.match(main, /Opening your feeds…/);
  assert.match(main, /Opening Trending…/);
  assert.doesNotMatch(main, /import "\.\/trending-discovery\.css"/);
  const trending = readFileSync(new URL("../src/trending-discovery.tsx", import.meta.url), "utf8");
  assert.match(trending, /import "\.\/trending-discovery\.css"/);
});

test("secondary route styles stay out of the initial application stylesheet graph", () => {
  assert.doesNotMatch(main, /import "\.\/(?:feed-directory|moderation-center|product-experience|trending-discovery)\.css"/);
  assert.match(feedDirectory, /import "\.\/feed-directory\.css"/);
  assert.match(moderationCenter, /import "\.\/moderation-center\.css"/);
  const productExperience = readFileSync(new URL("../src/product-experience.tsx", import.meta.url), "utf8");
  assert.match(productExperience, /import "\.\/product-experience\.css"/);
});

test("every lazy page/component is isolated behind a local Suspense and error boundary", () => {
  const lazyNames = [...main.matchAll(/const\s+(\w+)\s*=\s*React\.lazy/g)].map(match => match[1]);
  const locallySuspended = new Set([...main.matchAll(/function Deferred(\w+)\(/g)].map(match => match[1]));
  assert.ok(lazyNames.length >= 19, "expected the existing lazy-loaded feature set plus deferred media tools");
  for (const name of lazyNames) {
    if (locallySuspended.has(name)) continue;
    const usages = [...main.matchAll(new RegExp("<" + name + "\b", "g"))];
    for (const usage of usages) {
      const before = main.slice(0, usage.index);
      const openBoundary = before.lastIndexOf("<DeferredSectionBoundary");
      const closeBoundary = before.lastIndexOf("</DeferredSectionBoundary>");
      assert.ok(openBoundary > closeBoundary, name + " is not inside a DeferredSectionBoundary");
      const after = main.slice(usage.index);
      assert.ok(after.indexOf("</React.Suspense>") >= 0, name + " has no local Suspense close");
      assert.ok(after.indexOf("</DeferredSectionBoundary>") >= 0, name + " has no local error boundary close");
    }
  }
});

test("initial shared-feed requests and optional Blogger video enrichment cannot hold the homepage loading state indefinitely", () => {
  assert.match(blogger, /function fetchJsonWithTimeout/);
  assert.match(blogger, /window\.setTimeout\(\(\)=>controller\.abort\(\),timeoutMs\)/);
  assert.match(blogger, /fetchJsonWithTimeout<BloggerFeed>.*12000/);
  assert.match(blogger, /fetchJsonWithTimeout<\{videoUrl\?:string;provider\?:string;resolved\?:boolean;playerMode\?:string;rangeVerified\?:boolean\}>.*12000/);
  assert.match(blogger, /function parseFeedEntries\(entries:BloggerEntry\[\],apiBase:string,resolveVideoSources=false\)/);
  assert.match(blogger, /if\(!apiBase\|\|!resolveVideoSources\)return posts/);
  assert.match(blogger, /parseFeedEntries\(feed\?\.entry\|\|\[],apiBase,true\)/);
  assert.match(blogger, /Public video feed request timed out after 12 seconds/);
  assert.match(main, /finally\{setLoading\(false\);setRefreshing\(false\)\}/);
});


test("the initial community feed is deliberately small and bypasses caches while the shared index is mutable", () => {
  assert.match(main, /loadBloggerFeedBatch\(12,1,API_BASE\)/, "Home should request a small first page to reduce initial transfer and DOM work");
  assert.match(blogger, /cache:"no-store"/, "The mutable shared public feed must bypass the browser HTTP cache");
  assert.match(blogger, /credentials:"omit"/, "The public feed remains anonymous and must not include member cookies");
});

test("Blogger publishing and account media tools load only when their UI is opened", () => {
  for (const name of ["ProfileAvatarUpload", "BloggerMail2BloggerSettings", "BloggerConnectionSettings", "BloggerMediaPicker"]) {
    assert.match(main, new RegExp("const " + name + "=React\\.lazy"));
    assert.match(main, new RegExp("function Deferred" + name + "\\("));
    assert.doesNotMatch(main, new RegExp("import \\{ " + name + " \\} from"));
  }
});

test("Blogger binary upload orchestration is split out of the initial JavaScript bundle", () => {
  assert.match(main, /import type \{ BloggerMediaAsset, BloggerMediaUploadProgress \} from "\.\/media-upload-orchestrator"/);
  assert.doesNotMatch(main, /import \{ prepareBloggerMediaUpload, verifyBloggerMediaUpload/);
  assert.ok((main.match(/await import\("\.\/media-upload-orchestrator"\)/g) || []).length >= 2, "both publish and direct image upload actions must load the helper on demand");
});

test("primary feed finishes before secondary video inventory starts", () => {
  const refreshStart = main.indexOf("const refresh=React.useCallback");
  const refreshEnd = main.indexOf("const loadMoreFeed=React.useCallback", refreshStart);
  assert.ok(refreshStart >= 0 && refreshEnd > refreshStart, "primary feed refresh callback must exist");
  const refresh = main.slice(refreshStart, refreshEnd);
  assert.doesNotMatch(refresh, /loadBloggerVideoFeedBatch/);
  const inventoryStart = main.indexOf('React.useEffect(()=>{if(!API_BASE||!["home","posts","desk"].includes(page)||loading)return');
  const inventoryEnd = main.indexOf("const feedSentinelRef", inventoryStart);
  assert.ok(inventoryStart >= 0 && inventoryEnd > inventoryStart, "secondary inventory effect must be independently gated");
  const inventory = main.slice(inventoryStart, inventoryEnd);
  assert.match(inventory, /window\.setTimeout\(load,1200\)/);
  assert.match(inventory, /\},\[page,feedMixWindow,loading\]\)/);
  assert.match(inventory, /loadBloggerVideoFeedBatch\(20,1,API_BASE\)/);
  assert.doesNotMatch(inventory, /loadBloggerVideoFeedBatch\(50,1,API_BASE\)/);
});

test("failed lazy imports show a recoverable local error instead of replacing the app", () => {
  assert.match(main, /class DeferredSectionBoundary extends React\.Component/);
  assert.match(main, /static getDerivedStateFromError/);
  assert.match(main, /Reload Testagram/);
  assert.match(main, /Your Testagram homepage is still available/);
});
