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
    sessionId?: string;
  };
  const task = body.task?.trim();
  const sessionId = body.sessionId?.trim();

  if (!task || !sessionId) {
    return new Response(
      JSON.stringify({ error: "task and sessionId are required" }),
      { status: 400, headers: { "Content-Type": "application/json" } }
    );
  }

  const desktop = getSandbox(sessionId);
  if (!desktop) {
    return new Response(
      JSON.stringify({
        error:
          "No active sandbox for this session. Create one via POST /api/sandbox first.",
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
