# Mastodon and Fediverse instance discovery

## Ownership and scope

Instance discovery is implemented by the authoritative Worker in `Trendyzima/blogger-and-GitHub-`. The `Trendyzima/federation` repository remains the ActivityPub protocol library and conformance suite; `Trendyzima/actions-rank` validates the cross-repository contract. Discovery metadata is not an identity, follow, trust or moderation decision.

The current feature is an explicit, per-domain lookup. It is not a complete global instance directory, an unbounded peer crawler, or automatic account following. A discovered peer is only a candidate domain; Testagram must resolve an account independently through WebFinger and validate its ActivityPub actor document before a Follow is queued.

The discovery directory is intentionally restricted to exactly 15 curated candidates, enforced by the Main Worker as well as the UI: mastodon.social, pixelfed.social, pixelfed.tokyo, lemmy.world, infosec.exchange, mstdn.jp, mstdn.social, mas.to, hachyderm.io, misskey.io, fosstodon.org, piaille.fr, social.vivaldi.net, fedibird.com and wirtube.de. Each candidate is only labelled reachable after its live metadata probe succeeds. A static shortlist entry is not proof of current health. This directory restriction applies only to the discovery-directory endpoint; explicit WebFinger/actor resolution by handle and delivery to existing followers remain independent and are not limited to these 15 domains.

## Discovery flow

Signed-in members can submit a domain to:

`GET /api/federation/instances?domain=mastodon.social`

The endpoint is authenticated and scoped-rate-limited. It accepts a hostname only, not an arbitrary URL, path, credentials, query, fragment or non-standard port.

The Worker attempts, in order:

1. Mastodon `GET /api/v2/instance`.
2. The deprecated compatibility endpoint `GET /api/v1/instance` if v2 is unavailable.
3. `GET /.well-known/nodeinfo`, then the highest supported NodeInfo relation among schemas 2.1, 2.0, 1.1 and 1.0. The linked document must remain on the requested hostname.
4. Mastodon `GET /api/v1/instance/peers`. The peer endpoint may be unavailable or require authentication on whitelist-mode servers; this does not invalidate otherwise successful instance discovery.

The response normalizes available title, description, software/version, activity statistics, languages and a bounded peer list. Mastodon v2 uses `usage.users.active_month`; v1 compatibility statistics are read from `stats`. Fields absent from a server response remain null rather than being invented.

## Network and input safety

- HTTPS is required.
- URL credentials, private/reserved literal IPs, localhost and local-only hostname suffixes are rejected by the shared remote URL policy.
- Instance input must be a syntactically valid public DNS hostname; IP literals are rejected even if globally routable.
- Redirects are rejected, remote JSON responses have strict byte limits, and requests have a 10-second timeout.
- NodeInfo relations are allow-listed and the referenced endpoint must use the same hostname as the instance.
- Peer names are validated before being returned, deduplicated and capped at 500; the UI renders at most 30 per result.
- Discovery is read-only: it does not follow peers, fetch their actors, persist a directory, or change federation settings.

Hostname validation is not a substitute for DNS-level egress controls. The Worker runtime's outbound network policy remains part of the security boundary; future automated crawling must add explicit DNS/IP resolution controls, budgets and abuse monitoring before it is enabled.

## Account resolution and federation

After discovery, members may enter `@username@instance` or a remote profile URL. The existing WebFinger flow resolves the `self` ActivityPub link; the Worker validates the actor ID, actor type, key ownership and same-origin inbox/shared inbox before saving the remote actor and queueing a signed Follow.

Inbound activities continue through the signed ActivityPub inbox. Only public, current, non-deleted, non-moderated objects enter public discovery and member feeds. A remote attachment URL remains an attributed origin reference. Normal federation discovery and rendering never download, import, proxy, cache, or re-host remote media bytes; the browser requests an approved HTTPS resource directly from its originating server only when the member chooses to display it.

Outbound publication remains explicit per post. Testagram publishes stable actor/object IDs and queues signed Create/Update/Delete delivery to accepted followers. Discovery of a server does not automatically export posts to it.

## Verification

The discovery regression suite covers malformed and local domains, Mastodon v2 usage-stat normalization, NodeInfo relation allow-listing, cross-origin NodeInfo rejection, unsafe peer filtering, bounded peer output, authenticated endpoint wiring and availability of discovery before enabling a local federated identity.

Live interoperability still requires a connected Testagram account and remote Mastodon account for end-to-end Follow acceptance, inbound delivery, outbound Create/Update/Delete delivery and retry verification. Passing CI is not evidence that a real remote account has completed those operations.
