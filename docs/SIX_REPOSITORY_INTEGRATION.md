# Historical six-repository Testagram integration (superseded)

> **Historical reference only.** This six-repository snapshot is superseded by [`TESTAGRAM_INTEGRATION.md`](../TESTAGRAM_INTEGRATION.md) and [`REPOSITORY_FUSION.md`](REPOSITORY_FUSION.md). The current architecture contains exactly nine repositories. Production domains are `blueski.top`, `www.blueski.top` and `api.blueski.top`; references below to `testagram.site` are historical and must not be used for deployment, OAuth callbacks, DNS or API configuration. Preserve this file for migration history; do not treat it as an active release contract.

Main is the **sole Testagram product runtime** and production authority for testagram.site and www.testagram.site. It owns the Cloudflare Worker, D1, member identity, authorization, posts, publishing, media ownership, feed discovery, moderation and production release.

## Canonical media

**Blogger is the canonical binary host** for Testagram-authored public images and videos. Every member uses their own connected, writable Blogger blog. D1 stores metadata and verified references; **D1 stores metadata only and never media bytes**.

- Images use the member-authorized Mail2Blogger flow and exact Blogger draft reconciliation.
- Videos use a metadata-only Blogger draft, native Blogger editor upload, exact post synchronization and provider verification.
- Main returns a direct Blogger CDN URL for native playback only after MIME/signature and byte-range verification. Otherwise it preserves Blogger's exact tokenized native player URL.
- The public native video feed is Blogger-only. Testagram-authored YouTube uploads are retired; optional external source discovery is not a media storage or playback dependency.
- Blogger media is public-origin. Private-message, encrypted, private-community and followers-only attachments fail closed.

## Six repository boundaries

| Repository | Role |
|---|---|
| `blogger-and-GitHub-` | Sole product/runtime and media lifecycle authority |
| `testagram-flutter-client-` | Native client, local selection and native playback; uses only the Cloudflare Worker in Main |
| `testagram-api` | Versioned API schemas, OpenAPI, SDKs and compatibility contracts; no runtime |
| `actions-rank` | Immutable pins and cross-repository CI; no runtime |
| `federation` | ActivityPub protocol primitives; public verified media references only |
| `cdn-` | Blogger-origin compatibility tests only; no deployed CDN, proxy, storage or byte relay |

## Required integration behavior

All clients share Main's verified media asset identity and lifecycle. Federation never fetches, copies or re-hosts media binaries. CDN compatibility tests prove direct Blogger delivery, range behavior, no-store token handling and no Worker/CDN video-byte proxy. Actions Rank checks the same immutable source revisions across all six repositories.

No repository may become a second product runtime or canonical media store. Production deployment and real Blogger/Android acceptance are separate from CI and contract documentation.
