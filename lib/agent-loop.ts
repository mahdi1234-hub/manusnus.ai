import type { Sandbox } from "@e2b/desktop";
import OpenAI from "openai";
import {
  getCerebrasClient,
  CEREBRAS_MODEL,
  getOpenAIVisionClient,
  OPENAI_VISION_MODEL,
} from "./cerebras";
import { AGENT_SYSTEM_PROMPT } from "./prompts";
import type { AgentAction, AgentEvent } from "./types";

const MAX_STEPS = 40;
const STEP_WAIT_MS = 1200;
const MAX_OBSERVATION_CHARS = 4000;

type ChatMessage = OpenAI.Chat.Completions.ChatCompletionMessageParam;

function parseAction(raw: string): AgentAction {
  const trimmed = raw.trim();
  const fenced = trimmed.match(/```(?:json)?\s*([\s\S]*?)```/i);
  const jsonText = fenced ? fenced[1] : trimmed;

  let candidate = jsonText;
  const firstBrace = jsonText.indexOf("{");
  const lastBrace = jsonText.lastIndexOf("}");
  if (firstBrace !== -1 && lastBrace !== -1 && lastBrace > firstBrace) {
    candidate = jsonText.slice(firstBrace, lastBrace + 1);
  }

  const parsed = JSON.parse(candidate) as AgentAction;
  if (!parsed.action) {
    throw new Error("Model response missing `action` field.");
  }
  if (!parsed.reasoning) parsed.reasoning = "(no reasoning provided)";
  return parsed;
}

async function screenshotBase64(desktop: Sandbox): Promise<string> {
  const bytes = await desktop.screenshot();
  return Buffer.from(bytes).toString("base64");
}

function actionDetails(a: AgentAction): string {
  switch (a.action) {
    case "click":
    case "double_click":
    case "right_click":
      return typeof a.x === "number" && typeof a.y === "number"
        ? `(${a.x}, ${a.y})`
        : "";
    case "type":
      return a.text ? JSON.stringify(a.text) : "";
    case "press":
      return a.key ?? "";
    case "key_combo":
      return a.keys ?? "";
    case "scroll":
      return `${a.direction ?? "down"} x${a.amount ?? 3}`;
    case "goto":
      return a.url ?? "";
    case "shell":
      return a.command ?? "";
    case "read_file":
    case "write_file":
      return a.path ?? "";
    case "wait":
      return `${a.seconds ?? 2}s`;
    default:
      return "";
  }
}

function truncate(s: string, n = MAX_OBSERVATION_CHARS): string {
  if (s.length <= n) return s;
  return s.slice(0, n) + `\n… [truncated ${s.length - n} chars]`;
}

/**
 * Gathers a textual description of the desktop state for models that cannot
 * see images. Uses standard X11 tooling (wmctrl / xdotool) which is preinstalled
 * on the E2B desktop template. Best-effort — failures are swallowed.
 */
async function describeDesktop(desktop: Sandbox): Promise<string> {
  const run = async (cmd: string): Promise<string> => {
    try {
      const r = await desktop.commands.run(cmd, { timeoutMs: 5_000 });
      return (r.stdout ?? "").trim();
    } catch {
      return "";
    }
  };
  const [windows, active, pointer] = await Promise.all([
    run("wmctrl -l 2>/dev/null | head -n 20"),
    run("xdotool getactivewindow getwindowname 2>/dev/null"),
    run("xdotool getmouselocation 2>/dev/null"),
  ]);
  const parts: string[] = [];
  if (active) parts.push(`Active window: ${active}`);
  if (pointer) parts.push(`Pointer: ${pointer}`);
  if (windows) parts.push(`Windows:\n${windows}`);
  if (parts.length === 0) return "(desktop state unavailable)";
  return parts.join("\n");
}

async function executeAction(
  desktop: Sandbox,
  action: AgentAction
): Promise<{ observation?: string }> {
  switch (action.action) {
    case "click":
      if (typeof action.x === "number" && typeof action.y === "number") {
        await desktop.leftClick(action.x, action.y);
      }
      return {};
    case "double_click":
      if (typeof action.x === "number" && typeof action.y === "number") {
        await desktop.doubleClick(action.x, action.y);
      }
      return {};
    case "right_click":
      if (typeof action.x === "number" && typeof action.y === "number") {
        await desktop.rightClick(action.x, action.y);
      }
      return {};
    case "type":
      if (typeof action.text === "string") {
        await desktop.write(action.text);
      }
      return {};
    case "press":
      if (typeof action.key === "string") {
        await desktop.press(action.key);
      }
      return {};
    case "key_combo":
      if (typeof action.keys === "string") {
        await desktop.press(action.keys.split("+").map((k) => k.trim()));
      }
      return {};
    case "scroll":
      await desktop.scroll(action.direction ?? "down", action.amount ?? 3);
      return {};
    case "goto":
      if (typeof action.url === "string" && action.url) {
        try {
          await desktop.launch("google-chrome", action.url);
        } catch {
          // fallback: keyboard shortcut to focus the address bar
          await desktop.press(["ctrl", "l"]);
          await desktop.write(action.url);
          await desktop.press("Return");
        }
      }
      return {};
    case "shell": {
      if (!action.command) return { observation: "(no command provided)" };
      try {
        const res = await desktop.commands.run(action.command, {
          timeoutMs: 30_000,
        });
        const stdout = res.stdout ?? "";
        const stderr = res.stderr ?? "";
        const exit = res.exitCode;
        return {
          observation: truncate(
            `$ ${action.command}\nexit=${exit}\n--- stdout ---\n${stdout}\n--- stderr ---\n${stderr}`
          ),
        };
      } catch (err) {
        return {
          observation: `shell error: ${(err as Error).message}`,
        };
      }
    }
    case "read_file": {
      if (!action.path) return { observation: "(no path provided)" };
      try {
        const data = await desktop.files.read(action.path);
        const text = typeof data === "string" ? data : String(data);
        return { observation: truncate(`FILE ${action.path}:\n${text}`) };
      } catch (err) {
        return { observation: `read_file error: ${(err as Error).message}` };
      }
    }
    case "write_file": {
      if (!action.path) return { observation: "(no path provided)" };
      try {
        await desktop.files.write(action.path, action.content ?? "");
        return {
          observation: `wrote ${action.content?.length ?? 0} bytes to ${action.path}`,
        };
      } catch (err) {
        return { observation: `write_file error: ${(err as Error).message}` };
      }
    }
    case "wait":
      await new Promise((r) => setTimeout(r, (action.seconds ?? 2) * 1000));
      return {};
    case "done":
      return {};
  }
}

interface LLMBinding {
  client: OpenAI;
  model: string;
  provider: "openai" | "cerebras";
}

function selectLLM(): LLMBinding {
  // Prefer OpenAI when an OPENAI_API_KEY is provided — it gives the agent
  // real vision. Otherwise fall back to Cerebras (fast, but possibly text-only).
  const openai = getOpenAIVisionClient();
  if (openai) {
    return { client: openai, model: OPENAI_VISION_MODEL, provider: "openai" };
  }
  return {
    client: getCerebrasClient(),
    model: CEREBRAS_MODEL,
    provider: "cerebras",
  };
}

function isVisionUnsupportedError(err: unknown): boolean {
  const e = err as { status?: number; message?: string };
  const msg = (e?.message ?? "").toLowerCase() || String(err).toLowerCase();
  // Providers reject multimodal content with inconsistent error shapes
  // (sometimes 400 with a clear message, sometimes 422 with no body at all).
  // Treat a 4xx other than auth (401/403/404) and transient codes (408/425/429)
  // as a vision-content rejection worth falling back on.
  const isClient4xx =
    typeof e?.status === "number" &&
    e.status >= 400 &&
    e.status < 500 &&
    e.status !== 401 &&
    e.status !== 403 &&
    e.status !== 404 &&
    e.status !== 408 &&
    e.status !== 425 &&
    e.status !== 429;
  return (
    msg.includes("image_url") ||
    msg.includes("only 'text' content type") ||
    msg.includes("wrong_api_format") ||
    msg.includes("does not support image") ||
    msg.includes("multimodal") ||
    msg.includes("unsupported content") ||
    isClient4xx
  );
}

function isTransientError(err: unknown): boolean {
  const e = err as { status?: number; message?: string };
  const msg = (e?.message ?? "").toLowerCase();
  if (typeof e?.status === "number") {
    if (e.status === 408 || e.status === 425 || e.status === 429) return true;
    if (e.status >= 500 && e.status < 600) return true;
  }
  return (
    msg.includes("rate limit") ||
    msg.includes("too many requests") ||
    msg.includes("econnreset") ||
    msg.includes("etimedout") ||
    msg.includes("fetch failed")
  );
}

function retryDelayMs(err: unknown, attempt: number): number {
  const e = err as { headers?: Record<string, string>; message?: string };
  const header =
    e?.headers?.["retry-after"] || e?.headers?.["Retry-After"] || "";
  const retryAfter = Number.parseFloat(String(header));
  if (Number.isFinite(retryAfter) && retryAfter > 0) {
    return Math.min(retryAfter * 1000, 20_000);
  }
  // Exponential backoff with jitter: 1s, 2s, 4s (capped at 10s).
  const base = Math.min(1000 * 2 ** (attempt - 1), 10_000);
  return base + Math.floor(Math.random() * 500);
}

async function createCompletionWithRetry(
  client: OpenAI,
  params: OpenAI.Chat.Completions.ChatCompletionCreateParamsNonStreaming,
  maxAttempts = 4
): Promise<OpenAI.Chat.Completions.ChatCompletion> {
  let lastErr: unknown;
  for (let attempt = 1; attempt <= maxAttempts; attempt += 1) {
    try {
      return await client.chat.completions.create(params);
    } catch (err) {
      lastErr = err;
      if (attempt >= maxAttempts || !isTransientError(err)) throw err;
      await new Promise((r) => setTimeout(r, retryDelayMs(err, attempt)));
    }
  }
  throw lastErr;
}

function isModelNotFoundError(err: unknown): boolean {
  const e = err as { status?: number; code?: string; message?: string };
  const msg = (e?.message ?? "").toLowerCase();
  return (
    e?.status === 404 ||
    e?.code === "model_not_found" ||
    msg.includes("does not exist") ||
    msg.includes("do not have access")
  );
}

export async function* runAgentLoop(
  desktop: Sandbox,
  task: string
): AsyncGenerator<AgentEvent> {
  let llm: LLMBinding;
  try {
    llm = selectLLM();
  } catch (err) {
    yield { type: "error", message: (err as Error).message };
    return;
  }

  let vision = true; // becomes false after a vision-unsupported error

  yield {
    type: "system",
    message: `Cloud desktop ready. Agent is online (${llm.provider}:${llm.model}).`,
  };

  const history: ChatMessage[] = [
    { role: "system", content: AGENT_SYSTEM_PROMPT },
    {
      role: "user",
      content: `TASK:\n${task}\n\nYou will now receive the first desktop observation. Decide the first action.`,
    },
  ];

  let step = 0;
  let pendingObservation: string | null = null;

  while (step < MAX_STEPS) {
    step += 1;

    let shot = "";
    try {
      shot = await screenshotBase64(desktop);
    } catch (err) {
      yield {
        type: "error",
        message: `Screenshot failed: ${(err as Error).message}`,
      };
      return;
    }

    const observationPreamble = pendingObservation
      ? `Observation from previous action:\n${pendingObservation}\n\n`
      : "";
    pendingObservation = null;

    // Build the user turn. If vision is available, attach the screenshot as
    // image content. If not, attach a textual description of the desktop
    // derived from wmctrl / xdotool so the model still has situational context.
    let turn: ChatMessage;
    if (vision) {
      turn = {
        role: "user",
        content: [
          {
            type: "text",
            text: `${observationPreamble}Step ${step}. Attached screenshot is the current screen state (1280x720). Decide ONE next JSON action.`,
          },
          {
            type: "image_url",
            image_url: { url: `data:image/png;base64,${shot}` },
          },
        ],
      };
    } else {
      const desc = await describeDesktop(desktop);
      turn = {
        role: "user",
        content:
          `${observationPreamble}Step ${step}. Your model cannot see images; here is a textual description of the desktop (1280x720):\n` +
          `${desc}\n\n` +
          `Prefer "shell", "read_file", "write_file", and "goto" actions since you are operating blind. Decide ONE next JSON action.`,
      };
    }

    history.push(turn);

    let raw = "";
    try {
      const completion = await createCompletionWithRetry(llm.client, {
        model: llm.model,
        temperature: 0.1,
        max_tokens: 400,
        messages: history,
      });
      raw = completion.choices[0]?.message?.content ?? "";
    } catch (err) {
      if (vision && isVisionUnsupportedError(err)) {
        // Model cannot handle images — drop the image turn and retry
        // in text-only mode for the rest of the session.
        vision = false;
        history.pop();
        step -= 1;
        yield {
          type: "system",
          message: `Model \`${llm.model}\` does not support images. Switching to text-only desktop observations.`,
        };
        continue;
      }
      if (isModelNotFoundError(err)) {
        yield {
          type: "error",
          message:
            `Model \`${llm.model}\` is not accessible with the configured API key ` +
            `(${llm.provider}). Set CEREBRAS_MODEL to a model your Cerebras plan supports ` +
            `(e.g. "qwen-3-235b-a22b-instruct-2507" or "llama3.1-8b") or provide an ` +
            `OPENAI_API_KEY to use OpenAI for vision.`,
        };
        return;
      }
      if (isTransientError(err)) {
        const e = err as { status?: number };
        yield {
          type: "error",
          message:
            e?.status === 429
              ? `Cerebras rate-limited this request after ${4} retries. Wait a few seconds and try again, or upgrade your Cerebras plan.`
              : `LLM request failed (transient): ${(err as Error).message}. Try again shortly.`,
        };
        return;
      }
      yield {
        type: "error",
        message: `LLM request failed: ${(err as Error).message}`,
      };
      return;
    }

    let action: AgentAction;
    try {
      action = parseAction(raw);
    } catch (err) {
      history.push({ role: "assistant", content: raw || "(empty)" });
      history.push({
        role: "user",
        content: `Your previous response was not valid JSON (${
          (err as Error).message
        }). Respond with ONLY a single JSON object.`,
      });
      continue;
    }

    history.push({ role: "assistant", content: JSON.stringify(action) });

    yield {
      type: "action",
      step,
      action: action.action,
      reasoning: action.reasoning,
      details: actionDetails(action),
      screenshot: shot,
    };

    if (action.action === "done") {
      const finalAnswer =
        (typeof action.message === "string" && action.message.trim()) ||
        (typeof action.text === "string" && action.text.trim()) ||
        action.reasoning ||
        "Task completed.";
      yield { type: "done", step, message: finalAnswer };
      return;
    }

    let obs: string | undefined;
    try {
      const result = await executeAction(desktop, action);
      obs = result.observation;
    } catch (err) {
      yield {
        type: "error",
        message: `Action execution failed: ${(err as Error).message}`,
      };
      return;
    }

    if (obs) {
      pendingObservation = obs;
      yield { type: "observation", step, message: obs };
    }

    await new Promise((r) => setTimeout(r, STEP_WAIT_MS));
  }

  yield {
    type: "error",
    message: `Reached max step limit (${MAX_STEPS}) without completing task.`,
  };
}
