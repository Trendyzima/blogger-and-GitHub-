# Testagram dynamic-page conversion

**Status:** implementation foundation / route audit  
**Production authority:** `Trendyzima/blogger-and-GitHub-`  
**Production domains:** `blueski.top`, `www.blueski.top`, `api.blueski.top`

## Objective

Convert genuinely static or placeholder product experiences into data-driven Testagram pages while preserving the existing React/Vite application, route model, authentication, Cloudflare Worker/D1 runtime, member-owned Blogger publishing and GitHub Pages delivery.

This is a page-by-page modernization. Do not replace the application wholesale or introduce a second frontend/runtime.

## Verified current frontend shape

- `index.html` contains the boot/loading shell and loads `/src/main.tsx`.
- `src/main.tsx` is the React application entry point.
- `src/app-navigation.ts` declares 28 application routes and the desktop/mobile navigation inventories.
- `src/deep-links.ts` and the hash router preserve route and object deep links.
- The production API base is explicitly pinned in `src/main.tsx` to `https://api.blueski.top`.
- Product pages are React components, with several substantial features lazy-loaded.
- GitHub Pages is the frontend delivery surface; it is not a content database or server-side application runtime.

## Page inventory and observed behavior

| Page / area | Existing implementation evidence | Conversion / acceptance focus |
|---|---|---|
| Home, Posts, Saved, Hashtags, Trending | Shared React feed and Blogger feed loaders; cursor-based loading and an intersection-observer sentinel | Verify every card is API/provider-backed, pagination deduplicates records, and empty/error states are truthful |
| Videos / Reels | Blogger video feed loader, video pagination and native browser playback/player resolution | Verify member-owned Blogger videos are discovered, authorized, playable and paginated |
| Explore / Search | Explore Studio, discovery data, search API requests and federated discovery | Remove any sample-only result path; preserve safe remote URL handling and account-aware filters |
| People / Profiles | Member Directory and Member Profile components; member and follow API calls | Verify real profile data, follow state, profile posts, refresh and deep links |
| Pages | Page Experience component receives selected page, page posts, follow state and publishing callbacks | Verify page discovery, detail, sections, follow and member-authorized publishing all use Main APIs |
| Communities / Questions | Main loads discovery, community membership/posts/questions, moderation and analytics data | Verify authorization boundaries, pagination, owner/moderator controls and empty/error states |
| Marketplace / Creator Studio | Dedicated Marketplace and Monetization components | Verify products, orders, creator records and actions come from Main APIs; no fixture data in production |
| Notifications | Notification Center receives app-owned notification state and mark-read callbacks | Verify account isolation, unread counts, refresh and mark-read persistence |
| Messages | Inbox and thread state are loaded from Main; inbox refresh is periodic | **Known incomplete behavior:** current thread composer is disabled and labels history as legacy. Do not present secure message sending as complete |
| Settings / Media | Main-owned settings, profile preferences and Blogger media library integrations | Verify settings are account-scoped and Blogger media references remain owner-verified |
| About | Static descriptive copy inside the React route | Convert to a versioned product-content module only if it needs dynamic sections; do not invent an API endpoint |
| Privacy / Terms / Blogger media policy | Standalone HTML documents under `public/` | Keep these independently addressable, crawlable static legal/policy documents unless a reviewed content-management requirement says otherwise |

## Dynamic page contract

Every data-driven page must:

1. Read canonical data from Main APIs or an explicitly approved provider adapter.
2. Keep authorization and ownership decisions in Main Worker/D1; frontend state is never authorization.
3. Render explicit loading, empty, error and retry states.
4. Abort or ignore stale requests after route/account changes.
5. Keep pagination cursor-based where the API supports it and deduplicate by stable record ID.
6. Refresh on relevant route entry, account change and visibility/focus transitions where appropriate; avoid unbounded polling.
7. Preserve accessible labels, keyboard navigation, reduced-motion preferences and responsive layouts.
8. Never ship API credentials, provider tokens, service bearers or Google AI keys to the browser.
9. Never substitute a central Blogger account: each member's own connected blog remains their publishing destination.
10. Keep private, followers-only and encrypted content out of public Blogger media URLs and public feeds.

## Implementation sequence

### Phase 1 — Route and data audit
- Trace every route from `APP_ROUTES` to its render branch in `src/main.tsx`.
- Record the exact Main API endpoint, owner/auth requirement, response shape, pagination model and UI component for each page.
- Classify each route as data-driven, static editorial, policy/legal, incomplete, or placeholder.
- Identify duplicate fetches and route state that can show stale data after account switching.

### Phase 2 — Dynamic page foundation
- Extract shared typed API response models only where the existing contract supports them.
- Standardize page-level loading, empty, error and retry components without changing route semantics.
- Add request cancellation/stale-response protection to page modules that lack it.
- Add stable pagination and deduplication tests to feeds and directories.
- Keep page data fetching in Main-backed API adapters; do not let components invent new endpoint contracts.

### Phase 3 — Page-by-page completion
- Complete Pages and Profiles using existing Main endpoints.
- Complete Explore, Search, Communities and Questions using their existing contracts.
- Verify Marketplace and Creator Studio against real Main-owned records and authorization.
- Complete Notifications refresh and account isolation.
- Treat Messages as incomplete until a reviewed secure-send contract and end-to-end acceptance test exist.
- Verify Blogger Reels against real member-owned public Blogger video posts and actual playback.

### Phase 4 — Verification and release
Run the relevant checks in the Main repository, including:
- `npm run typecheck`
- `npm run build`
- `npm run test:pages-ui`
- `npm run test:page-studio`
- `npm run test:profile-discovery`
- `npm run test:marketplace-discovery`
- `npm run test:notification-center-discovery`
- `npm run test:direct-message-center`
- `npm run test:video-creator-experience`
- `npm run test:video-discovery`

A passing local build is not production acceptance. Verify the deployed GitHub Pages frontend and the live Main Worker endpoints separately.

## Repository and infrastructure boundaries

See [Transitional Instabox Capacity and Migration Policy](TRANSITIONAL_INSTABOX_CAPACITY_AND_MIGRATION.md) for the free-tier resource guardrails, read-only host assessment, workload inventory and data-preserving cutover sequence.

- Main remains the only production web application, API/runtime, identity authority, authorization authority and D1 owner.
- GitHub Pages remains the frontend domain delivery surface.
- Cloudflare Workers/Pages/D1 remain the approved application infrastructure.
- GitHub Actions uses ephemeral GitHub-hosted runners for automation; no VPS, InstaBox machine, persistent self-hosted runner, Docker production stack or second backend is introduced.
- Google AI, when approved for a user-facing feature, is accessed only through a secured server-side Main adapter.
- The nine-repository integration set is: Main (`blogger-and-GitHub-`), Flutter (`testagram-flutter-client-`), API contracts (`testagram-api`), Actions Rank (`actions-rank`), Federation (`federation`), CDN compatibility (`cdn-`), ranking research (`the-algorithm`), Community Notes (`communitynotes`), and the existing backend source (`Testagram-backend-`). The backend is repository nine; `federated-content` is not a substitute and must not be promoted as another runtime.
- `Trendyzima/Testagram-backend-` is reported by the project owner as the repository whose backend is currently running on the Instabox VPS. Its current README instead labels it inactive/legacy. This documentation conflict must be reconciled against live deployment evidence (running processes, service definitions, deployed commit, DNS/routes, database and job connections) before any shutdown or migration. Treat it as a temporary existing runtime/source for migration planning—not an approved target production dependency.
- `Trendyzima/Testagram-data-centre-` remains supporting/legacy until its data and responsibilities are inventoried; do not delete it or create a competing production system.
- Before removing the VPS, inventory every live API, scheduled job, worker process, database, volume, upload path, queue, webhook, secret reference and external integration. Map each responsibility to the authoritative Main Cloudflare Worker/Pages/D1 architecture or GitHub Actions/another explicitly approved managed service. Migrate data with checksums and ownership reconciliation, validate dual-read or shadow behavior where safe, cut traffic over with rollback, and only decommission after production acceptance and a verified recovery point.
- A free-tier VPS is a constrained transitional host, not a capacity guarantee. No capacity claim is valid until provider quota, vCPU/RAM/disk/inodes/bandwidth, swap, process count, CPU throttling, disk I/O, database size, traffic peaks and memory/disk trends are measured on the actual instance. Keep it within conservative headroom, cap concurrency and queues, apply retention/log rotation, avoid video-byte proxying/transcoding, and shed non-critical work before resource exhaustion. Do not run CI builds, ranking containers, media processing or duplicate services there.
- Do not silently promote `federated-content` into a production runtime: its older backend/data-centre architecture overlaps the newer `federation` protocol package.

## Definition of done

A page is dynamic only when its visible production content is sourced from the correct live API/provider, respects the viewer's permissions, updates on relevant changes, handles loading/empty/error states, supports stable deep links and pagination where applicable, and passes both automated tests and production verification. A React component or a green build alone does not establish completion.
