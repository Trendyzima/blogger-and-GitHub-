# Read-only production D1 audit trigger

This temporary branch exists only to invoke the repository's existing
read-only production D1 audit workflow. The workflow verifies the configured
production database identity, lists remote migration history, and executes
SELECT-only schema probes. It must not apply migrations, alter production
data, or deploy the Worker.

Remove this branch after recording the audit result.
