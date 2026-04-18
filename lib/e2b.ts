import { Sandbox } from "@e2b/desktop";

// In-memory session -> sandbox map. On serverless (Vercel) this resets
// per cold start; that's acceptable for the reference implementation
// and matches the architecture described in the design doc.
const sessions = new Map<string, Sandbox>();

export interface SandboxInfo {
  sandboxId: string;
  streamUrl: string;
}

export async function createSandbox(sessionId: string): Promise<SandboxInfo> {
  if (!process.env.E2B_API_KEY) {
    throw new Error("E2B_API_KEY is not set.");
  }

  const existing = sessions.get(sessionId);
  if (existing) {
    try {
      await killSandbox(sessionId);
    } catch {
      /* ignore */
    }
  }

  const desktop = await Sandbox.create({
    resolution: [1280, 720],
    dpi: 96,
    timeoutMs: 60 * 60 * 1000,
  });

  await desktop.stream.start({ requireAuth: true });
  const authKey = desktop.stream.getAuthKey();
  const streamUrl = desktop.stream.getUrl({ authKey });

  sessions.set(sessionId, desktop);

  // Best-effort: launch Chrome so the user has something to watch.
  // If this fails we still return the stream URL.
  try {
    await desktop.launch("google-chrome");
  } catch {
    /* ignore */
  }

  return { sandboxId: desktop.sandboxId, streamUrl };
}

export function getSandbox(sessionId: string): Sandbox | undefined {
  return sessions.get(sessionId);
}

export async function killSandbox(sessionId: string): Promise<void> {
  const desktop = sessions.get(sessionId);
  if (!desktop) return;
  sessions.delete(sessionId);
  try {
    await desktop.stream.stop();
  } catch {
    /* ignore */
  }
  try {
    await desktop.kill();
  } catch {
    /* ignore */
  }
}
