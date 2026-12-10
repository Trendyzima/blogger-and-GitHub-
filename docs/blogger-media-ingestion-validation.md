# Blogger-native media synchronization validation

## Purpose and supported boundary

Testagram's supported public-media ingestion path is the Blogger editor:

1. A member uploads an image or video using Blogger's documented **Insert image** or **Insert video** controls. For the video acceptance fixture, choose the local-device upload option, not a YouTube selection: a YouTube selection remains YouTube-hosted and is outside this Blogger-hosted media registration test.
2. The member saves the Blogger post as a draft.
3. Testagram lists posts from that member's connected blog through Blogger API v3.
4. The member selects one post and asks Testagram to synchronize its media references.
5. Testagram reads only that selected post, extracts supported Blogger-hosted image/video references, verifies the remote media response, and registers metadata in Testagram.

This is an import/registration workflow after Blogger has received the file. It is not a Testagram binary upload and does not copy the file into Testagram, Cloudflare, R2, D1, GitHub artifacts, or another intermediary.

Google documents `posts.insert` as a JSON Posts-resource operation. The public API reference does not document a binary upload endpoint for Blogger API v3. Do not infer binary-upload support from generic upload helpers in generated client libraries. Blogger's own editor separately documents uploading images and videos. Sources:

- [Blogger API v3: Posts insert](https://developers.google.com/blogger/docs/3.0/reference/posts/insert)
- [Blogger API v3: Posts list](https://developers.google.com/blogger/docs/3.0/reference/posts/list)
- [Blogger API v3: Posts get](https://developers.google.com/blogger/docs/3.0/reference/posts/get)
- [Blogger Help: Add images and videos](https://support.google.com/blogger/answer/41641)

Blogger may compress and optimize uploaded images; Google says original-quality storage is not currently available through this Blogger image workflow. Do not use this path as encrypted ciphertext storage or claim byte-for-byte preservation.

## Blogger API request contract

For post discovery, the Worker uses the documented collection endpoint:

`GET https://www.googleapis.com/blogger/v3/blogs/{blogId}/posts`

The request is OAuth-authorized for the connected blog and uses:
- `status=draft` for drafts or `status=live` for published posts (lowercase values required by the Blogger reference);
- `maxResults=50` and `pageToken` for bounded pagination;
- `fetchBodies=false` because the listing view needs only post metadata;
- `view=AUTHOR`;
- `orderBy=updated` (lowercase enum value).

For synchronization, the Worker first confirms that the selected post ID is present in the selected status-filtered page for the connected blog, then reads that single post using the documented resource endpoint:

`GET https://www.googleapis.com/blogger/v3/blogs/{blogId}/posts/{postId}`

The selected-post GET uses the documented `view=AUTHOR` parameter. The probe does not depend on client-library-only `fetchBody` / `fetchImages` query parameters; media discovery reads image URLs embedded in the returned HTML content and the documented post resource fields.

The Worker requires an authenticated Testagram session and an exact `connected_blogs(blog_id,user_id)` ownership match before making Blogger requests. The OAuth token is kept server-side. The sync endpoint does not create, edit, publish, or delete Blogger posts.

## Safety and verification behavior

- Use a dedicated non-production Blogger test blog owned by the same Google account as the repository's existing Blogger OAuth credentials.
- Never use the production blog ID. The read-only probe refuses the configured production blog ID.
- Use ordinary, non-sensitive test images and videos. Never use non-consensual intimate imagery or sexual content involving minors as test fixtures.
- The probe requires a selected numeric Blogger draft post ID. It reads only that post and never creates, edits, publishes, or deletes content.
- Image URLs must be HTTPS and use an allowed Blogger media host. The probe fetches a bounded byte range and checks MIME type and file signature.
- Direct video URLs must be HTTPS Blogger media URLs, support byte-range responses, and have a MIME type and file signature consistent with supported video formats.
- Blogger-native `www.blogger.com/video.g` player embeds are treated as embeds, not direct video files. Draft synchronization requests the player URL without following redirects and requires an HTTP 200 HTML response from the same approved Blogger video-embed URL. The read-only probe applies the same host/path/token check. Neither check claims to inspect or decrypt the video bytes behind that player, or to prove playback/seek behavior.
- Redirects outside the Blogger media host family, non-Blogger URLs, empty responses, invalid signatures, and unsupported MIME types fail verification.
- Output redacts media URL query strings. Do not print OAuth access or refresh tokens in logs.
- The probe does not perform visual nudity detection, age estimation, consent verification, copyright clearance, or legal/content-policy certification. Technical validity is not content approval.

The production importer stores references and metadata only. A successful sync means the selected references passed the current technical checks; it does not prove indefinite retention, universal browser compatibility, or end-to-end encryption.

## Run the manual GitHub Actions verification

The repository workflow is **Verify Blogger-native media draft (read-only)**. It is manual-only and requires two inputs:

1. `test_blog_id`: numeric ID of a dedicated non-production Blogger test blog.
2. `test_post_id`: numeric ID of a draft created by uploading at least one image and one video through Blogger's own editor.

The workflow uses the existing repository secrets:
- `BLOGGER_CLIENT_ID`
- `BLOGGER_CLIENT_SECRET`
- `BLOGGER_REFRESH_TOKEN`

The OAuth account must have access to the test blog and the refresh token must carry the Blogger scope:
`https://www.googleapis.com/auth/blogger`.

Run it from **GitHub → Actions → Verify Blogger-native media draft (read-only) → Run workflow**. Do not paste credentials or tokens into workflow inputs, issues, pull requests, or chat. Only provide the two numeric IDs as workflow inputs.

The workflow performs a read-only API fetch and media-reference verification. It does not upload fixtures or alter Blogger content. A pass requires at least one supported Blogger-hosted image and one supported Blogger-hosted video reference in the selected draft, with successful independent technical checks.

## Acceptance stages and release gate

A passing read-only probe is necessary but not sufficient for release. Complete these stages independently:

1. **Blogger source acceptance:** Blogger's editor successfully accepts the test image and video and saves the selected draft.
2. **API discovery:** the connected account can list the draft with `status=draft`, and Testagram can fetch that exact post.
3. **Reference discovery:** image references and either direct Blogger video URLs or native video embeds are extracted from the saved post.
4. **Origin verification:** direct media URLs pass HTTPS host validation, MIME/signature checks, and video byte-range checks. Native video embeds are separately classified.
5. **Testagram registration:** verified references are registered against the correct member and connected blog without copying binary media.
6. **Client acceptance:** the registered image renders and the video plays/seeks on supported Android and desktop browsers. A native video embed must be rendered as an embed, not fed into a direct-file video element.
7. **Persistence observation:** repeat the read-only fetch and media checks later to establish that the references remain available over time. This is an observation, not a guarantee of indefinite durability.

Keep `POST /api/media/upload` fail-closed. Do not enable direct Testagram binary upload, claim encrypted media storage through Blogger, or change production deployment based only on unit tests or a successful draft sync. If a test fails, preserve the draft for inspection and record the exact Blogger HTTP status, response class, media host, MIME type, and verification stage without exposing tokens or private content.

## Architectural invariants

- Blogger remains the public media host for this integration.
- Blogger API v3 is used only for documented post and metadata operations.
- Testagram's draft-sync is post-upload import/registration, not pre-upload scanning.
- D1 stores ownership and media metadata, never media bytes.
- No permanent binary staging in Cloudflare Cache API, R2, Worker temporary objects, D1, GitHub artifacts, or another intermediary.
- Do not label ordinary Blogger-hosted public media as end-to-end encrypted. Legacy/public Blogger media is plaintext at the hosting provider.
- If a future direct upload mechanism is considered, require a specific documented Google endpoint and isolated live acceptance evidence before implementation. Do not rely on undocumented private editor endpoints or inferred multipart behavior.
