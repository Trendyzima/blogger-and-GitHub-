# Testagram Blogger Media Bridge

**Status:** Blogger-native media ingestion is the supported public-media path. A shared Testagram media orchestrator now standardizes local-file validation, idempotent draft preparation, Blogger-editor handoff, draft synchronization, upload-status reconciliation and owner-verified media-library attachment across profile avatars and covers, the post composer, threaded replies, public community discussions, the media library, Marketplace product photos and Page branding. A shared `BloggerMediaPicker` provides consistent device selection, local preview, Blogger-native instructions and verified-asset callbacks for avatar/cover, post-composer, public community, media-library, Marketplace and Page surfaces; threaded replies also use the shared picker while retaining their threaded interaction model. The member uploads the actual file through Blogger's supported native interfaces: the web editor supports images and videos, while the official Android app supports adding existing photos to posts. Testagram-side binary transfer remains disabled because the Blogger API v3 discovery contract does not declare `posts.insert` as supporting media upload. Encrypted binary storage through Blogger API v3 is not established.

## Google-supported boundary

Blogger's documented API v3 `posts.insert` operation creates a post from a JSON `Post` resource. Its published method reference documents the required `blogId` and optional `isDraft` parameter; this integration sends only those documented method parameters. Google's generated Blogger v3 discovery document (revision `20261207`) also lists `fetchBody` and `fetchImages` query parameters, but the upload-session implementation deliberately does not depend on those extra response parameters. The discovery document contains no `supportsMediaUpload`/`mediaUpload` declaration and no `uploadType` or `uploadProtocol` method parameter. The generated Java client exposes generic upload setters inherited from its common request base class; those inherited setters are not proof that this particular Blogger method supports media upload. See the [posts.insert reference](https://developers.google.com/blogger/docs/3.0/reference/posts/insert), [Blogger v3 discovery document](https://www.googleapis.com/discovery/v1/apis/blogger/v3/rest), [Posts resource](https://developers.google.com/blogger/docs/3.0/reference/posts), and [Blogger API guide](https://developers.google.com/blogger/docs/3.0/using).

Blogger's own editor supports uploading images and videos from a user's device and managing uploaded videos. That is a Blogger product capability, not proof that the same binary-ingestion path is exposed by Blogger API v3. Google's help also says uploaded images may be compressed/optimized and cannot currently be stored in original quality. See [Add images & videos to your blog](https://support.google.com/blogger/answer/41641).

Therefore:
- Use Blogger's web editor or official Android app (for existing photos) to ingest public media; use Blogger Media Manager to manage uploaded images.
- Reuse `src/media-upload-orchestrator.ts` for local-file validation, idempotent session preparation, exact post synchronization, status reconciliation and owned-library verification. Feature components must not implement their own upload protocol or treat local preview URLs as stored media.
- Testagram may call `posts.insert` with `isDraft=true` and a JSON `Post` resource to prepare a clearly labelled upload draft.
- The upload-session route sends only draft metadata and an instruction paragraph; it never sends the selected file bytes.
- Use Blogger API v3 for documented post, draft, and metadata operations.
- Do not send raw media bytes to `posts.insert` using an assumed multipart protocol or the generic `media-upload-stream` helper.
- Do not claim byte-for-byte encrypted-object storage or encrypted video playback through Blogger.
- Do not loosen image/video signature checks to make ciphertext look like normal media.

## Implemented member workflow

1. In Testagram's composer, choose the connected Blogger blog.
2. Select a local file in a feature surface and choose **Prepare Blogger upload draft**. The shared orchestrator validates the file metadata, calls the authenticated upload-session route, and receives a marked draft plus an idempotent upload job. This creates a draft only; it does not transmit the file.
3. Open the exact Testagram-labelled draft in Blogger. Use the web editor's **Insert image** or **Insert video** controls, or use the official Android Blogger app to add an existing photo to the post. Save the draft. Blogger's supported interfaces perform binary ingestion: the web editor supports images and videos, and the official Android app supports adding existing photos to posts. Testagram does not automate private Blogger editor endpoints or replay browser cookies.
4. Return to Testagram and choose **Drafts**, **Published posts**, or **Scheduled posts**. The Worker calls the documented Blogger API v3 `posts.list` operation for the connected blog with `status=draft`, `status=live`, or `status=scheduled`, `view=AUTHOR`, `fetchBodies=false`, `orderBy=updated`, and a bounded page size. It returns post IDs/titles and the opaque page token used for each page; it does not download post bodies during discovery. The selected page token and status are sent back during synchronization so the Worker rechecks the exact page and current post state before fetching the chosen post. Scheduled posts are distinguished from published posts using the documented status where available and the RFC 3339 `published` timestamp when author-level responses omit the admin-only status field.
5. Select the exact draft, published post, or scheduled post and synchronize it. The Worker verifies that the blog is connected to the signed-in Testagram member, fetches only that selected post with the documented `posts.get` operation, extracts Blogger-hosted image/video references, verifies supported direct media and native video embeds, registers successful references, and maintains the relationship between that selected post and its media. Source timestamps are normalized and compared monotonically so an older overlapping synchronization cannot roll back newer media links or mark them removed.
6. Select registered public media in the composer and publish the Testagram post. Blogger remains the media host; Testagram stores metadata and references, not a second copy of the uploaded binary.

Blogger Help states that uploaded images may be compressed/optimized and that original-quality storage is not currently available. Blogger's Help Center describes video upload from the editor and video management through Settings → Manage blog → Videos from your blog. A blog owner can manage all videos uploaded to the blog; a blog author can manage videos they personally uploaded. These Blogger UI permissions remain controlled by Google and the blog's roles.

**Important:** selecting a file in Testagram creates a local preview only. **Prepare Blogger upload draft** creates a Blogger draft and a reconciliation record, but it does not upload the selected file. The member must complete the upload in a supported Blogger interface: the web editor for images/videos, or the Android app for existing photos. The shared orchestrator then verifies the exact connected-blog post, upload job and owned media-library entry before a feature can attach the media. The local preview size checks are Testagram UI constraints, not claims about Blogger's file-size limits.


### Upload-session reliability and provider transformations

- The upload-session endpoint is scoped to a connected blog owned by the signed-in member, rate-limited, and requires a per-file idempotency key. Reusing the same key and metadata returns the same job; reusing it for different metadata is rejected with HTTP 409.
- The Worker records the job before calling Blogger. If the network or Blogger response is ambiguous, it marks the job `unknown` and reconciles by the unique draft label before any retry can create another draft. If the member instead opens and synchronizes that draft first, `draft-sync` joins the selected post to the pending job by its saved post ID or the unique marker label, then marks the job verified only after a matching image/video reference has passed provider verification.
- The session creates one draft per selected local file. The draft is created with the documented `posts.insert` JSON resource and `isDraft=true`; the member still performs the actual media upload in Blogger. Profile avatars and covers, media-library image/video ingestion, post composition, threaded replies, public community discussions, Marketplace product photos and Page logo/cover branding use the same `src/media-upload-orchestrator.ts` preparation and verification functions so ownership checks, idempotency and failure messaging remain consistent. The shared `src/BloggerMediaPicker.tsx` powers profile, post composer, public community, media-library, Marketplace and Page selection; threaded replies retain their feature-specific UI while using the same orchestrator. Private community discussions reject Blogger-hosted attachments because Blogger media is public; private-message media remains on its separate encrypted path.
- Blogger may compress or optimize uploaded images. Reconciliation therefore validates the actual Blogger-served MIME type, signature, and provider byte range/length; it does not compare Blogger's transformed bytes to the original local file size. Provider-reported size is stored when available.
- The existing multipart stream helper is not wired to the Blogger API. Do not connect it to `posts.insert` unless Google's current discovery contract explicitly adds media-upload support and a non-production compatibility test proves the exact behavior.

## Blogger Content Policy integration

**Policy authority:** Blogger's Content Policy and Blogger's own enforcement systems govern what Blogger accepts and may retain. Testagram must not replace that policy with a stricter, home-grown classifier on the Blogger-native upload path.

The integration follows these rules:

1. **Ordinary media:** do not impose a special adult-content restriction on ordinary images or videos. Continue to validate the actual media reference, MIME/signature, URL host, retrieval behavior and ownership as described below.
2. **Adult content Blogger permits:** Blogger's policy permits some adult themes, nudity and sexual activity when the blog is marked as adult in Blogger settings and the required warning interstitial is shown. Testagram must not automatically reject such media solely because a classifier or keyword heuristic labels it as nudity/adult. Blogger's adult-content setting is a blog-level setting; do not describe it as a per-file or per-post warning.
3. **Content Blogger prohibits:** do not design a bypass around Blogger's policy. Blogger prohibits non-consensual private nude, sexually explicit or intimate/sexual imagery, child sexual abuse and exploitation, and other prohibited categories in its policy. Blogger is the native upload and enforcement authority for this path. Testagram must not intentionally republish or promote material known to violate those requirements.
4. **No false claim of pre-upload moderation:** when a member uploads through Blogger's own editor, Blogger receives the file before Testagram's draft-sync endpoint can inspect the saved post. Draft-sync is post-upload import/registration; it is not a pre-upload scanner, and Testagram cannot truthfully claim that it blocked a file before Blogger received it.
5. **No invented API setting:** the documented Blogger API v3 Blog resource does not expose a documented adult-content setting or a supported API operation to toggle it. Do not infer the setting from post HTML or silently mutate blog settings. The blog owner must configure and verify the Adult content option in Blogger Settings when applicable.
6. **Shared-blog consequence:** because the warning is blog-level, enabling it on a shared Blogger blog can affect visitors to the entire blog, not just the individual Testagram post or asset. The connected blog owner must understand this before using that blog for content Blogger classifies as adult.
7. **Policy changes:** re-check the live Blogger Content Policy when updating this integration. As of this implementation review, Blogger's current policy and its announced December 16, 2026 update both allow qualifying adult content subject to the adult-blog warning and prohibit NCEI and child sexual exploitation. Do not hard-code a permanent copy of Google's policy or treat a future policy change as already effective.

Official policy references:
- [Blogger Content Policy](https://www.blogger.com/content-policy)
- [Blogger Help: Control access to your blog / adult content warning](https://support.google.com/blogger/answer/42673)
- [Blogger Help: Add images and videos](https://support.google.com/blogger/answer/41641)
- [Blogger API v3 Blogs resource](https://developers.google.com/blogger/docs/3.0/reference/blogs)

### Blogger account ownership and moderation scope

Testagram must not behave as a crawler or administrator for the Blogger platform. A member's OAuth connection authorizes only the Blogger operations granted by Google and the specific connected blog/post operations implemented by this integration; it does not grant authority over every Blogger account or every unrelated blog.

- Never enumerate or scan every Blogger account for nudity.
- Never bulk-delete Blogger media based on filename tags, HTML markers, URL patterns or classifier guesses.
- Draft-sync processes only the specific saved post requested by an authenticated member for a blog whose ownership/access has been checked. It imports and validates references; it does not moderate the entire blog.
- If a report concerns a Blogger-hosted original, direct the reporter to Blogger's official reporting channel. Google decides whether its policy was violated and what enforcement action applies.
- Testagram may review reports and restrict content from Testagram surfaces within its own authority. That does not delete the Blogger-hosted original. Any action against Blogger storage must be performed by the blog owner through Blogger's supported controls or by Google under its policies.
- The member-facing explanation is published at [Blogger Media & Content Policy](/blogger-media-policy/). Keep that page aligned with Google's live policy; do not represent it as Google's policy or legal advice.

### Important moderation boundary

The current Blogger-native bridge does **not** perform visual sexual-content detection, age estimation, consent verification, or automated CSAM detection. Those are not safe to approximate with filename, MIME, HTML, keyword or simplistic image heuristics. Do not add a weak local classifier and describe it as enforcement. Blogger's own policy enforcement remains authoritative for uploads made in Blogger. Testagram can separately provide reporting, moderation and account-level safety controls, but those require their own reviewed implementation and must not be represented as a pre-upload Blogger gate.

## Current Testagram behavior

1. The Testagram local file picker creates a local preview only. It does not upload the selected file.
2. `POST /api/media/upload-session` creates an idempotent Blogger draft using documented JSON `posts.insert`; the selected file bytes are not sent to Testagram or Blogger by this route. The job records a unique marker and can be reconciled after an ambiguous network response.
3. `POST /api/media/upload` remains blocked with HTTP 410; plaintext uploads are not accepted.
4. The legacy `POST /api/upload` route returns HTTP 501 and explains that the documented API does not establish binary ingestion.
5. A signed-in member completes the actual image/video upload using Blogger's own editor and saves the marked draft.
6. `POST /api/media/draft-sync` accepts the connected `blogId` and saved Blogger `postId`, checks blog ownership, reads the post through Blogger API v3, discovers Blogger-hosted image/video references, verifies direct image/video URLs, recognizes Blogger-native video embeds, registers verified references in Testagram's media library, and completes matching upload jobs by post ID or marker. It does not copy media bytes.
7. A direct video reference is registered only if its Blogger URL passes the current video MIME/signature and byte-range checks. A Blogger-native video player reference is recorded as `video/x-blogger-embed`; it must be rendered as a native embed, not passed to the direct MP4 proxy.
8. Normal post publication uses the documented Blogger post resource and references media already ingested by Blogger.
9. Draft-sync does not reject adult content based on a Testagram-specific classifier. Blogger policy applies at the native upload/publishing boundary. The Testagram importer still rejects untrusted or invalid media URLs and malformed references; those are technical integrity checks, not a sexual-content classifier.

## Important limits

- Draft synchronization is an import/registration step, not an upload operation. `binaryCopied:false` is intentional.
- A successful registration proves the URL passed the current retrieval checks; it does not prove long-term durability, universal playback across browsers, or end-to-end encryption.
- Blogger image optimization can change image bytes. Do not use native image ingestion as a ciphertext transport.
- Native video embeds are not direct video files and cannot be decrypted by Testagram's E2EE client.
- Existing Blogger media is legacy plaintext media. The current encryption gate must prevent attaching it to a feature that promises E2EE.
- The guided Blogger draft-creation and reconciliation path is implemented, but the complete member journey still needs browser acceptance: prepare a draft, upload in Blogger's editor, synchronize, select the verified image/video in Testagram, publish the referencing Testagram post, and render/play it in the published Testagram feed. Do not represent that end-to-end UX as complete until desktop and Android browser acceptance proves it.
- The API does not provide a documented way for this integration to read or set Blogger's adult-content setting. This bridge therefore cannot automatically confirm that the blog-level warning is enabled.

## Acceptance boundary

A public-media feature is complete only when a member can prepare or open a Blogger draft, upload through Blogger's supported editor, synchronize the saved draft, select the verified image/video in Testagram, publish the referencing Testagram post, and then retrieve/render/play it from the published Testagram feed on supported desktop and Android browsers.

Policy acceptance must additionally verify in Blogger settings that the connected blog's adult-content warning is configured whenever Blogger's policy requires it; verify that the warning is blog-wide; and confirm that Testagram does not add an unsupported blanket ban on adult material Blogger permits. Never use real non-consensual intimate imagery or sexual content involving minors as test fixtures. Use benign test media and Blogger's policy documentation for policy tests.

Encrypted media is a separate, unapproved storage capability. Before any encrypted attachment implementation uses Blogger as its binary store, Google behavior must be proven with an isolated non-production compatibility test, including exact readback bytes, digest, delayed retrieval, and video playback behavior. A passing experiment would still be evidence of observed compatibility, not a documented Google API guarantee.
