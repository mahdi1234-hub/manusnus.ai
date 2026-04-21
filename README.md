# manusnus

An autonomous **computer-use AI agent** — a Manus-style system that sees a real Ubuntu desktop, reasons about what to do, and operates it in real time. The user watches the work happen live in their browser.

Built with:

- **Next.js 14** (App Router) + TypeScript
- **Tailwind CSS** (editorial, NOVERA-inspired aesthetic)
- **Cerebras** LLM (`llama-4-scout-17b-16e-instruct` vision, `llama3.1-8b` text) via the OpenAI-compatible API
- **E2B Desktop** — Firecracker microVM with a full Ubuntu + XFCE + Chrome + shell + filesystem
- **Server-Sent Events** for live step streaming
- **noVNC** for the live desktop feed in an `<iframe>`

## What the agent can do

The agent has a real tool set and can therefore handle arbitrary tasks:

| Category | Actions |
| --- | --- |
| Mouse | `click`, `double_click`, `right_click` |
| Keyboard | `type`, `press`, `key_combo` |
| Page | `scroll`, `goto` (opens a URL in Chrome) |
| Shell | `shell` — runs any bash command in the VM, returns stdout/stderr |
| Files | `read_file`, `write_file` |
| Control | `wait`, `done` |

Each step flows as: **screenshot → Cerebras vision model → JSON action → execute → observe → repeat**. The user sees every reasoning card and the exact screenshot the agent saw in the transcript panel, and every cursor/keystroke/page load in the live desktop iframe.

## Running locally

```bash
npm install
cp .env.local.example .env.local
# fill in CEREBRAS_API_KEY and E2B_API_KEY
npm run dev
# open http://localhost:3000
```

## Deploy to Vercel

The repo ships a `vercel.json` that bumps the `/api/agent` serverless function to `maxDuration: 300` so long-running agent sessions complete.

1. Import this repo in Vercel.
2. Add `CEREBRAS_API_KEY` and `E2B_API_KEY` in **Settings → Environment Variables**.
3. Deploy.

### Model selection

The agent uses one LLM to translate `screenshot → action`. It picks a provider at startup:

- **OpenAI vision (preferred)** — if `OPENAI_API_KEY` is set, the agent uses
  `OPENAI_VISION_MODEL` (default `gpt-4o-mini`) and sends real screenshots.
- **Cerebras** — otherwise it uses `CEREBRAS_MODEL` (default
  `qwen-3-235b-a22b-instruct-2507`). If your Cerebras plan includes a
  multimodal model such as `llama-4-scout-17b-16e-instruct`, set
  `CEREBRAS_MODEL` to that id and the agent will feed it screenshots too.

If the selected Cerebras model does **not** accept images, the agent detects
this on the first call and transparently switches to a text-only mode where
each step sends a textual desktop description (active window, window list,
pointer position) instead of the screenshot. The user still sees the raw
screenshots in the transcript panel.

## Architecture

```
Browser
├── Chat panel        — Server-Sent Events from /api/agent
└── Desktop <iframe>  — noVNC WebSocket from E2B

Next.js backend
├── /api/sandbox POST   → create E2B VM, launch Chrome, return stream URL
├── /api/sandbox DELETE → kill VM
└── /api/agent POST     → agent loop, streams events as SSE

E2B Firecracker microVM
└── Ubuntu + XFCE + Chrome + shell + filesystem + x11vnc + noVNC
```

## Security

Every session gets its own isolated microVM. The VM cannot reach your local machine, and session state is destroyed when the sandbox is killed. The VNC stream is auth-keyed per session.
