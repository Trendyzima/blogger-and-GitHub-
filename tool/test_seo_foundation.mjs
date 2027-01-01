import test from "node:test";
import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";

const robots = readFileSync(new URL("../public/robots.txt", import.meta.url), "utf8");
const sitemap = readFileSync(new URL("../public/sitemap.xml", import.meta.url), "utf8");
const html = readFileSync(new URL("../index.html", import.meta.url), "utf8");

test("robots policy permits public crawling and advertises the canonical sitemap", () => {
  assert.match(robots, /User-agent:\s*\*/);
  assert.match(robots, /Allow:\s*\//);
  assert.match(robots, /Sitemap:\s*https:\/\/blueski\.top\/sitemap\.xml/);
  assert.match(robots, /Disallow:\s*\/auth\//);
});

test("sitemap lists only canonical, locally published Blueski discovery pages", () => {
  assert.match(sitemap, /^<\?xml version="1\.0" encoding="UTF-8"\?>/);
  assert.match(sitemap, /<urlset xmlns="http:\/\/www\.sitemaps\.org\/schemas\/sitemap\/0\.9">/);
  const urls = [...sitemap.matchAll(/<loc>([^<]+)<\/loc>/g)].map((match) => match[1]);
  assert.ok(urls.length >= 1);
  assert.ok(urls.includes("https://blueski.top/"));
  for (const url of urls) {
    const parsed = new URL(url);
    assert.equal(parsed.origin, "https://blueski.top");
    assert.equal(parsed.hash, "");
    assert.equal(parsed.username, "");
    assert.equal(parsed.password, "");
    assert.equal(parsed.search, "");
    const localFile = parsed.pathname === "/"
      ? new URL("../index.html", import.meta.url)
      : new URL("../public" + parsed.pathname + "index.html", import.meta.url);
    assert.ok(existsSync(localFile), `Sitemap URL has no published static page: ${url}`);
    const pageHtml = readFileSync(localFile, "utf8");
    assert.match(pageHtml, new RegExp(`<link rel="canonical" href="${url.replace(/[.*+?^${}()|[\]\\]/g, "\\    assert.equal(parsed.password, "");
  }
  assert.equal((sitemap.match(/<url>/g) || []).length, urls.length);")}"`));
    assert.match(pageHtml, /name="description"/);
    assert.match(pageHtml, /application\/ld\+json/);
  }
  assert.ok(urls.includes("https://blueski.top/discover/"));
  assert.ok(!urls.some(url => /\/(auth|settings|messages|notifications|moderation)\//.test(new URL(url).pathname)));
  assert.equal((sitemap.match(/<url>/g) || []).length, urls.length);
});

test("homepage exposes canonical, indexable and share metadata to crawlers", () => {
  assert.match(html, /<html lang="en">/);
  assert.match(html, /name="robots" content="index, follow/);
  assert.match(html, /rel="canonical" href="https:\/\/blueski\.top\//);
  assert.match(html, /property="og:title"/);
  assert.match(html, /name="twitter:card"/);
  assert.match(html, /application\/ld\+json/);
  assert.match(html, /<title>Blueski/);
  assert.match(html, /alternateName/);
  assert.match(html, /href="\/discover\//);
  assert.match(readFileSync(new URL("../public/llms.txt", import.meta.url), "utf8"), /Primary website: https:\/\/blueski\.top\//);
});
