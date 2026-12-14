import { ApiError, assert } from "../utils/errors.js";

export async function generateGemini({
  instruction,
  parts,
  directVideo = false,
  generationConfig,
}) {
  assert(
    process.env.GEMINI_API_KEY?.trim(),
    503,
    "Gemini is unavailable. Configure GEMINI_API_KEY on the server and restart it.",
  );
  const model = process.env.GEMINI_MODEL || "gemini-3.1-flash-lite";
  const result = await fetch(
    "https://generativelanguage.googleapis.com/v1beta/models/" +
      encodeURIComponent(model) +
      ":generateContent",
    {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "x-goog-api-key": process.env.GEMINI_API_KEY,
      },
      redirect: "error",
      signal: AbortSignal.timeout(directVideo ? 65000 : 25000),
      body: JSON.stringify({
        systemInstruction: { parts: [{ text: instruction }] },
        contents: [{ role: "user", parts }],
        ...(generationConfig && { generationConfig }),
      }),
    },
  ).catch((err) => {
    throw new ApiError(
      503,
      err.name === "TimeoutError"
        ? "Gemini timed out. Try a shorter request."
        : "Could not reach Gemini. Check the server connection and retry.",
    );
  });
  const body = await result.json().catch(() => null);
  if (!result.ok) {
    const invalidKey = body?.error?.details?.some(
      (d) => d.reason === "API_KEY_INVALID",
    );
    const messages = {
      400: directVideo
        ? "Gemini could not read this YouTube video. Try a public video or paste its transcript."
        : "Gemini rejected the input. Try a shorter request or check the file format.",
      401: "Gemini rejected the API key. Check GEMINI_API_KEY on the server.",
      403: "Gemini denied access. Check the key restrictions and project permissions.",
      404: "Gemini model unavailable for this project. Update GEMINI_MODEL in server/.env and restart the server.",
      429: "Gemini reached a rate or quota limit. Check usage in Google AI Studio and retry later.",
    };
    throw new ApiError(
      result.status === 429 ? 429 : 503,
      messages[invalidKey ? 401 : result.status] ||
        "Gemini is temporarily unavailable. Please try again later.",
    );
  }
  assert(
    !body?.promptFeedback?.blockReason,
    422,
    "Gemini declined this input. Try a different source.",
  );
  const output = body?.candidates?.[0]?.content?.parts
    ?.filter((p) => !p.thought)
    ?.map((p) => p.text || "")
    .join("");
  assert(
    output?.trim(),
    502,
    directVideo
      ? "Gemini returned no video summary. Try a public video or paste its transcript."
      : "Gemini returned no text. Please rephrase the request.",
  );
  return { text: output, model, usage: body.usageMetadata };
}
