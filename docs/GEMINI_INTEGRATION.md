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
