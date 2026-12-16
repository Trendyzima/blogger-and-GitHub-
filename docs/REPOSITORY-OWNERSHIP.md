# Canonical Testagram six-repository ownership

This is the owner-directed six-repository integration scope. Verify exact GitHub owner/name, default branch and current commit before every repository operation. The six repositories form one product through versioned contracts; they are not six competing production runtimes.

## The six authorized repositories

| Exact repository | Role | Authority and boundary |
|---|---|---|
| [Trendyzima/blogger-and-GitHub-](https://github.com/Trendyzima/blogger-and-GitHub-) | `TESTAGRAM-MAIN` | Sole product/runtime authority: testagram.site and www.testagram.site, frontend, Cloudflare Worker/D1, member identity, social records, Blogger publishing orchestration, media ownership, feeds, moderation and production release. |
| [Trendyzima/testagram-flutter-client-](https://github.com/Trendyzima/testagram-flutter-client-) | `TESTAGRAM-FLUTTER` | Native mobile UI, navigation, device permissions, local media selection and playback. All product data and media lifecycle operations use Main's public API. No direct D1, Blogger credentials, CDN private origin or separate video backend. |
| [Trendyzima/testagram-api](https://github.com/Trendyzima/testagram-api) | `TESTAGRAM-API-CONTRACTS` | OpenAPI, versioned schemas, Dart/TypeScript SDKs, compatibility rules, immutable source pins and cross-repository CI. Build-time control plane only; not a runtime gateway. |
| [Trendyzima/actions-rank](https://github.com/Trendyzima/actions-rank) | `TESTAGRAM-ACTIONS-RANK` | GitHub Actions orchestration, immutable source pins and executable cross-repository regression assertions. Not a product runtime or ranking service. |
| [Trendyzima/federation](https://github.com/Trendyzima/federation) | `TESTAGRAM-FEDERATION` | Reusable ActivityPub protocol primitives, serialization, signatures, validation and conformance tests. Main owns actor identity, routes, consent, persistence, visibility and delivery execution. |
| [Trendyzima/cdn-](https://github.com/Trendyzima/cdn-) | `TESTAGRAM-CDN-COMPAT` | Compatibility specifications, delivery fixtures and authorization/range/cache-isolation validation for Blogger-origin media. It must not introduce a competing permanent media store or mandatory byte-proxy runtime. |

## Canonical ownership and media rules

1. Main is the only public product API runtime and production authority. Its reviewed source and release workflows govern all product behavior.
2. Blogger is the canonical binary host for supported public member images and videos. Every member uses their own connected, authorized Blogger blog; never publish member media into a shared Testagram Blogger account.
3. Main owns upload preparation, provider-specific ingestion, owner/blog checks, idempotency, Blogger draft reconciliation, verification, attachment, synchronization, deletion and visibility policy. D1 stores lifecycle and verified-reference metadata only, never media bytes.
4. Images use the documented member-authorized Mail2Blogger flow. Gmail acceptance is not upload success; the exact draft and Blogger-hosted image must be reconciled and verified.
5. Videos use Blogger's native editor handoff. Main prepares a metadata-only draft; the member completes the binary upload in Blogger; Main synchronizes and verifies the exact post and player/media reference. Do not claim a direct upload or success before provider verification.
6. Web uses HTML5 video for verified direct Blogger CDN video URLs and Blogger's native player for validated `video.g` embeds. Flutter uses its native platform player for direct Blogger CDN URLs and a constrained provider-native web view only when Blogger exposes only its tokenized native player. YouTube is not a required upload, storage, playback or fallback dependency.
7. Blogger-hosted media is public-origin media. Do not attach it to private messages, encrypted conversations, private communities or followers-only content. Such requests fail closed unless a separate private-media architecture is explicitly implemented.
8. CDN compatibility code may validate range, cache and delivery semantics, but Blogger remains canonical. CDN caches are disposable and never count as durable media storage.
9. Federation exports only verified public references and attribution. It never copies, transforms or re-hosts Blogger bytes.
10. Flutter calls Main only. API contracts describe actual Main routes; Actions Rank tests actual producer/consumer behavior; neither creates a second runtime.

## Safe integration sequence

1. Refresh exact repository identities, default branches and main SHAs.
2. Inspect Main's implementation and tests before changing a producer/consumer.
3. Update the shared API schema and compatibility fixtures with the producer and consumers.
4. Integrate Flutter against the released Main contract; remove/retire incompatible parallel video/media routes only after migration tests.
5. Keep Federation metadata-only and CDN compatibility-only.
6. Update Actions Rank immutable pins only after reviewed changes are merged.
7. Run each repository's CI and cross-repository tests against the same immutable revisions.
8. Verify real member-owned Blogger image/video uploads, web playback, Android playback, privacy denials, synchronization and recovery separately from CI.
9. Deploy only through Main's reviewed release workflow. Never infer production deployment from a green test.

## Production safety

- Do not print, rotate, replace or copy production secrets during routine integration.
- Do not change DNS, OAuth scopes, D1 production data or deployment bindings without a separately reviewed operational plan.
- Never merge stale or duplicate branches blindly. Inspect complete diffs and current-base CI.
- Record missing real-provider/device evidence honestly. Documentation, schema validation and CI are not live acceptance.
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
