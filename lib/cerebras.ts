import OpenAI from "openai";

// Cerebras exposes an OpenAI-compatible API. Using the OpenAI SDK keeps
// the codebase simple and makes it easy to swap providers later.
export const CEREBRAS_BASE_URL = "https://api.cerebras.ai/v1";

// Vision-capable model used for the screenshot -> action step. Llama-4 Scout
// on Cerebras is fast (~3k tok/sec) and multimodal, so it can actually "see"
// the desktop. Override via CEREBRAS_MODEL env var.
export const CEREBRAS_MODEL =
  process.env.CEREBRAS_MODEL || "llama-4-scout-17b-16e-instruct";

// Text-only fast path, used for non-vision reasoning (planning, summaries).
export const CEREBRAS_TEXT_MODEL =
  process.env.CEREBRAS_TEXT_MODEL || "llama3.1-8b";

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
