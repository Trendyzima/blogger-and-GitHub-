# Testagram Blogger Media Bridge

**Status:** Native Blogger media ingestion is the supported path. Testagram-side binary upload is disabled. Encrypted binary storage through Blogger API v3 is not established.

## Google-supported boundary

Blogger's documented API v3 `posts.insert` operation creates a post from a JSON `Post` resource. Its documented request body is a post resource containing HTML content and metadata; the method reference does not document a binary media-upload operation. See Google's [posts.insert reference](https://developers.google.com/blogger/docs/3.0/reference/posts/insert), [Posts resource](https://developers.google.com/blogger/docs/3.0/reference/posts), and [Blogger API guide](https://developers.google.com/blogger/docs/3.0/using).

Blogger's own editor supports uploading images and videos from a user's device and managing uploaded videos. That is a Blogger product capability, not proof that the same binary-ingestion path is exposed by Blogger API v3. Google's help also says uploaded images may be compressed/optimized and cannot currently be stored in original quality. See [Add images & videos to your blog](https://support.google.com/blogger/answer/41641).

Therefore:
- Use Blogger's native editor / media manager to ingest media.
- Use Blogger API v3 for documented post, draft, and metadata operations.
- Do not send raw media bytes to `posts.insert` using an assumed multipart protocol.
- Do not claim byte-for-byte encrypted-object storage or encrypted video playback through Blogger.
- Do not loosen image/video signature checks to make ciphertext look like normal media.

## Current Testagram behavior

1. The Testagram local file picker creates a local preview only. It does not upload the selected file.
2. `POST /api/media/upload` remains blocked with HTTP 410; plaintext uploads are not accepted.
3. The legacy `POST /api/upload` route returns HTTP 501 and explains that the documented API does not establish binary ingestion.
4. A signed-in member can use Blogger's own editor to upload the media to a connected blog and save it in a Blogger draft.
5. `POST /api/media/draft-sync` accepts the connected `blogId` and saved Blogger `postId`, checks blog ownership, reads the post through Blogger API v3, discovers Blogger-hosted image/video references, verifies direct image/video URLs, recognizes Blogger-native video embeds, and registers verified references in Testagram's media library. It does not copy media bytes.
6. A direct video reference is registered only if its Blogger URL passes the current video MIME/signature and byte-range checks. A Blogger-native video player reference is recorded as `video/x-blogger-embed`; it must be rendered as a native embed, not passed to the direct MP4 proxy.
7. Normal post publication uses the documented Blogger post resource and references media already ingested by Blogger.

## Important limits

- Draft synchronization is an import/registration step, not an upload operation. `binaryCopied:false` is intentional.
- A successful registration proves the URL passed the current retrieval checks; it does not prove long-term durability, universal playback across browsers, or end-to-end encryption.
- Blogger image optimization can change image bytes. Do not use native image ingestion as a ciphertext transport.
- Native video embeds are not direct video files and cannot be decrypted by Testagram's E2EE client.
- Existing Blogger media is legacy plaintext media. The current encryption gate must prevent attaching it to a feature that promises E2EE.
- The Testagram composer still needs a complete, tested member-facing workflow to create a Blogger draft, synchronize its media, select the verified asset, and publish the referencing Testagram post. Do not represent that end-to-end UX as complete until browser acceptance proves it.

## Acceptance boundary

A media feature is complete only when a member can upload through Blogger's supported editor, synchronize the saved draft, select the verified image/video in Testagram, publish a Blogger post that references it, and then retrieve/render/play it from the published Testagram feed on supported desktop and Android browsers.

Encrypted media is a separate, unapproved storage capability. Before any encrypted attachment implementation uses Blogger as its binary store, Google behavior must be proven with an isolated non-production compatibility test, including exact readback bytes, digest, delayed retrieval, and video playback behavior. A passing experiment would still be evidence of observed compatibility, not a documented Google API guarantee.
