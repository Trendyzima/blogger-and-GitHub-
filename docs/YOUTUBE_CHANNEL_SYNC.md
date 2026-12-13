# YouTube channel synchronization

YouTube is an external video source, not a binary storage provider. A member explicitly connects a channel using the YouTube read-only OAuth scope. The Worker verifies the authorized channel with channels.list(mine=true), discovers its uploads playlist, and imports eligible public, embeddable videos as source-attributed Blogger posts in the member's own connected blog.

The Blogger post contains a privacy-enhanced YouTube embed and original YouTube link. Testagram never downloads, proxies, caches, or stores YouTube audiovisual binaries. Private, unlisted, deleted, unavailable, or non-embeddable videos are not published into public Testagram feeds. Existing videos are backfilled in bounded playlist pages; scheduled polling discovers new uploads. A unique owner/blog/video key prevents duplicate Blogger posts.

The YouTube refresh token is encrypted separately from the member's Blogger grant. The YouTube channel may be a different Google identity from the member's Testagram sign-in identity; channel association is established only through the member's explicit OAuth authorization. Disconnecting YouTube disables future synchronization and revokes local token storage; already-created Blogger posts remain owned by the member and are not silently deleted.

Blogger remains the member's publishing destination and canonical Testagram feed ingestion source. The normal Blogger creator-ingestion job discovers the newly created YouTube embed posts and indexes them into unified feeds.

## Policy and operational release gate

- Use YouTube's official embedded player; do not download, proxy, cache, or store audiovisual binaries.
- Preserve YouTube branding, attribution, playback controls and user-initiated playback. Do not gate video playback behind Testagram engagement actions.
- Refresh or delete stored YouTube API data according to current YouTube API Services policies. Disconnect revokes the stored grant where possible and deletes Testagram's YouTube channel/video synchronization metadata.
- Public cross-member feed distribution remains disabled for production rollout until the YouTube API Services Developer Policies and API Terms are reviewed against the exact UI and aggregation model, and any required YouTube approval is obtained. CI success is not policy approval.
