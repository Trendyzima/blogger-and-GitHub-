# Testagram social discovery and timelines

Testagram is a social application, not a content website. The primary surfaces are the Home timeline, Following, independently selectable custom feeds, Communities, Questions, Explore, People and Media. Blogger is only the canonical content/media backend; user navigation remains inside Testagram.

## Timeline arrangements

- **For You** is a personalized timeline. The client ranks the already-filtered, public Blogger and trusted Fediverse feed entries using a bounded, deterministic score: recency (maximum 2.4), explicit followed-author affinity (+3.2), followed-topic affinity (up to +3.0), the existing personalized Fediverse signal (+1.8), and real engagement (capped at +1.6), recent video-watching affinity (+1.1), reading affinity (+0.45), preferred media (+0.65), and previously engaged topics (capped at +1.8). Negative feedback and muted topics/authors are excluded from the For You candidate set. Canonical URL and near-duplicate suppression run before the diversity pass, which limits the first pass to two posts per creator and four per topic before deferred relevant items are appended. Engagement is deliberately capped so raw popularity cannot swamp freshness or explicit user choices.
- **Duplicate suppression:** For You collapses tracking-parameter variants of the same HTTPS canonical URL and near-identical long-form titles from the same creator. Cross-source title matches require stronger similarity plus shared topic evidence; short/generic titles and independent reporting are preserved. The highest-ranked representative survives.
- **Following** remains a separate chronological view of authors and trusted Fediverse accounts the member follows. The For You score is not applied to Following.
- **Custom feeds** retain their own include-topic, include-keyword, exclude-keyword, media-only and sort rules. Public feeds must be followed before pinning; private feeds are owner-only. A member can pin up to twelve feeds, reorder them, and select a default. Preferences are stored per account in `user_feed_preferences`, not in shared browser state.
- Federated posts are attributed to their actor and filtered by the same topic/keyword rules where the feed's data permits. A media-only custom feed does not pretend that a federated text-only item contains media.

## Live community intelligence

- The shared feed-engagement aggregate now includes a per-post community summary: distinct participants across visible Testagram comments/replies and public Fediverse replies, plus replies created in the last 24 hours. It returns aggregate counts only, never participant identities.
- Home refreshes engagement aggregates on initial load, when the tab becomes visible, and every 60 seconds while the page is open. The existing short cache and engagement-version invalidation remain in place.
- The Home community pulse selects recent conversations with actual reply activity or multiple distinct participants. Its score combines freshness, recent reply volume and participant breadth; likes and reposts do not determine pulse placement.
- The For You ranker receives recent reply velocity and distinct participant counts as separate, bounded signals. The combined community contribution is capped at 1.4, while reply totals are excluded from the general popularity score. Explicit follows, freshness, personal reading/watch signals, source diversity and exposure cooldowns remain independent. Saved creators and saved-post topics now add separate, smaller affinity signals, while explicit creator prioritization is available as a stronger member-controlled preference. The Home reset control clears local negative feedback, media preferences, creator priorities and exposure history without changing follows or bookmarks. Explicit place terms are taken only from the member’s own profile location and matched against public post labels as a small affinity boost; they never filter out global posts or use inferred GPS.
- The pulse currently measures visible Testagram-native and public Fediverse conversation participants. Blogger-native comment authors are not counted as distinct participants because that source does not provide a stable Testagram member identity in the engagement aggregate.

## Discovery directories

- Communities support `popular`, `active` and `newest` sort modes. Directory pages are bounded to 30 rows and use a numeric offset cursor with a deterministic tie-break order. Private communities remain visible only to owners and members where applicable; `mine=1` requires authentication.
- Questions support `popular`, `newest`, `unanswered` and `votes`. The API uses a bounded 1–50 page size and a sort-specific keyset cursor over answer count, vote count, creation time and ID. Cursor sort mismatch or malformed cursor input is rejected. Private community questions remain hidden from non-members.
- Both directories expose explicit Load more actions and append unique records without replacing the current page.

## Performance

The initial public timeline fetches 30 posts per source (Blogger and Testagram-owned Blogger posts) in parallel instead of eagerly downloading hundreds. Subsequent batches advance each source's `start-index`; the UI appends unseen post URLs. Images and videos retain their lazy-loading and visibility-gated playback behavior. For You exposes Not interested and Show more like this controls; the current implementation persists these explicit feedback/media preferences locally on the device. Video watch history contributes a bounded author-affinity signal when an author URL is available. Public feed cache and stale fallback remain in the Cloudflare Worker.

## Desktop and mobile

On wide desktop screens (1360px and above), the application uses a three-column social layout with a sticky right rail for suggested people, questions, communities and pinned timelines. Medium desktop/tablet widths collapse to two columns; the right rail is hidden before it can create an implicit third grid column. Mobile keeps the single-column timeline and bottom navigation, with horizontally scrollable feed tabs and no desktop rail.

## Automation boundary

The main repository owns the production UI, Worker API, D1 schema and deployment. `federation` owns the ActivityPub protocol library and conformance tests. `actions-rank` remains contract-only: its scheduled GitHub Actions workflow checks all three repositories and runs read-only regression suites. It does not host a duplicate runtime, write directly to production D1, or own production secrets.
