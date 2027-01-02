# Production public-feed schema audit

This branch intentionally triggers the existing read-only production D1 schema audit workflow. The workflow verifies the configured `blueski-core` database and runs SELECT-only schema-contract probes. It does not apply migrations, read member records, modify Blogger ownership, or deploy Worker code.

Scope: diagnose the live `/api/public/posts` HTTP 503 after the production Worker source fingerprint was verified against Main. Inspect the public-feed generation singleton, all 20 invalidation triggers, and every table/view/column used by the unified Blogger/native/YouTube feed query.
