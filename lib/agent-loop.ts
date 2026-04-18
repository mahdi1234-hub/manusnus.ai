import type { Sandbox } from "@e2b/desktop";
import OpenAI from "openai";
import { getCerebrasClient, CEREBRAS_MODEL } from "./cerebras";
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

export async function* runAgentLoop(
  desktop: Sandbox,
  task: string
): AsyncGenerator<AgentEvent> {
  yield {
    type: "system",
    message: "Cloud desktop ready. Agent is looking at the screen.",
  };

  const client = getCerebrasClient();
  const history: ChatMessage[] = [
    { role: "system", content: AGENT_SYSTEM_PROMPT },
    {
      role: "user",
      content: `TASK:\n${task}\n\nYou will now receive the first screenshot. Decide the first action.`,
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

    history.push({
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
    });

    let raw = "";
    try {
      const completion = await client.chat.completions.create({
        model: CEREBRAS_MODEL,
        temperature: 0.1,
        max_tokens: 400,
        messages: history,
      });
      raw = completion.choices[0]?.message?.content ?? "";
    } catch (err) {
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
      yield { type: "done", step, message: action.reasoning || "Task completed." };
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
