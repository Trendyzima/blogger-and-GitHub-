# Canonical Testagram repository ownership

This is the owner-approved, exclusive repository allowlist for the Testagram engineering project. Repository selection must use exact GitHub owner/name matches, never approximate names, search-result suggestions, README mentions, dependency relationships, forks, archives or historical context.

## The only three authorized repositories

| Exact repository | Permanent tag | Authority | Must not be mistaken for |
|---|---|---|---|
| [Trendyzima/blogger-and-GitHub-](https://github.com/Trendyzima/blogger-and-GitHub-) | `TESTAGRAM-MAIN` | Sole production application/runtime authority: testagram.site and www.testagram.site, web frontend, Cloudflare Worker/D1, production domains and release workflows, member identity/session, canonical Testagram account and social records, publishing orchestration, media ownership, feeds/discovery, notifications, moderation and production federation integration. | A generic Blogger demo, a central Blogger publishing account, or an auxiliary client repository. |
| [Trendyzima/actions-rank](https://github.com/Trendyzima/actions-rank) | `TESTAGRAM-ACTIONS-RANK` | GitHub Actions-only cross-repository integration contract, immutable source pins, executable regression assertions and CI guard. It verifies real runtime behavior in Main and compatibility with Federation. | A production ranking engine/API, product runtime, CDN or deployment target, or authority for feature implementation. |
| [Trendyzima/federation](https://github.com/Trendyzima/federation) | `TESTAGRAM-FEDERATION` | Reusable ActivityPub protocol package: serialization, parsing, actor/activity builders, HTTP Signature/RFC 9421 and Ed25519 primitives, validation, interoperability fixtures and conformance tests. | A separately deployed API/Worker/VPS, member database, identity provider, inbox/outbox runtime or owner of production routes and delivery. |

## No-substitution rule

Whenever the project owner refers to “Testagram”, “the three repos”, “these repositories”, or asks to continue, audit, upgrade, merge or deploy this project, work only in the exact three repositories above. Confirm the exact owner/name before every repository operation.

Explicitly outside this project allowlist: `testagram-api`, `Testagram-backend-`, `Testagram-data-centre-`, `testagram-flutter-client-`, `cdn-`, `federated-content`, `the-algorithm`, and every other repository unless the owner explicitly amends this document. The Flutter repository is excluded from this engineering workstream; this exclusion does not authorize deleting that separate GitHub repository.

## Non-negotiable architecture and ownership

1. **Main owns product and production.** Runtime behavior, production domains, frontend, Worker/D1, deployment, authorization, member data, social features and operational workflows belong in `blogger-and-GitHub-`. Its `main` branch and actual deployment workflows are the source of truth.
2. **Actions Rank verifies; it does not implement runtime features.** Keep it limited to GitHub Actions, immutable source pins and executable cross-repository regression contracts. Assertions must inspect real runtime code and tests, not merely documentation tokens. Never duplicate product runtime or deploy a service from it.
3. **Federation supplies protocol primitives; Main owns integration and execution.** Main decides whether an object is eligible for federation and owns Testagram actor identity, consent, visibility, moderation, persistence, WebFinger/inbox/outbox routes, queues, retries and delivery. The package must not silently publish private content or create a second identity or data store.
4. **Blogger ownership is per member.** Every member publishes through their own authorized Blogger blog. Never use one shared Testagram Blogger account as the member publishing destination. Blogger identity/blog IDs do not define Testagram actor identity.
5. **No cross-repository ownership drift.** Actions Rank or Federation cannot override Main's runtime authorization, visibility or ownership rules. Main consumes a reviewed, pinned Federation package revision; Actions Rank validates the exact merged revisions.
6. **Production release is separate from CI.** Green tests do not prove a Worker release, D1 migration, DNS change, OAuth authorization or real-account upload. Worker release and D1 migrations must use Main's reviewed release workflows and be verified separately.
7. **Preserve production credentials.** Do not rotate, replace, print, expose or copy existing production secrets during routine repository reconciliation. Existing encryption roots and OAuth credentials remain intact unless the owner explicitly authorizes a controlled change.

## Required safe engineering sequence

1. Verify the exact repository owner/name against this allowlist, its default branch, permissions and current `main` SHA.
2. Inspect Main first to locate the actual runtime implementation and tests. Trace corresponding contracts in Actions Rank and protocol helpers in Federation only when relevant.
3. Make runtime changes in Main and protocol-only changes in Federation. Do not put a second implementation in Actions Rank.
4. Before merging any branch, compare it with current `main`, inspect the complete diff, confirm ownership boundaries, identify duplicate/superseded work and inspect relevant CI. Branch names alone do not establish legitimacy, freshness or readiness.
5. Reconcile conflicts by preserving compatible behavior from both sides; do not blindly choose ours/theirs or merge stale snapshots over current runtime.
6. Update Actions Rank's immutable pins only after the corresponding Main/Federation commits are merged and reviewed. Never pin an unmerged branch as accepted production state.
7. Run each repository's own CI plus cross-repository guards on the current base. Record any unavailable checks honestly.
8. Deploy only through Main's reviewed release workflow. Verify production behavior separately from source and CI checks.

## Branch and repository selection policy

- The only default production branch is `main` in each of these three repositories.
- Feature branches are proposals, not sources of truth. Branch names are not proof of legitimacy, freshness or readiness.
- “Merge all branches” means reconcile every relevant, non-duplicate branch's unique intended work into the correct owner repository; it does not mean merging obsolete, superseded, unrelated or empty branches blindly.
- Preserve useful commits and behavior. Where branches duplicate the same change, retain the best reviewed implementation and record redundant branches as superseded rather than creating duplicate runtime code.
- Ignore similarly named repositories unless the project owner explicitly changes this allowlist.
- If a future architecture change genuinely requires another repository, stop and obtain explicit owner approval, then update this file before making changes there.

## Current identity snapshot

Forensic identification snapshot from 2026-12-15; refresh at the start of each cross-repository operation. This is an identity aid, not a permanent pin or permission to deploy.

| Repository | Observed main commit |
|---|---|
| `Trendyzima/blogger-and-GitHub-` | `ea8cf83cd6cb818b527cc28eb06d6ca5d019cdfb` |
| `Trendyzima/actions-rank` | `6cd98da0d4036a0d789c5be9488ce1838ba06c63` |
| `Trendyzima/federation` | `a239e0b15413a558189a223107c2704d9945fa86` |

Use Actions Rank's machine-readable source pins for integration validation; this table is not a substitute for fetching current refs.

## Required pre-flight checklist

- [ ] Exact repository is one of the three allowlisted names.
- [ ] Current `main` and target branch SHAs have been fetched.
- [ ] Runtime/protocol/CI ownership is confirmed.
- [ ] Full diff and downstream consumers have been inspected.
- [ ] Duplicate, stale and superseded branch work has been identified.
- [ ] No secrets, DNS, production data or migrations are changed unintentionally.
- [ ] Tests validate behavior, not just file/token presence.
- [ ] Actions Rank pins only reviewed, merged immutable commits.
- [ ] Deployment and live acceptance are reported separately from CI.

**If the repository is not in this allowlist, do not modify it.**
