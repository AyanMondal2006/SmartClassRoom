import { env } from "../config/env.js";
import { ApiError, assert } from "../utils/errors.js";

const openAI = "https://api.openai.com/v1";
const groq = "https://api.groq.com/openai/v1";
export const isGroq = () => env.aiBaseUrl === groq;

// Keep the app's Responses format internally. Use Groq's strict Chat
// Completions schemas for resume operations and evidence citations.
function groqBody(payload) {
  assert(
    !payload.tools && typeof payload.input === "string",
    503,
    "This feature requires an OpenAI connection.",
  );
  const format = payload.text?.format;
  let response_format = format;
  if (format?.type === "json_schema") {
    const { type, ...json_schema } = format;
    response_format = { type, json_schema };
  }
  const oss = payload.model.startsWith("openai/gpt-oss-");
  return {
    model: payload.model,
    messages: [
      { role: "system", content: payload.instructions },
      { role: "user", content: payload.input },
    ],
    response_format,
    ...(oss && { reasoning_effort: "low", include_reasoning: false }),
    max_completion_tokens: payload.max_output_tokens,
  };
}

export async function requestAI(payload, path = "responses") {
  const key = process.env.OPENAI_API_KEY;
  const useGroq = isGroq();
  assert(
    key &&
      (useGroq || env.aiBaseUrl === openAI) &&
      (!key.startsWith("gsk_") || useGroq) &&
      (!key.startsWith("sk-") || !useGroq),
    503,
    "Check AI_BASE_URL and the provider key in server/.env.",
  );
  assert(
    !useGroq || path === "responses",
    503,
    "Embeddings require an OpenAI connection.",
  );
  const body = useGroq ? groqBody(payload) : payload;
  const provider = useGroq ? "Groq" : "OpenAI";
  try {
    const response = await fetch(
      env.aiBaseUrl + "/" + (useGroq ? "chat/completions" : path),
      {
        method: "POST",
        headers: {
          Authorization: "Bearer " + key,
          "Content-Type": "application/json",
        },
        signal: AbortSignal.timeout(25000),
        redirect: "error",
        body: JSON.stringify(body),
      },
    );
    if (!response.ok) {
      const message = {
        400: "rejected the request. Check AI_MODEL or shorten your message.",
        401: "rejected the API key. Update the server key and restart.",
        403: "denied access. Check model permissions.",
        404: "could not find the model. Check AI_MODEL.",
        413: "received too much text. Try a shorter excerpt.",
        429: "reached its usage limit. Wait and retry or shorten your message.",
      }[response.status];
      throw new ApiError(
        response.status === 429 ? 429 : 503,
        provider + " " + (message || "is unavailable. Please retry shortly."),
      );
    }
    const result = await response.json();
    if (!useGroq) return result;
    const choice = result.choices?.[0];
    const text = choice?.message?.content;
    assert(
      typeof text === "string" &&
        text.trim() &&
        choice.finish_reason !== "length",
      502,
      "Groq returned an incomplete answer. Try a shorter question.",
    );
    return {
      output: [{ type: "message", content: [{ type: "output_text", text }] }],
      usage: {
        ...result.usage,
        output_tokens: result.usage?.completion_tokens,
      },
    };
  } catch (error) {
    if (error instanceof ApiError) throw error;
    throw new ApiError(
      503,
      "Could not reach " +
        provider +
        ". Check the server connection and retry.",
    );
  }
}

export function answerText(result) {
  const text = (result.output || [])
    .flatMap((item) => item.content || [])
    .filter((c) => c.type === "output_text")
    .map((c) => c.text)
    .join("")
    .trim();
  assert(text, 502, "The AI provider returned no answer. Please retry.");
  return text;
}
