"use client";

import { FormEvent, useState } from "react";

interface Props {
  disabled: boolean;
  onSubmit: (task: string) => void;
}

const EXAMPLES = [
  "Open Google and search the weather in Paris",
  "Find the top 3 open-source LLMs and save them to report.md",
  "Create a Python script that prints hello world and run it",
];

export function TaskInput({ disabled, onSubmit }: Props) {
  const [value, setValue] = useState("");

  function handleSubmit(e: FormEvent) {
    e.preventDefault();
    const task = value.trim();
    if (!task || disabled) return;
    onSubmit(task);
  }

  return (
    <section className="border-b border-stone-line bg-bone/50">
      <div className="mx-auto max-w-[1400px] px-6 md:px-10 py-10 md:py-14">
        <span className="eyebrow block mb-4">Instruction</span>
        <h1 className="font-serif text-3xl md:text-5xl leading-[1.05] tracking-tight text-ink mb-6 hero-rise">
          Ask the agent to
          <span className="italic text-ink-soft"> do something</span>.
        </h1>
        <p className="text-ink-muted text-sm md:text-base max-w-xl mb-8">
          A real Ubuntu desktop will boot in the cloud. The agent will see,
          reason, and act — every click, keystroke and scroll visible live.
        </p>

        <form
          onSubmit={handleSubmit}
          className="card-surface flex flex-col md:flex-row items-stretch gap-0 md:gap-6 p-2 md:p-3"
        >
          <input
            type="text"
            value={value}
            onChange={(e) => setValue(e.target.value)}
            disabled={disabled}
            placeholder="What should the agent do?"
            aria-label="Agent task"
            className="flex-1 bg-transparent px-4 md:px-6 py-4 text-ink placeholder:text-ink-muted/70 font-sans text-base md:text-lg focus:outline-none disabled:opacity-60"
          />
          <button
            type="submit"
            disabled={disabled || !value.trim()}
            className="btn-primary !px-8 !py-4 m-2 md:m-0"
          >
            {disabled ? "Running" : "Run agent"}
          </button>
        </form>

        <div className="mt-6 flex flex-wrap items-center gap-2">
          <span className="eyebrow mr-2">Try</span>
          {EXAMPLES.map((ex) => (
            <button
              key={ex}
              type="button"
              onClick={() => !disabled && setValue(ex)}
              disabled={disabled}
              className="text-[11px] tracking-wide text-ink-soft border border-stone-line bg-white/60 hover:bg-white hover:border-ink/40 rounded-sharp px-3 py-1.5 transition-colors disabled:opacity-40"
            >
              {ex}
            </button>
          ))}
        </div>
      </div>
    </section>
  );
}
