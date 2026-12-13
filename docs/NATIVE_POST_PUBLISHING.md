# Native Testagram post publishing

Testagram now has a provider-independent publishing path for public text posts.

## Contract

- A signed-in Testagram member can publish a text post without connecting Blogger.
- Native posts are stored in `testagram_native_posts` with a stable Testagram deep-link key, owner, normalized labels, publication timestamp, payload hash and owner-scoped idempotency key.
- The public `/api/public/posts` feed merges native posts with the existing Blogger public-post index. Existing Blogger canonical URLs and ingestion remain unchanged.
- Private member profiles are excluded from the public feed using the existing `member_profile_controls` boundary.
- Native posts can be submitted to the existing ActivityPub publish endpoint. The federation worker uses the native D1 record as the canonical source and does not request a Blogger OAuth token.
- Repeated requests with the same owner-scoped idempotency key and payload return the original post. Reusing a key for different content is rejected.

## Current scope and explicit limits

The first native path is text-only. Native post validation rejects image, video and iframe attachments until a provider-independent media-storage adapter is implemented and verified. This avoids exposing local object URLs, accepting arbitrary external media URLs, or bypassing media ownership checks.

The existing Blogger publishing and media path remains available for members who connect Blogger. Local photo files selected in the Blogger-backed composer now pass through the shared Mail2Blogger orchestration and provider verification before being attached. Local video bytes still require the documented Blogger editor workflow; a prepared editor draft is not treated as an uploaded video.

Native drafts, native post editing/deletion, native polls/quotes, and automatic federation-on-publish are separate follow-up capabilities. The ActivityPub publish endpoint can federate a published native post when the member explicitly requests it and has enabled public federation.

## Deployment

The native post table and indexes are part of the idempotent `worker/schema.sql` schema. The Worker deployment workflow applies that schema before deploying the Worker. CI validates the schema and native publishing contract.
