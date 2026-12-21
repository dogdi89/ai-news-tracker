export type ToolName =
  | "Antigravity"
  | "Cursor"
  | "Claude Code"
  | "Gemini"
  | "ChatGPT"
  | "v0"
  | "Windsurf"
  | "Ollama"
  | "Gemini CLI"
  | "Codex CLI"
  | "Copilot CLI"
  | "OpenCode"
  | "Cline"
  | "Qwen Code"
  | "OpenHands"
  | "Goose"
  | "Kilo Code"
  | "Mistral Vibe"
  | "ComfyUI"
  | "Zed"
  | "DeepSeek";
export type Signal = "Quota & Reset" | "New Feature" | "Critical" | "General";
export type ResetReview = {
  status: "confirmed" | "pending" | "conflict" | "unknown" | "announced";
  sourceUrl?: string;
  observedAt?: string;
};
export interface FeedItem {
  id: string;
  tool: ToolName;
  version: string;
  date: string;
  publishedAt?: string;
  detectedAt?: string;
  signal: Signal;
  title: string;
  description: string;
  command?: string;
  note: string;
  url: string;
  resetSource?: string;
  announcedAt?: string;
  resetStatus?: "announced" | "completed";
}
export type PlanPrice = {
  plan: string;
  amount: string;
  currency: "USD";
  basis: "per user / month";
};
export type PriceObservation = PlanPrice & { observedAt: string };
export interface Source {
  priceHistory?: PriceObservation[];
  services?: ServiceStatus[];
  prices?: PlanPrice[];
  priceCoverage?: string;
  id?: string;
  kind?: string;
  changedAt?: string;
  tool: ToolName;
  url: string;
  frequency: string;
  note?: string;
  lastChecked?: string;
  lastSuccess?: string;
  error?: string;
  resetReview?: ResetReview;
}
export type ServiceLevel =
  | "operational"
  | "degraded"
  | "outage"
  | "maintenance"
  | "no_active_reported"
  | "unknown";
export interface ServiceIncident {
  id: string;
  name: string;
  state: "active" | "resolved";
  startedAt: string;
  updatedAt: string;
  resolvedAt?: string;
  url: string;
  observed?: boolean;
}
export interface ServiceStatus {
  key: string;
  label: string;
  tools: ToolName[];
  scope: string;
  url: string;
  level: ServiceLevel;
  incidents: ServiceIncident[];
  lastChecked?: string;
  lastSuccess?: string;
  error?: string;
}

export type SummaryReport = {
  requested: "extractive" | "ollama" | "gemini" | "mock";
  checkedAt: string;
  accepted: number;
  fallbacks: number;
  deterministic: number;
};
