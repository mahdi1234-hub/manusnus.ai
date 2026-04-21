import OpenAI from "openai";

// Cerebras exposes an OpenAI-compatible API. Using the OpenAI SDK keeps
// the codebase simple and makes it easy to swap providers later.
export const CEREBRAS_BASE_URL = "https://api.cerebras.ai/v1";

// Primary model used for the agent loop. Defaults to a model that is broadly
// available on Cerebras (Qwen-3 235B). If you have access to a vision-capable
// model on Cerebras (e.g. `llama-4-scout-17b-16e-instruct`), set
// `CEREBRAS_MODEL` to its id and the agent will automatically feed it
// screenshots. When the selected model does not support images, the agent
// falls back to a rich textual desktop observation.
export const CEREBRAS_MODEL =
  process.env.CEREBRAS_MODEL || "qwen-3-235b-a22b-instruct-2507";

// Text-only fast path, used for non-vision reasoning (planning, summaries).
export const CEREBRAS_TEXT_MODEL =
  process.env.CEREBRAS_TEXT_MODEL || "llama3.1-8b";

// Optional OpenAI vision fallback. If OPENAI_API_KEY is set, the agent uses
// this model for the screenshot → action step so it can truly "see" the
// desktop even when the Cerebras plan has no multimodal model.
export const OPENAI_VISION_MODEL =
  process.env.OPENAI_VISION_MODEL || "gpt-4o-mini";

export function getCerebrasClient() {
  const apiKey = process.env.CEREBRAS_API_KEY;
  if (!apiKey) {
    throw new Error(
      "CEREBRAS_API_KEY is not set. Add it to your Vercel project env or .env.local."
    );
  }
  return new OpenAI({
    apiKey,
    baseURL: CEREBRAS_BASE_URL,
  });
}

export function getOpenAIVisionClient(): OpenAI | null {
  const apiKey = process.env.OPENAI_API_KEY;
  if (!apiKey) return null;
  return new OpenAI({ apiKey });
}
