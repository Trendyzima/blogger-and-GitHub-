export type GeminiTextResult = { text: string; model: string; promptTokens?: number; outputTokens?: number };

export async function generateGeminiText(
  apiKey: string,
  model: string,
  instruction: string,
  prompt: string,
): Promise<GeminiTextResult> {
  const safeModel = /^[a-zA-Z0-9._-]{1,80}$/.test(model) ? model : "gemini-flash-latest";
  const response = await fetch(
    `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(safeModel)}:generateContent`,
    {
      method: "POST",
      headers: { "content-type": "application/json", "x-goog-api-key": apiKey },
      body: JSON.stringify({
        systemInstruction: { parts: [{ text: instruction }] },
        contents: [{ role: "user", parts: [{ text: prompt }] }],
        generationConfig: { temperature: 0.35, maxOutputTokens: 700 },
      }),
      signal: AbortSignal.timeout(20_000),
    },
  );
  if (!response.ok) {
    // Never expose provider response bodies, which can contain request metadata.
    throw new Error(response.status === 429 || response.status === 503 ? "Gemini is temporarily busy. Please try again shortly." : "Gemini could not complete this request.");
  }
  const payload = await response.json() as {
    candidates?: Array<{ content?: { parts?: Array<{ text?: string }> }; finishReason?: string }>;
    usageMetadata?: { promptTokenCount?: number; candidatesTokenCount?: number };
  };
  const text = (payload.candidates?.[0]?.content?.parts || [])
    .map((part) => typeof part.text === "string" ? part.text : "")
    .join("")
    .trim();
  if (!text || payload.candidates?.[0]?.finishReason === "SAFETY") {
    throw new Error("Gemini did not return usable text for this request.");
  }
  return {
    text: text.slice(0, 8000),
    model: safeModel,
    promptTokens: payload.usageMetadata?.promptTokenCount,
    outputTokens: payload.usageMetadata?.candidatesTokenCount,
  };
}
