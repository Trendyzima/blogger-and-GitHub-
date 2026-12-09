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
- Account explicitly for delayed media availability after draft cleanup: an upload response and immediate readback do not prove the underlying Blogger media bytes remain durable. The probe must repeat byte/MIME verification after the cleanup delay.
- If no returned media URL passes independent byte/MIME verification, retain the unpublished probe draft for forensic inspection; never delete the only evidence of a failed ingestion attempt.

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

The current script checks the upload/readback steps on every run and checks post-deletion durability when `--cleanup-posts` is enabled: it verifies a non-empty Blogger media response, exact supported MIME type and byte-range behavior, confirms the post is an unpublished draft before deleting it, waits 60 seconds after deletion, then repeats the media byte-range readback. A published or ambiguous post is never deleted by the probe. If the media URL stops working after cleanup, the probe fails and the application upload gate stays closed. If the endpoint rejects the multipart request, does not return a Blogger media URL, or the URL fails byte/MIME verification, mark this candidate unsupported and retain the Blogger native editor workflow. Do not silently route bytes into R2 or make Cloudflare staging permanent.

## Architecture after proof

Only after both image and video have passed should the team implement a direct browser-to-Blogger upload bridge using a documented and verified Blogger endpoint. Do not stage media binaries in Cloudflare Cache API, R2, D1, Worker temporary objects, GitHub artifacts, or another intermediary store. If a secure direct upload path cannot be proven, retain Blogger native upload and URL registration. D1 stores only ownership and media metadata, never binary media.

## Running the isolated GitHub Actions probe

The repository now includes a manual-only workflow at **Actions → Probe Blogger image and video ingestion**. It creates tiny, non-sensitive image and video fixtures on the runner, runs the image and video probes as separate steps, reads each resulting Blogger post back, and independently checks the returned Blogger media URL, MIME type and non-empty byte range.

Before running it:

1. Create a dedicated, non-production Blogger test blog under the same Google account used by the repository's existing `BLOGGER_CLIENT_ID`, `BLOGGER_CLIENT_SECRET` and `BLOGGER_REFRESH_TOKEN` secrets.
2. Copy the test blog's numeric ID from Blogger settings. Do not use the production blog ID.
3. Run the workflow manually and enter that test blog ID. Leave draft cleanup enabled unless you specifically need to inspect the draft posts.

The workflow refuses the production blog ID, never runs on pushes or deployments, and does not expose OAuth tokens. Image and video probes use separate steps and both are attempted even if one fails. The workflow succeeds only when both independently pass. If either fails, keep `POST /api/upload` disabled and continue using Blogger's native upload tools.

A successful run is only the first proof stage. Before enabling the application upload bridge, also verify browser image rendering and real video playback/seek behavior with byte-range requests on mobile and desktop browsers. The application must not treat a successful draft-post response alone as proof that the binary asset is durable.


## Current implementation verification — 9 December 2026

- `worker/blogger-media.ts` now centralizes Blogger-host allow-list validation, HTTPS/credential/port checks, redirect rejection, uncached byte-range origin reads, content-type checks, file-signature checks and optional byte-count reconciliation. Both single and batch registration routes use this verifier before writing metadata.
- Unit tests cover spoofed hosts, insecure URLs, credentials, non-default ports, MIME mismatches, invalid signatures, redirects, byte-count mismatches and video range requirements.
- The frontend and Worker typechecks and production build pass. Existing composer/media-studio tests and video-experience tests pass.
- The `/api/media/upload` candidate route is implemented in the proposed streaming branch but is not deployed until the change is merged and released. In this branch, the browser-to-Worker leg sends the selected file as a raw stream; the Worker wraps that stream in Blogger's candidate multipart/related request without buffering the complete file. The browser's SHA-256 fingerprint is used as an idempotency/reconciliation hint; the Worker independently enforces the declared byte count and file-signature checks.
- No dedicated Blogger test-blog ID has been supplied, so the live Blogger multipart image/video probe has not been run. The candidate upload path is therefore **not yet proven end-to-end**. Do not interpret a successful Worker deployment or unit tests as proof that Blogger accepted, retained, and serves the original media.
