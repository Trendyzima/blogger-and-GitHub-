import assert from "node:assert/strict";
import { buildTestagramDeepLink, isInternalTestagramDeepLink, parseTestagramHash } from "../src/deep-links.ts";

const post = buildTestagramDeepLink({ page: "post", key: "https://creator.blogspot.com/2026/12/a-post.html?x=1&y=2" });
assert.equal(post, "https://testagram.site/#/post?key=https%3A%2F%2Fcreator.blogspot.com%2F2026%2F12%2Fa-post.html%3Fx%3D1%26y%3D2");
const parsedPost = parseTestagramHash(new URL(post).hash);
assert.equal(parsedPost.page, "post");
assert.equal(parsedPost.params.get("key"), "https://creator.blogspot.com/2026/12/a-post.html?x=1&y=2");

const profile = buildTestagramDeepLink({ page: "profile", userId: "user/with spaces" });
assert.equal(parseTestagramHash(new URL(profile).hash).params.get("userId"), "user/with spaces");
const bloggerProfile = buildTestagramDeepLink({ page: "profile", author: "https://example.blogspot.com/" });
assert.equal(parseTestagramHash(new URL(bloggerProfile).hash).params.get("author"), "https://example.blogspot.com/");

const custom = buildTestagramDeepLink({ page: "communities", params: { slug: "kenya-builders", tab: "posts", empty: "", absent: null } });
const parsedCustom = parseTestagramHash(new URL(custom).hash);
assert.equal(parsedCustom.page, "communities");
assert.equal(parsedCustom.params.get("slug"), "kenya-builders");
assert.equal(parsedCustom.params.get("tab"), "posts");
assert.equal(parsedCustom.params.has("absent"), false);

assert.equal(parseTestagramHash("#/post?key=legacy").params.get("key"), "legacy");
assert.equal(parseTestagramHash("#/not-a-route").page, "home");
assert.equal(isInternalTestagramDeepLink(post), true);
assert.equal(isInternalTestagramDeepLink("/#/home"), true);
assert.equal(isInternalTestagramDeepLink("https://testagram.site/"), false);
assert.equal(isInternalTestagramDeepLink("https://testagram.site/other/#/home"), false);
assert.equal(isInternalTestagramDeepLink("https://evil.example/#/post?key=x"), false);
assert.equal(isInternalTestagramDeepLink("javascript:alert(1)"), false);
console.log("Testagram deep-link contract passed.");
