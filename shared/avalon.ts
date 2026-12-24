export type Depth = "instant" | "extended";
export type DepthPreference = "auto" | Depth;

export type VerificationStatus = "passed" | "revised" | "flagged" | "skipped";

export type SourceView = {
  idx: number;
  title: string;
  url: string;
  domain: string;
  snippet: string;
  cited: boolean;
  reachable: boolean | null;
};

export type FileView = {
  id: string;
  filename: string;
  mime: string;
  size: number;
};

export type ToolEventView = {
  id: number;
  seq: number;
  name: string;
  argsSummary: string | null;
  resultSummary: string | null;
  status: "running" | "done" | "error";
  durationMs: number | null;
};

export type MessageView = {
  id: string;
  role: "user" | "assistant";
  content: string;
  status: "running" | "done" | "error";
  depth: Depth | null;
  verificationStatus: VerificationStatus | null;
  verificationIssues: string[];
  durationMs: number | null;
  model: string | null;
  createdAt: string;
  sources: SourceView[];
  files: FileView[];
  events: ToolEventView[];
};

export type ConversationSummary = {
  id: string;
  title: string;
  createdAt: string;
  updatedAt: string;
};

export type ConversationView = ConversationSummary & {
  messages: MessageView[];
};

export type RunStatus =
  | "thinking"
  | "searching"
  | "reading"
  | "computing"
  | "writing"
  | "verifying"
  | "working";

export type RunEvent =
  | {
      type: "message_start";
      messageId: string;
      conversationId: string;
      depth: Depth;
      startedAt: string;
    }
  | { type: "route"; depth: Depth; source: "manual" | "router" | "heuristic" }
  | { type: "status"; state: RunStatus; label: string }
  | {
      type: "tool";
      id: number;
      name: string;
      label: string;
      detail: string;
      status: "start" | "done" | "error";
      durationMs?: number;
    }
  | { type: "delta"; text: string }
  | { type: "draft_reset" }
  | { type: "replace"; text: string }
  | { type: "sources"; sources: SourceView[] }
  | { type: "files"; files: FileView[] }
  | { type: "verification"; status: VerificationStatus; issues: string[] }
  | { type: "title"; title: string }
  | { type: "message_done"; message: MessageView }
  | { type: "error"; message: string };

export const TOOL_LABELS: Record<string, string> = {
  web_search: "Searched the web",
  read_url: "Read a page",
  run_python: "Ran Python",
  write_file: "Wrote a file",
  get_weather: "Checked the weather",
  define_word: "Looked up a word",
  github_repo: "Looked at GitHub",
};

export const DEPTH_LABELS: Record<Depth, string> = {
  instant: "Instant",
  extended: "Extended",
};
