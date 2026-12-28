# Gemini integration

Testagram uses Google's Gemini Developer API as a server-side AI provider. The Worker owns authentication, request validation, rate limiting and provider calls; browser clients never receive the Gemini API key.

## Activate the provider

1. Create a Gemini API key in Google AI Studio: https://aistudio.google.com/app/apikey
2. From the Testagram Worker deployment environment, set the secret:

   ```sh
   npx wrangler secret put GEMINI_API_KEY
   ```

3. Deploy the Worker after the integration branch is merged. The model alias is configured by `GEMINI_MODEL` in `wrangler.toml` and can be changed to a model enabled for the Google project.
4. Test the authenticated creator-assist endpoint from the composer.

Do not put the key in Vite variables, source files, GitHub Actions, client-side configuration or commit history. Rotate the key immediately if it is exposed.

## Current capabilities

Authenticated creators can ask Gemini to improve a draft or suggest hashtags. The API supports caption writing, summarization and translation tasks for subsequent UI activation. Drafts are sent only when the creator explicitly requests assistance. Testagram does not persist prompt text or generated responses in D1.

## Safeguards

- Requires a valid Testagram session and same-origin write request.
- Enforces per-account rate limiting, request size and content-length limits.
- Sends only the draft fields needed for the selected task.
- Uses a server-side API key and a bounded generation token budget.
- Does not publish, modify Blogger content, or perform account actions.
- Provider error bodies are not returned to the browser or logged.
- A missing key returns a safe configuration message; the composer draft remains intact.

## Next integration stage

Feed enrichment will use a separate bounded, cached pipeline with explicit data minimization and evaluation. Gemini must not rank users directly, override mutes or safety controls, or interrupt an active reading/video session. Testagram's ranking engine remains the final authority.

## Gemini-assisted personalized feeds

Gemini supplies bounded semantic subject annotations for public posts already eligible for the signed-in member's feed. The client submits at most 18 records per batch containing a short title, public labels and (for Blogger posts) a short plain-text excerpt. The same path supports eligible public Fediverse posts. No member profile, private content, direct messages, GPS, engagement history or account identifier is sent for topic classification.

The Worker validates each annotation and caches it in D1 using a SHA-256 key derived only from normalized public content. Cache entries expire after seven days and expired entries are pruned during cache reads. Cache hits do not call Gemini or consume the per-member provider rate limit. The browser keeps a bounded local annotation cache to avoid repeat requests during a session.

Gemini does not choose post order or generate a member profile. The deterministic Testagram ranker gives AI-derived subjects a small affinity only when they match topics the member explicitly follows or has meaningfully engaged with. Sustained visible reading contributes a creator signal after eight seconds and a topic signal after five seconds in the recent exposure window. Brief impressions do not create interests. Existing mute, block, not-interested, privacy, freshness and creator/topic diversity controls remain authoritative. The Following view remains chronological.

If Gemini is unavailable, rate-limited or returns invalid annotations, the feed continues using the existing deterministic signals. AI enrichment is optional and never blocks feed rendering or refresh.

## Cross-device feed learning

Explicit “not interested” feedback and media preferences now synchronize through the authenticated `/api/feed-learning` endpoint and the account-owned `user_feed_learning` row. Reading signals are stored as per-author and per-topic timestamps, returned to ranking only while they are recent, and pruned after seven days. Reading history in browser storage is partitioned by Testagram account, so one signed-in account cannot inherit another account's exposure profile on a shared device.

Only the compact author/topic signal summary is synchronized. It is not sent to Gemini. Gemini continues to receive public post metadata only, and its shared semantic cache never contains account preferences or reading history.


## Asynchronous ranking evaluation

Gemini topic annotation and live feed ranking remain inside Main. Main does not dispatch Gemini annotation events to Actions Rank and does not require a cross-repository GitHub Personal Access Token. The live feed never waits for Actions Rank. No cross-repository PAT or repository_dispatch bridge is required. Actions Rank webhook publication uses its own repository-scoped GITHUB_TOKEN.

Actions Rank runs its own scheduled quality evaluations against the pinned, read-only Main source. Separately, signed GitHub webhook events are persisted in Main's metadata-only outbox. When the canonical API registry explicitly activates mesh transport, Actions Rank polls the outbox and publishes immutable event identities using its own repository-scoped `GITHUB_TOKEN`. This webhook transport does not carry Gemini prompts, post text, member IDs, private content, OAuth data or raw webhook bodies.

The optional Instabox video-ingestion wake path is a separate VPS control-plane concern. It is not an Actions Rank ranking bridge and must not be described as a cross-repository PAT for feed evaluation.
