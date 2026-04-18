"use client";

import { useEffect, useRef } from "react";
import type { AgentEvent, AgentStatus } from "@/lib/types";
import { LogItem } from "./LogItem";

interface Props {
  events: AgentEvent[];
  status: AgentStatus;
}

export function ChatPanel({ events, status }: Props) {
  const endRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    endRef.current?.scrollIntoView({ behavior: "smooth", block: "end" });
  }, [events.length]);

  const actionCount = events.filter((e) => e.type === "action").length;

  return (
    <aside className="flex flex-col h-full bg-white/60 border-r border-stone-line">
      <div className="px-6 py-5 border-b border-stone-line flex items-baseline justify-between">
        <div>
          <div className="eyebrow">Transcript</div>
          <div className="font-serif text-xl text-ink leading-tight mt-0.5">
            Agent reasoning
          </div>
        </div>
        <div className="eyebrow">{actionCount} actions</div>
      </div>

      <div className="flex-1 overflow-y-auto scroll-editorial px-6 py-5 space-y-2">
        {events.length === 0 ? (
          <div className="h-full min-h-[200px] flex flex-col items-center justify-center text-center">
            <div className="font-serif text-2xl text-ink-soft italic mb-3">
              Awaiting instruction
            </div>
            <p className="eyebrow max-w-xs leading-relaxed">
              Each step the agent takes will appear here, with the exact
              screenshot it saw.
            </p>
          </div>
        ) : (
          events.map((ev, i) => <LogItem key={i} event={ev} />)
        )}
        {status === "running" && (
          <div className="flex items-center gap-2 pt-3 pl-4 text-ink-muted">
            <span className="w-1.5 h-1.5 rounded-full bg-ink-muted animate-pulse-dot" />
            <span className="w-1.5 h-1.5 rounded-full bg-ink-muted animate-pulse-dot [animation-delay:.15s]" />
            <span className="w-1.5 h-1.5 rounded-full bg-ink-muted animate-pulse-dot [animation-delay:.3s]" />
            <span className="eyebrow ml-2">thinking</span>
          </div>
        )}
        <div ref={endRef} />
      </div>
    </aside>
  );
}
