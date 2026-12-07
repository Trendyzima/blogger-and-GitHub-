import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
const read = (path) => readFileSync(new URL(`../${path}`, import.meta.url), 'utf8');
const main = read('src/main.tsx');
const detail = read('src/product-experience.tsx');
const curation = read('src/curation.tsx');
const federation = read('src/federation.tsx');
test('Blogger feed title, media, story and menu open the local Testagram post route', () => {
  assert.match(main, /const openPostDetail=\(post:SocialPost\)=>\{[^}]*setPage\("post"\)/);
  assert.match(main, /className="post-title-link" onClick=\{\(\)=>openPostDetail\(p\)\}/);
  assert.match(main, /className="post-media" onClick=\{\(\)=>openPostDetail\(p\)\}/);
  assert.match(main, /className="story-tile" key=\{p\.id\} onClick=\{\(\)=>openPostDetail\(p\)\}/);
  assert.doesNotMatch(main, /href=\{p\.url\}/);
  assert.doesNotMatch(main, /href=\{activeProfile\.url\}/);
  assert.match(main, /setMediaPreview\(\{/);
  assert.match(main, /Viewing inside Testagram/);
  assert.doesNotMatch(main, /href=\{item\.url\}/);
});
test('post details and quoted posts remain inside Testagram', () => {
  assert.match(detail, /onOpenPostByKey:\(key:string\)=>void/);
  assert.match(detail, /onOpenPostByKey\(quoteOf\.originalPostKey\)/);
  assert.doesNotMatch(detail, /href=\{post\.url\}/);
  assert.doesNotMatch(detail, /href=\{quoteOf\.originalPostKey\}/);
  assert.match(main, /#\/post\?key=/);
  assert.match(main, /const internalUrl=window\.location\.origin\+window\.location\.pathname\+"#\/post\?key="/);
});
test('search, curation, watch history and federation-owned Blogger posts use internal navigation', () => {
  assert.match(main, /className="deep-search-item" key=\{p\.key\} onClick=\{\(\)=>void openPostByKey/);
  assert.match(curation, /onOpenPost\(p\)/);
  assert.doesNotMatch(curation, /href=\{p\.url\}/);
  assert.match(federation, /onClick=\{\(\)=>onOpenPostByKey\(p\.canonical_url\)\}/);
});
