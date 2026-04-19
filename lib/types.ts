export type AgentActionType =
  | "click"
  | "double_click"
  | "right_click"
  | "type"
  | "press"
  | "key_combo"
  | "scroll"
  | "goto"
  | "shell"
  | "read_file"
  | "write_file"
  | "wait"
  | "done";

export interface AgentAction {
  action: AgentActionType;
  // mouse
  x?: number;
  y?: number;
  // keyboard
  text?: string;
  key?: string;
  keys?: string;
  // scroll
  direction?: "up" | "down";
  amount?: number;
  // browser
  url?: string;
  // filesystem / shell
  path?: string;
  content?: string;
  command?: string;
  // timing
  seconds?: number;
  // done — natural-language answer to the user's task.
  // When action === "done", this is surfaced as the agent's final reply.
  message?: string;
  reasoning: string;
}

export type AgentEvent =
  | { type: "system"; message: string }
  | {
      type: "action";
      step: number;
      action: AgentActionType;
      reasoning: string;
      details?: string;
      screenshot?: string;
    }
  | {
      type: "observation";
      step: number;
      message: string;
    }
  | { type: "done"; step: number; message: string }
  | { type: "error"; message: string };

export type AgentStatus = "idle" | "booting" | "running" | "done" | "error";
