import { Sandbox } from "@e2b/desktop";

export interface SandboxInfo {
  sandboxId: string;
  streamUrl: string;
}

/**
 * Create a fresh E2B desktop sandbox and start its livestream.
 *
 * The sandbox is NOT tracked in-memory on the server — on serverless platforms
 * (Vercel) different API invocations land on different lambda containers, so
 * an in-memory map would not survive the hop from `/api/sandbox` to `/api/agent`.
 * Instead we return the E2B-provided `sandboxId`; callers pass it back to
 * `/api/agent`, which re-attaches via `Sandbox.connect(sandboxId)`.
 */
export async function createSandbox(): Promise<SandboxInfo> {
  if (!process.env.E2B_API_KEY) {
    throw new Error("E2B_API_KEY is not set.");
  }

  const desktop = await Sandbox.create({
    resolution: [1280, 720],
    dpi: 96,
    timeoutMs: 60 * 60 * 1000,
  });

  await desktop.stream.start({ requireAuth: true });
  const authKey = desktop.stream.getAuthKey();
  const streamUrl = desktop.stream.getUrl({ authKey });

  // Best-effort: launch Chrome so the user has something to watch.
  // If this fails we still return the stream URL.
  try {
    await desktop.launch("google-chrome");
  } catch {
    /* ignore */
  }

  return { sandboxId: desktop.sandboxId, streamUrl };
}

/**
 * Reconnect to an existing sandbox by its E2B sandbox id. Safe to call from
 * a different serverless invocation than the one that created the sandbox.
 */
export async function getSandbox(sandboxId: string): Promise<Sandbox> {
  if (!process.env.E2B_API_KEY) {
    throw new Error("E2B_API_KEY is not set.");
  }
  return await Sandbox.connect(sandboxId);
}

export async function killSandbox(sandboxId: string): Promise<void> {
  try {
    await Sandbox.kill(sandboxId);
  } catch {
    /* ignore */
  }
}
