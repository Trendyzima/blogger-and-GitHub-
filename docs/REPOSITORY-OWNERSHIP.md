# Canonical Testagram repository ownership

> **Repository selection rule:** The only repositories authorized as the three-repository Testagram engineering project are the exact repositories listed below. Do not substitute similarly named repositories, historical repositories, experiments, forks, generated contract repositories, or runtime-adjacent projects.

## Canonical repository allowlist

| Exact repository | Permanent tag | Authority | Must not be mistaken for |
|---|---|---|---|
| [Trendyzima/blogger-and-GitHub-](https://github.com/Trendyzima/blogger-and-GitHub-) | `TESTAGRAM-MAIN` | Sole production application/runtime authority: web frontend, Cloudflare Worker and D1, production domains and release workflows, member identity/session, canonical Testagram account and social records, publishing orchestration, media ownership, feed/discovery, notifications, moderation and production federation routes. | A generic Blogger demo, a central Blogger publishing account, or an auxiliary client repo. |
| [Trendyzima/actions-rank](https://github.com/Trendyzima/actions-rank) | `TESTAGRAM-ACTIONS-RANK` | GitHub Actions-only cross-repository integration contract, immutable source pins, regression assertions and CI guard. It validates that promised capabilities exist in the authoritative main repo and that the Federation package contract is compatible. | A production ranking engine, product runtime, deployment target, or authority for feature implementation. |
| [Trendyzima/federation](https://github.com/Trendyzima/federation) | `TESTAGRAM-FEDERATION` | Reusable ActivityPub protocol package: serialization/parsing, actor and activity builders, HTTP Signature/RFC 9421 and Ed25519 primitives, validation, interoperability fixtures and conformance tests. | A separately deployed API/Worker/VPS, member database, identity provider, inbox/outbox runtime, or owner of production federation routes and delivery. |

## Non-negotiable architecture

1. **Main owns production.** Implement product features and production behavior in `blogger-and-GitHub-`. Its `main` branch and actual deployment workflows are the source of truth for production code, domains, Worker/D1 and release decisions.
2. **Actions Rank verifies; it does not implement runtime features.** Its source pins must reference exact immutable commits. It must never make a feature appear implemented merely because a contract assertion or documentation token exists. Assertions must inspect real runtime code and tests.
3. **Federation supplies protocol primitives; Main owns integration and execution.** Main decides whether a local object is eligible for federation, owns Testagram actor identity, consent, visibility, moderation, persistence, WebFinger/inbox/outbox routes, queueing, retries and delivery. The package must not silently publish private content or create a second identity/store.
4. **Blogger is a member-owned publishing destination.** Each member publishes through their own authorized Blogger blog. Never replace this with one shared Testagram Blogger account. Blogger identity/blog IDs do not define Testagram actor identity.
5. **No cross-repository ownership drift.** A change in Actions Rank or Federation cannot override Main's runtime authorization, visibility or ownership rules. Main must consume a reviewed, pinned Federation package revision; Actions Rank must then validate the exact merged revisions.
6. **Production operations are explicit.** Never infer deployment from a green package/contract CI run. Worker release, D1 migrations, DNS, OAuth and real-account acceptance require their own workflow and live evidence.
7. **Preserve production credentials.** Do not rotate, replace, print, or copy secrets as part of routine repository reconciliation. Existing encryption roots and OAuth credentials remain intact unless the owner explicitly authorizes a controlled change.

## Safe engineering sequence

1. Start with the exact three repository names in this document. Confirm repository identity, default branch, permissions and current main commit before every task.
2. Inspect Main first to locate the real runtime implementation and its tests. Trace the corresponding contract in Actions Rank and protocol helper in Federation only when relevant.
3. Make the runtime change in Main, or a protocol-only change in Federation where justified. Do not create a second implementation in Actions Rank.
4. Update Actions Rank's immutable pin and executable regression contract after the relevant Main/Federation changes are merged. Never pin an unmerged branch as accepted production state.
5. Run each repository's own CI plus cross-repository guard. Reconcile branch conflicts against current `main`; do not bulk-merge stale branches based on their names.
6. Deploy only through Main's reviewed release workflow. Verify production behavior separately from source/CI checks.

## Branch and repository selection policy

- The only default production branch is `main` in each of these three repositories.
- Feature branches are proposals, not sources of truth. Branch names are not proof of legitimacy, freshness or readiness.
- Before merging, compare the PR head with the current base, inspect the complete diff, verify ownership boundaries and require relevant CI on the current base.
- Ignore similarly named repositories unless the project owner explicitly changes this allowlist in this document.
- Do not treat `testagram-api`, `Testagram-backend-`, `Testagram-data-centre-`, `testagram-flutter-client-`, `cdn-`, `federated-content`, `the-algorithm`, or other repositories as part of this three-repository workstream. The only Federation repository in this allowlist is exactly `Trendyzima/federation`.
- If a future architecture change genuinely requires another repository, stop and obtain explicit owner approval, then update this file before making changes there.

## Current identity snapshot

Forensic identification snapshot from 2026-12-15; not a permanent pin and not permission to deploy:

| Repository | Observed main commit |
|---|---|
| `Trendyzima/blogger-and-GitHub-` | `ea8cf83cd6cb818b527cc28eb06d6ca5d019cdfb` |
| `Trendyzima/actions-rank` | `6cd98da0d4036a0d789c5be9488ce1838ba06c63` |
| `Trendyzima/federation` | `a239e0b15413a558189a223107c2704d9945fa86` |

Refresh this snapshot whenever repository selection or a cross-repository change begins. Use Actions Rank's machine-readable source pins for integration validation; this table is an identity aid only.

## Required pre-flight checklist

- [ ] Exact repository is one of the three allowlisted names.
- [ ] Current `main` and target branch SHAs have been fetched.
- [ ] Runtime ownership is confirmed in this document.
- [ ] Full diff and downstream consumers have been inspected.
- [ ] No secrets, DNS, production data or migrations are being changed unintentionally.
- [ ] Tests validate behavior, not just file/token presence.
- [ ] Actions Rank pins only merged immutable commits.
- [ ] Deployment and live acceptance are reported separately from CI.

**If the repository is not in the allowlist, do not modify it.**
