"use client";

import { useState } from "react";
import type { AgentEvent } from "@/lib/types";

const ACTION_GLYPH: Record<string, string> = {
  click: "·",
  double_click: "··",
  right_click: "⋯",
  type: "⌨",
  press: "⎋",
  key_combo: "⌘",
  scroll: "↕",
  goto: "→",
  shell: "$",
  read_file: "⇱",
  write_file: "⇲",
  wait: "◔",
  done: "✓",
};

export function LogItem({ event }: { event: AgentEvent }) {
  const [openShot, setOpenShot] = useState(false);

  if (event.type === "system") {
    return (
      <div className="border-l-2 border-ink/20 pl-4 py-2">
        <div className="eyebrow">System</div>
        <div className="text-sm text-ink-soft mt-1">{event.message}</div>
      </div>
    );
  }

  if (event.type === "done") {
    return (
      <div className="border-l-2 border-emerald-600 pl-4 py-3 bg-emerald-50/40 rounded-sharp">
        <div className="eyebrow !text-emerald-700">Agent&apos;s answer</div>
        <div className="text-sm text-ink mt-1 whitespace-pre-wrap break-words">
          {event.message}
        </div>
      </div>
    );
  }

  if (event.type === "error") {
    return (
      <div className="border-l-2 border-red-500 pl-4 py-3 bg-red-50/40 rounded-sharp">
        <div className="eyebrow !text-red-700">Error</div>
        <div className="text-sm text-ink mt-1 break-words">{event.message}</div>
      </div>
    );
  }

  if (event.type === "observation") {
    return (
      <div className="pl-4 py-2">
        <div className="eyebrow">Observation · step {event.step}</div>
        <pre className="mt-1 text-[11.5px] leading-relaxed text-ink-soft font-mono bg-ink/[0.04] border border-stone-line rounded-sharp px-3 py-2 whitespace-pre-wrap break-words max-h-64 overflow-y-auto scroll-editorial">
{event.message}
        </pre>
      </div>
    );
  }

  const glyph = ACTION_GLYPH[event.action] ?? "·";
  return (
    <div className="group border-l-2 border-stone-line hover:border-ink pl-4 py-3 transition-colors">
      <div className="flex items-baseline gap-3">
        <span className="text-ink-muted font-mono text-[11px]">
          {String(event.step).padStart(2, "0")}
        </span>
        <span className="font-mono text-ink-soft text-base leading-none w-5 text-center">
          {glyph}
        </span>
        <span className="font-sans font-medium text-ink text-[13px] tracking-wide">
          {event.action.replace(/_/g, " ")}
        </span>
        {event.details && (
          <span className="font-mono text-[11px] text-ink-muted truncate max-w-[180px]">
            {event.details}
          </span>
        )}
      </div>
      <p className="mt-2 text-[13px] leading-relaxed text-ink-soft font-sans">
        {event.reasoning}
      </p>
      {event.screenshot && (
        <button
          type="button"
          onClick={() => setOpenShot((o) => !o)}
          className="mt-2 eyebrow hover:text-ink transition-colors"
        >
          {openShot ? "Hide screenshot" : "View screenshot"}
        </button>
      )}
      {openShot && event.screenshot && (
        <div className="mt-3 border border-stone-line rounded-sharp overflow-hidden bg-white">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src={`data:image/png;base64,${event.screenshot}`}
            alt={`Step ${event.step} screenshot`}
            className="block w-full"
          />
        </div>
      )}
    </div>
  );
}
