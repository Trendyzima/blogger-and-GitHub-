# Main Worker GET/HEAD cache-policy inventory

Status: source-derived inventory for consolidated Main PR #1003; conservative classification, not a claim of 100% verified runtime coverage.

Source: `worker/index.ts` at the branch revision inspected for this inventory. Literal GET guards below were extracted from the Worker router. Dynamic path handlers and the global media HEAD handlers are listed separately. Re-run the inventory test/generator whenever route guards change; a new route must be classified before merge.

## Classification rules

- **Shared-cacheable**: response is public, representation is identity-independent, bounded, and safe to reuse at a shared CDN edge. No current route is promoted to this class solely by this inventory.
- **Conditionally cacheable**: may become shared-cacheable only after response-level proof of no viewer-specific fields, explicit CDN cache directives, normalized keys, validators, and mutation/privacy/moderation invalidation coverage. This is not permission to cache it now.
- **Private / no-store**: authenticated, identity-dependent, relationship-sensitive, security-sensitive, operational, signed/token-bearing, or not yet proven safe. Keep shared caching disabled.
- Error and authorization responses must never inherit a public cache policy.

## Explicit GET route guards

| Route | Method | Policy class | Source line (approx.) |
|---|---|---|---:|
| `/api/public/blogger-feed-revision` | GET | Conditionally cacheable | 1218 |
| `/api/legal-documents/privacy` | GET | Conditionally cacheable | 1292 |
| `/api/legal-documents/terms` | GET | Conditionally cacheable | 1292 |
| `/api/legal-documents/blogger-media-policy` | GET | Conditionally cacheable | 1292 |
| `/api/capabilities` | GET | Conditionally cacheable | 1304 |
| `/__testagram/version` | GET | Conditionally cacheable | 1331 |
| `/auth/google/mobile/start` | GET | Private / no-store | 1334 |
| `/auth/youtube/start` | GET | Private / no-store | 1608 |
| `/auth/youtube/callback` | GET | Private / no-store | 1616 |
| `/api/youtube/status` | GET | Private / no-store | 1647 |
| `/api/mobile/auth/session` | GET | Private / no-store | 1803 |
| `/api/public/videos` | GET | Conditionally cacheable | 1860 |
| `/api/public/topics` | GET | Conditionally cacheable | 1872 |
| `/api/public/blogger-video` | GET | Conditionally cacheable | 1882 |
| `/api/public/posts` | GET | Private / no-store | 1939 |
| `/api/public/feed` | GET | Private / no-store | 1985 |
| `/api/blogs/sync-status` | GET | Private / no-store | 2086 |
| `/api/posts` | GET | Private / no-store | 2094 |
| `/api/push/public-key` | GET | Private / no-store | 2728 |
| `/api/quotes` | GET | Conditionally cacheable | 2320 |
| `/api/profiles/lookup` | GET | Conditionally cacheable | 2401 |
| `/api/follows` | GET | Private / no-store | 2402 |
| `/api/reposts` | GET | Private / no-store | 2433 |
| `/api/feed/engagement` | GET | Private / no-store | 2457 |
| `/api/comment-replies` | GET | Private / no-store | 2476 |
| `/api/post-interactions` | GET | Private / no-store | 2547 |
| `/api/reactions` | GET | Private / no-store | 2565 |
| `/api/comments` | GET | Private / no-store | 2617 |
| `/api/notifications` | GET | Private / no-store | 2673 |
| `/api/messages` | GET | Private / no-store | 2675 |
| `/api/search` | GET | Private / no-store | 2700 |
| `/api/profile/links` | GET | Private / no-store | 2734 |
| `/api/profile/settings` | GET | Private / no-store | 2744 |
| `/api/follow-requests` | GET | Private / no-store | 2759 |
| `/api/members/suggested` | GET | Private / no-store | 2781 |
| `/api/creator/monetization/catalogue` | GET | Private / no-store | 2786 |
| `/api/me/wallet` | GET | Private / no-store | 2874 |
| `/api/creator/earnings/summary` | GET | Private / no-store | 2874 |
| `/api/creator/analytics` | GET | Private / no-store | 2892 |
| `/api/creator/offers` | GET | Private / no-store | 2900 |
| `/api/creator/monetization` | GET | Private / no-store | 2924 |
| `/api/creator/memberships` | GET | Private / no-store | 2935 |
| `/api/creator/exclusive-content` | GET | Private / no-store | 2941 |
| `/api/members` | GET | Private / no-store | 2996 |
| `/api/members/posts` | GET | Private / no-store | 3032 |
| `/api/members/activity` | GET | Private / no-store | 3045 |
| `/api/followers` | GET | Private / no-store | 3060 |
| `/api/following` | GET | Private / no-store | 3060 |
| `/api/pages/follow` | GET | Private / no-store | 3099 |
| `/api/pages` | GET | Private / no-store | 3100 |
| `/api/pages/team` | GET | Private / no-store | 3102 |
| `/api/pages/analytics` | GET | Private / no-store | 3144 |
| `/api/pages/followers` | GET | Private / no-store | 3158 |
| `/api/pages/posts` | GET | Private / no-store | 3169 |
| `/api/stories` | GET | Private / no-store | 3186 |
| `/api/stories/archive` | GET | Private / no-store | 3191 |
| `/api/stories/replies` | GET | Private / no-store | 3266 |
| `/api/communities/events` | GET | Private / no-store | 3368 |
| `/api/communities/events/attendees` | GET | Private / no-store | 3399 |
| `/api/communities/members` | GET | Private / no-store | 3441 |
| `/api/communities/questions` | GET | Private / no-store | 3449 |
| `/api/communities/permissions` | GET | Private / no-store | 3474 |
| `/api/communities/submissions` | GET | Private / no-store | 3495 |
| `/api/communities/audit` | GET | Private / no-store | 3624 |
| `/api/communities/bans` | GET | Private / no-store | 3633 |
| `/api/communities/join-requests` | GET | Private / no-store | 3642 |
| `/api/communities` | GET | Private / no-store | 3718 |
| `/api/communities/expertise` | GET | Private / no-store | 3771 |
| `/api/communities/reports` | GET | Private / no-store | 3790 |
| `/api/communities/appeals` | GET | Private / no-store | 3815 |
| `/api/communities/contributions` | GET | Private / no-store | 3853 |
| `/api/communities/analytics` | GET | Private / no-store | 3863 |
| `/api/communities/discovery` | GET | Conditionally cacheable | 3872 |
| `/api/communities/discussion` | GET | Private / no-store | 3878 |
| `/api/communities/posts` | GET | Private / no-store | 3933 |
| `/api/questions` | GET | Conditionally cacheable | 3960 |
| `/api/answers` | GET | Private / no-store | 3981 |
| `/api/answers/citations` | GET | Private / no-store | 4004 |
| `/api/answers/revisions` | GET | Private / no-store | 4045 |
| `/api/questions/related` | GET | Conditionally cacheable | 4073 |
| `/api/answers/comments` | GET | Private / no-store | 4087 |
| `/api/questions/follow` | GET | Private / no-store | 4115 |
| `/api/likes` | GET | Private / no-store | 4118 |
| `/api/bookmarks` | GET | Private / no-store | 4119 |
| `/api/bookmark-collections` | GET | Private / no-store | 4156 |
| `/api/saved-searches` | GET | Private / no-store | 4270 |
| `/api/topics` | GET | Private / no-store | 4299 |
| `/api/topics/follow` | GET | Private / no-store | 4318 |
| `/api/moderation/reports` | GET | Private / no-store | 4319 |
| `/api/social-desk-layout` | GET | Private / no-store | 4399 |
| `/api/feed-preferences` | GET | Private / no-store | 4449 |
| `/api/feed-learning` | GET | Private / no-store | 4472 |
| `/api/custom-feeds` | GET | Private / no-store | 4506 |
| `/api/mutes` | GET | Private / no-store | 4558 |
| `/api/polls` | GET | Private / no-store | 4606 |
| `/api/curation` | GET | Private / no-store | 4639 |
| `/api/notifications/preferences` | GET | Private / no-store | 4730 |
| `/api/market/payments` | GET | Private / no-store | 4734 |
| `/api/market/wishlist` | GET | Private / no-store | 4736 |
| `/api/market/collections` | GET | Private / no-store | 4748 |
| `/api/market/products/questions` | GET | Conditionally cacheable | 4768 |
| `/api/market/products/reviews` | GET | Conditionally cacheable | 4791 |
| `/api/market/seller/products` | GET | Private / no-store | 4814 |
| `/api/market/seller/insights` | GET | Private / no-store | 4819 |
| `/api/market/products` | GET | Conditionally cacheable | 4829 |
| `/api/market/seller/verification` | GET | Private / no-store | 4845 |
| `/api/moderation/sellers` | GET | Private / no-store | 4846 |
| `/api/market/orders/delivery` | GET | Private / no-store | 4849 |
| `/api/market/cart` | GET | Private / no-store | 4852 |
| `/api/market/orders` | GET | Private / no-store | 4876 |
| `/api/media/devices` | GET | Private / no-store | 4920 |
| `/api/media/mail2blogger-settings` | GET | Private / no-store | 4945 |
| `/api/media/upload-status` | GET | Private / no-store | 5128 |
| `/api/media/blogger-drafts` | GET | Private / no-store | 5176 |
| `/api/media` | GET | Private / no-store | 5311 |
| `/media/proxy` | GET | Private / no-store | 5313 |
| `/api/stories/{id}` | GET | Private / no-store | 3284 |
| `/api/stories/{id}/viewers` | GET | Private / no-store | 3396 |
| `/media/{assetId}` | GET, HEAD | Private / no-store | 5374 |
| `/media/proxy?url=...` | GET, HEAD | Private / no-store redirect; origin media owns caching | 5373 |


## Delegated GET/HEAD route families

These handlers are dispatched from the Main Worker but register their own routes in separate modules. They are included here so a scan of `worker/index.ts` alone cannot be mistaken for full route coverage. All are conservative: private/no-store unless explicitly marked conditional. Authorization and error responses must remain no-store.

| Route | Method | Policy class | Source |
|---|---|---|---|
| `/api/federation/instances` | GET | Conditionally cacheable | federation.ts |
| `/api/federation/resolve` | GET | Conditionally cacheable | federation.ts |
| `/.well-known/nodeinfo` | GET | Conditionally cacheable | federation.ts |
| `/nodeinfo/2.0` | GET | Conditionally cacheable | federation.ts |
| `/.well-known/webfinger` | GET | Conditionally cacheable | federation.ts |
| `/ap/actors/{id}[/{collection}]` | GET | Conditionally cacheable | federation.ts regex |
| `/api/federation/settings` | GET | Private / no-store | federation.ts |
| `/api/federation/media/import-status` | GET | Private / no-store | federation.ts |
| `/api/federation/discovery` | GET | Conditionally cacheable | federation.ts |
| `/api/federation/follow-requests` | GET | Private / no-store | federation.ts |
| `/api/federation/published` | GET | Private / no-store | federation.ts |
| `/api/federation/feed` | GET | Private / no-store | federation.ts |
| `/api/advertising/review/queue` | GET | Private / no-store | advertising.ts |
| `/api/advertising/advertisers` | GET | Private / no-store | advertising.ts |
| `/api/advertising/campaigns` | GET | Private / no-store | advertising.ts |
| `/api/advertising/campaigns/{id}/creatives` | GET | Private / no-store | advertising.ts regex |
| `/api/advertising/campaigns/{id}/budget` | GET | Private / no-store | advertising.ts regex |
| `/api/advertising/campaigns/{id}/billing-preview` | GET | Private / no-store | advertising.ts regex |
| `/api/advertising/funding` | GET | Private / no-store | advertiser-funding.ts |
| `/api/advertising/campaigns/{id}/placements` | GET | Private / no-store | ad-delivery.ts regex |
| `/api/advertising/delivery/slot` | GET | Private / no-store | ad-delivery.ts |
| `/api/advertising/delivery/click` | GET | Private / no-store | ad-delivery.ts signed token |
| `/api/auth/capabilities` | GET | Conditionally cacheable | email-auth.ts |
| `/media/{assetId}` | GET, HEAD | Private / no-store | index.ts:5374 |
| `/media/proxy?url=...` | GET, HEAD | Private / no-store | index.ts:5373 |
| `/v1/relay/jobs/{jobId}/execution` | GET | Private / no-store | federation.ts regex; service-authenticated relay |

## Important route-specific findings

- `/api/public/blogger-feed-revision`: conditionally cacheable revision metadata. Its current Worker Cache API lookup is **not** a Worker-bypassing CDN HIT. The CDN directive and actual HIT must be verified at the deployed edge.
- `/api/public/feed`: browser and CDN responses remain `no-store`. Worker Cache API reuse is internal only and does not bypass Worker execution. It must not be counted as shared-edge bypass.
- WebFinger and ActivityPub actor documents may use a short-lived local Worker Cache API copy only after the current account's D1 public/enabled state is checked. Returned responses are externally `no-store`; POP-local deletion is best-effort and is not the revocation guarantee. Worker Cache API hits do not bypass Worker invocations.
- `/api/public/posts`: remains **private/no-store**. Durable generation is not enough to guarantee cross-POP privacy revocation or deletion; no VPS snapshot fallback is served without current generation/privacy validation.
- `/api/public/topics`: the current D1 public-feed generation is read before local Worker Cache API lookup, and the internal key includes that generation. Privacy, ownership and indexed-content mutations therefore move requests to a new representation; responses delivered to browsers/CDNs remain `no-store`. Worker Cache API hits still invoke the Worker and are not shared-edge bypasses.
- `/api/public/videos` and `/api/public/blogger-video`: remain no-store until generation invalidation, ownership disconnect, privacy, moderation and media-origin behavior are proven.
- `/api/market/products/questions` and `/api/market/products/reviews`: response includes viewer-derived data (seller/helpful state) in the current implementation; split public aggregate from viewer flags before any shared caching.
- `/api/market/products`: public listing candidate, but query normalization, seller privacy, stock/status changes and moderation invalidation must be specified first.
- `/api/communities/discovery`, `/api/questions` and `/api/questions/related`: public visibility and community restrictions must be proven per response before promotion.
- `/api/capabilities`, legal documents and version metadata are public candidates, but their current `json()` defaults and deployed CDN behavior must be inspected before calling them shared-cacheable.

## Coverage limitations and merge gate

This is the literal-route baseline, not the final proof of complete route coverage. The router also has compound method guards, regex/dynamic routes, delegated handlers (Federation, advertising, monetization and community subrouters), and paths that may be served by middleware before the main router. A complete gate must enumerate those registrations and test GET and HEAD behavior at the HTTP boundary.

Do not infer that a path is public merely because its route name contains `public`. Do not infer that a Worker Cache API HIT reduces Worker invocations. The target is 100% **policy classification** for every effective GET/HEAD route, 95%+ measured shared-edge HITs on eligible warm public traffic initially, and progress toward 99%; private routes are deliberately excluded from the hit-ratio denominator.
