import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { tokenizeSocialText } from "../src/social-text.ts";
import { handleFederationRequest } from "../worker/federation.ts";

test("hashtags, local mentions and federated handles become distinct clickable tokens", () => {
  assert.deepEqual(tokenizeSocialText("News #Kenya #Nairobi2026 @alice and @bob@mastodon.social!"), [
    { type: "text", value: "News " },
    { type: "hashtag", value: "#Kenya" },
    { type: "text", value: " " },
    { type: "hashtag", value: "#Nairobi2026" },
    { type: "text", value: " " },
    { type: "mention", value: "@alice" },
    { type: "text", value: " and " },
    { type: "mention", value: "@bob@mastodon.social" },
    { type: "text", value: "!" }
  ]);
});

test("email addresses, URL fragments and embedded word fragments stay plain text", () => {
  assert.deepEqual(tokenizeSocialText("mail alice@example.com https://example.com/#news word#tag"), [
    { type: "text", value: "mail alice@example.com https://example.com/#news word#tag" }
  ]);
});

test("federated mention resolution uses WebFinger and returns the canonical profile URL", async () => {
  const originalFetch = globalThis.fetch;
  const actorUrl = "https://social.example/users/alice";
  globalThis.fetch = async input => {
    const url = String(input);
    if (url.startsWith("https://social.example/.well-known/webfinger?")) {
      return new Response(JSON.stringify({ links: [{ rel: "self", type: "application/activity+json", href: actorUrl }] }), {
        status: 200, headers: { "content-type": "application/jrd+json" }
      });
    }
    if (url === actorUrl) {
      return new Response(JSON.stringify({
        id: actorUrl, type: "Person", preferredUsername: "alice", name: "Alice",
        url: "https://social.example/@alice", inbox: "https://social.example/inbox",
        publicKey: { id: actorUrl + "#main-key", owner: actorUrl, publicKeyPem: "test-public-key" }
      }), { status: 200, headers: { "content-type": "application/activity+json" } });
    }
    throw new Error("Unexpected remote request: " + url);
  };
  try {
    const request = new Request("https://testagram.site/api/federation/resolve?handle=alice%40social.example");
    const response = await handleFederationRequest(request, {} as never, { rateLimitScoped: async () => false } as never);
    assert.ok(response);
    assert.equal(response.status, 200);
    const result = await response.json();
    assert.equal(result.handle, "alice@social.example");
    assert.equal(result.actorUrl, actorUrl);
    assert.equal(result.profileUrl, "https://social.example/@alice");
    assert.equal(result.name, "Alice");
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test("federated mention resolver rejects malformed and private-host handles", async () => {
  const invalid = await handleFederationRequest(
    new Request("https://testagram.site/api/federation/resolve?handle=not-a-handle"),
    {} as never,
    { rateLimitScoped: async () => false } as never
  );
  assert.ok(invalid);
  assert.equal(invalid.status, 400);
  const privateHost = await handleFederationRequest(
    new Request("https://testagram.site/api/federation/resolve?handle=alice%40localhost"),
    {} as never,
    { rateLimitScoped: async () => false } as never
  );
  assert.ok(privateHost);
  assert.equal(privateHost.status, 404);
});

test("shared renderer is wired into Blogger and Fediverse feed cards with keyboard-focusable controls", async () => {
  const [main, card, component, css] = await Promise.all([
    readFile(new URL("../src/main.tsx", import.meta.url), "utf8"),
    readFile(new URL("../src/federated-feed-card.tsx", import.meta.url), "utf8"),
    readFile(new URL("../src/social-rich-text.tsx", import.meta.url), "utf8"),
    readFile(new URL("../src/style.css", import.meta.url), "utf8")
  ]);
  assert.match(main, /import \{ RichText \} from "\.\/social-rich-text"/);
  assert.match(main, /onMention=\{openMention\}/);
  assert.match(main, /\/api\/federation\/resolve\?handle=/);
  assert.match(card, /<RichText value=\{preview\} onHashtag=\{onHashtag\} onMention=\{onMention\}/);
  assert.match(component, /data-social-entity="hashtag"/);
  assert.match(component, /data-social-entity="mention"/);
  assert.match(css, /\.inline-topic-link:focus-visible/);
  assert.match(css, /\.inline-mention-link:focus-visible/);
});
