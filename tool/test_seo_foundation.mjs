import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const robots = readFileSync(new URL("../public/robots.txt", import.meta.url), "utf8");
const sitemap = readFileSync(new URL("../public/sitemap.xml", import.meta.url), "utf8");
const html = readFileSync(new URL("../index.html", import.meta.url), "utf8");

test("robots policy permits public crawling and advertises the canonical sitemap", () => {
  assert.match(robots, /User-agent:\s*\*/);
  assert.match(robots, /Allow:\s*\//);
  assert.match(robots, /Sitemap:\s*https:\/\/testagram\.site\/sitemap\.xml/);
  assert.match(robots, /Disallow:\s*\/auth\//);
});

test("sitemap is valid XML-shaped URL set with only canonical Testagram URLs", () => {
  assert.match(sitemap, /^<\?xml version="1\.0" encoding="UTF-8"\?>/);
  assert.match(sitemap, /<urlset xmlns="https:\/\/www\.sitemaps\.org\/schemas\/sitemap\/0\.9">/);
  const urls = [...sitemap.matchAll(/<loc>([^<]+)<\/loc>/g)].map((match) => match[1]);
  assert.ok(urls.length >= 1);
  assert.ok(urls.includes("https://testagram.site/"));
  for (const url of urls) {
    const parsed = new URL(url);
    assert.equal(parsed.origin, "https://testagram.site");
    assert.equal(parsed.hash, "");
    assert.equal(parsed.username, "");
    assert.equal(parsed.password, "");
  }
  assert.equal((sitemap.match(/<url>/g) || []).length, urls.length);
});

test("homepage exposes canonical, indexable and share metadata to crawlers", () => {
  assert.match(html, /<html lang="en">/);
  assert.match(html, /name="robots" content="index, follow/);
  assert.match(html, /rel="canonical" href="https:\/\/testagram\.site\//);
  assert.match(html, /property="og:title"/);
  assert.match(html, /name="twitter:card"/);
  assert.match(html, /application\/ld\+json/);
});
