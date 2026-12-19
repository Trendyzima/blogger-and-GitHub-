import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
const read = (path) => readFileSync(new URL(`../${path}`, import.meta.url), 'utf8');
const main = read('src/main.tsx'), settings = read('src/BloggerConnectionSettings.tsx'), detail = read('src/product-experience.tsx'), curation = read('src/curation.tsx'), federation = read('src/federation.tsx');
test('feed story, post title, menu and media open in Testagram', () => {
 assert.match(main,/const openPostDetail=\(post:SocialPost\)=>\{[^}]*setPage\("post"\)/);
 assert.match(main,/<h3 className="post-title-link">/);
 assert.doesNotMatch(main,/post-title-open|>Open post ↗</);
 assert.match(main,/className="post-image-tile" key=\{imageUrl\+"-"\+index\} onClick=\{\(\)=>openPostDetail\(p\)\}/);
 assert.match(main,/className="story-tile story-account-tile" key=\{key\} onClick=\{\(\)=>openPostDetail\(latest\)\}/);
 assert.doesNotMatch(main,/<button type="button" onClick=\{\(\)=>openPostDetail\(p\)\}>Open post<\/button>/);
 assert.match(main,/posts.reduce\(\(groups,p\)=>/);
 assert.match(main,/groups\.get\(key\)\|\|\[\]/);
 assert.match(main,/profileIdentity/);
 assert.match(main,/testagram:author/);
 assert.match(main,/slice\(0,24\)/);
 assert.match(main,/p\.author\.trim\(\)\.normalize\(\"NFKC\"\)/);
 assert.match(main,/accountPosts\.length\+\" recent posts\"/);
 assert.doesNotMatch(main,/href=\{p\.url\}/);
 assert.doesNotMatch(main,/href=\{item\.url\}/);
 assert.doesNotMatch(main,/href=\{activeProfile\.url\}/);
});
test('post details, quotes and media previews stay inside Testagram',()=>{
 assert.match(detail,/onOpenPostByKey:\(key:string\)=>void/);
 assert.match(detail,/onOpenPostByKey\(quoteOf\.originalPostKey\)/);
 assert.doesNotMatch(detail,/href=\{post\.url\}/);
 assert.doesNotMatch(detail,/href=\{quoteOf\.originalPostKey\}/);
 assert.match(main,/buildTestagramHash\(\{page:"post",key:post.url\}/);
 assert.match(main,/const internalUrl=buildTestagramDeepLink\(\{page:"post",key:p.url\},window\.location\.origin\)/);
 assert.match(main,/setMediaPreview\(\{/);
 assert.match(main,/Viewing inside Testagram/);
});
test('search, curation, history and federation-owned posts use internal navigation',()=>{
 assert.match(main,/className="deep-search-item" key=\{p\.key\} onClick=\{\(\)=>\{if\(p\.source==="Fediverse"/);
 assert.match(main,/else void openPostByKey\(p\.url\|\|""\)/);
 assert.match(main,/p\.source==="community"&&p\.communityId/);
 assert.match(main,/p\.source==="page"&&p\.pageSlug/);
 assert.match(curation,/onOpenPost\(p\)/);
 assert.doesNotMatch(curation,/href=\{p\.url\}/);
 assert.match(federation,/onClick=\{\(\)=>onOpenPostByKey\(p\.canonical_url\)\}/);
});

test('Blogger URLs from notifications and quoted posts stay inside Testagram',()=>{
 assert.match(main,/function isBloggerPostUrl\(value:string\)/);
 assert.match(main,/if\(isBloggerPostUrl\(key\)\)\{void openPostByKey\(key\);return\}/);
 assert.doesNotMatch(main,/href=\{quotedPost\.url\}/);
 assert.match(main,/onClick=\{\(\)=>void openPostByKey\(quotedPost\.url\)\}/);
});


test('member profile posts and Blogger profile destinations stay inside Testagram',()=>{
 const member=read('src/member-pages.tsx');
 assert.match(member,/onOpenPostByKey:\(key:string\)=>void/);
 assert.match(member,/onClick=\{\(\)=>onOpenPostByKey\(p\.url\)\}/);
 assert.doesNotMatch(member,/href=\{p\.url\}/);
 assert.doesNotMatch(member,/href=\{member\.profile_url\}/);
 assert.match(main,/onOpenPostByKey=\{\(key\)=>void openPostByKey\(key\)\}/);
 assert.equal(settings.split('href="https://www.blogger.com/').length-1,1);
 assert.doesNotMatch(settings,/href="https:\/\/www\.blogger\.com\/mediamanager"/);
 assert.doesNotMatch(main,/Create a Blogger blog only if you do not already own one/);
 assert.match(main,/Do not create another blog while recovering existing Blogger access/);
 assert.equal(main.includes('window.open("https://www.blogger.com'),false);
 assert.equal(main.includes('window.open("https://www.blogger.com'),false);
});


test('Blogger links inside formatted answers are intercepted and opened internally',()=>{
 assert.match(main,/function isBloggerDomainUrl\(value:string\)/);
 assert.match(main,/isBloggerDomainUrl\(link\[2\]\)/);
 assert.match(main,/onOpenPostByKey\(link\[2\]\)/);
 assert.match(main,/className=\"inline-blogger-post-link\"/);
});
