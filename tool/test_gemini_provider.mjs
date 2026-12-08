import assert from "node:assert/strict";
import { generateGeminiText } from "../worker/gemini.ts";

const originalFetch = globalThis.fetch;
try {
  let request;
  globalThis.fetch = async (url, init) => {
    request = { url: String(url), init };
    return new Response(JSON.stringify({
      candidates: [{ content: { parts: [{ text: "A clearer draft." }] }, finishReason: "STOP" }],
      usageMetadata: { promptTokenCount: 20, candidatesTokenCount: 8 },
    }), { status: 200, headers: { "content-type": "application/json" } });
  };
  const result = await generateGeminiText("test-secret", "gemini-flash-latest", "Preserve meaning.", "Draft text");
  assert.equal(result.text, "A clearer draft.");
  assert.equal(result.model, "gemini-flash-latest");
  assert.equal(request.init.headers["x-goog-api-key"], "test-secret");
  assert.match(request.url, /models\/gemini-flash-latest:generateContent$/);
  const sent = JSON.parse(request.init.body);
  assert.equal(sent.systemInstruction.parts[0].text, "Preserve meaning.");
  assert.equal(sent.contents[0].parts[0].text, "Draft text");

  globalThis.fetch = async () => new Response(JSON.stringify({ error: { message: "sensitive provider diagnostic" } }), { status: 403 });
  await assert.rejects(
    () => generateGeminiText("test-secret", "gemini-flash-latest", "instruction", "draft"),
    (error) => error instanceof Error && !error.message.includes("sensitive provider diagnostic"),
  );
} finally {
  globalThis.fetch = originalFetch;
}
console.log("Gemini provider authentication, request contract and error privacy tests passed.");
