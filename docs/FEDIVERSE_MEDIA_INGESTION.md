> **Superseded on 2026-12-27:** This document describes a retired opt-in Blogger re-hosting experiment. It is historical reference only. The active Main Worker no longer enqueues or processes federated media imports; import/status/complete endpoints return HTTP 410. Remote attachments remain origin-hosted and are rendered directly by the client. No remote media bytes are copied into Blogger, D1, R2, CDN or the VPS. Existing metadata tables/rows are retained untouched and are not part of the active federation pipeline. See docs/FEDERATION_PRODUCT_INTEGRATION.md for the current contract.

# Fediverse media ingestion and external-hosting policy

## Objective

Imported Fediverse attachments must not become permanent Cloudflare media objects or be delivered through Testagram Worker media proxies. Testagram stores media lifecycle metadata and verified provider references only. Blogger is the primary binary host for supported public media.

This policy is an ingestion requirement, not permission to copy every remote attachment.

## Ownership and destination

- A member-initiated import targets that member's connected Blogger blog and existing Testagram media identity.
- The importing member must have an active connected blog and the configured Blogger Mail2Blogger delivery settings.
- The member must explicitly confirm that they have the right to redistribute the selected public attachment.
- D1 records the member, connected blog, remote object, attachment fingerprint, lifecycle, provider job and verified provider URL. D1 never stores binary bytes.
- A member's imported copy is not treated as the original author's own Blogger asset. Preserve ActivityPub actor, object ID, canonical URL, original media URL and display attribution separately.

## Eligibility and privacy

Only attachments from a currently public, non-deleted, non-moderated, non-blocked ActivityPub Note may be considered for public Blogger re-hosting. Followers-only, private, encrypted, direct-message, private-community and otherwise restricted media must never be copied into Blogger because Blogger-hosted media is public.

An explicit rights confirmation is required before the binary is fetched. A public ActivityPub address is not itself a copyright or redistribution license. A remote author changing a Note to followers-only, deleting it, or becoming blocked/moderated must stop pending jobs and detach the public Testagram reference where required.

## Provider capability matrix

| Media | Destination | Current automation status |
|---|---|---|
| JPEG, PNG, GIF | Blogger Mail2Blogger | Supported, subject to current 3 MiB bridge limit and provider verification |
| WebP, AVIF, SVG and other image types | Blogger after a verified conversion path | Pending; do not relabel or upload unconverted bytes |
| MP4, WebM, Ogg video | Blogger video library | Member uploads with Blogger's native editor, then Testagram verifies the exact Blogger-hosted media asset before replacing the remote reference |
| Audio | Approved Google-hosted audio-compatible provider, embedded from Blogger | Pending provider selection and integration; Blogger has no native audio upload |
| PDF and other documents | Approved Google-hosted file provider, linked or embedded from Blogger | Pending provider selection and access-control design |
| Unknown or unsupported formats | No automatic binary destination | Pending/unsupported; never silently fall back to Cloudflare |

The Blogger native editor is a supported human workflow, not proof that an undocumented binary API exists. Do not use private Blogger editor endpoints, browser-cookie replay, or guessed Blogger REST upload methods.

## Network and resource safety

- Remote media URLs must be HTTPS, credential-free, port 443 only, and pass the existing federation remote-URL safety policy.
- Fetches must use redirect rejection, short timeouts, strict MIME validation and streaming byte caps.
- Validate file signatures against declared media types. Never trust ActivityPub mediaType or HTTP Content-Type alone.
- Deduplicate by owner, blog, object and a stable attachment fingerprint before fetching or sending.
- Gmail acceptance is only a transport receipt. An import is complete only after the exact Blogger draft is reconciled and the Blogger-hosted media reference is independently verified.
- Do not download media in feed GET handlers. Enqueue work only from an authenticated, explicit import operation or an approved import event.
- Process bounded batches with backoff and dead-letter states. Avoid polling remote URLs on every feed refresh.
- Never persist media bytes in D1, KV, Durable Objects, Cache API, R2 or Worker static assets.
- Normal media display must use the verified provider URL directly; the Testagram Worker must not proxy the binary.

## Lifecycle

The intended lifecycle is:

awaiting_rights → queued → fetching → validated → upload_pending → uploading → verified

Provider-specific pending states include awaiting_native_editor and awaiting_external_host. Failures are classified as retryable_failure, permanent_failure or blocked. Uncertain Gmail outcomes must be reconciled before retrying to prevent duplicate Blogger drafts.

## Current implementation boundary

The current implementation branch now includes the authenticated member-triggered import endpoint, explicit rights-consent UI, per-member/per-blog D1 jobs, bounded image retrieval, scheduled Mail2Blogger delivery, exact Blogger draft reconciliation, verified feed URL replacement and metadata-only storage. It is not yet production-complete: CI must pass, the migration must be applied, and real connected-Blogger acceptance must prove the complete image path. Video imports now have a member-assisted native-editor handoff: after upload, the exact Blogger media URL must appear in that member's media_assets library and match the source MIME type before the federated card is promoted. Audio, documents and unsupported image formats remain pending until their Google-hosted provider/conversion integrations are implemented and verified.

## Acceptance criteria

1. A public eligible JPEG/PNG/GIF attachment can be imported into the importing member's connected Blogger blog after explicit rights confirmation.
2. The remote binary is fetched once, size-capped, signature-checked and transferred directly to the approved provider without being persisted by Cloudflare.
3. Repeated imports with the same owner/blog/object/attachment fingerprint are idempotent.
4. The import is not marked verified until the exact Blogger draft and hosted URL are reconciled.
5. Unsupported image formats, videos, audio and documents are clearly pending and never misreported as Blogger-hosted.
6. Private, followers-only, deleted, blocked, moderated and rights-unconfirmed media are not re-hosted.
7. Feed rendering uses verified Blogger URLs directly and retains original author/source attribution.
8. Tests cover redirects, SSRF-oriented URLs, MIME mismatch, invalid signatures, oversized and truncated streams, duplicate sends, interrupted reconciliation, visibility downgrade and source deletion.


## Immediate verified-copy promotion

The owner-scoped `/api/federation/media/import-status` response includes both `source_media_url` and `provider_media_url`. Once a job reaches `verified`, the current federated card matches the source attachment to that job, validates the returned Blogger hostname, and switches its embed to the Blogger copy without requiring a feed refresh. The original remote source link remains available for attribution. Unverified remote media remains click-to-open only.

## Native Blogger video handoff

For Mastodon/Fediverse MP4, WebM and Ogg attachments, Testagram creates an owner-scoped awaiting_native_editor job after explicit public-visibility and redistribution-rights confirmation. The card links to the member's own Blogger editor and instructs them to upload the original file using Blogger's supported native editor. After the Blogger post is synchronized into Testagram's media library, the member submits the resulting Blogger media URL. The Worker verifies that exact URL exists in media_assets for the same member and connected blog, validates the Blogger hostname and MIME-type match, and only then marks the import verified. The federated card switches to the Blogger-hosted copy while retaining the original Mastodon source link and attribution. No remote video binary is downloaded or proxied by the Testagram Worker.

Mastodon export note: Blogger-native video embeds use the verified HTTPS www.blogger.com/video.g player URL and are represented as an ActivityPub Document with media type text/html. Testagram does not mislabel that HTML player as a raw MP4/WebM binary. Mastodon instances may show the player URL as a link/preview according to their own media policy.
