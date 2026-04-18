import type { AgentStatus } from "@/lib/types";

const MAP: Record<
  AgentStatus,
  { label: string; dot: string; text: string; pulse: boolean }
> = {
  idle: { label: "Idle", dot: "bg-ink-muted", text: "text-ink-muted", pulse: false },
  booting: {
    label: "Booting desktop",
    dot: "bg-amber-500",
    text: "text-amber-700",
    pulse: true,
  },
  running: {
    label: "Agent running",
    dot: "bg-emerald-500",
    text: "text-emerald-700",
    pulse: true,
  },
  done: { label: "Complete", dot: "bg-sky-500", text: "text-sky-700", pulse: false },
  error: { label: "Error", dot: "bg-red-500", text: "text-red-700", pulse: false },
};

export function StatusBadge({ status }: { status: AgentStatus }) {
  const cfg = MAP[status];
  return (
    <div className="inline-flex items-center gap-2.5">
      <span className="relative flex h-2 w-2">
        {cfg.pulse && (
          <span
            className={`absolute inset-0 rounded-full ${cfg.dot} opacity-60 animate-ping`}
          />
        )}
        <span className={`relative inline-flex h-2 w-2 rounded-full ${cfg.dot}`} />
      </span>
      <span className={`text-[10px] uppercase tracking-ultra-wide ${cfg.text}`}>
        {cfg.label}
      </span>
    </div>
  );
}
