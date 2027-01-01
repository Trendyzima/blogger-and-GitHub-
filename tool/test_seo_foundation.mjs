import test from "node:test";
import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";

const robots = readFileSync(new URL("../public/robots.txt", import.meta.url), "utf8");
const sitemap = readFileSync(new URL("../public/sitemap.xml", import.meta.url), "utf8");
const html = readFileSync(new URL("../index.html", import.meta.url), "utf8");
const llms = readFileSync(new URL("../public/llms.txt", import.meta.url), "utf8");

test("robots permits public crawling and advertises the canonical sitemap", () => {
  assert.match(robots, /User-agent:\s*\*/);
  assert.match(robots, /Allow:\s*\//);
  assert.match(robots, /Sitemap:\s*https:\/\/blueski\.top\/sitemap\.xml/);
  assert.match(robots, /Disallow:\s*\/auth\//);
});

test("every sitemap URL resolves to a local canonical static page", () => {
  assert.match(sitemap, /^<\?xml version="1\.0" encoding="UTF-8"\?>/);
  assert.match(sitemap, /<urlset xmlns="http:\/\/www\.sitemaps\.org\/schemas\/sitemap\/0\.9">/);
  const urls = [...sitemap.matchAll(/<loc>([^<]+)<\/loc>/g)].map((match) => match[1]);
  assert.ok(urls.length >= 2);
  assert.equal(new Set(urls).size, urls.length);
  assert.ok(urls.includes("https://blueski.top/"));
  assert.ok(urls.includes("https://blueski.top/discover/"));

  for (const url of urls) {
    const parsed = new URL(url);
    assert.equal(parsed.origin, "https://blueski.top");
    assert.equal(parsed.protocol, "https:");
    assert.equal(parsed.hash, "");
    assert.equal(parsed.search, "");
    assert.equal(parsed.username, "");
    assert.equal(parsed.password, "");
    assert.ok(!/\/(auth|settings|messages|notifications|moderation)\//.test(parsed.pathname));

    const localFile = parsed.pathname === "/"
      ? new URL("../index.html", import.meta.url)
      : new URL("../public" + parsed.pathname + "index.html", import.meta.url);
    assert.ok(existsSync(localFile), "Sitemap URL has no published static page: " + url);

    const pageHtml = readFileSync(localFile, "utf8");
    assert.match(pageHtml, new RegExp('<link rel="canonical" href="' + url.replace(/[.*+?^${}()|[\\]\\\\]/g, "\\\\assert.ok(pageHtml.includes('<link rel="canonical" href="' + url + '">'), "Missing exact self-canonical URL: " + url);") + '"\\s*/?>'), "Missing exact self-canonical URL: " + url);
    assert.match(pageHtml, /<title>[^<]{12,}<\/title>/);
    assert.match(pageHtml, /name="description" content="[^"]{40,}"/);
    assert.match(pageHtml, /name="robots" content="index,\s*follow/);
    assert.match(pageHtml, /application\/ld\+json/);
    assert.match(pageHtml, /<h1>[^<]{8,}<\/h1>/);
  }

  assert.equal((sitemap.match(/<url>/g) || []).length, urls.length);
});

test("public discovery pages are linked from the homepage and described in llms.txt", () => {
  assert.match(html, /<html lang="en">/);
  assert.match(html, /name="robots" content="index, follow/);
  assert.match(html, /rel="canonical" href="https:\/\/blueski\.top\//);
  assert.match(html, /property="og:title"/);
  assert.match(html, /name="twitter:card"/);
  assert.match(html, /application\/ld\+json/);
  assert.match(html, /<title>Blueski/);
  assert.match(html, /alternateName/);
  assert.match(html, /href="\/discover\//);
  assert.match(llms, /Primary website: https:\/\/blueski\.top\//);
  assert.match(llms, /Sitemap: https:\/\/blueski\.top\/sitemap\.xml/);
  assert.match(llms, /Do not infer or expose private profiles, direct messages, account settings, authentication endpoints, moderation queues, private communities, or restricted content/);
});
