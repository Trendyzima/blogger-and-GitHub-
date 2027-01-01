import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const robots = readFileSync(new URL("../public/robots.txt", import.meta.url), "utf8");
const sitemap = readFileSync(new URL("../public/sitemap.xml", import.meta.url), "utf8");
const html = readFileSync(new URL("../index.html", import.meta.url), "utf8");
const routes = readFileSync(new URL("../src/app-navigation.ts", import.meta.url), "utf8");
const deepLinks = readFileSync(new URL("../src/deep-links.ts", import.meta.url), "utf8");

test("robots policy permits public crawling and advertises the canonical sitemap", () => {
  assert.match(robots, /User-agent:\\s*\\*/);
  assert.match(robots, /Allow:\\s*\\//);
  assert.match(robots, /Sitemap:\\s*https:\\/\\/blueski\\.top\\/sitemap\\.xml/);
  assert.match(robots, /Disallow:\\s*\\/auth\\//);
});

test("sitemap lists only verified canonical path URLs", () => {
  assert.match(sitemap, /^<\\?xml version="1\\.0" encoding="UTF-8"\\?>/);
  assert.match(sitemap, /<urlset xmlns="http:\\/\\/www\\.sitemaps\\.org\\/schemas\\/sitemap\\/0\\.9">/);
  const urls = [...sitemap.matchAll(/<loc>([^<]+)<\\/loc>/g)].map((match) => match[1]);
  assert.deepEqual(urls, ["https://blueski.top/"]);
  for (const url of urls) {
    const parsed = new URL(url);
    assert.equal(parsed.origin, "https://blueski.top");
    assert.equal(parsed.hash, "");
    assert.equal(parsed.username, "");
    assert.equal(parsed.password, "");
  }
  assert.equal((sitemap.match(/<url>/g) || []).length, urls.length);
});

test("client-only hash routes are not falsely advertised as crawlable path URLs", () => {
  assert.match(deepLinks, /base\\.origin \\+ "\\/#\\/" \\+ target\\.page/);
  for (const falsePath of ["/support", "/shop", "/ai"]) {
    assert.doesNotMatch(sitemap, new RegExp(falsePath.replaceAll("/", "\\\\/")));
  }
  assert.match(routes, /"home"/);
  assert.doesNotMatch(routes, /"support"|"shop"|"ai"/);
});

test("homepage exposes canonical, indexable and share metadata to crawlers", () => {
  assert.match(html, /<html lang="en">/);
  assert.match(html, /name="robots" content="index, follow/);
  assert.match(html, /rel="canonical" href="https:\\/\\/blueski\\.top\\//);
  assert.match(html, /property="og:title"/);
  assert.match(html, /name="twitter:card"/);
  assert.match(html, /application\\/ld\\+json/);
});
