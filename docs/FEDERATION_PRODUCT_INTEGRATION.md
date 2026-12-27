# Federation product integration contract

Status: implementation contract for the global federation surface. This document does not assert that unverified runtime routes or live instance health checks already exist.

## One product, explicit ownership

- Main (web UI + current Worker/D1 application runtime) owns local accounts, stable local profile URLs, privacy and visibility decisions, moderation, the durable local content index, feed composition, Blogger ownership and authorization for all local mutations. Its current federation routes/D1 remote state are transitional, not the target federation authority.
- Blogger is an optional member-owned publishing connector and the canonical binary origin for media published by a member through that member's connected blog. Blogger is not the identity provider for the Testagram social graph.
- Federation owns the provider-neutral ActivityPub/WebFinger protocol core, parsing, serialization, validation and interoperability fixtures. It is the intended home of the independent federation runtime and remote-activity store; that runtime is not yet deployed. It does not own Main's member identity, local permissions or Blogger ownership.
- CDN is compatibility and conformance tooling. It must never cache, store, proxy or rewrite Blogger-owned media bytes. It must not become an origin for federated media.
- Cloudflare Workers/D1 currently host Main's application and transitional federation adapter. For federation, Cloudflare is supporting edge infrastructure only: it may route, rate-limit, cache safe metadata and send payload-free wake hints, but it is not the federation core or durable authority. Remote servers remain independently addressable through ordinary HTTPS ActivityPub delivery.
- The optional VPS worker is not in the federation request path and has no authority over identities, remote content, media bytes or federation delivery.

## Canonical content and media rules

1. A local Testagram post has one Main-owned object identity and one canonical Testagram URL. Blogger-originated posts retain the member's Blogger canonical URL and owner-scoped blog/post references.
2. A remote ActivityPub object retains its remote object ID, actor ID, canonical URL, original attribution and attachment URLs. The local index stores only the metadata required for rendering, search, moderation, deduplication and cursor pagination.
3. Remote media is rendered directly from the remote attachment URL only after URL and media-type validation. Do not import, mirror, proxy, transcode, cache or re-host remote bytes in Blogger, D1, R2, CDN or the VPS. Any future user-requested media import is a separate explicit product feature and is not part of federation ingestion or feed rendering.
4. Blogger media is played directly from Blogger's canonical provider URL. The tokenized Blogger player URL is opaque and must be preserved byte-for-byte. No federation or CDN route may turn it into a new media URL.
5. A remote attachment URL is untrusted input. The server-side metadata dereferencer must enforce HTTPS, public-address DNS resolution on every redirect hop, redirect limits, response-size and timeout limits, allowed content types, and protection against loopback/private/link-local/metadata endpoints. The browser must not be used as a server-side fetch proxy.
6. Public ActivityPub serialization is opt-in and only for content Main has independently verified as public and eligible. Followers-only, private, encrypted, deleted, blocked, moderated or otherwise restricted content must not be serialized to Public or leak via a public attachment.

## Unified product surfaces

- Home, Following, Latest, Explore, Search, Hashtags, Trending, custom feeds, Social Desk, video discovery, and creator timelines consume a shared normalized content envelope. Source is metadata (local, blogger, or federation), not a separate product silo.
- Every remote item carries actor identity, instance domain, source label, canonical object URL, attribution, published time, visibility classification and validated attachment references.
- Ranking may interleave sources but cannot alter visibility, moderation, actor blocks, mutes or source attribution. Following remains chronological unless the user explicitly chooses a ranked feed.
- Profile identity is distinct from a local account row. Local profiles may expose their ActivityPub actor/WebFinger identity when enabled. Remote actors render as remote profiles with instance attribution; they are never silently converted into local accounts.
- Profile tabs (posts, replies, media, followers/following where available) must be explicitly supported by Main API data. Unsupported remote actions remain disabled rather than simulated.
- Every route has loading, empty, error/retry, pagination and source-attribution states. Remote failures must not suppress already loaded local/Blogger content.

## Curated instance discovery: exactly 15

The discovery directory is a curated shortlist of 15 candidate instances, not an exhaustive crawl. The shortlist is not a federation allowlist: a user may still resolve/follow an actor by its handle where product policy permits, and ActivityPub delivery to existing followers is not constrained to this directory. Each candidate must be checked live for HTTPS, NodeInfo/software metadata, reachability, active usage where exposed, federation policy and recent health before it is labelled healthy or recommended. Never hard-code a candidate as online or prime based only on its presence in this file.

The UI and Main discovery endpoint may show only these 15 directory candidates.
The fixed directory candidates are: mastodon.social, pixelfed.social, pixelfed.tokyo, lemmy.world, infosec.exchange, mstdn.jp, mstdn.social, mas.to, hachyderm.io, misskey.io, misskey.design, fosstodon.org, misskey.io, social.vivaldi.net, fedibird.com and wirtube.de. Main enforces this set server-side as well as in the web UI. A live NodeInfo or supported instance-metadata response is required before the server reports a candidate as healthy; a static entry is never proof of current availability.
 It must not crawl peer lists recursively, automatically follow accounts, or treat the directory as the set of all reachable Fediverse servers. Persist a checked-at timestamp and health result only if Main has a durable, bounded metadata cache and explicit expiry. A failed probe removes the healthy/recommended state but does not delete remote actors, follows or existing posts.

## Required integration checks

- Main visibility gate is applied before a local object enters any public feed or ActivityPub serialization.
- All feed surfaces use the same source-neutral identity and moderation rules.
- Remote profile cards link to the canonical actor and identify the instance domain.
- Remote attachments remain origin-hosted; tests assert zero media-byte writes to D1, R2, CDN cache and VPS spool.
- Mastodon and Misskey fixtures cover actor/WebFinger, Create/Note, Follow/Accept, Like, Announce, Update, Delete, attachment attribution, pagination and blocked/suspended actors.
- Instance discovery exposes no more than the 15 curated candidates, records probe time and does not recursively crawl peers.
- A live interoperability test is separate from local unit tests. Never describe fixture tests as live Mastodon/Misskey acceptance.

## Release safety

No production routes, secrets, webhook endpoints, D1 schemas, Blogger ownership records or existing member accounts are changed by this contract. Runtime changes require Main-side tests and exact-head CI. Existing registered accounts and their data remain untouched.

The shortlist is seeded from public directory activity snapshots (FediDB server statistics and Fediverse Census instance listings). These are candidate-selection inputs, not a substitute for the live NodeInfo/instance probe performed at discovery time:
- https://fedidb.org/
- https://fediverse.observer/


## Ten-repository ownership and integration map

The ten repositories are one product with explicit boundaries, not ten competing backends. Main is the only production product/runtime authority. Each supporting repository contributes a capability through versioned contracts and signed, idempotent events.

| Repository | Owns | Must not own |
|---|---|---|
| Trendyzima/blogger-and-GitHub- (Main) | Web app, current production Worker, local account identity, authorization, visibility, moderation decisions, canonical local object index and feed composition; current federation adapter only | Remote server authority, target federation core/durable remote state, Blogger-owned binary media, duplicate identity stores |
| Trendyzima/testagram-flutter-client- | Android UX, local presentation state, authenticated API consumption, accessible mobile federation/profile/feed surfaces | Direct D1 writes, signing keys, independent authorization or a second federation runtime |
| Trendyzima/testagram-api | Versioned API schemas, event envelopes, generated SDK/contracts and compatibility rules | A competing production database, identity service or independently deployed business logic |
| Trendyzima/actions-rank | GitHub Actions control plane, cross-repository CI, immutable metadata-only ledger, receiver acknowledgments, resource-policy checks and offline evaluation | Production ingestion, request-time social API, identity, moderation or federation state |
| Trendyzima/federation | Provider-neutral ActivityPub/WebFinger/ActivityStreams core, serializers, validators, interoperability fixtures and target independent federation runtime/store | Main member identity, local product permissions, Blogger ownership, Cloudflare dependency or a competing product API |
| Trendyzima/cdn- | Blogger-origin media compatibility fixtures, HTTP range and playback conformance tests | Storage origin, API, media-byte cache/proxy, rewriting opaque Blogger player URLs or remote-media mirroring |
| Trendyzima/the-algorithm | Ranking research, deterministic components and offline evaluation; Main owns execution over already-authorized feed envelopes | Independent public ranking runtime, privacy/moderation/block/mute or visibility decisions; fabricated engagement |
| Trendyzima/communitynotes | Notes methodology, scoring research and offline evaluation; Main owns note records, authorization and moderation state | Unilateral account suspension, visibility overrides or a separate moderation authority |
| Trendyzima/Testagram-backend- | Temporary video-feed ingestion/injection and staging only, with strict quotas, short TTL and cleanup | General backend, login, durable media origin, ActivityPub endpoints, signing keys, permanent queue or member data |
| Trendyzima/Testagram-data-centre- | Data lifecycle, retention, expiry, deletion, recovery, privacy and resource-boundary conformance | Production runtime, database/media storage or alternate source of truth |

### End-to-end data paths

1. **Local publishing:** Flutter/Web → Main authorization and policy → member's connected Blogger blog for canonical media → Main stores post metadata and ownership references → Main composes feeds.
2. **Inbound federation:** remote ActivityPub server → independent federation core signature/digest/replay checks → protocol validation → Main consent/moderation/visibility gate → provider-neutral remote-activity persistence → virtual feed envelope. Current Worker/D1 performs this path only as a transitional adapter.
3. **Outbound federation:** Main-owned public object → explicit member opt-in and per-post visibility gate → Federation protocol core → provider-neutral durable outbox → signed HTTPS delivery to remote inboxes. Cloudflare may accelerate routing and send payload-free wake hints, but it is not the social-network authority or durable store.
4. **Ranking:** Main filters visibility, blocks, mutes and moderation first → Algorithm may rank eligible items → Main renders the same attributed envelope in web and Flutter clients.
5. **Trust signals:** Community Notes supplies evidence/context → Main applies its moderation policy and audit trail → feed and federation visibility reflect Main's decision.
6. **Temporary video discovery:** Main may dispatch bounded metadata-only work to the optional staging VPS → candidate metadata is verified against the member-owned Blogger source → accepted metadata returns to Main. The VPS never stores durable media bytes and is not on playback or federation paths.

### Cross-repository event contract

- Main is the producer of canonical business events. Consumers receive an immutable event ID, schema version, event type, occurred-at timestamp, trace ID, idempotency key, opaque actor/object references and the minimum visibility-safe payload.
- The current ten-node mesh is a CI control plane: metadata-only immutable repository-change envelopes, cross-repository checks and receiver acknowledgments. Its registry explicitly records production runtime event transport as not implemented/disabled. Ten-of-ten CI receipts are not proof of production webhook delivery or business-event acknowledgment.
- Do not create production event dispatch or register duplicate webhook endpoints or overwrite existing endpoint configurations as part of this federation change. Before enabling any production business-event transport, prove signed delivery, durable receiver acknowledgment, idempotency, bounded retries and dead-letter recovery against the existing approved contract.
- Never send media bytes, OAuth tokens, signing keys, session cookies or private profile content in CI envelopes or webhook payloads. API owns schemas; Actions Rank orchestrates CI and offline evaluation; Main owns product runtime and business state. Federation and CDN consume only their explicitly assigned contract outputs.
- Cross-repository automation must not silently deploy production, change DNS/Worker routes, alter secrets, migrate existing accounts or modify Blogger ownership.

### Shared feed and profile contract

Every feed-capable surface consumes the same normalized envelope: source (local, blogger or federation), stable object ID, canonical URL, actor identity, originating domain, publication time, visibility, moderation state and validated attachment references. Main filters first; ranking is a later, optional transformation. Home, Following, Latest, Explore, Search, Hashtags, Trending, custom feeds, Social Desk, saved timelines and creator timelines must not become separate federation silos.

A local profile exposes its stable ActivityPub handle and actor URL only when the member explicitly enables federation and the profile is public. A remote actor remains a remote identity with canonical actor URL and instance attribution. Follow, Like, Announce, reply, media and profile-tab controls are enabled only where the corresponding API operation exists and succeeds; no local account conversion or simulated interactions are permitted.

The 15-instance discovery directory is a curated product surface only. It is not an allowlist for actor resolution, follower delivery or the Fediverse as a whole. The Worker enforces the exact same 15-domain set as the UI; each candidate is labelled reachable only after its live metadata probe succeeds. A failed probe changes discovery health, not existing follows, remote actors or stored posts.
