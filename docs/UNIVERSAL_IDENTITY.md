# Testagram Universal Identity Contract

## Product invariant

One user = one permanent Testagram identity = one verified email identity = one independently managed media identity.

Testagram owns the canonical identity. Google sign-in verifies the member and their email; Blogger is a storage provider, not the user's primary account system.

## Identity records

- `users.id` is the permanent Testagram principal and remains stable when a member changes their email address or display name.
- `testagram_email_identities` records verified email ownership, primary-email status, verification time and the verification source. Email addresses are private account attributes, not public usernames or federation identifiers.
- `testagram_media_identities` provisions exactly one active internal media identity per Testagram user. Its identity key is derived from the permanent Testagram user ID.
- `testagram_media_storage_destinations` maps that media identity to the Blogger blog destinations authorized by the user. Destination writes are idempotent.
- `media_assets.owner_id` remains the authorization boundary for media ownership. Blogger stores the binary; D1 stores ownership, metadata and verified references.

## Registration and reconciliation

1. Google OAuth verifies the ID token issuer, audience, expiry, subject and verified email.
2. Testagram rejects a verified email already bound to a different Testagram principal instead of silently merging accounts.
3. The stable user record is upserted. The verified email identity and media identity are provisioned idempotently.
4. Existing accounts are backfilled by the D1 migration and lazily reconciled by the authenticated `/api/me` endpoint.
5. On upload, Testagram verifies the selected Blogger blog belongs to the signed-in user, ensures the media identity exists, and records the Blogger destination mapping.
6. The Worker transfers the binary to Blogger, reads the draft back, verifies the returned media origin and registers only verified media.

## Privacy and security

- Email addresses must never appear in ActivityPub actor IDs, public profile URLs, media URLs, or storage object names.
- A media identity is not a Google account, Gmail mailbox, or Blogger login.
- No shared Google credentials are exposed to users or browsers.
- A user's media identity cannot authorize access to another user's assets; every media read and write remains scoped to the authenticated Testagram owner.
- Blogger destination IDs are not authorization evidence by themselves. The Worker verifies the destination against the authenticated user's connected-blog records.
- Failed, timed-out or unverified uploads are not marked successful. Uncertain Blogger drafts are retained for reconciliation rather than blindly replayed.

## Current Blogger provisioning boundary

The current Blogger API upload path requires a target Blogger blog. Testagram provisions the internal media identity automatically, but it does not create a new Google account, Gmail mailbox, or Blogger blog for every Testagram user. The current flow uses a Blogger destination the member has authorized through Testagram's in-app Google OAuth connection. A future centrally managed Blogger storage pool requires a separately authorized Testagram-owned Blogger account and a validated ownership/tenant-isolation design; it must not be simulated by sharing a member's OAuth token.

## Deployment

Apply `worker/migrations/20261209_testagram_universal_identity.sql` after the base D1 schema and before deploying the Worker revision that reads these tables. The deployment workflow verifies all three identity tables.
