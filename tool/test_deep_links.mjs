import assert from "node:assert/strict";
import { buildTestagramDeepLink, isInternalTestagramDeepLink, parseTestagramHash } from "../src/deep-links.ts";
import { APP_ROUTES } from "../src/app-navigation.ts";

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

const search = buildTestagramDeepLink({ page: "search", params: { q: "community media", scope: "media", mediaId: "med_123456789012" } });
const parsedSearch = parseTestagramHash(new URL(search).hash);
assert.equal(parsedSearch.page, "search");
assert.equal(parsedSearch.params.get("q"), "community media");
assert.equal(parsedSearch.params.get("scope"), "media");
assert.equal(parsedSearch.params.get("mediaId"), "med_123456789012");

const question = buildTestagramDeepLink({ page: "questions", params: { questionId: "question-123", title: "How do I build this?", answerId: "answer-456" } });
const parsedQuestion = parseTestagramHash(new URL(question).hash);
assert.equal(parsedQuestion.params.get("questionId"), "question-123");
assert.equal(parsedQuestion.params.get("answerId"), "answer-456");
assert.equal(parsedQuestion.params.get("title"), "How do I build this?");

const community = buildTestagramDeepLink({ page: "communities", params: { communityId: "community-789", postId: "discussion-101" } });
const parsedCommunity = parseTestagramHash(new URL(community).hash);
assert.equal(parsedCommunity.params.get("communityId"), "community-789");
assert.equal(parsedCommunity.params.get("postId"), "discussion-101");

const federation = buildTestagramDeepLink({ page: "federation", params: { objectId: "https://remote.example/objects/123" } });
assert.equal(parseTestagramHash(new URL(federation).hash).params.get("objectId"), "https://remote.example/objects/123");

assert.equal(parseTestagramHash("#/post?key=legacy").params.get("key"), "legacy");
assert.equal(parseTestagramHash("#/not-a-route").page, "home");
for (const route of APP_ROUTES) assert.equal(parseTestagramHash("#/" + route).page, route, `Registered route must parse: ${route}`);
assert.equal(isInternalTestagramDeepLink(post), true);
assert.equal(isInternalTestagramDeepLink("/#/home"), true);
assert.equal(isInternalTestagramDeepLink("https://testagram.site/"), false);
assert.equal(isInternalTestagramDeepLink("https://testagram.site/other/#/home"), false);
assert.equal(isInternalTestagramDeepLink("https://evil.example/#/post?key=x"), false);
assert.equal(isInternalTestagramDeepLink("javascript:alert(1)"), false);
console.log("Testagram deep-link contract passed.");
