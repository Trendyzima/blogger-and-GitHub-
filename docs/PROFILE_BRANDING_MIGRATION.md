# Testagram member profile branding migration

This change introduces a Testagram-owned avatar override while preserving the Google avatar as the account identity fallback.

## Apply before deploying the Worker

From the authoritative `blogger-and-GitHub-` repository, after confirming the configured D1 binding points to the production `flixnet-social` database:

```sh
npx wrangler d1 execute flixnet-social --remote --file=worker/migrations/20261208_member_profile_branding.sql
```

Do not run this against an unverified database or change the production database binding as part of this migration.

## Verify

```sql
SELECT name FROM sqlite_master
WHERE type = 'table' AND name = 'member_profile_branding';

PRAGMA table_info(member_profile_branding);
```

Expected columns: `user_id`, `avatar_url`, `updated_at`.

The migration is idempotent. It creates a separate profile-branding table; it does not alter or replace Google identity data. The Worker accepts a custom avatar only when its URL matches an image asset owned by the authenticated member in `media_assets`. An empty avatar selection removes the override and restores the connected Google photo.
