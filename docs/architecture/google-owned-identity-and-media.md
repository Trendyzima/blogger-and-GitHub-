# ADR: Google-owned identity and per-user media storage

Status: Superseded for media storage by [Blogger-backed encrypted media for Compose Post](./blogger-encrypted-post-media.md). Google OIDC remains the login identity authority; Drive/YouTube are not Testagram media stores under the accepted decision.

Date: 2026-12-09

## Historical proposal (superseded for media)

This document records an earlier proposal to use per-user Drive and YouTube storage. That proposal is no longer authoritative for Testagram media. The accepted decision is that Blogger stores encrypted attachments, Cloudflare routes and tracks them, and only authorized Testagram devices decrypt them. See [the current media ADR](./blogger-encrypted-post-media.md). Google OIDC remains the sign-in identity authority; each member must still explicitly connect and own the Blogger blog used for their media.

This is a provider-owned architecture, not a claim that Google hosts Testagram's social graph. Testagram still needs a small application identity and metadata index to implement follows, reactions, notifications, moderation, feed ranking, and ownership checks.

### Ownership boundaries

| Concern | Authority / system of record |
|---|---|
| Login identity, verified email, Google account authentication | Google OpenID Connect |
| User's image originals | That user's Google Drive (candidate adapter; validate sharing and delivery behavior before rollout) |
| User's video originals and playback | That user's YouTube channel via the official YouTube Data API resumable upload flow (requires an eligible channel and granted upload scope) |
| Blog posts, Blogger drafts, labels and Blogger URLs | The individual user's explicitly connected Blogger blog |
| Testagram handle, app profile preferences, social graph, reactions, notifications, moderation and discovery indexes | Testagram D1 metadata only |
| Frontend, composer, feed and creator experience | Testagram |
| Binary storage | Never Testagram D1; never Worker memory, Cache API, or R2 under this architecture |

A Google account, a Blogger blog, a Drive account and a YouTube channel are distinct resources. A successful Google sign-in does not prove that the user has a Blogger blog or YouTube channel, nor does it grant access to any of those resources.

## Existing production findings

The current production source is `Trendyzima/blogger-and-GitHub-` (the authoritative repository for `testagram.site` and `www.testagram.site`).

The current Worker already uses Google OIDC and keys the Testagram account by the stable Google `sub`. It stores a minimal local user row and an encrypted Google refresh token. Its current OAuth start flow requests `openid email profile https://www.googleapis.com/auth/blogger` together, which couples sign-in to Blogger authorization.

The current `POST /api/media/upload` route buffers a multipart request in the Worker, enforces a 25 MiB request ceiling and 15 MiB image / 25 MiB video limits, then attempts the Blogger draft multipart ingestion path. The current media schema constrains storage destinations to Blogger. This is not a scalable multi-provider upload architecture and does not establish a documented, generally supported public Blogger binary-video upload contract.

Merged PR #237 explicitly records that the real non-production Blogger image/video ingestion and delayed-durability probe was not run. Passing mocked tests is not live-provider proof.

## Automatic Blogger identity and blog provisioning

Blogger identity onboarding is part of Testagram registration, not a separate setup task. However, the official Blogger API v3 does **not** expose a Blogs insert/create method: its Blogs resource supports retrieval and lookup, while blog creation is not an API operation. Testagram must not fabricate a blog ID, assume a Google Account automatically has a blog, or claim that an API-created blog exists.

The registration/provisioning state machine is:

1. **Google identity verified:** create or resume the Testagram account using the stable OIDC `sub`. This step must not depend on a Blogger blog already existing.
2. **Discover existing Blogger resources:** after explicit Blogger authorization, call `GET /blogger/v3/users/self/blogs`. If one or more blogs are returned, persist only verified blog IDs and metadata in `connected_blogs`; select a default deterministically or let the member choose when multiple blogs exist.
3. **No blog found:** set a durable `blogger_setup_required` onboarding state. Keep the Testagram account and session valid. Show an in-product one-time setup screen that opens Google's Blogger creation flow in a new tab/window with a clear return-to-Testagram action. Do not block unrelated Testagram features.
4. **Resume and verify:** when the member returns, re-run the authenticated Blogger blog-list request. Persist the real ID only after Google returns it and a follow-up blog lookup confirms access. Mark onboarding complete only after that verification.
5. **Failure and recovery:** distinguish consent denied, API disabled, quota/network errors, account restriction and genuinely empty blog list. Provide retry/reconnect; never treat a transient API error as proof that no blog exists. Make the callback and provisioning idempotent so reloads do not create duplicate Testagram accounts or blog links.

The automatic part is detection, state management, linking, retry and completion. The one manual Google-hosted step is unavoidable for a user who has never created a Blogger blog, because the public Blogger API does not provide a create-blog endpoint. Testagram owns the UX and resumes automatically after that step; it must not ask users to find or paste a numeric Blogger ID.

Acceptance requirements:
- existing Blogger account: sign-up completes with verified existing blog ID linked automatically;
- Google account with no blog: account is created, setup-required state is shown, then real ID is discovered and linked after the Google-hosted creation step;
- multiple blogs: no silent reassignment; user selects the intended publishing destination;
- API errors or denied consent: no false “no blog” state and no fabricated ID;
- repeated callback/refresh: no duplicate user, profile, connection or blog;
- returning member: existing identity and connection are reused.

## Target user experience

1. Member chooses **Continue with Google**. Google authenticates the member; Testagram creates or resumes the app profile from the verified OIDC subject.
2. Member can use Testagram's social features without granting media scopes.
3. On first upload, Testagram explains which Google provider is needed and why. The member authorizes Drive for images and/or YouTube upload for videos using incremental OAuth consent. Blogger connection is separately optional for members who want Blogger publishing.
4. The composer selects multiple photos/videos, shows previews and upload progress, and does not require leaving Testagram or pasting URLs.
5. Testagram requests a provider upload session, then transfers bytes directly from the browser to Google using resumable/chunked uploads. The Worker does not buffer large media files.
6. Testagram confirms provider completion, reads provider metadata back, verifies ownership, MIME/size and readiness, and only then registers the asset metadata.
7. The post is published with provider-native media references. Video embeds use the provider's supported player. An upload is not marked complete merely because bytes left the browser.
8. Revoking a Google grant, deleting a provider file, a missing channel, quota exhaustion or provider processing failure is shown as an actionable per-asset state; it must never silently fall back to a shared platform account.

## Provider adapter contracts

Implement a provider-neutral interface with separate adapters. Do not bake Blogger assumptions into the generic media job schema.

- `createUploadSession(owner, fileMetadata, idempotencyKey)`
- `uploadInstructions(session)` — short-lived, scoped provider upload URL/instructions; never expose refresh tokens.
- `finalizeUpload(session)`
- `getAsset(owner, providerAssetId)`
- `verifyAsset(owner, asset)`
- `getPlaybackReference(asset)`
- `deleteAsset(owner, providerAssetId)` — only after explicit user action and ownership verification.

### Images: Google Drive candidate

Use the official Drive API resumable upload protocol with the member's OAuth grant. Store the Drive file ID and metadata, not bytes. Before enabling public posts, prove how a public viewer can retrieve the image reliably without requiring the uploader's browser session. Validate explicit public-read permission behavior, origin MIME/signature, file size, hotlink/embed behavior, quota/rate limits, and revocation/deletion behavior. Do not assume Drive's `webViewLink` or `thumbnailLink` is a stable direct image CDN URL. If public delivery is unreliable or violates provider terms, do not ship this adapter; select a provider with a supported public delivery contract rather than copying files into Testagram storage.

### Videos: YouTube candidate

Use the official YouTube Data API `videos.insert` resumable upload protocol under the member's own Google authorization and channel. Use the least required YouTube upload scope, and request it incrementally. Require channel eligibility and explicit privacy choice. Track provider processing state and only mark playable after the API reports processing complete and a playback probe confirms the supported embed/player reference. Respect YouTube API quota, upload policies, privacy settings and channel restrictions. A YouTube video is not a Blogger-hosted binary; the post renderer must support a first-class YouTube embed.

### Blogger

Keep Blogger as a per-user publishing destination for drafts/posts and Blogger-native content. Do not treat Blogger API v3 post insertion or a generated client's generic upload parameters as proof of a supported direct video-binary upload endpoint. Keep any Blogger-native editor upload workflow clearly identified as a distinct, user-mediated fallback until a dedicated live provider test proves an automated path.

## OAuth and account security

- Separate Google OIDC login from optional Drive, YouTube and Blogger authorization. Do not force Blogger consent merely to sign in.
- Use Authorization Code + PKCE, state/nonce validation, exact redirect URI allowlists, issuer/audience/expiry/signature validation and verified-email checks.
- Use incremental scopes and explain provider permissions before redirecting. Request only the scope required for the selected media type.
- Encrypt refresh tokens at rest; isolate grants by user and provider/scope. Never put access/refresh tokens in the browser's persistent storage, URLs, logs, D1 media rows or public HTML.
- Bind every upload session, provider asset and post attachment to the authenticated Testagram user and the exact Google subject/provider account that authorized it.
- Handle unlink/revoke safely: stop new uploads, mark dependent assets unavailable where appropriate, and never reassign ownership.
- Keep the stable Google `sub` as external identity key; keep a separate opaque Testagram user ID for app relationships. Do not use email as the account primary key. Account linking requires reauthentication and explicit conflict resolution.

## Metadata model

Replace the Blogger-only destination constraint through an additive migration, not a destructive rewrite. The model should record:

- `provider`: `google_drive`, `youtube`, or `blogger`
- `provider_account_id` (opaque, scoped to the member)
- `provider_asset_id`
- `provider_resource_url` / safe playback reference
- `media_kind`, verified MIME, byte size, checksum where available
- `owner_user_id`, Google subject reference, destination/account reference
- `upload_state`, `processing_state`, `verification_state`
- `idempotency_key`, request fingerprint, retry/reconciliation timestamps
- creation, last verification, revocation and deletion timestamps

Never persist binary contents, resumable upload session URLs, bearer tokens, or signed upload instructions in public metadata. Session URLs are secrets and must be encrypted or held ephemerally with strict expiry.

## Upload state machine

`selected → authorized → session_created → transferring → provider_received → processing → provider_verified → playable → attached → published`

Terminal/recoverable states include `needs_authorization`, `quota_exceeded`, `provider_rejected`, `processing_failed`, `verification_failed`, `cancelled`, `revoked` and `unknown_reconciling`.

The UI may say “Uploaded” only after provider confirmation. It may say “Ready to publish” only after verification and playback readiness. Unknown outcomes must reconcile against the same provider asset/session and idempotency key; never create duplicate assets blindly.

## Scalability and resilience

- Browser-to-provider resumable transfer; Worker handles authorization, session creation, completion callbacks/status polling and metadata only.
- Chunk sizes and concurrency adapt to device memory, network quality and provider limits. Support pause/resume, retry with backoff, cancellation and upload recovery after tab reload.
- Bound per-user concurrency and rate limits; use durable job/outbox processing for provider processing checks and reconciliation.
- Use D1 indexes for ownership and lookup, not binary payloads. Cache only public metadata and safe public feed data. Do not cache private provider responses or signed session URLs.
- Keep provider quotas, Google API quota units, daily upload caps, file size limits and channel/account eligibility visible to the user.
- Instrument each stage with correlation IDs and provider error codes while redacting all credentials and upload session URLs.

## Migration plan and release gates

1. **Inventory and preserve:** snapshot current media tables/jobs and existing Blogger assets. No media or user rows are deleted or silently reassigned.
2. **Decouple auth:** make OIDC login independent of Blogger scope; preserve current Google subjects, sessions and encrypted Blogger grants. Add explicit provider-connection records.
3. **Provider-neutral schema:** additive migration; retain Blogger rows and old endpoints during a compatibility window.
4. **Implement YouTube video adapter first:** resumable browser-to-YouTube transfer, per-user channel selection, processing polling, verified embed and feed rendering. Test against dedicated non-production Google accounts/channels.
5. **Prove image delivery:** validate Drive public read and stable rendering on desktop/mobile and signed-out viewers before enabling Drive images. If it fails, evaluate another Google-owned supported image destination.
6. **Composer UX:** one picker, multi-select, resumable progress, background/reload recovery, explicit privacy, clear failure/retry, and no provider dashboard handoff for normal uploads.
7. **Blogger publishing integration:** publish post HTML and safe provider embeds to the user's connected Blogger blog; keep provider binaries in the member's Google storage.
8. **Canary and rollout:** opt-in internal accounts first; monitor provider success, playback, retries, quota and deletion; migrate cohorts gradually with rollback. Preserve all existing Blogger assets and their playback path.
9. **Retire legacy path only after evidence:** disable the 25 MiB Worker-buffered upload only after new provider adapters pass real provider tests and all existing media references remain readable.

### Mandatory live acceptance

For each provider, test with a real non-production Google account owned by the test operator:

- upload small and large files, including mobile network interruption and resume;
- provider-side file exists under the correct user's account;
- metadata readback and content signature/size match;
- processing completes and signed-out viewers can play/view public posts as intended;
- private/unlisted settings behave exactly as selected;
- retries do not duplicate assets;
- revoke authorization and delete source asset; Testagram reflects the loss safely;
- verify Blogger post, Testagram feed, profile, media library and direct post view;
- no media bytes appear in D1, R2, Worker logs or cache.

CI and mocked tests are necessary but do not replace these live-provider gates.

## Official provider references

- Google OpenID Connect: https://developers.google.com/identity/openid-connect/openid-connect
- Google OAuth 2.0: https://developers.google.com/identity/protocols/oauth2/
- Blogger API v3: https://developers.google.com/blogger/docs/3.0/using
- Blogger media help: https://support.google.com/blogger/answer/41641
- Google Drive API upload guide: https://developers.google.com/drive/api/guides/manage-uploads
- YouTube Data API video upload: https://developers.google.com/youtube/v3/docs/videos/insert
