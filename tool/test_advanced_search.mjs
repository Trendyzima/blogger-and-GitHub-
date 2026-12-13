import test from "node:test";
import assert from "node:assert/strict";
import { parseAdvancedSearchQuery, matchesAdvancedSearch } from "../src/advanced-search.ts";

const sample = { text: "Kenyan creators discuss #Technology and @Kamau https://example.test/story", author: "@alice", mentions: ["kamau"], tags: ["Technology", "Kenya"], published: "2026-12-14T10:30:00.000Z", source: "federation", hasMedia: true, hasImage: true, hasVideo: false };

test("parses X-style search operators, quoted phrases and hashtag filters", () => {
  const query = parseAdvancedSearchQuery('from:alice to:kamau #Technology topic:Kenya "Kenyan creators" since:2026-12-01 until:2026-12-31 source:federation has:image');
  assert.deepEqual(query.authors, ["alice"]);
  assert.deepEqual(query.recipients, ["kamau"]);
  assert.deepEqual(query.hashtags, ["technology"]);
  assert.deepEqual(query.topics, ["kenya"]);
  assert.deepEqual(query.terms, ["Kenyan creators"]);
  assert.equal(matchesAdvancedSearch(query, sample), true);
});

test("supports media, video, image, link and source filtering", () => {
  assert.equal(matchesAdvancedSearch(parseAdvancedSearchQuery("has:media"), sample), true);
  assert.equal(matchesAdvancedSearch(parseAdvancedSearchQuery("has:video"), sample), false);
  assert.equal(matchesAdvancedSearch(parseAdvancedSearchQuery("has:link"), sample), true);
  assert.equal(matchesAdvancedSearch(parseAdvancedSearchQuery("source:blogger"), sample), false);
  assert.equal(matchesAdvancedSearch(parseAdvancedSearchQuery("source:federation"), sample), true);
});

test("date boundaries are inclusive and malformed or reversed ranges fail closed", () => {
  assert.equal(matchesAdvancedSearch(parseAdvancedSearchQuery("since:2026-12-14 until:2026-12-14"), sample), true);
  assert.equal(matchesAdvancedSearch(parseAdvancedSearchQuery("since:2026-12-15"), sample), false);
  assert.equal(matchesAdvancedSearch(parseAdvancedSearchQuery("since:2026-02-30"), sample), false);
  assert.equal(matchesAdvancedSearch(parseAdvancedSearchQuery("since:2026-12-20 until:2026-12-01"), sample), false);
});

test("unknown operators remain literal search terms instead of silently changing meaning", () => {
  const query = parseAdvancedSearchQuery("mystery:value");
  assert.deepEqual(query.terms, ["mystery:value"]);
  assert.equal(matchesAdvancedSearch(query, sample), false);
});

test("filters do not match unrelated creators, recipients or hashtags", () => {
  assert.equal(matchesAdvancedSearch(parseAdvancedSearchQuery("from:bob"), sample), false);
  assert.equal(matchesAdvancedSearch(parseAdvancedSearchQuery("to:someoneelse"), sample), false);
  assert.equal(matchesAdvancedSearch(parseAdvancedSearchQuery("#Sports"), sample), false);
});

test("multiple media operators combine instead of silently overwriting one another", () => {
  const both = { ...sample, hasVideo: true };
  assert.equal(matchesAdvancedSearch(parseAdvancedSearchQuery("has:image has:video"), both), true);
  assert.equal(matchesAdvancedSearch(parseAdvancedSearchQuery("has:image has:video"), sample), false);
});

test("federated handles and source operators are case-insensitive", () => {
  const federated = { ...sample, author: "@Alice@Mastodon.Social" };
  assert.equal(matchesAdvancedSearch(parseAdvancedSearchQuery("from:ALICE"), federated), true);
  assert.equal(matchesAdvancedSearch(parseAdvancedSearchQuery("from:@alice@mastodon.social"), federated), true);
  assert.equal(matchesAdvancedSearch(parseAdvancedSearchQuery("source:FEDERATION"), federated), true);
});

test("recipient matching supports full ActivityPub handles", () => {
  const remote = { ...sample, mentions: ["alice@mastodon.social"], text: sample.text + " @alice@mastodon.social" };
  assert.equal(matchesAdvancedSearch(parseAdvancedSearchQuery("to:alice@mastodon.social"), remote), true);
});

const federated = { ...sample, text: '<p>Kenya creators</p><a href="https://example.org/story">Read story</a>', author: 'alice@mastodon.social', mentions: ['bob@mastodon.social'], tags: ['Kenya'], source: 'federation', hasLink: true };
assert.equal(matchesAdvancedSearch(parseAdvancedSearchQuery('from:alice@mastodon.social to:bob@mastodon.social #Kenya, source:FEDERATION has:link'), federated), true);
assert.equal(matchesAdvancedSearch(parseAdvancedSearchQuery('from:alice to:bob #Kenya'), federated), true);
assert.equal(matchesAdvancedSearch(parseAdvancedSearchQuery('Kenya'), federated), true, 'HTML tags must not hide visible post text');
assert.equal(matchesAdvancedSearch(parseAdvancedSearchQuery('href'), federated), false, 'HTML attributes must not become searchable post text');
assert.equal(matchesAdvancedSearch(parseAdvancedSearchQuery('to:alice'), { ...federated, mentions: [] }), false, 'an author handle is not a mention recipient');
assert.equal(matchesAdvancedSearch(parseAdvancedSearchQuery('has:link'), { ...federated, hasLink: false, text: 'author profile https://example.org/@alice' }), false, 'author profile URLs must not satisfy has:link');
assert.equal(parseAdvancedSearchQuery('#Kenya,').hashtags[0], 'kenya');
assert.equal(matchesAdvancedSearch(parseAdvancedSearchQuery('has:media'), { ...sample, hasMedia: undefined, hasImage: true }), true);


test("audio and document attachment filters work for supported media", () => {
  const audio = { ...sample, hasAudio: true, hasMedia: true };
  const document = { ...sample, hasDocument: true, hasMedia: true };
  assert.equal(matchesAdvancedSearch(parseAdvancedSearchQuery("has:audio"), audio), true);
  assert.equal(matchesAdvancedSearch(parseAdvancedSearchQuery("has:audio"), document), false);
  assert.equal(matchesAdvancedSearch(parseAdvancedSearchQuery("has:document"), document), true);
  assert.equal(matchesAdvancedSearch(parseAdvancedSearchQuery("has:document"), audio), false);
  assert.deepEqual(parseAdvancedSearchQuery("has:AUDIO has:document").media, ["audio", "document"]);
});
