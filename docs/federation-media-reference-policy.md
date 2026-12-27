# Blueski Fediverse media and interoperability policy

Status: implementation contract for the remote-reference-first frontend. This does not claim every remote instance or media URL is always reachable.

## 1. One frontend, remote-origin media

Federated posts are rendered inside the Blueski frontend and share the normal feed, profile, post-detail, search and notification experience. A separate federation website or media origin is not required.

For remote ActivityPub attachments, the default representation is metadata plus the original HTTPS media URL:
- attachment type and MIME type;
- canonical remote URL;
- alt text/name;
- safe dimensions and optional blurhash when supplied;
- source actor/object attribution.

The response marks the attachment as `storage=remote-reference`, `storagePolicy=remote-origin`, `importRequired=false`, and `canImportOnRequest=true`. This is not a local media file and must not create an R2, Worker, VPS or Blogger binary copy.

## 2. Media storage boundaries

- Remote image, video, audio and document bytes remain on the originating instance/provider.
- Blueski stores only the ActivityPub object and bounded attachment metadata required for feed rendering, attribution, moderation, deduplication and interactions.
- The browser loads permitted public media from the original URL. Use `referrerpolicy=no-referrer`, safe element types, MIME-aware rendering and no arbitrary remote HTML execution. Never inject a remote iframe or script into the Blueski DOM.
- Do not server-proxy or mirror remote media by default. This avoids turning federation traffic into a hidden bandwidth, cache or storage bill and avoids creating a central media bottleneck.
- If a remote origin is unavailable, deleted, rate-limited or blocks hotlinking, show a source-unavailable placeholder and retain the post's text/attribution. Do not silently copy the media to another provider.
- Respect remote deletion, visibility downgrades, actor blocks and moderation. When an object becomes private or deleted, remove its public body and attachment references according to the existing moderation/deletion policy.

## 3. Explicit member-owned Blogger copy (exception, never default)

The existing `/api/federation/media/import` route is a separate, explicit member action. It requires a connected Blogger blog, public/non-deleted/unblocked/non-moderated content, explicit rights confirmation, and the verified media workflow. It is not part of normal federation ingestion or feed rendering.

A member-initiated Blogger copy:
- is stored only in that member's own connected Blogger blog;
- preserves original actor, object and source media URL attribution;
- does not replace the remote reference as the ActivityPub source;
- is never automatic and is never used as a fallback when the remote source fails.

No automatic media import, R2 mirror, Cloudflare cache, or VPS media staging is permitted for federated attachments.

## 4. Resource and privacy protection

- Do not fetch remote media bytes on the federation Worker request path.
- Do not spend GitHub Actions runs on media views or feed impressions.
- Do not use Cloudflare Queues for media bytes. Queue messages, if used for other internal events, remain metadata-only wake hints.
- Do not cache authenticated/private media or remote media without an explicit rights, privacy and provider policy.
- Direct remote loading reveals the viewer's network address to the remote media host. The frontend should disclose this behavior and offer a setting to suppress remote media loading.
- Remote media URLs are untrusted input. Enforce HTTPS, bounded lengths and safe host validation when parsing/storing references. Never fetch arbitrary URLs server-side from attachment metadata.

## 5. ActivityPub interoperability

Do not invent a Blueski-specific ActivityPub media envelope. Continue to serialize standard ActivityStreams objects and standard ActivityPub attachment fields. Preserve remote `Document` / `Image` semantics, MIME types, URL/Link forms, alt text and safe optional display metadata such as dimensions and blurhash. Preserve actor attribution and canonical object IDs.

The internal Blueski webhook envelope is not sent to Mastodon or other Fediverse servers. Server-to-server activities remain standard ActivityPub JSON-LD with the supported HTTP Signature and HTTP Message Signature profiles.

Interoperability release gates:
1. WebFinger JRD account discovery and ActivityPub actor documents.
2. Standard inbox/outbox and shared-inbox behavior.
3. Signature verification, key ownership, replay protection and signed fetch where required.
4. Follow, Accept, Reject, Undo, Create, Update, Delete, Like and Announce lifecycle behavior, including authorization and idempotency.
5. Public, followers-only, private, blocked and deleted content handling.
6. Replies, mentions, hashtags, polls/emoji/reactions and media attachment serialization where implemented.
7. Pagination, content negotiation, canonical IDs and remote actor refresh.
8. Real-instance test matrix for Mastodon plus at least one other independent ActivityPub implementation; record unsupported extensions explicitly.

No finite test suite can guarantee compatibility with every server, fork, extension, policy or future version. Blueski's guarantee is standards-based behavior with continuously tested compatibility for the declared implementations and versions.

## 6. Acceptance criteria for this change

- Normal remote feed rendering returns metadata-only remote references.
- The default response never marks a remote attachment as requiring import.
- The normal inbox, feed and discovery paths do not download or persist remote media bytes.
- Optional import remains explicit, member-owned, rights-confirmed and separate.
- Media metadata preserves safe dimensions and blurhash when supplied.
- Existing ActivityPub IDs, actor attribution, attachment URLs and signature behavior remain unchanged.
- Automated tests cover reference-only behavior and the full existing federation regression suite.
