"use client";

import type { AgentStatus } from "@/lib/types";

interface Props {
  streamUrl: string;
  status: AgentStatus;
}

export function DesktopView({ streamUrl, status }: Props) {
  const isLive = Boolean(streamUrl) && (status === "running" || status === "done");
  return (
    <div className="flex flex-col h-full bg-ink/[0.02]">
      <div className="px-6 py-5 border-b border-stone-line flex items-baseline justify-between">
        <div>
          <div className="eyebrow">Cloud computer</div>
          <div className="font-serif text-xl text-ink leading-tight mt-0.5">
            Live desktop
          </div>
        </div>
        <div className="flex items-center gap-4">
          {isLive && (
            <div className="inline-flex items-center gap-2">
              <span className="h-1.5 w-1.5 rounded-full bg-emerald-500 animate-pulse-dot" />
              <span className="eyebrow !text-emerald-700">Streaming</span>
            </div>
          )}
          {streamUrl && (
            <a
              href={streamUrl}
              target="_blank"
              rel="noreferrer"
              className="eyebrow hover:text-ink transition-colors"
            >
              Open in new tab ↗
            </a>
          )}
        </div>
      </div>

      <div className="flex-1 relative p-4 md:p-6">
        <div className="relative w-full h-full border border-stone-line rounded-sharp overflow-hidden bg-ink/5 shadow-soft">
          {streamUrl ? (
            <iframe
              src={streamUrl}
              title="Agent live desktop"
              className="w-full h-full border-0 block"
              sandbox="allow-same-origin allow-scripts allow-forms allow-popups"
              allow="clipboard-read; clipboard-write"
            />
          ) : (
            <div className="absolute inset-0 flex flex-col items-center justify-center text-center px-8">
              {status === "booting" ? (
                <>
                  <div className="flex items-center gap-2 mb-4">
                    <span className="h-2 w-2 rounded-full bg-ink/50 animate-pulse-dot" />
                    <span className="h-2 w-2 rounded-full bg-ink/50 animate-pulse-dot [animation-delay:.15s]" />
                    <span className="h-2 w-2 rounded-full bg-ink/50 animate-pulse-dot [animation-delay:.3s]" />
                  </div>
                  <div className="font-serif text-3xl text-ink-soft italic">
                    Provisioning a Firecracker microVM
                  </div>
                  <p className="eyebrow mt-3">Usually ready in under a second</p>
                </>
              ) : (
                <>
                  <div className="font-serif text-4xl md:text-5xl text-ink-soft italic leading-[1.05]">
                    An empty canvas.
                  </div>
                  <p className="eyebrow mt-4 max-w-sm">
                    Enter a task above to boot a private Ubuntu desktop and watch
                    the agent work in real time.
                  </p>
                </>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
