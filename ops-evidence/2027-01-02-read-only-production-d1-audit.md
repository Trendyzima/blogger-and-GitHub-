# Read-only production D1 audit request

Purpose: obtain fresh, independent production schema evidence for the live unified public-feed HTTP 500.

Required controls:
- Run the existing `.github/workflows/audit-production-d1.yml` workflow on this ops-only branch.
- Resolve the exact configured `blueski-core` D1 binding and owning account before any query.
- Run only the existing SELECT-only schema probes and migration-history metadata inspection.
- Report the exact missing/incompatible contracts and preserve the audit log.
- Do not apply migrations, write D1, deploy a Worker, or change DNS, credentials, member records, or Blogger ownership.

This commit exists solely to trigger the repository's existing read-only audit workflow. It is not a production change.
