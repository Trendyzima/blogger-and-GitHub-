# YouTube source synchronization contract

## Provider boundaries
- Blogger remains the canonical permanent host for Testagram-authored posts and member-uploaded media.
- YouTube is a source-linked video provider. Testagram discovers a member's own channel and uploaded public videos using an explicitly authorized YouTube Data API OAuth grant.
- Fediverse remains an independent ActivityPub federation source.
- Testagram identity, social graph, moderation, feed composition and profile ownership remain in the production Worker.

## Import and synchronization
1. A signed-in Testagram member explicitly connects their YouTube channel with the least-privilege `youtube.readonly` scope. A channel can be claimed by only one Testagram account at a time; an existing connection must be disconnected before another member can claim that channel.
2. Testagram verifies the channel using `channels.list(mine=true)`, then reads its uploads playlist and resolves video metadata with `playlistItems.list` and `videos.list`.
3. Initial discovery is automatic and bounded/paginated. Members can exclude individual videos, pause synchronization, or disconnect at any time. Manual and scheduled sync workers coordinate through five-minute D1 leases; workers recheck the same channel and enabled state before saving, then reconcile after writes so disconnects cannot resurrect metadata or delete a newly reconnected channel's videos.
4. A scheduled refresh detects new uploads and updates eligible metadata. No video file, audio track, thumbnail binary, captions, or stream URL is downloaded, copied, proxied or stored by Testagram.
5. Playback uses the official YouTube embedded player and canonical YouTube URL. Preserve YouTube title, thumbnail, attribution, playback controls, advertising and related-video behavior. Do not gate playback or manipulate view counts.
6. Only public, embeddable videos on the connected channel are eligible for public discovery. Unlisted/private videos are not imported. Honor Made for Kids status and YouTube player requirements.
7. OAuth refresh tokens are encrypted with the existing Worker token-encryption key. Disconnect revokes/deletes the stored grant and removes imported metadata. Pause preserves connection but stops background refresh.

## Data retention and policy
YouTube API data other than permitted long-lived authorized statistics is refreshed or deleted within 30 calendar days. Metadata must be refreshed to reflect current availability; a disconnected/revoked grant must stop synchronization. Do not cache audiovisual content or use YouTube API data to build a substitute video player. Display YouTube source attribution and link to YouTube terms/privacy policy.

## Three-repository responsibility
- `blogger-and-GitHub-`: OAuth, encrypted token lifecycle, D1 schema, provider adapter, scheduled sync, member controls, moderation/privacy enforcement, source-aware feed serialization and API.
- `federation`: protocol-only ActivityPub object/attribution helpers and conformance tests. It does not own OAuth, D1, scheduling or feed runtime.
- `actions-rank`: machine-readable cross-repository contract, source-aware ranking/indexing rules, quality tests and CI validation only. It does not deploy or store user credentials.

## Feed compatibility
The existing feed renderer is not redesigned. The production Worker may serialize eligible YouTube source records into the existing video-feed response shape, with stable source keys and official watch URLs. Existing Blogger entries retain their current shape and ordering semantics; source-aware ranking is additive and deduplicates by canonical URL.

## Unified playback and feed behavior

- Blogger posts are scanned for native Blogger video objects, direct supported video files, canonical YouTube embeds, and canonical YouTube watch links. The shared feed parser carries an explicit provider identity instead of inferring the provider from a user-editable topic label.
- The dedicated public video endpoint interleaves eligible Blogger and YouTube records before applying pagination. This prevents a burst of recent uploads from one provider from hiding the other provider on the first page; pagination continues through the longer provider after the shorter inventory is exhausted.
- A YouTube video embedded in a Blogger post and imported separately from the same connected channel is deduplicated by its canonical 11-character YouTube video ID. When both records belong to the same Testagram creator, the Blogger post is retained; when the authors differ, the canonical YouTube source attribution is retained.
- Reels and ordinary feed cards use the same visibility-aware Testagram player shell. YouTube and Blogger retain their official embedded players and provider controls; Testagram does not download or re-host provider video bytes. Muted inline autoplay is requested only while a card is visible. Reduced-motion preferences and browser autoplay restrictions can require an explicit tap.
- YouTube playback-state events are read only from the expected YouTube iframe window and origin to record actual playback in Reels history. Blogger's native `video.g` player does not expose an equivalent documented event interface, so Testagram must not fabricate a confirmed-play event when it can only establish that the iframe was mounted.

## Public-feed release gate

Channel linking and metadata discovery can be tested independently, but public cross-member feed distribution is controlled by the Worker environment flag YOUTUBE_PUBLIC_FEED_ENABLED. It must remain unset/false until the current YouTube API Services policies have been reviewed against the cross-member aggregation and ranking model and any required written approval is obtained. When disabled, existing Blogger/Testagram feed records continue unchanged and connected members can still inspect/manage their own synchronized channel metadata. Enabling the flag is a deliberate release decision, not a side effect of OAuth or deployment.

Every playlist page also reports all scanned video IDs. If a previously public video becomes private, unlisted, deleted or non-embeddable, its stored public metadata is removed as soon as that page is rechecked. A full initial backfill is paginated, and subsequent scheduled scans cycle through the channel so older items are revalidated. The public feed additionally rejects stale metadata older than 30 days.
