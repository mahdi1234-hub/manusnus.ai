import { NextRequest } from "next/server";
import { getSandbox } from "@/lib/e2b";
import { runAgentLoop } from "@/lib/agent-loop";
import type { AgentEvent } from "@/lib/types";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 300;

function sseEncode(event: AgentEvent): Uint8Array {
  const payload = `data: ${JSON.stringify(event)}\n\n`;
  return new TextEncoder().encode(payload);
}

export async function POST(req: NextRequest) {
  const body = (await req.json().catch(() => ({}))) as {
    task?: string;
    sandboxId?: string;
  };
  const task = body.task?.trim();
  const sandboxId = body.sandboxId?.trim();

  if (!task || !sandboxId) {
    return new Response(
      JSON.stringify({ error: "task and sandboxId are required" }),
      { status: 400, headers: { "Content-Type": "application/json" } }
    );
  }

  let desktop;
  try {
    desktop = await getSandbox(sandboxId);
  } catch (err) {
    return new Response(
      JSON.stringify({
        error: `Could not connect to sandbox \`${sandboxId}\`: ${
          (err as Error).message
        }. Create a new one via POST /api/sandbox.`,
      }),
      { status: 400, headers: { "Content-Type": "application/json" } }
    );
  }

  const stream = new ReadableStream<Uint8Array>({
    async start(controller) {
      try {
        for await (const event of runAgentLoop(desktop, task)) {
          controller.enqueue(sseEncode(event));
          if (event.type === "done" || event.type === "error") break;
        }
      } catch (err) {
        controller.enqueue(
          sseEncode({ type: "error", message: (err as Error).message })
        );
      } finally {
        controller.close();
      }
    },
  });

  return new Response(stream, {
    headers: {
      "Content-Type": "text/event-stream; charset=utf-8",
      "Cache-Control": "no-cache, no-transform",
      Connection: "keep-alive",
      "X-Accel-Buffering": "no",
    },
  });
}
