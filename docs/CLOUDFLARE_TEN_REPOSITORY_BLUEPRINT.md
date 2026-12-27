# Cloudflare architecture blueprint — ten-repository Blueski/Testagram platform

**Status:** Greenfield implementation contract — build the new ten-organ platform cleanly; no legacy migration, data import, cutover or compatibility transition.  
**Product application authority:** `Trendyzima/blogger-and-GitHub-`  
**Federation boundary:** Cloudflare is supporting infrastructure, not the federation core or durable authority.
**Production origins:** `blueski.top`, `www.blueski.top`, `api.blueski.top`  
**Canonical authored-media origin:** each creator's own connected Blogger blog

## 1. Non-negotiable storage boundary

Blogger stores the actual bytes for Testagram-authored public images and videos. Each creator uploads to a Blogger blog they own or are authorized to publish to. The resulting Blogger-hosted URL or native Blogger player reference is verified and attached to the post.

Cloudflare currently stores and processes product-application metadata, not authored-media binaries. This blueprint describes the current product app hosting layer; it does not make Cloudflare the federation core. Current D1-backed federation inbox/outbox state is transitional. The target provider-neutral federation runtime and remote-activity store must operate independently of Cloudflare; Cloudflare may provide edge routing, rate limits, safe metadata caching and payload-free wake signals only. D1 stores and processes local product metadata, not authored-media binaries:

- D1: member/blog ownership, post and media references, upload lifecycle, MIME type, dimensions, duration, byte count, content hash, verification status, visibility, moderation, timestamps, provider post/media IDs, and durable application relationships.
- Worker: authentication, authorization, upload orchestration, Blogger API/Gmail calls, metadata verification, feed indexing, signed/control-plane operations, revocation and API delivery.
- Pages: web application assets only.
- DNS and custom domains: routing and TLS for the Blueski domains.
- Worker Cache API: short-lived, explicitly public feed/API response caching only. Never cache private records, Blogger player tokens, OAuth/session credentials, or media bytes.
- Logs/analytics: operational events and aggregate telemetry only; redact tokens, private content and personal identifiers.

Do not introduce R2, B2, a Cloudflare media bucket, a Worker media proxy, HLS/transcoding, or a CDN binary origin for authored Blogger media. Do not treat the CDN compatibility repository as a runtime.

## 2. Request and data flow

### Images
1. The signed-in creator selects their own connected writable Blogger blog.
2. Main Worker validates identity, blog role, file signature, MIME, size, rate limits and idempotency key.
3. The bounded image path uses the creator's own Mail2Blogger route (or the Blogger editor hand-off when that route is unavailable).
4. A Gmail acceptance response is only a transport receipt. Main reconciles the unique Blogger draft marker and retrieves the exact owner/blog/post.
5. Main verifies that the final image URL is HTTPS and on an approved Blogger media host, checks MIME/signature/size where supported, and registers the canonical reference in D1.
6. The composer attaches the verified media asset to that same Blogger post. No unverified browser-local URL is published.

### Videos
1. Main creates or reconciles an owner-scoped metadata-only Blogger draft and returns the exact editor URL.
2. The creator uploads the binary through Blogger's native Insert video editor.
3. Main synchronizes the same Blogger post ID and validates creator, blog, draft marker and published state.
4. Main verifies either direct Blogger media with byte-range support or a tokenized Blogger-native player URL. Preserve opaque player URLs exactly.
5. D1 stores the verified reference and metadata. The browser/player requests all playback bytes and seek ranges directly from Blogger. During image upload only, Main may transiently forward the user-selected image through the Mail2Blogger transport to that creator's own Blogger blog; the bytes are not written to D1, R2, cache or another Cloudflare store. Video binaries are uploaded directly in Blogger's native editor. For playback, Main may issue a bounded `Range: bytes=0-63` probe, inspect at most the first 64 bytes for the declared media signature, and immediately discard the sample solely to verify MIME and native byte-range capability; it must never fetch a complete media payload, stream, transform, persist, cache, or relay playback bytes.

### Read and feed
1. Main reads authorized post and media metadata from D1 and refreshes public Blogger source data under per-owner grants.
2. Visibility, block, blog-role, deletion and moderation checks are applied before a reference enters a viewer's response.
3. The client receives a verified Blogger URL/player reference and loads it directly from Blogger. The Worker may return a bounded no-store redirect only where the existing verification path requires it; no byte proxy.
4. Disconnect, revoked blog role, deletion, privacy change or moderation removal invalidates the D1 reference and applicable disposable metadata/feed caches.

## 3. Cloudflare control-plane layout

| Cloudflare surface | Responsibility | Explicit exclusions |
|---|---|---|
| DNS zone `blueski.top` | Authoritative DNS, TLS/custom-domain routing for root, www and API | No nameserver changes until registrar delegation is verified |
| Pages | Static web frontend from Main repository | No Flutter hosting; no alternate runtime |
| Worker `blueski-api` | Sole API, identity, policy, Blogger integration, federation adapter, feed and metadata lifecycle | No second API Worker or media byte relay |
| D1 (production `blueski-core`; isolated preview `blueski-preview`) | Current local product metadata and application state; transitional federation adapter state only | Do not make D1 the target durable remote-federation store; provision only approved fresh local-product schema; never attach unrelated populated data or store media bytes |
| Worker Cache API | Short-lived public response acceleration | No private data, player tokens, OAuth secrets or media objects |
| Worker Cron | Bounded D1 job reconciliation, expiry and maintenance | No Cloudflare Queue dependency, unbounded scans or per-minute heavy jobs |
| Rate Limit bindings | API, federation and Blogger admission controls | Not a substitute for D1 authorization or quotas |
| GitHub Actions | Main-hosted reusable ten-node event orchestrator; nine read-only repository push callers; pinned Actions Rank event verifier | Repository/control-plane events only; never per-user activity, media bytes, private content or production writes |
| Secrets | Blueski platform's persistent `APP_CRYPTO_SECRET`, member-owned Blogger/Google OAuth grants and provider credentials | Never commit secrets, expose values, or regenerate the stable encryption root as a troubleshooting shortcut |

The deployed Worker name is `blueski-api`. Its production D1 binding is the dedicated, independently initialized `blueski-core` database in the authorized Cloudflare account. Worker Preview uses the separate `blueski-preview` database; preview must never point to production. The Main repository configures exactly these two D1 databases and no R2, KV, Durable Object, Queue or Workflow storage bindings. Do not restore `flixnet-social`, attach an unrelated populated database. Do not import or transfer legacy rows.

## 4. Ten-repository ownership map

1. **Main — `Trendyzima/blogger-and-GitHub-`:** sole production application, Worker, Pages, D1 schema provisioning/versioned schema management, DNS/deploy authority, identity, permissions, media metadata, Blogger publishing and feed APIs.
2. **Flutter — `Trendyzima/testagram-flutter-client-`:** mobile client; calls Main APIs and loads verified Blogger media directly. No Cloudflare credentials or direct D1 access.
3. **API contracts — `Trendyzima/testagram-api`:** OpenAPI, schemas and SDKs describing Main's metadata/reference API. No runtime or database.
4. **Actions Rank — `Trendyzima/actions-rank`:** GitHub Actions-only cross-repository contract, pinned event verifier, CI, ranking evaluation and read-only operational checks. Its existing adapter calls Main's reusable orchestrator on pushes with read-only permissions. No production credentials or private member data.
5. **Federation — `Trendyzima/federation`:** provider-neutral ActivityPub/WebFinger core and conformance tests; intended independent federation runtime and remote-activity store (not yet deployed). Main Worker is a transitional adapter. Cloudflare is edge support only, not federation authority.
6. **CDN compatibility — `Trendyzima/cdn-`:** tests Blogger-origin URL, range, redirect, cache isolation and native-player compatibility. Not a CDN, proxy, storage system or Worker.
7. **Algorithm — `Trendyzima/the-algorithm`:** research and offline deterministic ranking evaluation. Main owns live ranking; license review required before reuse.
8. **Community Notes — `Trendyzima/communitynotes`:** research and offline evaluation. Main owns records, attribution, authorization and APIs.
9. **Video-feed staging organ — `Trendyzima/Testagram-backend-`:** build only the newly specified, bounded metadata-ingestion/staging capability for video-feed discovery, with strict TTL and resource quotas. Do not import or transplant old services, databases or data. No durable media bytes, general-purpose API, identity, or production database authority.
10. **Data Centre — `Trendyzima/Testagram-data-centre-`:** supporting greenfield conformance organ for retention, expiry, deletion, recovery, privacy and resource-boundary checks. Historical B2/R2 storage, video processing, independent DB/API/Worker and VPS control-plane experiments remain inert audit material, not components to import or production dependencies.

The ten repositories integrate through immutable source pins, shared API contracts and CI. They do not become ten product application runtimes. Main currently deploys the product application runtime to Cloudflare; that deployment does not authorize Cloudflare as the federation core. The independent federation runtime/storage target remains outstanding.

## 5. D1 media metadata contract

A media row is a reference to provider-owned content, never a binary object. At minimum, every record must bind:

- immutable media ID and authenticated owner ID;
- connected Blogger blog ID and Blogger post/draft ID;
- `storage_provider='blogger'` for authored media;
- canonical verified Blogger media URL or opaque native-player URL;
- media kind, verified MIME, byte count, dimensions, duration and optional content hash;
- lifecycle state (`prepared`, `awaiting_provider_upload`, `verifying`, `verified`, `attached`, `revoked`, `failed`);
- visibility/public-origin classification and verification timestamps;
- idempotency/fingerprint data sufficient to reconcile retries without duplicate Blogger drafts or mail sends.

Enforce owner/blog/post consistency in queries and writes. Never accept a URL as proof of ownership. Resolve the connected blog and role from server-side D1 state; verify the exact Blogger post using the owner's grant. Public Blogger media cannot be represented as private attachments.

## 6. Cache, privacy and deletion rules

- Cache only explicitly public feed/API envelopes with short bounded TTL and correct `Vary`/CORS behavior.
- Never cache signed Blogger player tokens, private posts, member-specific feeds, OAuth tokens, encryption material, or media bytes.
- A public Blogger URL is a provider reference; it is not permission to expose it. Re-check post visibility, owner privacy, blocks, blog role and moderation before returning it.
- Revocation/deletion removes metadata references and invalidates affected feed caches. It does not imply deletion of creator-owned Blogger content unless the creator explicitly requests that provider-side action and the provider supports it.
- No private messages, private communities or followers-only content may use public Blogger media references.

## 7. Temporary video-feed staging boundary

If the separately authorized VPS staging path is used, it may stage bounded metadata manifests only: maximum four-hour TTL, strict byte/count limits, authenticated HMAC + Cloudflare Access, per-job quotas, expiry/reclamation and graceful fallback to direct Blogger discovery. It must not download, store, transcode or relay video bytes. Staging is optional and must never become a production availability dependency.

## 8. Greenfield provisioning and release gates

1. Confirm the new Cloudflare account, zone ownership and registrar nameserver delegation independently.
2. Grant the GitHub Actions token only required account/zone scopes. D1 inventory requires Account D1 Read; initial schema provisioning on the new database requires D1 Edit and explicit manual approval.
3. Provision/verify the dedicated production D1 database `blueski-core` and the separate isolated preview database `blueski-preview`; verify account, names and UUIDs before any Worker deploy. Never reuse a populated database from another platform and never import legacy data. Apply only the new platform's schema to the fresh production database and preview schema to preview.
4. Provision the persistent Blueski `APP_CRYPTO_SECRET` and verify per-member Blogger/Google OAuth configuration through protected GitHub secrets/approved handoff. Never print secret values or regenerate the stable encryption root as a shortcut.
5. Build and verify the Worker Preview configuration against `blueski-preview` first, with an immutable source fingerprint and no public preview URL. Validate health, version fingerprint, schema compatibility, Blogger owner isolation, metadata-only storage and direct Blogger media delivery. Do not deploy the optional staging Worker config unless separately approved.
6. Attach `api.blueski.top` only after the Blueski account's zone and nameserver delegation are correct. Do not repurpose another platform's Worker or DNS records.
7. Enable Blueski production routing only after API health, identity, cryptography, member-owned Blogger publishing, fresh-D1 schema, feeds, federation and rollback checks pass. This greenfield build has no traffic cutover, old-Worker retirement or data-transfer step.

A passing repository CI run is not proof of account permissions, live Blogger acceptance, nameserver delegation, secrets, Worker deployment or production activation.
