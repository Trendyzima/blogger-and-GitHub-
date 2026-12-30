# Federation product integration contract

Status: implementation contract for the global federation surface. This document does not assert that unverified runtime routes or live instance health checks already exist.

## One product, explicit ownership

- Main (Worker + D1 + web UI) is the only product/runtime authority. It owns local accounts, stable local profile URLs, privacy and visibility decisions, moderation, the durable local content index, feed composition, and authorization for all local mutations.
- Blogger is an optional member-owned publishing connector and the canonical binary origin for media published by a member through that member's connected blog. Blogger is not the identity provider for the Testagram social graph.
- Federation is a protocol library. It owns ActivityPub/WebFinger vocabulary, parsing, serialization, validation and interoperability fixtures. It does not own production actor identities, durable inbox/outbox state, delivery queues, member permissions or a separate runtime.
- CDN is compatibility and conformance tooling. It must never cache, store, proxy or rewrite Blogger-owned media bytes. It must not become an origin for federated media.
- Cloudflare Workers/D1 are Main's product runtime and metadata/state layer. Cloudflare is not a central Fediverse authority; remote servers remain independently addressable and federation continues through ordinary HTTPS ActivityPub delivery.
- The optional VPS worker is never in the inbound federation/request path and has no authority over identities, actor keys, follower graphs, remote content, media bytes or durable delivery state. A separately bounded outbound egress relay may execute a Main-leased delivery only after retrieving a one-use, Main-authorized execution envelope; Main retains the durable outbox, lease/fencing token, retry decision and final acknowledgment. Direct Main delivery remains available whenever the relay is not safely available.

The optional relay implementation is in `Trendyzima/Testagram-backend-/cmd/video-feed-ingest/internal/federationrelay`. It shares the existing Cloudflare Tunnel ingress at `ingest.blueski.top` but uses a separate relay spool, HMAC key and Cloudflare Access service credentials from Blogger video ingestion. It validates signed offers, retrieves the one-use execution envelope from `api.blueski.top`, sends the Main-signed ActivityPub request with redirect and connection-time public-IP controls, then acknowledges the fenced result to Main. Compose keeps `FEDERATION_RELAY_ENABLED` false by default and uses disabled placeholder secret files until separately provisioned. Source implementation and CI are not proof that the production tunnel route or secrets are active.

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

## Live, user-initiated instance discovery

The curated starter directory is a set of suggestions, not a federation allowlist or a ceiling on discoverable instances. A signed-in member may explicitly enter a public Fediverse instance domain. Main must validate the domain as a public HTTPS destination, reject credentials, nonstandard ports, private/reserved/link-local/loopback addresses and unsafe DNS results, disable redirects for discovery probes, enforce strict response-size and timeout bounds, and apply per-member rate limits.

Discovery is an explicit probe of the requested domain only. Main may inspect supported Mastodon instance metadata and NodeInfo, then return normalized software, title, description, public usage statistics and a bounded peer sample when the instance exposes them. A peer sample is informational only: peer domains are suggestions, never an authorization allowlist, recursive crawl queue, automatic follow action or proof of health.

An instance is marked reachable only after a successful live metadata probe. A directory suggestion, cached record or peer-list entry is not evidence that an instance is currently online. Store probe timestamps and health results only in a bounded, expiring metadata cache. Failed probes must not delete existing remote actors, follows, or previously ingested content.

Discovery must not change the separate ActivityPub trust boundary. Actor resolution, WebFinger, signed inbox delivery and outbound delivery remain governed by the protocol and per-member follow/visibility policy. A discovered instance does not become trusted merely because it is discoverable.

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
| Trendyzima/blogger-and-GitHub- (Main) | Web app, production Worker, D1, local account identity, authorization, visibility, moderation decisions, canonical local object index, feed composition, federation runtime and delivery state | Remote server authority, Blogger-owned binary media, duplicate identity stores |
| Trendyzima/testagram-flutter-client- | Android UX, local presentation state, authenticated API consumption, accessible mobile federation/profile/feed surfaces | Direct D1 writes, signing keys, independent authorization or a second federation runtime |
| Trendyzima/testagram-api | Versioned API schemas, event envelopes, generated SDK/contracts and compatibility rules | A competing production database, identity service or independently deployed business logic |
| Trendyzima/actions-rank | GitHub Actions control plane, cross-repository CI, immutable metadata-only ledger, receiver acknowledgments, resource-policy checks and offline evaluation | Production ingestion, request-time social API, identity, moderation or federation state |
| Trendyzima/federation | ActivityPub/WebFinger/ActivityStreams protocol primitives, serializers, validators and interoperability fixtures | Production actor ownership, member permissions, durable inbox/outbox state or a separate runtime |
| Trendyzima/cdn- | Blogger-origin media compatibility fixtures, HTTP range and playback conformance tests | Storage origin, API, media-byte cache/proxy, rewriting opaque Blogger player URLs or remote-media mirroring |
| Trendyzima/the-algorithm | Ranking research, deterministic components and offline evaluation; Main owns execution over already-authorized feed envelopes | Independent public ranking runtime, privacy/moderation/block/mute or visibility decisions; fabricated engagement |
| Trendyzima/communitynotes | Notes methodology, scoring research and offline evaluation; Main owns note records, authorization and moderation state | Unilateral account suspension, visibility overrides or a separate moderation authority |
| Trendyzima/Testagram-backend- | Temporary video-feed ingestion/injection and staging only, with strict quotas, short TTL and cleanup | General backend, login, durable media origin, ActivityPub endpoints, signing keys, permanent queue or member data |
| Trendyzima/Testagram-data-centre- | Data lifecycle, retention, expiry, deletion, recovery, privacy and resource-boundary conformance | Production runtime, database/media storage or alternate source of truth |

### End-to-end data paths

1. **Local publishing:** Flutter/Web → Main authorization and policy → member's connected Blogger blog for canonical media → Main stores post metadata and ownership references → Main composes feeds.
2. **Inbound federation:** remote ActivityPub server → Main Worker signature/digest/replay checks → protocol validation via the Federation library → Main moderation/visibility gate → metadata-only D1 persistence → normalized feed envelope.
3. **Outbound federation:** Main-owned public object → explicit member opt-in and per-post visibility gate → Federation protocol serializer → Main durable outbox → signed HTTPS delivery to remote inboxes. Cloudflare is the hosting/runtime layer, not the social-network authority.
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
