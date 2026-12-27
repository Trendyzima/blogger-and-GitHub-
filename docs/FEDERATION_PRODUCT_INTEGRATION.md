# Federation product integration contract

Status: implementation contract for the global federation surface. This document does not assert that unverified runtime routes or live instance health checks already exist.

## One product, explicit ownership

- Main (Worker + D1 + web UI) is the only product/runtime authority. It owns local accounts, stable local profile URLs, privacy and visibility decisions, moderation, the durable local content index, feed composition, and authorization for all local mutations.
- Blogger is an optional member-owned publishing connector and the canonical binary origin for media published by a member through that member's connected blog. Blogger is not the identity provider for the Testagram social graph.
- Federation is a protocol library. It owns ActivityPub/WebFinger vocabulary, parsing, serialization, validation and interoperability fixtures. It does not own production actor identities, durable inbox/outbox state, delivery queues, member permissions or a separate runtime.
- CDN is compatibility and conformance tooling. It must never cache, store, proxy or rewrite Blogger-owned media bytes. It must not become an origin for federated media.
- Cloudflare Workers/D1 are Main's product runtime and metadata/state layer. Cloudflare is not a central Fediverse authority; remote servers remain independently addressable and federation continues through ordinary HTTPS ActivityPub delivery.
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
The fixed directory candidates are: mastodon.social, pixelfed.social, pixelfed.tokyo, lemmy.world, infosec.exchange, mstdn.jp, mstdn.social, mas.to, hachyderm.io, mastodon.online, fosstodon.org, piaille.fr, social.vivaldi.net, fedibird.com and peertube900.pocketnet.app. Main enforces this set server-side as well as in the web UI. A live NodeInfo or supported instance-metadata response is required before the server reports a candidate as healthy; a static entry is never proof of current availability.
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
