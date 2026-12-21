import type {
  FeedItem,
  Source,
  ToolName,
  ResetReview,
  PlanPrice,
  PriceObservation,
  ServiceStatus,
  SummaryReport,
} from "../types/radar";
export interface SourceConfig {
  id: string;
  tool: ToolName;
  url: string;
  page: string;
  intervalMinutes: number;
  kind:
    | "rss"
    | "html"
    | "baseline"
    | "price-copilot"
    | "service-status"
    | "desktop"
    | "github-latest"
    | "reset-codex"
    | "reset-antigravity";
  allowedHosts: string[];
}
export interface SourceState {
  id: string;
  lastChecked?: string;
  lastSuccess?: string;
  error?: string;
  baseline?: string;
  changedAt?: string;
  resetReview?: ResetReview;
  prices?: PlanPrice[];
  priceHistory?: PriceObservation[];
  services?: ServiceStatus[];
}
export interface Snapshot {
  schema: 1;
  mode: "live";
  updatedAt: string;
  items: FeedItem[];
  sources: Source[];
  state: Record<string, SourceState>;
  seen: Record<string, string>;
  resetHistory?: FeedItem[];
  summary?: SummaryReport;
  firstDetected?: Record<string, string>;
  publicationBackfillCursor?: string;
}
export interface RawItem {
  id: string;
  tool: ToolName;
  date: string;
  publishedAt?: string;
  title: string;
  note: string;
  url: string;
  version: string;
  before?: string;
  after?: string;
}
export const configs: SourceConfig[] = [
  {
    id: "antigravity",
    tool: "Antigravity",
    url: "https://antigravity.google/docs/changelog/",
    page: "https://antigravity.google/docs/changelog/",
    intervalMinutes: 360,
    kind: "html",
    allowedHosts: ["antigravity.google"],
  },
  {
    id: "cursor",
    tool: "Cursor",
    url: "https://cursor.com/changelog/rss.xml",
    page: "https://cursor.com/changelog",
    intervalMinutes: 360,
    kind: "rss",
    allowedHosts: ["cursor.com"],
  },
  {
    id: "claude",
    tool: "Claude Code",
    url: "https://github.com/anthropics/claude-code/releases.atom",
    page: "https://github.com/anthropics/claude-code/releases",
    intervalMinutes: 360,
    kind: "rss",
    allowedHosts: ["github.com"],
  },
  {
    id: "gemini",
    tool: "Gemini",
    url: "https://blog.google/products-and-platforms/products/gemini/rss/",
    page: "https://blog.google/products-and-platforms/products/gemini/",
    intervalMinutes: 720,
    kind: "rss",
    allowedHosts: ["blog.google"],
  },
  {
    id: "chatgpt",
    tool: "ChatGPT",
    url: "https://help.openai.com/en/articles/6825453-chatgpt-release-notes",
    page: "https://help.openai.com/en/articles/6825453-chatgpt-release-notes",
    intervalMinutes: 720,
    kind: "html",
    allowedHosts: ["help.openai.com"],
  },
  {
    id: "v0",
    tool: "v0",
    url: "https://v0.app/changelog",
    page: "https://v0.app/changelog",
    intervalMinutes: 360,
    kind: "html",
    allowedHosts: ["v0.app"],
  },
  {
    id: "windsurf",
    tool: "Windsurf",
    url: "https://docs.devin.ai/desktop/changelog.md",
    page: "https://docs.devin.ai/desktop/changelog",
    intervalMinutes: 720,
    kind: "desktop",
    allowedHosts: ["docs.devin.ai"],
  },
  {
    id: "ollama",
    tool: "Ollama",
    url: "https://github.com/ollama/ollama/releases.atom",
    page: "https://github.com/ollama/ollama/releases",
    intervalMinutes: 720,
    kind: "rss",
    allowedHosts: ["github.com"],
  },
  {
    id: "gemini-cli",
    tool: "Gemini CLI",
    url: "https://github.com/google-gemini/gemini-cli/releases.atom",
    page: "https://github.com/google-gemini/gemini-cli/releases",
    intervalMinutes: 360,
    kind: "rss",
    allowedHosts: ["github.com"],
  },
  {
    id: "codex-cli",
    tool: "Codex CLI",
    url: "https://github.com/openai/codex/releases/latest",
    page: "https://github.com/openai/codex/releases",
    intervalMinutes: 360,
    kind: "github-latest",
    allowedHosts: ["github.com"],
  },
  {
    id: "copilot-cli",
    tool: "Copilot CLI",
    url: "https://github.com/github/copilot-cli/releases.atom",
    page: "https://github.com/github/copilot-cli/releases",
    intervalMinutes: 360,
    kind: "rss",
    allowedHosts: ["github.com"],
  },
  {
    id: "opencode",
    tool: "OpenCode",
    url: "https://github.com/anomalyco/opencode/releases.atom",
    page: "https://github.com/anomalyco/opencode/releases",
    intervalMinutes: 360,
    kind: "rss",
    allowedHosts: ["github.com"],
  },
  {
    id: "cline",
    tool: "Cline",
    url: "https://github.com/cline/cline/releases.atom",
    page: "https://github.com/cline/cline/releases",
    intervalMinutes: 360,
    kind: "rss",
    allowedHosts: ["github.com"],
  },
  {
    id: "qwen-code",
    tool: "Qwen Code",
    url: "https://github.com/QwenLM/qwen-code/releases.atom",
    page: "https://github.com/QwenLM/qwen-code/releases",
    intervalMinutes: 360,
    kind: "rss",
    allowedHosts: ["github.com"],
  },
  {
    id: "openhands",
    tool: "OpenHands",
    url: "https://github.com/OpenHands/OpenHands/releases.atom",
    page: "https://github.com/OpenHands/OpenHands/releases",
    intervalMinutes: 360,
    kind: "rss",
    allowedHosts: ["github.com"],
  },
  {
    id: "copilot-prices",
    tool: "Copilot CLI",
    url: "https://github.com/features/copilot/plans",
    page: "https://github.com/features/copilot/plans",
    intervalMinutes: 1440,
    kind: "price-copilot",
    allowedHosts: ["github.com"],
  },
  {
    id: "goose",
    tool: "Goose",
    url: "https://github.com/aaif-goose/goose/releases.atom",
    page: "https://github.com/aaif-goose/goose/releases",
    intervalMinutes: 360,
    kind: "rss",
    allowedHosts: ["github.com"],
  },
  {
    id: "kilocode",
    tool: "Kilo Code",
    url: "https://github.com/Kilo-Org/kilocode/releases.atom",
    page: "https://github.com/Kilo-Org/kilocode/releases",
    intervalMinutes: 360,
    kind: "rss",
    allowedHosts: ["github.com"],
  },
  {
    id: "mistral-vibe",
    tool: "Mistral Vibe",
    url: "https://github.com/mistralai/mistral-vibe/releases.atom",
    page: "https://github.com/mistralai/mistral-vibe/releases",
    intervalMinutes: 360,
    kind: "rss",
    allowedHosts: ["github.com"],
  },
  {
    id: "comfyui",
    tool: "ComfyUI",
    url: "https://github.com/Comfy-Org/ComfyUI/releases.atom",
    page: "https://github.com/Comfy-Org/ComfyUI/releases",
    intervalMinutes: 360,
    kind: "rss",
    allowedHosts: ["github.com"],
  },
  {
    id: "zed",
    tool: "Zed",
    url: "https://github.com/zed-industries/zed/releases.atom",
    page: "https://github.com/zed-industries/zed/releases",
    intervalMinutes: 360,
    kind: "rss",
    allowedHosts: ["github.com"],
  },
  {
    id: "deepseek",
    tool: "DeepSeek",
    url: "https://api-docs.deepseek.com/updates/",
    page: "https://api-docs.deepseek.com/updates/",
    intervalMinutes: 720,
    kind: "html",
    allowedHosts: ["api-docs.deepseek.com"],
  },
  {
    id: "status-openai",
    tool: "Codex CLI",
    url: "https://status.openai.com/api/v2/components.json",
    page: "https://status.openai.com/",
    intervalMinutes: 5,
    kind: "service-status",
    allowedHosts: ["status.openai.com"],
  },
  {
    id: "status-claude",
    tool: "Claude Code",
    url: "https://status.claude.com/api/v2/summary.json",
    page: "https://status.claude.com/",
    intervalMinutes: 5,
    kind: "service-status",
    allowedHosts: ["status.claude.com"],
  },
  {
    id: "status-copilot",
    tool: "Copilot CLI",
    url: "https://www.githubstatus.com/api/v2/summary.json",
    page: "https://www.githubstatus.com/",
    intervalMinutes: 5,
    kind: "service-status",
    allowedHosts: ["www.githubstatus.com"],
  },
  {
    id: "status-gemini",
    tool: "Gemini",
    url: "https://www.google.com/appsstatus/dashboard/incidents.json",
    page: "https://www.google.com/appsstatus/dashboard/",
    intervalMinutes: 5,
    kind: "service-status",
    allowedHosts: ["www.google.com"],
  },
  {
    id: "codex-reset",
    tool: "Codex CLI",
    url: "https://codexresettracker.com/feed.xml",
    page: "https://codexresettracker.com/",
    intervalMinutes: 5,
    kind: "reset-codex",
    allowedHosts: ["codexresettracker.com"],
  },
  {
    id: "antigravity-reset",
    tool: "Antigravity",
    url: "https://www.geminireset.net/api/v1/resets.json",
    page: "https://www.geminireset.net/antigravity-reset/",
    intervalMinutes: 5,
    kind: "reset-antigravity",
    allowedHosts: ["www.geminireset.net"],
  },
  {
    id: "antigravity-plans",
    tool: "Antigravity",
    url: "https://antigravity.google/docs/plans/",
    page: "https://antigravity.google/docs/plans/",
    intervalMinutes: 1440,
    kind: "baseline",
    allowedHosts: ["antigravity.google"],
  },
  {
    id: "chatgpt-plans",
    tool: "ChatGPT",
    url: "https://chatgpt.com/pricing",
    page: "https://chatgpt.com/pricing",
    intervalMinutes: 1440,
    kind: "baseline",
    allowedHosts: ["chatgpt.com"],
  },
  {
    id: "claude-plans",
    tool: "Claude Code",
    url: "https://claude.com/pricing",
    page: "https://claude.com/pricing",
    intervalMinutes: 1440,
    kind: "baseline",
    allowedHosts: ["claude.com"],
  },
];
