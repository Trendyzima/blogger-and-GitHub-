# Competitive social capabilities: implementation and acceptance map

**Product:** Testagram  
**References:** X, Quora, Bluesky and Mastodon  
**Production authority:** `Trendyzima/blogger-and-GitHub-`  
**Protocol library:** `Trendyzima/federation`  
**Read-only cross-repository validation:** `Trendyzima/actions-rank`

This document distinguishes existing source-backed capabilities from new work and unimplemented product gaps. A component, route, API path or test name is not by itself proof of end-to-end completion.

## Product principles

1. Testagram owns its brand, UX, identity, policy and data model. Competitors are product references, not code or brand templates.
2. Every feature must work on desktop and mobile, with keyboard and screen-reader support, loading/error/empty states, abuse controls and observable failure handling.
3. Existing APIs and D1 records must be extended compatibly. No parallel social graph, identity provider, publishing service or production runtime is allowed.
4. Blogger remains decentralized: each member publishes through their own connected Blogger blog. The main Worker must verify that the connected blog belongs to that member before publishing, synchronizing or attaching media.
5. ActivityPub and AT Protocol are different protocols. Mastodon interoperability does not imply Bluesky interoperability.
6. Do not mark a feature complete until its UI, authenticated API, persistence, permissions, moderation, migration, tests and release gates agree.

## X-inspired social network

### Existing implementation foundations

- For You and Following timelines, personalized feed ranking, feed preferences and reading/exposure signals.
- Post creation, replies, recursive conversations, likes, reposts, quote posts, polls and bookmarks.
- Custom feeds, lists and creator/topic curation.
- Hashtag discovery, followed topics, keyword mutes, account blocks and notification preferences.
- Trending, unified search, profiles, creator pages, creator analytics and monetization.
- Direct messages and grouped notifications.

### Implemented in this coordinated feature branch

- Structured Explore search operators: `from:`, `to:`, `#hashtag`, `topic:`, `since:`, `until:`, `has:media`, `has:image`, `has:video`, `has:audio`, `has:document`, `has:link`, and `source:blogger|federation`.
- Query validation for invalid dates, reversed date ranges, malformed handles and unsupported filters.
- Unified filtering across loaded Blogger and eligible Fediverse discovery entries.
- Clear disclosure that client-side advanced filters apply to the currently loaded discovery window, not the full historical archive.
- Per-user saved searches in Explore, including create/list/delete, case-insensitive query deduplication, authenticated ownership scoping, a 50-item cap, rate limiting, and accessible loading/error/busy feedback. This uses the existing Worker and D1 owner model. The Explore controls are capability-gated: a Worker that does not yet expose the route returns 404 and the UI stays hidden without showing a broken feature.

### Implemented in this coordinated feature branch

- Saved searches with server-side per-user persistence, per-owner query uniqueness, save/run/delete controls and explicit privacy.

### Remaining X-inspired work
- Multi-column creator/workspace dashboard with saved, reorderable columns for timelines, searches, lists, notifications and communities.
- Scheduled posts and drafts. Scheduling must preserve each user's Blogger OAuth ownership and the Blogger provider's actual publishing semantics; do not add a central Testagram Blogger account.
- Conversation controls: reply permissions, hidden replies, mute thread, quote/reply controls and abuse-aware thread views.
- Live audio rooms and event scheduling, with moderation, speaker roles, reporting, captions/transcripts and recording consent. Do not represent an event card as a working live audio room.
- Creator analytics with documented metric definitions, source attribution, time windows, exports and privacy thresholds.
- Full-archive search only after an indexed, privacy-aware search backend exists; do not claim X's archive coverage from the client-side loaded feed.

## Quora-inspired knowledge network

### Existing implementation foundations

- Questions, answers, answer comments and voting.
- Accepted and featured answers, answer revisions and revision history.
- Community expertise, topic discovery, related questions and question follows.
- Community discussion, subscriptions, roles, submissions, events, governance, reports and appeals.
- Private-community access checks and moderator workflows.

### Remaining Quora-inspired work

- Expert identity cards that clearly separate self-declared expertise, community-endorsed expertise and independently verified credentials.
- Structured answer citations and references with link validation, attribution and source previews.
- Collaborative knowledge spaces with topic-specific rules, editors, collections, pinned canonical answers and change history.
- Duplicate-question suggestions and canonical question merging with redirects that preserve answer attribution and vote history.
- Answer quality signals that reward usefulness, source quality and expert participation without turning popularity into proof.
- Reader modes for long answers, table of contents, citations, revision diffs and accessible footnotes.
- Knowledge digests and unanswered-question discovery with opt-in notifications and spam controls.

## Bluesky-inspired user-directed discovery

### Existing implementation foundations

- Community custom feeds, feed creation/editing, follow and pin controls.
- Creator/topic lists and shareable starter packs.
- Followed and muted creators/topics, keyword mutes and personalized feed preferences.
- Unified discovery across Blogger and Fediverse public inventory.

### Remaining Bluesky-inspired work

- Feed transparency: show why a post appears, which rules matched, source, freshness and user-controlled ranking signals.
- A richer feed directory with quality, moderation, owner identity, version history, usage and report controls.
- Feed subscriptions and feed ownership/transfer lifecycle with abuse and deletion handling.
- Composable moderation lists and label subscriptions, including source, issuer, scope, expiry, appeal and per-user overrides.
- A public label vocabulary for spam, impersonation, sensitive media and topic labels; labels must not silently override legal or account-level moderation.
- AT Protocol interoperability as a separate, explicit project: DID/handle resolution, OAuth/session security, repository records, lexicons, feed-generator declarations, label services, moderation, rate limits and portability. Do not reuse ActivityPub actor IDs as AT Protocol DIDs or call an ActivityPub relay a Bluesky feed generator.

## Mastodon-inspired federated social web

### Existing implementation foundations

- ActivityPub actor documents, WebFinger discovery, signed inbox/outbox, Follow/Accept/Reject/Undo, Create/Update/Delete, Like and Announce.
- Remote actor and object persistence, deduplication, retries, dead-letter delivery and moderation-aware public discovery.
- Mastodon/Misskey instance metadata and NodeInfo discovery.
- Remote media attribution and member-initiated, rights-gated import to the member's own Blogger blog.

### Implemented in this coordinated feature branch

- Outbound Blogger post labels and authored hashtags serialize as ActivityStreams `Hashtag` tags.
- The Federation package normalizes and bounds tags, rejects malformed/duplicate names and validates inbound Create/Note Update tag entries and HTTPS destinations.
- Followed hashtag state, mutes and ranking remain in the authoritative Testagram Worker.

### Remaining Mastodon-inspired work

- Explicit Home, Local and Federated timeline views with source labels, pagination, visibility filtering and block/mute enforcement.
- Followed hashtag timelines and topic-level notifications, not just a topic directory.
- Content warnings and sensitive-media preferences with alt text, blur/reveal controls, safe previews and accessible labels.
- Scheduled posts, drafts, poll expiry and account-level publishing preferences.
- Instance and remote-account controls: domain mute/block, list membership, follow requests, remote profile context and clear trust warnings.
- Account migration with alias proof, follower redirection, export and recovery; never silently change immutable Testagram user or ActivityPub actor IDs.
- Federation controls for quote visibility, reply policy, authorized fetch and interaction safety.
- Live interoperability acceptance against real Mastodon and Misskey accounts; static conformance tests alone are not live acceptance.

## Cross-platform work shared by all four references

- Strong search and discovery across posts, people, topics, questions, communities, videos and products.
- Saved collections, lists, starter packs and personalized feeds with portable, owner-controlled configuration.
- Moderation inbox, appeals, audit trails, block/mute/keyword controls, community labels and transparent enforcement.
- Accessible rich-media publishing, captions, transcripts, alt text, content warnings and safe video playback.
- Real-time notifications with preferences, grouping, delivery retries, quiet hours and abuse limits.
- Creator and community analytics with privacy-aware aggregation and CSV export.
- Mobile-first performance, route-level loading, offline-safe shell, deep links, keyboard navigation and responsive desktop layouts.

## Release gates and repository responsibilities

| Repository | Must own | Must never own |
|---|---|---|
| `blogger-and-GitHub-` | Frontend, Worker, D1, user identity, APIs, ranking runtime, Blogger publishing, moderation and product UI | A central member publishing blog, alternate identity provider or second runtime |
| `federation` | ActivityPub serialization, parsing, signing primitives and conformance fixtures | Member database, production API, D1, Blogger media ingestion or independent deployment |
| `actions-rank` | Read-only contracts, feature wiring checks, ranking evaluation and CI orchestration | Production endpoints, direct D1 access, user data, credentials or publishing |

Each feature's acceptance checklist must cover:
- UI route, mobile layout, keyboard flow, loading/error/empty states and accessibility.
- Authenticated API, owner scoping, authorization, rate limits, idempotency and privacy.
- D1 schema/migration and rollback/compatibility behavior where persistence changes.
- Moderation, blocks, mutes, deletion, reporting and audit behavior.
- Unit, integration, browser and cross-repository regression coverage.
- Production preflight and explicit release approval for migrations, Worker deployments, OAuth scopes or provider-side changes.

## Current branch delivery

The coordinated branch implements X-style structured search and per-user saved searches in Explore, plus Mastodon-compatible hashtag serialization/validation and Create/Update regression coverage. It also updates the immutable Federation dependency pin and adds CI/Actions Rank contract coverage. This is a first implementation slice, not a claim that every remaining capability above has already shipped.
