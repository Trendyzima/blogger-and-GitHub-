# Canonical Testagram repository ownership

This is the owner-approved, exclusive repository allowlist for the Testagram engineering project. Repository selection must use exact GitHub owner/name matches, never approximate names or search-result suggestions.

## The only three authorized repositories

| Exact repository | Tag | Ownership |
|---|---|---|
| [Trendyzima/blogger-and-GitHub-](https://github.com/Trendyzima/blogger-and-GitHub-) | `TESTAGRAM-MAIN` | Sole production application/runtime authority: frontend, testagram.site and www.testagram.site, Cloudflare Worker/D1, production release workflows, member identity, publishing orchestration, media ownership, feeds, social features, notifications, moderation and production federation integration. |
| [Trendyzima/actions-rank](https://github.com/Trendyzima/actions-rank) | `TESTAGRAM-ACTIONS-RANK` | GitHub Actions-only cross-repository contract and CI guard. It pins immutable revisions and verifies real runtime behavior. It is not a ranking API, product runtime, CDN or deployment target. |
| [Trendyzima/federation](https://github.com/Trendyzima/federation) | `TESTAGRAM-FEDERATION` | Reusable ActivityPub protocol package: serialization, parsing, signature primitives, validation, fixtures and conformance tests. It is not a separately deployed API, identity provider, database, inbox/outbox runtime or delivery service. |

## No-substitution rule

Whenever the project owner refers to “Testagram”, “the three repos”, “these repositories”, or asks to continue, audit, upgrade, merge or deploy this project, work only in the exact three repositories above. Do not select any other repository based on similar names, README mentions, dependencies, forks, archives, historical context or search ranking.

Explicitly outside this project allowlist: `testagram-api`, `Testagram-backend-`, `Testagram-data-centre-`, `testagram-flutter-client-`, `cdn-`, `federated-content`, `the-algorithm`, and all other repositories unless the owner explicitly amends this document.

## Non-overlapping ownership

1. **Main owns product and production.** Runtime behavior, production domains, Worker/D1, deployment, authorization, member data and operational workflows belong here.
2. **Actions Rank verifies; it does not implement.** Keep it limited to GitHub Actions, immutable source pins and executable cross-repository regression contracts. Never duplicate product runtime or deploy a service from it.
3. **Federation supplies protocol primitives.** Main owns Testagram actor identity, user consent, visibility, moderation, persistence, WebFinger/inbox/outbox routes, queues, retries and delivery. The package must not create a second identity or data store.
4. **Blogger ownership is per member.** Every member publishes through their own authorized Blogger blog. Never use a central Testagram Blogger account as the member publishing destination.
5. **Production release is separate from CI.** Green tests do not prove a Worker release, D1 migration, DNS change or real-account upload. Deploy only through Main's reviewed release workflows and verify live behavior separately.
6. **Preserve credentials.** Do not rotate, replace, expose or copy existing production secrets during routine repository work.

## Required procedure before any repository operation

- Verify exact repository owner/name against this allowlist.
- Confirm default branch and fetch its current commit SHA.
- Inspect the complete branch/PR diff against the current base.
- Confirm the change belongs to that repository's ownership boundary.
- Run relevant repository CI and cross-repository guards.
- Update Actions Rank pins only to reviewed, merged immutable commits.
- Do not deploy or modify production secrets, DNS, or data unless the change is explicitly authorized and its release workflow is understood.

The project's canonical repository map is also repeated in each of the three repository READMEs. If a stale branch or unrelated repository conflicts with this allowlist, this owner-approved document and the owner's explicit instructions take precedence.
