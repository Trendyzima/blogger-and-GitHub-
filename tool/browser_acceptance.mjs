import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { chromium } from "playwright";

const base = process.env.TESTAGRAM_PREVIEW_URL || "http://127.0.0.1:4173/";
const out = path.resolve("artifacts/browser-acceptance");
fs.mkdirSync(out, { recursive: true });
const browser = await chromium.launch({ headless: true });
const failures = [];

function fixtureEntry(id, title, body, published) {
  return {
    id: { $t: "tag:blogger.com,1999:blog-qa.post-" + id },
    title: { $t: title },
    content: { $t: body },
    published: { $t: published },
    author: [{ name: { $t: "Testagram QA" }, uri: { $t: "https://www.blogger.com/profile/testagram-qa" } }],
    category: [{ term: "acceptance" }, { term: "mosaic-qa" }],
    link: [{ rel: "alternate", type: "text/html", href: "https://qa-fixture.blogspot.com/2026/12/" + id + ".html" }],
  };
}

async function installFixtures(page) {
  const entries = [
    fixtureEntry("profile-detail", "Profile and conversation fixture", "<p>First article paragraph for deterministic reading-layout verification.</p><p>Second article paragraph must remain visually separate from the first.</p>", new Date(Date.now() - 2 * 60_000).toISOString()),
    ...Array.from({ length: 5 }, (_, index) => fixtureEntry(
      "feed-" + index,
      "Feed layout fixture " + (index + 1),
      "<p>" + ("A responsive feed fixture with enough copy to exercise card rhythm, reading width, and vertical scrolling. ").repeat(7) + "</p>",
      new Date(Date.now() - (3 + index) * 60_000).toISOString(),
    )),
    fixtureEntry("news-lead", "Kenya county news update", "<p>A public community update for the Explore editorial acceptance fixture.</p>", new Date(Date.now() - 1 * 60_000).toISOString()),
    fixtureEntry("news-recent", "Parliament breaking news report", "<p>A second public news conversation for the recent discussions rail.</p>", new Date(Date.now() - 4 * 60_000).toISOString()),
    fixtureEntry("sports-story", "Premier League match report", "<p>Match-day community commentary from the sports category.</p>", new Date(Date.now() - 5 * 60_000).toISOString()),
    fixtureEntry("entertainment-story", "Music festival entertainment update", "<p>Community posts about a music festival and entertainment news.</p>", new Date(Date.now() - 6 * 60_000).toISOString()),
    fixtureEntry("video-scroll", "Video scroll fixture", "<p>Lazy Blogger-native video playback should activate only when this card enters the viewport.</p><iframe src=\"https://www.blogger.com/video.g?token=qa-testagram-video-token-0001\"></iframe>", new Date(Date.now() - 9 * 60_000).toISOString()),
    fixtureEntry("video-scroll-second", "Second Reel fixture", "<p>A second deterministic Reel validates one-active-player scrolling and snap sizing.</p><iframe src=\"https://www.blogger.com/video.g?token=qa-testagram-video-token-0002\"></iframe>", new Date(Date.now() - 10 * 60_000).toISOString()),
  ];
  await page.route("**/api/**", route => route.fulfill({ status: 200, contentType: "application/json", body: "{}" }));
  const pageFixture = { id: "qa-page-community", owner_id: "qa-owner", name: "TestagramNews", slug: "testagram-news", description: "Trending 🤒", category: "Community", avatar_url: null, cover_url: null, followers: 2, owner_name: "Africana", can_post: 0 };
  await page.route(url => url.pathname === "/api/pages", route => route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({ pages: [pageFixture] }) }));
  await page.route(url => url.pathname === "/api/pages/posts", route => route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({ posts: [{ id: "qa-page-post", body: "Amazing 😍 to be here 💖\n..who else", created_at: "2026-12-08T12:38:00.000Z", user_id: "qa-owner", display_name: "Africana", avatar_url: null }] }) }));
  await page.route(url => url.pathname === "/api/pages/follow", route => route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({ following: [] }) }));
  await page.route(url => url.pathname === "/api/search", route => route.fulfill({
    status: 200,
    contentType: "application/json",
    body: JSON.stringify({
      people: [{ id: "qa-search-person", display_name: "Mosaic Person", username: "mosaic-person", verified_at: null, is_private: 0 }],
      posts: [{ id: "qa-search-post", title: "Mosaic search post", url: "https://qa-fixture.blogspot.com/2026/12/mosaic-search-post.html", display_name: "Testagram QA", source: "Blogger", created_at: new Date().toISOString() }],
      federatedPosts: [],
      communities: [{ id: "qa-search-community", name: "Mosaic community", topic: "Mosaic", members: 12 }],
      questions: [{ id: "qa-search-question", title: "Mosaic search question", answers: 1, upvotes: 2, body: "A fixture question", topics: "Mosaic", display_name: "Testagram QA", user_id: "qa-owner" }],
      answers: [{ id: "qa-search-answer", question_id: "qa-search-question", question_title: "Mosaic search question", title: "A fixture answer", display_name: "Testagram QA" }],
      pages: [{ id: "qa-search-page", slug: "mosaic-page", name: "Mosaic Page", category: "Community", owner_name: "Testagram QA" }],
      media: [{ id: "qa-search-media", media_url: "https://qa-fixture.blogspot.com/images/mosaic-search.jpg", filename: "mosaic-search.jpg", mime_type: "image/jpeg", display_name: "Testagram QA", alt_text: "Mosaic search fixture" }],
    }),
  }));
  await page.route("**/api/public/feed**", route => route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({ feed: { entry: entries, "openSearch$totalResults": { $t: String(entries.length) } } }) }));
  await page.route("**/api/public/posts**", route => route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({ feed: { entry: entries, "openSearch$totalResults": { $t: String(entries.length) } } }) }));
  await page.route(url => url.hostname === "hotladiesprettynyash.blogspot.com" && url.pathname.includes("/feeds/posts/default"), async route => {
    const requestUrl = new URL(route.request().url());
    const callback = requestUrl.searchParams.get("callback");
    assert.ok(callback, "Blogger JSONP feed callback should be present");
    const payload = { feed: { entry: entries, "openSearch$totalResults": { $t: String(entries.length) } } };
    await route.fulfill({ status: 200, contentType: "application/javascript", body: callback + "(" + JSON.stringify(payload) + ");" });
  });
  await page.route("**/api/public/videos**", route => {
    const videoEntries = entries.filter(entry => /Video scroll fixture|Second Reel fixture/.test(entry.title.$t)).map(entry => ({ ...entry, provider: "blogger" }));
    console.log("Serving deterministic public-video fixtures:", videoEntries.length, route.request().url());
    return route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({ feed: { entry: videoEntries, "openSearch$totalResults": { $t: String(videoEntries.length) } } }) });
  });
  await page.route(url => url.pathname === "/api/comments", route =>
    route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({ comments: [] }) }));
  await page.route(url => url.pathname.startsWith("/api/communities"), route =>
    route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({ communities: [], members: [], questions: [], posts: [], requests: [], bans: [] }) }));
  await page.route(url => url.hostname === "www.youtube-nocookie.com" && url.pathname.startsWith("/embed/"), route =>
    route.fulfill({ status: 200, contentType: "text/html", body: "<!doctype html><html><body>Testagram video fixture</body></html>" }));
  await page.route(url => url.hostname === "www.blogger.com" && url.pathname === "/video.g", route =>
    route.fulfill({ status: 200, contentType: "text/html", body: "<!doctype html><html><body>Blogger native player acceptance fixture</body></html>" }));
}

async function exercisePageExperience(page, prefix) {
  await page.evaluate(() => { location.hash = "#/pages"; window.scrollTo(0, 0); });
  await page.locator(".pages-discovery-heading").waitFor({ timeout: 10000 });
  const filters = page.locator(".pages-filter-row");
  await filters.getByRole("button", { name: "Community" }).click();
  assert.equal(await filters.locator("button[aria-pressed='true']").innerText(), "Community", prefix + " Page category filter should be interactive");
  assert.equal(await filters.locator("small").innerText(), "1 results", prefix + " Page result count should follow the selected category");
  await filters.getByRole("button", { name: "Creators" }).click();
  assert.equal(await filters.locator("small").innerText(), "0 results", prefix + " unmatched categories should show an honest empty result");
  await filters.getByRole("button", { name: "Community" }).click();
  await page.getByRole("button", { name: "Explore Page" }).click();
  const profile = page.locator(".page-experience");
  await profile.waitFor({ timeout: 10000 });
  assert.match(await profile.innerText(), /TESTAGRAM PUBLICATION · COMMUNITY/, prefix + " Page header should expose its publication category");
  assert.match(await profile.innerText(), /TestagramNews/, prefix + " Page profile should render the requested identity");
  assert.match(await profile.innerText(), /Managed by Africana/, prefix + " Page should attribute its manager");
  assert.match(await profile.innerText(), /2\s+Followers/, prefix + " Page should render its real follower total");
  await profile.getByText(/Amazing 😍 to be here 💖/).waitFor({ timeout: 10000 });
  assert.match(await profile.innerText(), /Amazing 😍 to be here 💖/, prefix + " Page overview should render its latest update");
  const tabs = profile.getByRole("tablist", { name: "Page sections" });
  for (const label of ["Overview", "Posts", "Highlights", "Resources", "About", "Followers", "Team", "Insights"]) {
    assert.equal(await tabs.getByRole("tab", { name: new RegExp(label) }).count(), 1, prefix + " Page should expose " + label);
  }
  await tabs.getByRole("tab", { name: "About" }).click();
  assert.equal(await tabs.getByRole("tab", { name: "About" }).getAttribute("aria-selected"), "true", prefix + " Page tabs should expose their active state");
  await profile.getByRole("button", { name: "← All Pages" }).click();
  await page.locator(".pages-discovery-heading").waitFor({ timeout: 10000 });
  assert.equal(await page.locator(".page-experience").count(), 0, prefix + " Page breadcrumb should return to discovery");
  await page.screenshot({ path: path.join(out, prefix + "-community-pages.png"), fullPage: true });
}

async function exerciseModerationCenter(browser, prefix) {
  const anonymous = await browser.newPage({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
  capturePageErrors(anonymous);
  await installFixtures(anonymous);
  await anonymous.goto(base + "#/moderation", { waitUntil: "domcontentloaded", timeout: 60000 });
  const anonymousWorkspace = anonymous.locator(".moderation-center");
  await anonymousWorkspace.waitFor({ timeout: 10000 });
  assert.match(await anonymousWorkspace.innerText(), /Sign in to continue/, prefix + " unauthenticated visitors must not see moderation data");
  assert.equal(await anonymousWorkspace.getByRole("button", { name: "Sign in" }).count(), 1, prefix + " moderation route should offer the sign-in action");
  const anonymousWidth = await anonymous.evaluate(() => ({ viewport: window.innerWidth, width: document.documentElement.scrollWidth }));
  assert.ok(anonymousWidth.width <= anonymousWidth.viewport + 1, prefix + " anonymous moderation route must not overflow");
  await anonymous.screenshot({ path: path.join(out, prefix + "-moderation-sign-in.png"), fullPage: true });
  await anonymous.close();

  const moderator = await browser.newPage({ viewport: { width: 1280, height: 900 }, deviceScaleFactor: 1 });
  capturePageErrors(moderator);
  await installFixtures(moderator);
  let reportStatus = "open";
  let sellerStatus = "pending";
  await moderator.route(url => url.pathname === "/api/me", route => route.fulfill({
    status: 200,
    contentType: "application/json",
    body: JSON.stringify({
      user: { id: "qa-moderator", email: "moderator@example.test", emailVerified: true, displayName: "Moderator QA", avatarUrl: null, isModerator: true, profileUrl: null, handle: "moderator-qa", username: "moderator-qa", bio: "", website: "", location: "", coverUrl: "", isPrivate: false, pinnedPostKey: "", verifiedAt: "" },
      blogs: [], bloggerOnboarding: { status: "authorization_required", last_error_code: null, updated_at: null }, preferredBlogId: ""
    })
  }));
  await moderator.route(url => url.pathname === "/api/moderation/reports", async route => {
    if (route.request().method() === "GET") {
      return route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({ reports: [{ id: "qa-report-1", reporter_name: "Reporter QA", target_type: "post", target_key: "https://qa-fixture.blogspot.com/reported-post", reason: "Spam or misleading content", details: "Deterministic moderation acceptance fixture", status: reportStatus, created_at: "2026-12-12T12:00:00.000Z", review_notes: null }] }) });
    }
    const payload = route.request().postDataJSON();
    reportStatus = payload.status;
    return route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({ reviewed: true, reportId: payload.reportId, status: reportStatus }) });
  });
  await moderator.route(url => url.pathname === "/api/moderation/sellers", route => route.fulfill({
    status: 200,
    contentType: "application/json",
    body: JSON.stringify({ verifications: [{ id: "qa-seller-1", user_id: "qa-seller", legal_name: "Seller QA", phone: "+254700000000", business_name: "Test Shop", status: sellerStatus, created_at: "2026-12-12T12:00:00.000Z", display_name: "Seller QA" }] })
  }));
  await moderator.route(url => url.pathname === "/api/moderation/sellers/review", async route => {
    const payload = route.request().postDataJSON();
    sellerStatus = payload.status;
    return route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({ reviewed: true, status: sellerStatus }) });
  });
  await moderator.goto(base + "#/moderation", { waitUntil: "domcontentloaded", timeout: 60000 });
  const workspace = moderator.locator(".moderation-center");
  await workspace.waitFor({ timeout: 10000 });
  await workspace.getByText("Reporter QA").waitFor({ timeout: 10000 });
  assert.match(await workspace.innerText(), /Reporter QA/, prefix + " moderator report queue should render the reporter");
  await workspace.getByRole("button", { name: "Mark reviewed" }).click();
  await workspace.locator(".status-reviewed").waitFor({ timeout: 10000 });
  assert.equal(reportStatus, "reviewed", prefix + " report review should call the protected review endpoint");
  await workspace.getByRole("tab", { name: /Seller verification/ }).click();
  await workspace.getByText("Test Shop").waitFor({ timeout: 10000 });
  assert.match(await workspace.innerText(), /Test Shop/, prefix + " moderator seller queue should render the business");
  await workspace.getByRole("button", { name: "Approve" }).click();
  await workspace.locator(".status-approved").waitFor({ timeout: 10000 });
  assert.equal(sellerStatus, "approved", prefix + " seller approval should call the protected review endpoint");
  const moderatorWidth = await moderator.evaluate(() => ({ viewport: window.innerWidth, width: document.documentElement.scrollWidth }));
  assert.ok(moderatorWidth.width <= moderatorWidth.viewport + 1, prefix + " moderation queues must not overflow");
  await moderator.screenshot({ path: path.join(out, prefix + "-moderation-center.png"), fullPage: true });
  await moderator.close();
}

async function exerciseExploreCategories(page, prefix) {
  await page.evaluate(() => { location.hash = "#/explore"; window.scrollTo(0, 0); });
  const studio = page.locator('[data-testid="explore-studio"]');
  await studio.waitFor({ timeout: 10000 });
  const homeDiscovery = page.locator('[data-testid="home-discovery"]');
  await homeDiscovery.waitFor({ timeout: 10000 });
  assert.equal(await page.locator(".main-feed .lazy-section-fallback[role='alert']").count(), 0, prefix + " Explore Studio and Home discovery must both mount without a section error boundary");
  assert.match(await homeDiscovery.innerText(), /Discover across Testagram/, prefix + " Explore must retain the complementary Home discovery modules");
  const destinationDirectory = studio.locator('[data-testid="explore-destination-directory"]');
  await destinationDirectory.waitFor({ timeout: 10000 });
  const destinationGroups = destinationDirectory.locator(".explore-destination-group");
  assert.equal(await destinationGroups.count(), 3, prefix + " Explore should distribute destinations across three balanced sections");
  const expectedGroups = [["Community", 7], ["Your space", 8], ["Create & grow", 4]];
  for (let index = 0; index < expectedGroups.length; index++) {
    const group = destinationGroups.nth(index);
    assert.equal(await group.locator("h4").innerText(), expectedGroups[index][0], prefix + " Explore destination group should be " + expectedGroups[index][0]);
    assert.equal(await group.locator(".home-feature-tile").count(), expectedGroups[index][1], prefix + " " + expectedGroups[index][0] + " should expose its complete destination set");
  }
  assert.equal(await destinationDirectory.locator(".home-feature-tile").count(), 19, prefix + " Explore should contain all nineteen non-discovery destinations for ordinary users");
  await destinationDirectory.getByRole("button", { name: /Community Pages/ }).click();
  await page.waitForFunction(() => location.hash.startsWith("#/pages"), null, { timeout: 10000 });
  await page.evaluate(() => { location.hash = "#/explore"; window.scrollTo(0, 0); });
  await destinationDirectory.waitFor({ timeout: 10000 });
  const tabs = studio.locator(".explore-studio-primary-tabs");
  await tabs.getByRole("tab", { name: "News" }).click();
  await studio.locator(".explore-studio-news-desk").waitFor({ timeout: 10000 });
  assert.equal(await studio.locator(".explore-studio-news-lead").count(), 1, prefix + " News should promote one real lead conversation");
  assert.ok(await studio.locator(".explore-studio-news-row").count() >= 1, prefix + " News should show recent public conversations");
  assert.match(await studio.locator(".explore-studio-news-desk").innerText(), /BLOGGER · TESTAGRAM/, prefix + " News should attribute the canonical Blogger source");
  assert.match(await studio.locator(".explore-studio-category-intro").innerText(), /not an independently verified newswire/, prefix + " News should disclose its community-feed scope");

  await tabs.getByRole("tab", { name: "Sports" }).click();
  await studio.locator(".explore-studio-category-desk-sports").waitFor({ timeout: 10000 });
  await studio.locator(".explore-studio-category-trends").waitFor({ timeout: 10000 });
  assert.match(await studio.locator(".explore-studio-category-desk-sports").innerText(), /Premier League match report/, prefix + " Sports should promote a real matching public post");

  await tabs.getByRole("tab", { name: "Entertainment" }).click();
  await studio.locator(".explore-studio-category-desk-entertainment").waitFor({ timeout: 10000 });
  assert.match(await studio.locator(".explore-studio-category-desk-entertainment").innerText(), /Music festival entertainment update/, prefix + " Entertainment should promote a real matching public post");

  await tabs.getByRole("tab", { name: "Explore" }).click();
  await studio.locator(".explore-studio-today-news").waitFor({ timeout: 10000 });
  assert.ok(await studio.locator(".explore-studio-today-news .explore-studio-news-row").count() >= 1, prefix + " Explore home should preview real public news");
  assert.ok(await studio.locator(".explore-studio-trend-strip").count() === 1, prefix + " Explore home should retain its live trend strip");
  await page.screenshot({ path: path.join(out, prefix + "-explore-editorial-desk.png"), fullPage: true });
}

async function exerciseDiscoveryMosaics(page, prefix) {
  await page.evaluate(() => { location.hash = "#/trending"; window.scrollTo(0, 0); });
  await page.locator(".trending-discovery").waitFor({ timeout: 10000 });
  await page.locator(".trending-period button").filter({ hasText: "7 days" }).click();
  await page.locator(".trending-topic-card").first().waitFor({ timeout: 10000 });
  const trending = await page.evaluate(() => {
    const grid=document.querySelector(".trending-topic-list");
    const style=grid?getComputedStyle(grid):null;
    return {
      width:document.documentElement.scrollWidth,
      viewport:window.innerWidth,
      columns:style?.gridTemplateColumns.split(" ").length||0,
      template:style?.gridTemplateColumns||"missing",
      display:style?.display||"missing",
      insideAppShell:!!grid?.closest(".app-shell"),
      stylesheets:[...document.styleSheets].map(sheet=>sheet.href||"inline").filter(href=>href==="inline"||href.includes("unified-discovery-mosaic")||href.includes("world-class-mosaic")||href.includes("trending-discovery")),
    };
  });
  console.log(prefix+" Trending grid diagnostics "+JSON.stringify(trending));
  assert.ok(trending.width <= trending.viewport + 1, prefix + " Trending mosaic must not overflow");
  assert.equal(trending.columns, trending.viewport <= 760 ? 6 : 12, prefix + " Trending must use the shared responsive mosaic grid");
  await page.screenshot({ path: path.join(out, prefix + "-trending-mosaic.png"), fullPage: true });

  await page.evaluate(() => { location.hash = "#/hashtags"; window.scrollTo(0, 0); });
  await page.locator(".hashtag-studio").waitFor({ timeout: 10000 });
  await page.locator(".hashtag-topic-card").first().waitFor({ timeout: 10000 });
  const hashtags = await page.evaluate(() => ({
    width: document.documentElement.scrollWidth,
    viewport: window.innerWidth,
    columns: getComputedStyle(document.querySelector(".hashtag-topic-grid")).gridTemplateColumns.split(" ").length,
  }));
  assert.ok(hashtags.width <= hashtags.viewport + 1, prefix + " Hashtag mosaic must not overflow");
  assert.equal(hashtags.columns, hashtags.viewport <= 760 ? 6 : 12, prefix + " Hashtags must use the shared responsive mosaic grid");
  await page.locator(".hashtag-topic-open").first().click();
  await page.locator(".hashtag-topic-detail").waitFor({ timeout: 10000 });
  assert.match(await page.evaluate(() => location.hash), /^#\/hashtags\?tag=/, prefix + " Hashtag tile must preserve its deep link");
  await page.screenshot({ path: path.join(out, prefix + "-hashtag-detail.png"), fullPage: true });

  await page.evaluate(() => { location.hash = "#/search"; window.scrollTo(0, 0); });
  const search = page.locator("#testagram-unified-search");
  await search.waitFor({ timeout: 10000 });
  await search.fill("mos");
  await page.locator(".search-suggestions").waitFor({ timeout: 10000 });
  await page.locator(".search-suggestion").filter({ hasText: "#mosaic-qa" }).click();
  await page.locator("#testagram-search-results").scrollIntoViewIfNeeded();
  await page.locator(".search-result-groups").waitFor({ timeout: 10000 });
  await page.locator('[data-search-category="posts"] .deep-search-item').filter({ hasText: "Mosaic search post" }).waitFor({ timeout: 10000 });
  await page.locator(".search-result-groups > div").nth(2).getByRole("button", { name: /#mosaic-qa/ }).waitFor({ timeout: 10000 });
  const results = await page.evaluate(() => ({
    width: document.documentElement.scrollWidth,
    viewport: window.innerWidth,
    columns: getComputedStyle(document.querySelector(".search-result-groups")).gridTemplateColumns.split(" ").length,
    groups: document.querySelectorAll(".search-result-groups > div").length,
  }));
  assert.ok(results.width <= results.viewport + 1, prefix + " Unified Search mosaic must not overflow");
  assert.equal(results.columns, results.viewport <= 760 ? 6 : 12, prefix + " Search must use the shared responsive mosaic grid");
  assert.ok(results.groups >= 7, prefix + " Unified Search must retain all discovery categories");
  const scopeTabs = page.locator(".search-scope-tabs");
  const resultGroups = page.locator(".search-result-groups");
  const expectedScopes = [
    ["All", "all", 7], ["Posts", "posts", 1], ["People", "people", 1],
    ["Topics", "topics", 1], ["Communities", "communities", 1],
    ["Questions", "questions", 2], ["Pages", "pages", 1], ["Media", "media", 0],
  ];
  for (const [label, scope, visibleGroups] of expectedScopes) {
    const tab = scopeTabs.getByRole("tab", { name: label });
    await tab.click();
    assert.equal(await page.locator("#testagram-search-results").getAttribute("data-scope"), scope, prefix + " " + label + " tab must update the result scope");
    assert.equal(await tab.getAttribute("aria-selected"), "true", prefix + " " + label + " tab must expose its selected state");
    assert.equal(await tab.getAttribute("tabindex"), "0", prefix + " " + label + " tab must be the roving keyboard tab stop");
    assert.equal(await resultGroups.locator(":scope > div:visible").count(), visibleGroups, prefix + " " + label + " tab must show only its matching result groups");
    if (label === "Media" || label === "All") {
      await page.locator(".search-deep-results .tg-lazy-section").last().scrollIntoViewIfNeeded();
      await page.locator(".search-media-results").waitFor({ timeout: 10000 });
      assert.equal(await page.locator(".search-media-results:visible .search-media-item").count(), 1, prefix + " " + label + " tab must show matching media cards");
    } else {
      assert.equal(await page.locator(".search-media-results:visible").count(), 0, prefix + " " + label + " tab must hide unrelated media results");
    }
  }
  await scopeTabs.getByRole("tab", { name: "All" }).focus();
  await page.keyboard.press("ArrowRight");
  assert.equal(await scopeTabs.getByRole("tab", { name: "Posts" }).getAttribute("aria-selected"), "true", prefix + " ArrowRight must move and activate the next search tab");
  await page.keyboard.press("End");
  assert.equal(await scopeTabs.getByRole("tab", { name: "Media" }).getAttribute("aria-selected"), "true", prefix + " End must move and activate the last search tab");
  await page.keyboard.press("Home");
  assert.equal(await scopeTabs.getByRole("tab", { name: "All" }).getAttribute("aria-selected"), "true", prefix + " Home must move and activate the first search tab");
  await page.screenshot({ path: path.join(out, prefix + "-unified-search-mosaic.png"), fullPage: true });
  await page.locator(".search-refresh-button").click();
  await page.locator("#testagram-search-status").filter({ hasText: "Live results across Testagram" }).waitFor({ timeout: 10000 });

  await scopeTabs.getByRole("tab", { name: "Media" }).click();
  await page.locator(".search-media-item").first().scrollIntoViewIfNeeded();
  await page.locator(".search-media-item").first().click();
  await page.locator(".media-preview-modal").waitFor({ timeout: 10000 });
  const selectedMediaTitle = await page.locator(".media-preview-modal header b").textContent();
  assert.match(await page.evaluate(() => location.hash), /scope=media.*mediaId=/, prefix + " Selecting media must create an exact media deep link");
  await page.reload({ waitUntil: "domcontentloaded" });
  await page.locator(".media-preview-modal").waitFor({ timeout: 15000 });
  assert.equal(await page.locator(".media-preview-modal header b").textContent(), selectedMediaTitle, prefix + " Refresh must restore the exact selected media preview");
  await page.getByRole("button", { name: "Close media preview" }).click();
  await page.locator(".media-preview-modal").waitFor({ state: "detached", timeout: 10000 });
  await page.locator(".search-scope-tabs").getByRole("tab", { name: "All" }).click();

  await page.locator(".search-result-groups > div").nth(2).getByRole("button", { name: /#mosaic-qa/ }).click();
  await page.locator(".hashtag-topic-detail").waitFor({ timeout: 10000 });
  assert.match(await page.evaluate(() => location.hash), /^#\/hashtags\?tag=mosaic-qa$/, prefix + " Search hashtag selection must resolve to the canonical hashtag deep link");
}

const capturePageErrors = page => page.on("pageerror", error => failures.push(error.message));

const exerciseSocialDesk = async (page, label) => {
  await page.evaluate(() => { location.hash = "#/desk"; window.scrollTo(0, 0); });
  const desk = page.locator('[data-testid="social-desk"]');
  await desk.waitFor({ timeout: 15000 });
  assert.equal(await desk.locator(".social-desk-column").count(), 3, label + " Social Desk should start with three useful columns");
  for (const kind of ["saved", "communities", "questions", "federation", "feeds"]) {
    await desk.getByLabel("Add a column").selectOption(kind);
    await desk.locator(".social-desk-add").click();
  }
  assert.equal(await desk.locator(".social-desk-column").count(), 8, label + " Social Desk should add all eight supported timeline columns");
  assert.equal(await desk.locator(".social-desk-add").isDisabled(), true, label + " Social Desk must enforce its eight-column limit");
  await desk.locator('[data-column-kind="saved"] [aria-label="Move left"]').click();
  assert.equal(await desk.locator(".social-desk-column").nth(2).getAttribute("data-column-kind"), "saved", label + " column controls should reorder columns");
  await desk.locator(".social-desk-column").first().focus();
  await page.keyboard.press("Alt+Shift+1");
  assert.equal(await page.evaluate(() => document.activeElement?.getAttribute("data-column-kind")), "home", label + " numbered keyboard shortcut should focus the first column");
  await page.reload({ waitUntil: "domcontentloaded", timeout: 60000 });
  const persisted = page.locator('[data-testid="social-desk"]');
  await persisted.waitFor({ timeout: 15000 });
  assert.equal(await persisted.locator(".social-desk-column").count(), 8, label + " column layout should persist across reloads");
  assert.equal(await persisted.locator(".social-desk-column").nth(2).getAttribute("data-column-kind"), "saved", label + " reordered columns should persist across reloads");
  const metrics = await page.evaluate(() => ({ width: document.documentElement.scrollWidth, viewport: window.innerWidth, columnsWidth: document.querySelector(".social-desk-columns")?.clientWidth || 0 }));
  assert.ok(metrics.width <= metrics.viewport + 1, label + " Social Desk must not create page-level horizontal overflow");
  assert.ok(metrics.columnsWidth > 0, label + " Social Desk columns must have a measurable scroll container");
  await page.screenshot({ path: path.join(out, label + "-social-desk.png"), fullPage: true });
  await page.evaluate(() => { location.hash = "#/home"; window.scrollTo(0, 0); });
  await page.locator(".home-feature-mosaic").waitFor({ timeout: 15000 });
};


try {
  const desktop = await browser.newPage({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1 });
  capturePageErrors(desktop);
  await installFixtures(desktop);
  await desktop.goto(base, { waitUntil: "domcontentloaded", timeout: 60000 });
  await desktop.locator(".app-shell").waitFor({ timeout: 30000 });
  await desktop.locator("article.post-card[data-testagram-post]").nth(6).waitFor({ timeout: 15000 });
  const desktopHomeHierarchy = await desktop.evaluate(() => {
    const composer = document.querySelector(".composer");
    const firstPost = document.querySelector("article.post-card[data-testagram-post]");
    return {
      composerTop: composer ? composer.getBoundingClientRect().top : Infinity,
      firstPostTop: firstPost ? firstPost.getBoundingClientRect().top : -Infinity,
      discoveryOnHome: !!document.querySelector(".home-discovery"),
    };
  });
  assert.ok(desktopHomeHierarchy.composerTop < desktopHomeHierarchy.firstPostTop, "Desktop Home composer must precede the public timeline");
  assert.equal(desktopHomeHierarchy.discoveryOnHome, false, "Large discovery panels must not interrupt the primary Home timeline");
  await desktop.locator(".home-feature-mosaic").waitFor({ timeout: 10000 });
  const sidebarIdentity = await desktop.locator(".sidebar-community-card").evaluate(card => {
    const title = card.querySelector("b");
    const stats = card.querySelector(".community-stats");
    return {
      cardWidth: card.clientWidth,
      titleWidth: title?.getBoundingClientRect().width || 0,
      statsDisplay: stats ? getComputedStyle(stats).display : "",
      statsDirection: stats ? getComputedStyle(stats).flexDirection : "",
    };
  });
  assert.ok(sidebarIdentity.cardWidth >= 180 && sidebarIdentity.titleWidth >= 150, "Desktop sidebar community identity must retain a readable title width");
  assert.equal(sidebarIdentity.statsDisplay, "flex", "Sidebar community statistics must remain a horizontal row");
  assert.equal(sidebarIdentity.statsDirection, "row", "Sidebar community statistics must not collapse into a vertical column");
  assert.equal(await desktop.locator(".home-feature-group").count(), 1, "Home should contain only its focused discovery destination group");
  assert.equal(await desktop.locator(".home-feature-tile").count(), 7, "Home mosaic should expose only the seven discovery destinations");
  await desktop.locator(".home-feature-tile").filter({ hasText: "Search everything" }).click();
  await desktop.waitForFunction(() => location.hash.startsWith("#/search"), null, { timeout: 10000 });
  await desktop.evaluate(() => { location.hash = "#/home"; });
  await desktop.locator(".home-feature-mosaic").waitFor({ timeout: 10000 });
  await desktop.screenshot({ path: path.join(out, "desktop-home-feature-mosaic.png"), fullPage: true });
  const desktopMetrics = await desktop.evaluate(() => {
    const grid = document.querySelector(".page-grid");
    return {
      viewport: window.innerWidth,
      documentWidth: document.documentElement.scrollWidth,
      gridColumns: grid ? getComputedStyle(grid).gridTemplateColumns.split(" ").length : 0,
      brandVisible: !!document.querySelector(".topbar .brand"),
      postCards: document.querySelectorAll("article.post-card[data-testagram-post]").length,
      rightRailVisible: (() => { const rail=document.querySelector(".right-rail"); return !!rail && getComputedStyle(rail).display!=="none" && rail.getBoundingClientRect().width>0; })(),
    };
  });
  assert.equal(desktopMetrics.brandVisible, true, "Desktop Testagram brand should render");
  assert.ok(desktopMetrics.documentWidth <= desktopMetrics.viewport + 1, "Desktop layout must not overflow horizontally");
  assert.ok(desktopMetrics.gridColumns >= 2, "Desktop should render a multi-column application layout");
  assert.equal(desktopMetrics.rightRailVisible, true, "Wide desktop should expose the right-hand discovery rail");
  assert.ok(desktopMetrics.postCards >= 7, "Deterministic Blogger feed fixtures should render");
  const desktopMosaic = await desktop.evaluate(() => {
    const grid=document.querySelector(".posts-list[data-layout='mosaic']");
    const cards=grid?[...grid.querySelectorAll(":scope > article.post-card")]:[];
    const widths=cards.slice(0,7).map(card=>card.getBoundingClientRect().width);
    return {
      columns:grid?getComputedStyle(grid).gridTemplateColumns.split(" ").length:0,
      width:grid?.getBoundingClientRect().width||0,
      widths,
      cardCount:cards.length,
      cardOverflows:cards.slice(0,7).filter(card=>card.scrollWidth>card.clientWidth+1).map(card=>({id:card.dataset.testagramPost,width:card.clientWidth,scrollWidth:card.scrollWidth})),
      overflow:grid?grid.scrollWidth>grid.clientWidth+1:false,overflowNodes:grid?[...grid.querySelectorAll("*")].map(node=>({tag:node.tagName,cls:typeof node.className==="string"?node.className:"",width:Math.round(node.getBoundingClientRect().width),scrollWidth:node.scrollWidth,clientWidth:node.clientWidth,overflow:node.scrollWidth>node.clientWidth+1})).filter(item=>item.overflow||item.width>grid.getBoundingClientRect().width+2).slice(0,20):[]
    };
  });
  assert.equal(desktopMosaic.columns,1,"Desktop Home should render one full-width post column");
  assert.ok(desktopMosaic.cardCount>=7,"Desktop unified timeline should retain the real mixed post inventory");
  assert.ok(desktopMosaic.width>0 && desktopMosaic.width<=desktopMetrics.viewport,"Desktop live feed must stay inside the feed column");
  assert.equal(desktopMosaic.overflow,false,"Desktop unified feed must not overflow horizontally: "+JSON.stringify(desktopMosaic.overflowNodes));
  assert.equal(desktopMosaic.cardOverflows.length,0,"Every desktop post card must contain its content without horizontal overflow: "+JSON.stringify(desktopMosaic.cardOverflows));
  assert.ok(desktopMosaic.widths.every(width=>Math.abs(width-desktopMosaic.width)<=2),"Every desktop post must occupy the same full feed width");
  await desktop.screenshot({ path: path.join(out, "desktop-1440x900.png"), fullPage: true });
  await exerciseDiscoveryMosaics(desktop, "desktop");
  await exerciseExploreCategories(desktop, "desktop");
  await exerciseSocialDesk(desktop, "desktop");
  await exercisePageExperience(desktop, "desktop");
  await exerciseModerationCenter(browser, "desktop");
  await desktop.goto(base + "#/saved", { waitUntil: "domcontentloaded", timeout: 60000 });
  await desktop.reload({ waitUntil: "domcontentloaded", timeout: 60000 });
  await desktop.getByText("No saved posts yet.").waitFor({ timeout: 10000 });
  await desktop.evaluate(() => { location.hash = "#/home"; window.scrollTo(0, 0); });
  await desktop.locator("article.post-card[data-testagram-post]").first().waitFor({ timeout: 10000 });
  assert.equal(await desktop.getByText("No saved posts yet.").count(), 0, "Direct Home navigation must leave the Saved view behind");

  await desktop.evaluate(() => { location.hash = "#/communities"; window.scrollTo(0, 0); });
  await desktop.locator(".community-discovery-controls").waitFor({ timeout: 10000 });
  assert.equal(await desktop.getByRole("combobox", { name: "Sort communities" }).count(), 1, "Community discovery should expose its sort selector");
  const desktopCommunityWidth = await desktop.evaluate(() => document.documentElement.scrollWidth);
  assert.ok(desktopCommunityWidth <= 1441, "Desktop community discovery must not overflow");
  // Settings and activity history are first-class, searchable destinations on both breakpoints.
  await desktop.evaluate(() => { location.hash = "#/settings"; window.scrollTo(0, 0); });
  await desktop.locator(".settings-hub").waitFor({ timeout: 10000 });
  const settingsSearch = desktop.getByRole("searchbox", { name: "Search settings" });
  await settingsSearch.fill("notifications");
  assert.equal(await desktop.locator(".settings-hub-categories button").count(), 1, "Settings search should narrow the category list");
  assert.equal(await desktop.locator(".settings-hub-categories button").filter({ has: desktop.getByText("Notifications", { exact: true }) }).count(), 1, "Notifications settings should remain discoverable");
  await settingsSearch.fill("");
  await desktop.screenshot({ path: path.join(out, "desktop-settings-hub.png"), fullPage: true });
  await desktop.evaluate(() => { location.hash = "#/video-history"; window.scrollTo(0, 0); });
  await desktop.locator(".video-history-panel").waitFor({ timeout: 10000 });
  await desktop.getByRole("tab", { name: /Likes/ }).click();
  await desktop.getByRole("tab", { name: /Recently watched/ }).click();
  await desktop.screenshot({ path: path.join(out, "desktop-history.png"), fullPage: true });
  await desktop.evaluate(() => { location.hash = "#/curation"; window.scrollTo(0, 0); });
  await desktop.locator(".curation-discovery-tools").waitFor({ timeout: 10000 });
  await desktop.getByRole("searchbox", { name: "Search lists, topics or creators" }).fill("kenya");
  await desktop.screenshot({ path: path.join(out, "desktop-lists.png"), fullPage: true });

  await desktop.evaluate(() => { location.hash = "#/questions"; window.scrollTo(0, 0); });
  await desktop.locator(".question-sort").waitFor({ timeout: 10000 });
  assert.equal(await desktop.getByRole("combobox", { name: "Sort questions" }).count(), 1, "Question discovery should expose its sort selector");
  const desktopQuestionWidth = await desktop.evaluate(() => document.documentElement.scrollWidth);
  assert.ok(desktopQuestionWidth <= 1441, "Desktop question discovery must not overflow");
  await desktop.evaluate(() => { location.hash = "#/home"; window.scrollTo(0, 0); });

  const articleFixtureCard = desktop.locator("article.post-card[data-testagram-post]").filter({ hasText: "Profile and conversation fixture" });
  const postKey = await articleFixtureCard.getAttribute("data-testagram-post");
  assert.ok(postKey, "Feed card should expose its stable post key");
  await desktop.evaluate(key => { location.hash = "#/post?key=" + encodeURIComponent(key); }, postKey);
  await desktop.locator(".post-detail-page").waitFor({ timeout: 15000 });
  await desktop.locator(".post-detail-original").waitFor({ timeout: 10000 });
  const articleParagraphs = desktop.locator("[data-testid=article-paragraphs] > p");
  assert.equal(await articleParagraphs.count(), 2, "Blogger article paragraphs must render as separate paragraph elements");
  assert.equal((await articleParagraphs.nth(0).innerText()).trim(), "First article paragraph for deterministic reading-layout verification.");
  assert.equal((await articleParagraphs.nth(1).innerText()).trim(), "Second article paragraph must remain visually separate from the first.");
  await desktop.screenshot({ path: path.join(out, "desktop-post-detail.png"), fullPage: true });

  await desktop.evaluate(() => { location.hash = "#/home"; window.scrollTo(0, 0); });
  const desktopVideo = desktop.locator("article.post-card").filter({ hasText: "Video scroll fixture" }).locator(".post-video");
  await desktopVideo.waitFor({ timeout: 10000 });
  const videoBeforeScroll = await desktopVideo.locator("iframe").count();
  await desktopVideo.scrollIntoViewIfNeeded();
  await desktopVideo.locator("iframe").waitFor({ timeout: 10000 });
  const bloggerPlayerSrc = await desktopVideo.locator("iframe").getAttribute("src");
  assert.match(bloggerPlayerSrc || "", /^https:\/\/www\.blogger\.com\/video\.g\?token=qa-testagram-video-token-0001/, "Blogger posts must mount the canonical native player rather than converting to an external video host");
  await desktopVideo.locator(".embedded-video-open-link").getByText("Open Blogger").waitFor({ timeout: 5000 });
  await desktop.evaluate(() => window.scrollTo(0, 0));
  await desktopVideo.locator(".video-waiting").waitFor({ timeout: 5000 });
  const videoAfterScrollAway = await desktopVideo.locator("iframe").count();
  assert.equal(videoBeforeScroll, 0, "Off-screen video should not mount its player before entering view");
  assert.equal(videoAfterScrollAway, 0, "Video player should unmount after scrolling out of view");
  await desktop.locator("article.post-card").first().locator(".post-avatar-button").click();
  await desktop.locator(".profile-page").waitFor({ timeout: 10000 });
  await desktop.screenshot({ path: path.join(out, "desktop-profile-navigation.png"), fullPage: true });

  // Return from profile navigation to the feed before using its feed-only composer entry point.
  await desktop.evaluate(() => { location.hash = "#/home"; window.scrollTo(0, 0); });
  await desktop.locator(".composer-button").waitFor({ state: "visible", timeout: 10000 });
  // Composer acceptance: accessible dialog, readable controls, type switching and character feedback.
  await desktop.locator(".composer-button").click();
  const composer = desktop.getByRole("dialog", { name: /Create a post/i });
  await composer.waitFor({ timeout: 10000 });
  const focusCycle = await composer.evaluate(el => {
    const items = [...el.querySelectorAll('a[href],button:not([disabled]),input:not([disabled]),textarea:not([disabled]),select:not([disabled]),[tabindex]:not([tabindex="-1"])')].filter(node => node.offsetWidth || node.offsetHeight || node.getClientRects().length);
    items[items.length - 1]?.focus();
    return { first: items[0]?.getAttribute("aria-label") || items[0]?.textContent?.trim() || items[0]?.tagName, count: items.length };
  });
  await desktop.keyboard.press("Tab");
  const focusWrapped = await composer.evaluate(el => el.contains(document.activeElement) && document.activeElement === el.querySelector("button.modal-close"));
  assert.ok(focusCycle.count > 3, "Composer should expose a useful keyboard focus sequence");
  assert.equal(focusWrapped, true, "Tab should remain inside the open composer dialog");
  assert.equal(await composer.getByRole("button", { name: "Quick post" }).count(), 1, "Quick post mode should be discoverable");
  const composerBody = composer.locator(".compose-label textarea").first();
  await composerBody.fill("A comfortable composer should make writing feel simple.");
  assert.match(await composer.locator(".compose-count").innerText(), /\d+\s*\/\s*5,000 characters/, "Character count should update while typing");
  await composer.getByRole("button", { name: "Article / blog" }).click();
  assert.equal(await composer.locator(".compose-label textarea").count(), 1, "Article mode should retain a single focused writing field");
  await composer.getByRole("button", { name: "Video", exact: true }).click();
  assert.equal(await composer.getByRole("button", { name: "▶ Videos" }).getAttribute("aria-pressed"), "true", "Video media picker should be active in video mode");
  assert.ok(await composer.getByText("Video caption / description").count(), "Video mode should explain the caption field");
  await composer.getByRole("button", { name: "Close composer" }).click();
  await composer.waitFor({ state: "detached", timeout: 5000 });

  // Community discovery and creation must be immediately understandable without an account.
  await desktop.getByRole("button", { name: /Groups/ }).click();
  const communityDisclosure = desktop.locator(".community-create-disclosure");
  await communityDisclosure.waitFor({ timeout: 10000 });
  assert.equal(await communityDisclosure.evaluate(el => el.open), false, "Community discovery should lead; creation should stay collapsed until requested");
  await desktop.locator(".community-topic-chips button").filter({ hasText: "Technology" }).click();
  assert.equal(await desktop.locator(".community-topic-chips button.active").innerText(), "Technology", "Community category chips should update the active topic");
  await desktop.screenshot({ path: path.join(out, "desktop-communities.png"), fullPage: true });
  await communityDisclosure.locator("summary").click();
  const communityForm = desktop.locator(".community-create-form");
  await communityForm.waitFor({ timeout: 10000 });
  assert.equal(await communityForm.getByRole("heading", { name: "Create a community" }).count(), 1, "Community creation should be discoverable from primary navigation");
  assert.equal(await communityForm.getByLabel("Community name").count(), 1, "Community name should have a programmatic label");
  assert.equal(await communityForm.getByLabel("What is this community about?").count(), 1, "Community description should have a programmatic label");
  assert.equal(await desktop.getByRole("textbox", { name: "Search communities" }).count(), 1, "Community directory should expose accessible search");
  assert.equal(await desktop.getByRole("textbox", { name: "Filter by exact topic" }).count(), 1, "Community directory should expose topic filtering");
  await communityForm.getByLabel("Community name").fill("Testagram Community QA");
  await communityForm.getByLabel("What is this community about?").fill("A deterministic browser acceptance fixture for community creation.");
  assert.equal(await communityForm.getByRole("button", { name: /Create community/ }).isEnabled(), true, "Valid community details should enable the create action");

  const mediumDesktop = await browser.newPage({ viewport: { width: 1280, height: 900 }, deviceScaleFactor: 1 });
  capturePageErrors(mediumDesktop);
  await installFixtures(mediumDesktop);
  await mediumDesktop.goto(base, { waitUntil: "domcontentloaded", timeout: 60000 });
  await mediumDesktop.locator(".app-shell").waitFor({ timeout: 30000 });
  const mediumMetrics = await mediumDesktop.evaluate(() => {
    const grid=document.querySelector(".page-grid"),rail=document.querySelector(".right-rail");
    return {viewport:window.innerWidth,documentWidth:document.documentElement.scrollWidth,columns:grid?getComputedStyle(grid).gridTemplateColumns.split(" ").length:0,railVisible:!!rail&&getComputedStyle(rail).display!=="none"};
  });
  assert.ok(mediumMetrics.documentWidth<=mediumMetrics.viewport+1,"Medium desktop must not overflow");
  assert.equal(mediumMetrics.columns,2,"Medium desktop should collapse to a two-column layout");
  assert.equal(mediumMetrics.railVisible,false,"Right rail should hide before the three-column grid no longer fits");

  const mobile = await browser.newPage({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 1, isMobile: true, hasTouch: true });
  capturePageErrors(mobile);
  await installFixtures(mobile);
  await mobile.goto(base, { waitUntil: "domcontentloaded", timeout: 60000 });
  await mobile.locator(".app-shell").waitFor({ timeout: 30000 });
  await mobile.locator(".home-feature-mosaic").waitFor({ timeout: 10000 });
  assert.equal(await mobile.locator(".home-feature-tile").count(), 7, "Mobile Home should contain only the seven discovery destinations");
  const mobileFeatureMetrics = await mobile.evaluate(() => ({ width: document.documentElement.scrollWidth, viewport: window.innerWidth, columns: getComputedStyle(document.querySelector(".home-feature-mosaic-groups")).gridTemplateColumns.split(" ").length }));
  assert.ok(mobileFeatureMetrics.width <= mobileFeatureMetrics.viewport + 1, "Mobile Home feature mosaic must not overflow horizontally");
  assert.equal(mobileFeatureMetrics.columns, 1, "Mobile feature families should stack into a clean single column");
  await mobile.screenshot({ path: path.join(out, "mobile-home-feature-mosaic.png"), fullPage: true });
  await exerciseSocialDesk(mobile, "mobile");
  await mobile.evaluate(() => { location.hash = "#/explore"; window.scrollTo(0, 0); });
  const mobileDirectory = mobile.locator('[data-testid="explore-destination-directory"]');
  await mobileDirectory.waitFor({ timeout: 10000 });
  assert.equal(await mobileDirectory.locator(".explore-destination-group").count(), 3, "Mobile Explore should retain all three destination groups");
  assert.equal(await mobileDirectory.locator(".home-feature-tile").count(), 19, "Mobile Explore should expose all nineteen non-discovery destinations");
  const mobileDirectoryMetrics = await mobile.evaluate(() => ({ width: document.documentElement.scrollWidth, viewport: window.innerWidth, columns: getComputedStyle(document.querySelector(".explore-destination-groups")).gridTemplateColumns.split(" ").length }));
  assert.ok(mobileDirectoryMetrics.width <= mobileDirectoryMetrics.viewport + 1, "Mobile Explore destinations must not overflow horizontally");
  assert.equal(mobileDirectoryMetrics.columns, 1, "Mobile Explore destination groups should stack into one column");
  await mobile.screenshot({ path: path.join(out, "mobile-explore-destination-directory.png"), fullPage: true });
  await mobile.evaluate(() => { location.hash = "#/home"; window.scrollTo(0, 0); });
  await mobile.locator("article.post-card[data-testagram-post]").nth(6).waitFor({ timeout: 15000 });
  const mobileHomeHierarchy = await mobile.evaluate(() => {
    const composer = document.querySelector(".composer");
    const firstPost = document.querySelector("article.post-card[data-testagram-post]");
    return {
      composerTop: composer ? composer.getBoundingClientRect().top : Infinity,
      firstPostTop: firstPost ? firstPost.getBoundingClientRect().top : -Infinity,
      discoveryOnHome: !!document.querySelector(".home-discovery"),
    };
  });
  assert.ok(mobileHomeHierarchy.composerTop < 500, "Mobile Home composer should be immediately accessible without scrolling past discovery panels");
  assert.ok(mobileHomeHierarchy.composerTop < mobileHomeHierarchy.firstPostTop, "Mobile Home composer must precede the public timeline");
  assert.equal(mobileHomeHierarchy.discoveryOnHome, false, "Mobile Home must keep discovery panels off the primary timeline");
  const mobileMetrics = await mobile.evaluate(() => ({
    viewport: window.innerWidth,
    documentWidth: document.documentElement.scrollWidth,
    menuVisible: (() => { const el = document.querySelector(".menu-toggle"); return !!el && getComputedStyle(el).display !== "none"; })(),
    brandVisible: !!document.querySelector(".topbar .brand"),
    rightRailVisible: (() => { const rail=document.querySelector(".right-rail"); return !!rail && getComputedStyle(rail).display!=="none"; })(),
  }));
  assert.equal(mobileMetrics.brandVisible, true, "Mobile Testagram brand should render");
  assert.equal(mobileMetrics.menuVisible, true, "Mobile navigation trigger should be visible");
  assert.equal(mobileMetrics.rightRailVisible, false, "Mobile should use the native single-column social navigation instead of a desktop rail");
  assert.ok(mobileMetrics.documentWidth <= mobileMetrics.viewport + 1, "Mobile layout must not overflow horizontally");
  const mobileMosaic = await mobile.evaluate(() => {
    const grid=document.querySelector(".posts-list[data-layout='mosaic']");
    const second=grid?.querySelector(":scope > article.post-card:nth-of-type(2)");
    return {columns:grid?getComputedStyle(grid).gridTemplateColumns.split(" ").length:0,width:grid?.getBoundingClientRect().width||0,second:second?.getBoundingClientRect().width||0};
  });
  assert.equal(mobileMosaic.columns,1,"A 390px phone should render the unified live feed as one full-width column");
  assert.ok(mobileMosaic.second>0&&mobileMosaic.second>=mobileMosaic.width*.95,"Phone feed posts should occupy the full available row width");
  assert.ok(mobileMosaic.width<=mobileMetrics.viewport+1,"Phone feed container must not exceed the viewport width");
  await mobile.screenshot({ path: path.join(out, "mobile-390x844.png"), fullPage: true });
  await exerciseDiscoveryMosaics(mobile, "mobile");
  await mobile.locator(".menu-toggle").click();
  await mobile.locator(".sidebar-drawer.open").waitFor({ timeout: 5000 });
  await mobile.locator(".drawer-head button").click();
  await mobile.locator(".menu-toggle").click();
  await mobile.locator(".sidebar-drawer.open").getByRole("button", { name: /Communities/ }).click();
  const mobileCommunityDisclosure = mobile.locator(".community-create-disclosure");
  await mobileCommunityDisclosure.waitFor({ timeout: 10000 });
  assert.equal(await mobileCommunityDisclosure.evaluate(el => el.open), false, "Mobile community discovery should open without a long creation form");
  await mobile.screenshot({ path: path.join(out, "mobile-communities.png"), fullPage: true });
  await mobileCommunityDisclosure.locator("summary").click();
  await mobile.locator(".community-create-form").waitFor({ timeout: 10000 });
  const communityMobileWidth = await mobile.evaluate(() => ({ viewport: window.innerWidth, width: document.documentElement.scrollWidth }));
  assert.ok(communityMobileWidth.width <= communityMobileWidth.viewport + 1, "Community creation must not overflow on mobile");
  await mobile.route(url => url.pathname === "/api/me", route => route.fulfill({
    status: 200,
    contentType: "application/json",
    body: JSON.stringify({
      user: { id: "qa-settings-user", email: "settings-qa@example.test", emailVerified: true, displayName: "Settings QA", avatarUrl: null, isModerator: false, profileUrl: null, handle: "settings-qa", username: "settings-qa", bio: "", website: "", location: "", coverUrl: "", isPrivate: false, pinnedPostKey: "", verifiedAt: "" },
      blogs: [],
      bloggerOnboarding: { status: "authorization_required", last_error_code: null, updated_at: null },
      preferredBlogId: "",
    }),
  }));
  await mobile.evaluate(() => { location.hash = "#/settings"; window.scrollTo(0, 0); });
  await mobile.reload();
  await mobile.locator(".settings-hub").waitFor({ timeout: 10000 });
  await mobile.locator("#settings-privacy input[type=checkbox]:not(:disabled)").waitFor({ timeout: 10000 });
  await mobile.getByRole("searchbox", { name: "Search settings" }).fill("privacy");
  assert.equal(await mobile.locator(".settings-hub-categories button").count(), 1, "Mobile settings search should filter categories");
  const profilePrivacy = mobile.locator(".settings-hub-categories button", { hasText: "Profile privacy" });
  await profilePrivacy.click();
  await mobile.locator("#settings-privacy").waitFor({ state: "visible" });
  assert.equal(await mobile.locator("#settings-privacy input[type=checkbox]").count(), 1, "Profile privacy navigation must reach the real privacy control");
  const darkTheme = mobile.locator(".settings-theme-options").getByRole("button", { name: /Dark/ });
  await darkTheme.click();
  assert.equal(await darkTheme.getAttribute("aria-pressed"), "true", "Dark appearance must expose its selected state");
  await mobile.waitForFunction(() => localStorage.getItem("testagram:theme") === "dark");
  assert.equal(await mobile.evaluate(() => localStorage.getItem("testagram:theme")), "dark", "Appearance selection must persist on this device");
  const lightTheme = mobile.locator(".settings-theme-options").getByRole("button", { name: /Light/ });
  await lightTheme.click();
  assert.equal(await lightTheme.getAttribute("aria-pressed"), "true", "Light appearance must expose its selected state");
  await mobile.getByRole("searchbox", { name: "Search settings" }).fill("");
  await mobile.screenshot({ path: path.join(out, "mobile-settings-hub.png"), fullPage: true });
  await mobile.evaluate(() => { location.hash = "#/video-history"; window.scrollTo(0, 0); });
  await mobile.locator(".video-history-panel").waitFor({ timeout: 10000 });
  await mobile.getByRole("tab", { name: /Likes/ }).click();
  await mobile.screenshot({ path: path.join(out, "mobile-history.png"), fullPage: true });
  await mobile.evaluate(() => { location.hash = "#/curation"; window.scrollTo(0, 0); });
  await mobile.locator(".curation-discovery-tools").waitFor({ timeout: 10000 });
  await mobile.screenshot({ path: path.join(out, "mobile-lists.png"), fullPage: true });

  await mobile.evaluate(() => { location.hash = "#/questions"; window.scrollTo(0, 0); });
  await mobile.locator(".question-sort").waitFor({ timeout: 10000 });
  const mobileQuestionsWidth = await mobile.evaluate(() => ({viewport:window.innerWidth,width:document.documentElement.scrollWidth}));
  assert.ok(mobileQuestionsWidth.width<=mobileQuestionsWidth.viewport+1,"Question discovery must not overflow on the touch viewport");
  await mobile.screenshot({ path: path.join(out, "mobile-questions.png"), fullPage: true });
  await mobile.evaluate(() => { location.hash = "#/home"; window.scrollTo(0, 0); });
  await mobile.locator(".mobile-create").waitFor({ state: "visible", timeout: 10000 });

  // Touch composer acceptance at a narrow Android-sized viewport.
  await mobile.locator(".mobile-create").click();
  const mobileComposer = mobile.getByRole("dialog", { name: /Create a post/i });
  await mobileComposer.waitFor({ timeout: 10000 });
  const mobileComposerMetrics = await mobileComposer.evaluate(el => {
    const fields = [...el.querySelectorAll("input:not([type=checkbox]),textarea,select")];
    return {
      width: Math.round(el.getBoundingClientRect().width),
      documentWidth: document.documentElement.scrollWidth,
      smallestFieldFont: Math.min(...fields.map(field => parseFloat(getComputedStyle(field).fontSize))),
      smallestActionHeight: Math.min(...[...el.querySelectorAll(".compose-footer button,.modal-close")].map(button => button.getBoundingClientRect().height)),
    };
  });
  assert.ok(mobileComposerMetrics.documentWidth <= mobileComposerMetrics.width + 1, "Mobile composer must not overflow horizontally");
  assert.ok(mobileComposerMetrics.smallestFieldFont >= 16, "Mobile composer fields must remain at least 16px");
  assert.ok(mobileComposerMetrics.smallestActionHeight >= 40, "Composer actions must remain touch friendly");
  await mobile.screenshot({ path: path.join(out, "mobile-composer.png"), fullPage: true });
  await mobileComposer.getByRole("button", { name: "Close composer" }).click();
  await mobile.locator(".sidebar-drawer.open").waitFor({ state: "detached", timeout: 1500 }).catch(async () => {
    const stillOpen = await mobile.locator(".sidebar-drawer.open").count();
    assert.equal(stillOpen, 0, "Mobile navigation drawer should close");
  });

  const mobileVideo = mobile.locator("article.post-card").filter({ hasText: "Video scroll fixture" }).locator(".post-video");
  const mobileVideoBefore = await mobileVideo.locator("iframe").count();
  await mobileVideo.scrollIntoViewIfNeeded();
  await mobileVideo.locator("iframe").waitFor({ timeout: 10000 });
  await mobile.evaluate(() => window.scrollTo(0, 0));
  await mobileVideo.locator(".video-waiting").waitFor({ timeout: 5000 });
  const mobileVideoAfter = await mobileVideo.locator("iframe").count();
  assert.equal(mobileVideoBefore, 0, "Mobile off-screen video should wait for visibility");
  assert.equal(mobileVideoAfter, 0, "Mobile video player should stop when scrolled away");

  // Reels acceptance: viewport sizing, full-height snap cards and one visible provider player at a time.
  await mobile.evaluate(() => { location.hash = "#/videos"; window.scrollTo(0, 0); });
  const reelFeed = mobile.locator(".short-video-feed");
  await reelFeed.waitFor({ timeout: 10000 });
  const reelCards = reelFeed.locator(".short-video-card");
  await reelCards.nth(1).waitFor({ timeout: 10000 });
  await reelCards.nth(0).locator(".embedded-video iframe").waitFor({ timeout: 10000 });
  const firstReelPlayer = await reelCards.nth(0).locator(".embedded-video iframe").getAttribute("src");
  assert.match(firstReelPlayer || "", /^https:\/\/www\.blogger\.com\/video\.g\?token=qa-testagram-video-token-0001/, "the first mobile Reel must play through its creator's Blogger-native player");
  const reelMetrics = await mobile.evaluate(() => {
    const feed=document.querySelector(".short-video-feed"),card=feed?.querySelector(".short-video-card");
    if(!feed||!card)return null;
    const feedRect=feed.getBoundingClientRect(),cardRect=card.getBoundingClientRect();
    return {viewportHeight:window.innerHeight,documentWidth:document.documentElement.scrollWidth,feedHeight:feedRect.height,feedTop:feedRect.top,feedBottom:feedRect.bottom,cardHeight:cardRect.height,snap:getComputedStyle(feed).scrollSnapType};
  });
  assert.ok(reelMetrics, "Mobile Reels feed should render");
  assert.ok(reelMetrics.documentWidth<=391, "Mobile Reels must not overflow horizontally");
  assert.ok(reelMetrics.feedHeight>=reelMetrics.viewportHeight*.65, "Reels should occupy most of the mobile viewport");
  assert.ok(Math.abs(reelMetrics.cardHeight-reelMetrics.feedHeight)<=2, "Each Reel card should fill exactly one feed viewport");
  assert.match(reelMetrics.snap,/y\s+mandatory/, "Reels should enforce vertical snap scrolling");
  await reelCards.nth(1).scrollIntoViewIfNeeded();
  await reelCards.nth(1).locator(".embedded-video iframe").waitFor({ timeout: 10000 });
  const secondReelPlayer = await reelCards.nth(1).locator(".embedded-video iframe").getAttribute("src");
  assert.ok((secondReelPlayer || "").startsWith("https://www.blogger.com/video.g?token=qa-testagram-video-token-0002"), "every Testagram-authored Reel must use Blogger-native playback without a YouTube player dependency");
  await reelCards.nth(0).locator(".embedded-video .video-waiting").waitFor({ timeout: 5000 });
  assert.equal(await reelCards.nth(0).locator(".embedded-video iframe").count(),0,"Previous provider player should unmount when the next Reel becomes active");
  assert.equal(await reelCards.nth(1).locator(".embedded-video iframe").count(),1,"Only the active Reel provider player should remain mounted");
  await mobile.screenshot({ path: path.join(out, "mobile-reels.png"), fullPage: true });

  await mobile.evaluate(() => { location.hash = "#/home"; window.scrollTo(0, 0); });
  const mobilePostCard = mobile.locator("article.post-card[data-testagram-post]").first();
  await mobilePostCard.waitFor({ timeout: 15000 });
  const mobilePostKey = await mobilePostCard.getAttribute("data-testagram-post");
  await mobile.evaluate(key => { location.hash = "#/post?key=" + encodeURIComponent(key); }, mobilePostKey);
  await mobile.locator(".post-detail-page").waitFor({ timeout: 15000 });
  const mobileDetailWidth = await mobile.evaluate(() => document.documentElement.scrollWidth);
  assert.ok(mobileDetailWidth <= 391, "Mobile post detail must not overflow horizontally");
  await mobile.screenshot({ path: path.join(out, "mobile-post-detail.png"), fullPage: true });

  assert.deepEqual(failures, [], "No uncaught browser runtime exceptions should occur");
  console.log(JSON.stringify({
    result: "passed",
    desktop: desktopMetrics,
    mobile: mobileMetrics,
    mediumDesktop: mediumMetrics,
    videoScroll: "passed on desktop and mobile",
    postDetail: "passed on desktop and mobile",
    profileNavigation: "passed on desktop",
    browser: "Chromium",
    runtimeErrors: failures,
  }, null, 2));
} finally {
  await browser.close();
}
