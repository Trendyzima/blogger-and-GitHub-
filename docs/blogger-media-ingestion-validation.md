# Blogger-native media acceptance validation

**Status:** Read-only acceptance probe implemented. A real non-production Blogger upload/readback test still requires a member to upload media through Blogger's own editor and supply the selected draft IDs.

## Purpose and supported boundary

Blogger's native editor is the supported binary upload surface for images and videos. Blogger API v3 is used to list, read and publish posts; the documented `posts.insert` method accepts a Blogger `Post` resource and does not document a method-specific binary upload operation.

Do not test undocumented multipart upload requests, generic generated-client `uploadType` setters, private editor endpoints or browser-cookie replay. Do not use Cloudflare as a temporary media binary store. Testagram's direct binary upload endpoint remains disabled.

## Safety requirements

- Use a dedicated, non-production Blogger test blog owned by the same Google account as the repository's Blogger OAuth credentials.
- Never use the production blog ID.
- Upload one small, non-sensitive image and one short, non-sensitive video manually through Blogger's **Insert image** and **Insert video** controls.
- Save the post as a draft. Do not use a production post or a member's private content as a test fixture.
- The GitHub Actions probe reads one explicitly selected draft and its media URLs. It never uploads, creates, edits, publishes or deletes Blogger content.
- The probe redacts media URL query tokens from output. Never place OAuth credentials, refresh tokens or media-player tokens in logs or test fixtures.
- Do not use real non-consensual intimate imagery or sexual content involving minors as test material. Do not attach suspected illegal imagery to a report or issue.

## Prepare the Blogger test draft

1. Sign in to Blogger using the same Google account connected to Testagram.
2. Open the dedicated test blog.
3. Create a post and upload one image with **Insert image**.
4. Upload one short video with **Insert video**.
5. Save the post as a draft.
6. Copy the numeric blog ID and the draft post ID from Blogger. Do not share OAuth secrets.

Blogger may optimize uploaded images, so byte-for-byte original image retention is not a pass criterion. Google says new image URLs served from `blogger.googleusercontent.com` do not expire; do not infer the same durability guarantee for videos. Blogger-native video posts may contain a `www.blogger.com/video.g?token=…` player iframe rather than a direct MP4 URL.

## Run the read-only GitHub Actions probe

Open **Actions → Verify Blogger-native media draft (read-only)** and run it manually with:
- `test_blog_id`: the dedicated non-production blog's numeric ID.
- `test_post_id`: the saved draft's numeric post ID.

The workflow uses the repository's existing Blogger OAuth secrets. It refuses the configured production blog ID, validates the numeric IDs, calls Blogger `posts.list` with the documented lowercase `status=draft` and `orderBy=updated` values, follows page tokens until the selected post is found, then reads that post and checks it is an unpublished draft. It performs only Blogger API reads and media URL retrievals. There is no cleanup option and no delete operation.

## Pass criteria

The probe passes only if:
1. Google OAuth returns an access token using the existing repository secrets.
2. Blogger returns the exact selected post from the requested blog.
3. The post is an unpublished draft.
4. At least one HTTPS Blogger-hosted image URL is present and its response has a supported image MIME type and matching binary signature.
5. At least one supported Blogger-hosted video reference is present:
   - direct video URL: the origin honors a byte-range request and returns a supported video MIME type/signature; or
   - Blogger-native player iframe: the exact HTTPS `www.blogger.com/video.g` URL returns a readable HTML player response.
6. Output contains only redacted media host/path metadata, never query-token values.
7. The result reports zero writes and zero deletions.

A passing probe verifies only that the selected draft and media references were readable at test time. It does not prove long-term durability, universal playback, Testagram feed rendering, or policy/consent/age compliance.

## Testagram integration acceptance

After the Blogger-side read-only probe:
1. Connect the same test blog in Testagram.
2. Open the composer and select the same blog.
3. Load drafts, select the test post and synchronize it.
4. Confirm the exact image and video references are registered.
5. Select the imported public media and publish a Testagram post.
6. Verify image rendering and native/direct video playback, seeking and range behavior on desktop and Android.
7. Recheck media URL/player reachability after a delay and confirm role-specific Blogger permissions.

The sync process maintains source relationships only for the selected Blogger post. If a reference disappears from a fully verified post, Testagram may mark that post-to-media relationship as removed; it never deletes the Blogger-hosted binary or shared media asset. It does not crawl other Blogger accounts or bulk-delete images.

## Current implementation boundary

- `GET /api/media/blogger-drafts` lists only the connected member's requested Blogger drafts or published posts, without downloading post bodies during discovery.
- `POST /api/media/draft-sync` revalidates the selected post and exact page/status, reads only that post, verifies supported media references and registers metadata.
- `POST /api/media/upload` remains disabled (HTTP 410). Legacy `POST /api/upload` remains disabled (HTTP 501).
- Testagram's local file picker is preview-only. New binary uploads happen in Blogger's editor.
- D1 stores ownership, media metadata and per-post source relationships, never image or video bytes.

Do not claim end-to-end media publishing is production-verified until the real Blogger test and Testagram browser acceptance above have passed.
