# Blogger media-ingestion validation

## Why this probe exists

Testagram keeps Blogger as the canonical binary-media store. The public Blogger API reference documents `posts.insert` with a Posts resource. The generated Blogger client libraries also expose generic upload-protocol/media-upload helpers on the insert request. That is a lead worth testing, not proof that Blogger accepts binary media for this method.

This probe tests the candidate Google multipart upload protocol on a dedicated, non-production Blogger blog. It does not change the application upload endpoint or enable local-file publishing.

## Safety requirements

- Create a separate Blogger test blog owned by the same Google account used for the OAuth credentials.
- Never set `BLOGGER_TEST_BLOG_ID` to the production blog ID.
- Use small, non-sensitive image and video fixtures.
- Use OAuth credentials with the Blogger scope. Keep all secrets in environment variables or a secret manager; never commit them.
- The script creates unpublished draft posts. Inspect the test blog and remove drafts manually, or use `--cleanup-posts` after the run. Deleting a draft does not prove Blogger has deleted its underlying media bytes.
- Run image and video probes independently. A successful image upload does not prove video upload support.

## Run

```bash
export BLOGGER_TEST_BLOG_ID="numeric-id-of-dedicated-test-blog"
export BLOGGER_CLIENT_ID="..."
export BLOGGER_CLIENT_SECRET="..."
export BLOGGER_REFRESH_TOKEN="..."

python3 scripts/test_blogger_media_ingestion.py --image ./fixtures/test-image.jpg
python3 scripts/test_blogger_media_ingestion.py --video ./fixtures/test-video.mp4
```

To delete only the draft post created by each probe after the readback:

```bash
python3 scripts/test_blogger_media_ingestion.py --image ./fixtures/test-image.jpg --cleanup-posts
```

## Pass criteria

Each media type passes only if all of these are true:

1. Blogger accepts the multipart request and returns a post ID.
2. The post can be fetched back using the Blogger API.
3. The fetched post content contains a permanent HTTPS URL on a Blogger media host.
4. The media URL can be fetched independently and returns the expected content type and non-empty bytes.
5. The media remains readable after the draft post is closed/deleted and after a delay.

The current script checks steps 1–4: it fetches each returned Blogger media URL with a byte-range request and verifies a non-empty response and image/video Content-Type. Step 5 (continued availability after a delay and after draft cleanup) still requires a separate delayed readback check. If the endpoint rejects the multipart request, does not return a Blogger media URL, or the URL fails byte/MIME verification, mark this candidate unsupported and retain the Blogger native editor workflow. Do not silently route bytes into R2 or make Cloudflare staging permanent.

## Architecture after proof

Only after both image and video have passed should the team implement the application bridge. Prefer streaming from the authenticated browser to a short-lived Cloudflare staging object only if direct streaming to the Blogger ingestion endpoint is unsuitable. Bind every staged upload to an authenticated owner, connected blog, upload ID, content hash, declared MIME type and strict byte limit. Expire abandoned uploads; retry idempotently; delete staged bytes only after the Blogger URL has been read back and verified. D1 stores only ownership and media metadata, never binary media.
