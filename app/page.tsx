"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { Header } from "@/components/Header";
import { TaskInput } from "@/components/TaskInput";
import { ChatPanel } from "@/components/ChatPanel";
import { DesktopView } from "@/components/DesktopView";
import type { AgentEvent, AgentStatus } from "@/lib/types";

export default function Home() {
  const [status, setStatus] = useState<AgentStatus>("idle");
  const [streamUrl, setStreamUrl] = useState<string>("");
  const [events, setEvents] = useState<AgentEvent[]>([]);
  const [activeTab, setActiveTab] = useState<"desktop" | "chat">("desktop");

  const sandboxIdRef = useRef<string>("");
  const readerRef = useRef<ReadableStreamDefaultReader<Uint8Array> | null>(null);
  const abortRef = useRef<AbortController | null>(null);

  const cleanup = useCallback(async () => {
    try {
      readerRef.current?.cancel();
    } catch {
      /* ignore */
    }
    readerRef.current = null;
    abortRef.current?.abort();
    abortRef.current = null;

    const sandboxId = sandboxIdRef.current;
    if (sandboxId) {
      sandboxIdRef.current = "";
      try {
        await fetch("/api/sandbox", {
          method: "DELETE",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ sandboxId }),
        });
      } catch {
        /* ignore */
      }
    }
  }, []);

  const handleStop = useCallback(async () => {
    await cleanup();
    setStatus("idle");
    setStreamUrl("");
  }, [cleanup]);

  useEffect(() => {
    const onUnload = () => {
      const sandboxId = sandboxIdRef.current;
      if (!sandboxId) return;
      // Best-effort cleanup on tab close.
      navigator.sendBeacon?.(
        "/api/sandbox",
        new Blob([JSON.stringify({ sandboxId })], { type: "application/json" })
      );
    };
    window.addEventListener("beforeunload", onUnload);
    return () => window.removeEventListener("beforeunload", onUnload);
  }, []);

  const handleSubmit = useCallback(
    async (task: string) => {
      setEvents([]);
      setStatus("booting");
      setActiveTab("desktop");

      // Clean up any previous sandbox before starting a new run.
      await cleanup();

      let sandboxId = "";
      try {
        const sbRes = await fetch("/api/sandbox", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({}),
        });
        if (!sbRes.ok) {
          const err = await sbRes.json().catch(() => ({}));
          throw new Error(err.error || `sandbox creation failed (${sbRes.status})`);
        }
        const created = (await sbRes.json()) as {
          sandboxId: string;
          streamUrl: string;
        };
        sandboxId = created.sandboxId;
        sandboxIdRef.current = created.sandboxId;
        setStreamUrl(created.streamUrl);
      } catch (err) {
        setEvents((prev) => [
          ...prev,
          { type: "error", message: (err as Error).message },
        ]);
        setStatus("error");
        return;
      }

      setStatus("running");
      const abort = new AbortController();
      abortRef.current = abort;

      let res: Response;
      try {
        res = await fetch("/api/agent", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ sandboxId, task }),
          signal: abort.signal,
        });
      } catch (err) {
        setEvents((prev) => [
          ...prev,
          { type: "error", message: `agent request failed: ${(err as Error).message}` },
        ]);
        setStatus("error");
        return;
      }

      if (!res.ok || !res.body) {
        const text = await res.text().catch(() => "");
        setEvents((prev) => [
          ...prev,
          { type: "error", message: text || `agent request failed (${res.status})` },
        ]);
        setStatus("error");
        return;
      }

      const reader = res.body.getReader();
      readerRef.current = reader;
      const decoder = new TextDecoder();
      let buffer = "";

      try {
        while (true) {
          const { value, done } = await reader.read();
          if (done) break;
          buffer += decoder.decode(value, { stream: true });

          const parts = buffer.split("\n\n");
          buffer = parts.pop() ?? "";
          for (const part of parts) {
            const trimmed = part.trim();
            if (!trimmed.startsWith("data:")) continue;
            const json = trimmed.replace(/^data:\s*/, "");
            try {
              const ev = JSON.parse(json) as AgentEvent;
              setEvents((prev) => [...prev, ev]);
              if (ev.type === "done") setStatus("done");
              if (ev.type === "error") setStatus("error");
            } catch {
              /* ignore malformed frame */
            }
          }
        }
      } catch (err) {
        if ((err as Error).name !== "AbortError") {
          setEvents((prev) => [
            ...prev,
            { type: "error", message: `stream error: ${(err as Error).message}` },
          ]);
          setStatus("error");
        }
      } finally {
        readerRef.current = null;
      }
    },
    [cleanup]
  );

  const running = status === "booting" || status === "running";

  return (
    <div className="min-h-screen flex flex-col bg-ivory">
      <Header status={status} onStop={handleStop} />
      <TaskInput disabled={running} onSubmit={handleSubmit} />

      {/* Mobile tab switcher */}
      <div className="md:hidden border-b border-stone-line bg-bone/40">
        <div className="mx-auto max-w-[1400px] px-6 py-3 flex gap-2">
          <button
            onClick={() => setActiveTab("desktop")}
            className={`btn-ghost flex-1 ${
              activeTab === "desktop" ? "bg-ink !text-ivory" : ""
            }`}
          >
            Desktop
          </button>
          <button
            onClick={() => setActiveTab("chat")}
            className={`btn-ghost flex-1 ${
              activeTab === "chat" ? "bg-ink !text-ivory" : ""
            }`}
          >
            Transcript
          </button>
        </div>
      </div>

      <main className="flex-1 min-h-[520px] grid md:grid-cols-[380px_1fr] relative">
        <div
          className={`${
            activeTab === "chat" ? "flex" : "hidden"
          } md:flex min-h-[520px] md:border-r md:border-stone-line`}
        >
          <ChatPanel events={events} status={status} />
        </div>
        <div
          className={`${
            activeTab === "desktop" ? "flex" : "hidden"
          } md:flex min-h-[520px]`}
        >
          <div className="w-full">
            <DesktopView streamUrl={streamUrl} status={status} />
          </div>
        </div>
      </main>

      <footer className="border-t border-stone-line bg-ivory">
        <div className="mx-auto max-w-[1400px] px-6 md:px-10 py-6 flex flex-col md:flex-row items-center justify-between gap-3">
          <span className="eyebrow">
            manusnus · computer-use agent
          </span>
          <span className="eyebrow">
            powered by Cerebras · E2B Desktop
          </span>
        </div>
      </footer>
    </div>
  );
}
