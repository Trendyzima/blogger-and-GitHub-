# Unified Social Conversation and Knowledge Engine

Status: implementation specification and gap register. This document does not claim that the features marked **planned** are implemented or production-verified.

## Product outcome

Testagram combines the strongest useful interaction patterns from X, Quora, Bluesky and Meta Threads without creating four separate networks. Members use one Testagram identity, one canonical content graph, one policy system and one discovery surface. Content remains owned and published according to the existing Blogger-per-member model. Cloudflare remains the durable platform layer. The VPS remains limited to temporary video ingestion/staging with bounded TTL and quotas.

## Existing foundations confirmed in source

- Blogger post comments and recursively nested `social_comment_replies`, with parent/root integrity, media attachments, reactions and branch pagination.
- Questions and answers are a separate knowledge domain, with answer voting, accepted answers, revisions, citations and answer comments.
- Community posts/discussions, community permissions, moderation hooks and ActivityPub federation already exist.
- Existing feed ranking and ranking-reason surfaces must be extended rather than replaced.

These are source-level observations, not a claim that every path is fully tested in production.

## Non-negotiable architecture

1. **Do not replace working domain tables.** Keep post comments/replies, community discussions and question answers as distinct domain aggregates. Expose a shared conversation presentation/interaction contract through adapters. Do not force knowledge answers into social-comment tables.
2. **One policy decision point.** Every read, reply, quote, mention, reaction, vote, share and notification must apply visibility, audience, block, mute, community membership, moderation and author permissions consistently.
3. **Stable identity and ownership.** A post or answer keeps its canonical author and source. Blogger posts remain owned by the member's own Blogger blog; do not centralize publishing under a Testagram-owned Blogger account.
4. **Protocol separation.** ActivityPub and AT Protocol are different protocols. Existing ActivityPub support is not Bluesky interoperability. Implement AT Protocol as a separately versioned adapter with DID/handle resolution, OAuth/session security, repository records, lexicons, feed-generator declarations, labels, moderation, rate limits and portability.
5. **No platform lock-in.** Ranking and custom feeds must be explainable, configurable and exportable. Do not copy another platform's proprietary ranking or moderation code.
6. **AT Protocol readiness is explicitly partial.** The federation repository currently supplies DID/handle and at:// parsing, label/feed-generator shape normalization, and moderation-preference normalization. Its own AT Protocol profile explicitly states that it is not a connected Bluesky client, PDS, relay, AppView, feed-generator service, labeler service or production interoperability implementation. Existing API JSON schemas are contracts, not runtime support. Do not market Bluesky account linking, feed publishing, repo sync or cross-network posting as available until the required cryptographic verification, OAuth/PKCE, DID resolution, lexicon validation, moderation trust and independent interoperability tests are implemented in Main.
7. **Safe resource bounds.** Bound tree depth, page size, attachment count/size, fan-out, notification fan-out, search windows, and federation retries. Use idempotency keys and replay-safe event handling.

## Capability matrix

### X-style public conversation — extend existing social posts

- Quote-post with an immutable reference to the quoted object, a fresh authored wrapper, and visibility checks on both objects.
- Repost and undo-repost with deduplicated actor/object edges; distinguish repost from quote-post.
- Reply permissions: everyone, followed accounts, mentioned accounts, followers, and author-selected participants, subject to account/audience policy.
- Conversation controls: limit replies, mute a conversation, hide a reply, block/report, pin/highlight, and view context/parent chain.
- Long-form posts should use the existing publishing/content model; avoid an incompatible second editor or duplicate post type.
- Conversation ranking: chronological and relevant views, with visible controls and no silent suppression of policy-required content.
- Edit history and deletion semantics must preserve references, auditability and federation tombstones.

### Quora-style knowledge — extend questions and answers

- Topic taxonomy, follows, expertise signals and topic moderation.
- Answer credentials are tiered: self-declared profile claims, community endorsements, and independently verified credentials must never be conflated.
- Structured citations with canonical URL, title, publisher/source, excerpt, author attribution, submitted timestamp and optional verification state. Never claim a source was verified merely because a URL was submitted.
- Answer revisions with visible edit history and conflict-safe updates.
- Accept, feature and sort answers; make accepted/featured state explicit and reversible under clear permissions.
- Answer comments/replies should support a bounded thread model without confusing answer discussion with post comments.
- Question merge/duplicate handling, request-answer workflow, follow notifications, topic feeds and unanswered-question discovery.
- Anti-spam, low-quality/AI-generated-content disclosures where applicable, source attribution, plagiarism reports and correction history.

### Bluesky-inspired user agency

- Custom feeds with creator/source, inclusion rules, ranking description, freshness and moderation labels.
- Feed controls: chronological/relevance, mute keywords/accounts, hide/reduce topics, explain-why-this-post, and reset preferences.
- Portable profile/content export and stable canonical object references.
- AT Protocol interoperability is a separately scoped adapter. Do not invent compatibility by mapping ActivityPub actor IDs to DIDs.
- User-controlled moderation lists/labels with provenance, appeal and override controls.

### Meta Threads-inspired lightweight participation

- Topic tags and topic-led discovery, suggested conversations and community prompts.
- Reply audience and mention controls surfaced before publishing.
- Follow-up prompts, conversation highlights and contextual reply sorting.
- Cross-posting must be explicit, preserve per-destination audience rules, avoid duplicate notifications and show the canonical origin.
- Community discovery and creator controls should reuse existing community and profile systems.

## Shared conversation contract

A conversation item adapter should expose: canonical object ID, object kind, root ID, parent ID, author identity, created/edited timestamps, body/rich-text references, audience, moderation state, reply policy, direct-child count, total-descendant count when available, reaction summary, quote/repost references, source/protocol, and a capability map.

The adapter is a read/write boundary, not a new universal storage table. Each domain remains authoritative for its own writes and lifecycle.

## Planned API surface (not yet claimed implemented)

- `GET /api/conversations/:kind/:id/context`: bounded ancestor chain plus root metadata.
- `GET /api/conversations/:kind/:id/replies`: stable keyset pagination by (created_at, id), opaque cursor, bounded page size and depth.
- `POST /api/conversations/:kind/:id/replies`: idempotent create, explicit audience/reply policy validation, optional client request ID.
- `POST /api/posts/:id/quote`, `POST /api/posts/:id/repost`, `DELETE /api/posts/:id/repost`: separate quote/repost semantics.
- `PUT /api/posts/:id/reply-policy`, `POST /api/conversations/:id/mute`, `POST /api/conversations/:id/hide-reply`.
- `GET/POST/DELETE /api/feeds/custom`: ownership, rule validation, safe evaluation budget and explainability.
- Knowledge endpoints remain under the existing question/answer domain; add topic follows, answer requests, citation verification metadata and correction reports without duplicating current answers/votes/revisions.

Before implementation, reconcile these names with the current OpenAPI spec and existing routes. Prefer extending a semantically equivalent route over introducing an alias.

## Critical hardening gaps to verify and close

1. Enforce a maximum recursive reply depth in both API validation and database constraints/triggers. Proposed initial maximum: 8 levels. The UI indentation cap is not a security or resource bound.
2. Make pagination semantics explicit. The inspected reply query orders ascending by (created_at, id); a cursor parameter named `beforeCreatedAt` must not silently implement forward pagination. Use opaque cursor encoding the exact tuple and direction; test concurrent inserts, equal timestamps, deletes and duplicate-free continuation.
3. Ensure deletion of a root comment, answer or post has consistent descendant, media, reaction, notification and federation cleanup/tombstone behavior.
4. Add author-configurable reply policy and enforce it in every write path, including remote inbound activity.
5. Ensure notification fan-out is deduplicated, privacy-aware, bounded and retry-safe.
6. Reconcile optimistic client counts with authoritative responses and handle retry/idempotency.
7. Confirm Flutter supports recursive post replies and question/answer discussions, rather than merely showing a reply count. Do not assume the inspected Threads screen is the only entry point; search the full client first.
8. Add AT Protocol only after protocol-specific security and conformance design; keep ActivityPub stable.

## Cross-repository ownership

- `blogger-and-GitHub-`: canonical web experience, Worker policy enforcement, existing social/knowledge integration, web conversation UI.
- `testagram-flutter-client-`: mobile rendering, composer, offline/retry states, notification navigation and parity against API contracts.
- `testagram-api`: versioned OpenAPI schemas, SDK models, cursor/error/idempotency semantics and contract fixtures.
- `actions-rank`: ranking evaluation, feed rules, ranking explanations and regression fixtures; no second ranking authority.
- `the-algorithm`: ranking models/features/evaluation; no duplicated feed storage or policy bypass.
- `federation`: ActivityPub delivery/inbox/outbox, remote reply mapping and tombstones; separately scoped AT Protocol adapter only after design approval.
- `communitynotes`: context notes, corrections, provenance, consensus and appeals; never silently rewrite original content.
- `cdn-`: media authorization, derivative lifecycle, safe attachment references and cleanup; Blogger remains member-owned publishing origin where applicable.
- `Testagram-backend-`: migrate required legacy responsibilities; only authorized temporary video ingestion/staging role, with TTL/quota cleanup.
- `Testagram-data-centre-`: lifecycle, retention, deletion, recovery, privacy and resource-boundary conformance fixtures; not a production identity store, media origin, database or general backend.

## Verification matrix

- Authorization: owner/non-owner, public/follower/private/community, blocked in both directions, muted, deleted, suspended, moderator and remote actor.
- Conversation integrity: wrong root, wrong parent, cross-root parent, self-parent, cycle attempt, depth 8 accepted/depth 9 rejected.
- Pagination: equal timestamps, stable tie-break, concurrent insert, deletion between pages, cursor tampering, duplicate/omitted item checks.
- Semantics: quote vs repost, undo repost, reply-policy transitions, hidden reply, deleted ancestor, accepted answer and answer revision.
- Privacy: private community leakage through search, mentions, citations, notifications, counts, remote federation and previews.
- Resilience: idempotent retries, rate limiting, queue replay, federation outage, notification failure, CDN cleanup and expired temporary video.
- Clients: web and Flutter contract tests, loading/empty/error/offline states, accessibility, deep links and screen-reader labels.
- Operations: migration forward/backward strategy, indexes/query plans, observability, abuse metrics, rollback and production smoke tests.

## Completion standard

Do not call this world-class or complete because the design is comprehensive. Each implementation slice must be built, integrated across its owning repositories, run through targeted tests, fixed, verified with recorded evidence, and then continued. No feature is complete based on documentation, branch creation or a passing unrelated CI workflow.
