"use client";

import type { AgentStatus } from "@/lib/types";
import { StatusBadge } from "./StatusBadge";

interface Props {
  status: AgentStatus;
  onStop: () => void;
}

export function Header({ status, onStop }: Props) {
  const canStop = status === "running" || status === "booting";
  return (
    <header className="relative z-20 border-b border-stone-line bg-ivory/80 backdrop-blur-md">
      <div className="mx-auto max-w-[1400px] px-6 md:px-10 h-16 flex items-center justify-between">
        <div className="flex items-baseline gap-4">
          <span className="font-serif text-xl md:text-2xl tracking-tight text-ink">
            manusnus
          </span>
          <span className="hidden md:inline eyebrow">
            Autonomous Computer Use Agent
          </span>
        </div>
        <div className="flex items-center gap-6">
          <StatusBadge status={status} />
          {canStop && (
            <button
              onClick={onStop}
              className="btn-ghost"
              aria-label="Stop agent and release sandbox"
            >
              Stop session
            </button>
          )}
        </div>
      </div>
    </header>
  );
}
