import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { chromium } from "playwright";

const base = process.env.TESTAGRAM_PREVIEW_URL || "http://127.0.0.1:4173/";
const out = path.resolve("artifacts/browser-acceptance");
fs.mkdirSync(out, { recursive: true });
const browser = await chromium.launch({ headless: true });
const failures = [];
const capturePageErrors = page => page.on("pageerror", error => failures.push(error.message));

try {
  const desktop = await browser.newPage({ viewport: { width: 1440, height: 1000 }, deviceScaleFactor: 1 });
  capturePageErrors(desktop);
  await desktop.goto(base, { waitUntil: "domcontentloaded", timeout: 60000 });
  await desktop.locator(".app-shell").waitFor({ timeout: 30000 });
  await desktop.waitForTimeout(1800);
  const desktopMetrics = await desktop.evaluate(() => {
    const grid = document.querySelector(".page-grid");
    return {
      viewport: window.innerWidth,
      documentWidth: document.documentElement.scrollWidth,
      gridColumns: grid ? getComputedStyle(grid).gridTemplateColumns.split(" ").length : 0,
      brandVisible: !!document.querySelector(".topbar .brand"),
      postCards: document.querySelectorAll("article.post-card[data-testagram-post]").length,
    };
  });
  assert.equal(desktopMetrics.brandVisible, true, "Desktop Testagram brand should render");
  assert.ok(desktopMetrics.documentWidth <= desktopMetrics.viewport + 1, "Desktop layout must not overflow horizontally");
  assert.ok(desktopMetrics.gridColumns >= 2, "Desktop should render a multi-column application layout");
  await desktop.screenshot({ path: path.join(out, "desktop-1440x1000.png"), fullPage: true });

  if (desktopMetrics.postCards > 0) {
    const postKey = await desktop.locator("article.post-card[data-testagram-post]").first().getAttribute("data-testagram-post");
    assert.ok(postKey, "Feed card should expose its stable post key");
    await desktop.evaluate(key => { location.hash = "#/post?key=" + encodeURIComponent(key); }, postKey);
    await desktop.locator(".post-detail-page").waitFor({ timeout: 15000 });
    await desktop.locator(".post-detail-original").waitFor({ timeout: 10000 });
    await desktop.screenshot({ path: path.join(out, "desktop-post-detail.png"), fullPage: true });
  } else {
    console.log("POST_DETAIL_SKIPPED: public Blogger feed currently contains no cards; shell and layout checks still ran.");
  }

  const mobile = await browser.newPage({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 1, isMobile: true, hasTouch: true });
  capturePageErrors(mobile);
  await mobile.goto(base, { waitUntil: "domcontentloaded", timeout: 60000 });
  await mobile.locator(".app-shell").waitFor({ timeout: 30000 });
  await mobile.waitForTimeout(1200);
  const mobileMetrics = await mobile.evaluate(() => ({
    viewport: window.innerWidth,
    documentWidth: document.documentElement.scrollWidth,
    menuVisible: (() => { const el = document.querySelector(".menu-toggle"); return !!el && getComputedStyle(el).display !== "none"; })(),
    brandVisible: !!document.querySelector(".topbar .brand"),
  }));
  assert.equal(mobileMetrics.brandVisible, true, "Mobile Testagram brand should render");
  assert.equal(mobileMetrics.menuVisible, true, "Mobile navigation trigger should be visible");
  assert.ok(mobileMetrics.documentWidth <= mobileMetrics.viewport + 1, "Mobile layout must not overflow horizontally");
  await mobile.screenshot({ path: path.join(out, "mobile-390x844.png"), fullPage: true });
  await mobile.locator(".menu-toggle").click();
  await mobile.locator(".sidebar-drawer.open").waitFor({ timeout: 5000 });
  await mobile.locator(".drawer-head button").click();
  await mobile.locator(".sidebar-drawer.open").waitFor({ state: "detached", timeout: 1500 }).catch(async () => {
    const stillOpen = await mobile.locator(".sidebar-drawer.open").count();
    assert.equal(stillOpen, 0, "Mobile navigation drawer should close");
  });

  assert.deepEqual(failures, [], "No uncaught browser runtime exceptions should occur");
  console.log(JSON.stringify({ result: "passed", desktop: desktopMetrics, mobile: mobileMetrics, browser: "Chromium", postDetail: desktopMetrics.postCards > 0 ? "checked" : "skipped-no-public-posts", runtimeErrors: failures }, null, 2));
} finally {
  await browser.close();
}
