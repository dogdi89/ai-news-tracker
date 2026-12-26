import type { ToolName } from "@/types/radar";
import { allTools } from "./radar-tools";

export interface ToolMetadata {
  company: string;
  icon: string;
  invertIcon?: boolean;
  aliases: string[];
}

export const toolRegistry: Record<ToolName, ToolMetadata> = {
  Antigravity: {
    company: "Google",
    icon: "antigravity",
    aliases: ["antigravity", "@google/antigravity"],
  },
  Cursor: {
    company: "SpaceX",
    icon: "cursor",
    invertIcon: true,
    aliases: ["cursor", "@cursor/cli"],
  },
  "Claude Code": {
    company: "Anthropic",
    icon: "claude",
    aliases: ["claude", "claude-code", "@anthropic-ai/claude-code"],
  },
  Gemini: {
    company: "Google",
    icon: "gemini",
    aliases: ["gemini"],
  },
  ChatGPT: {
    company: "OpenAI",
    icon: "openai",
    invertIcon: true,
    aliases: ["chatgpt", "openai"],
  },
  v0: {
    company: "Vercel",
    icon: "v0",
    invertIcon: true,
    aliases: ["v0", "v0-sdk"],
  },
  Windsurf: {
    company: "Cognition",
    icon: "windsurf",
    invertIcon: true,
    aliases: ["windsurf", "codeium"],
  },
  Ollama: {
    company: "Ollama",
    icon: "ollama",
    invertIcon: true,
    aliases: ["ollama"],
  },
  "Gemini CLI": {
    company: "Google",
    icon: "geminicli",
    aliases: ["gemini-cli", "@google/gemini-cli"],
  },
  "Codex CLI": {
    company: "OpenAI",
    icon: "codex",
    invertIcon: true,
    aliases: ["codex", "@openai/codex"],
  },
  "Copilot CLI": {
    company: "Microsoft",
    icon: "githubcopilot",
    invertIcon: true,
    aliases: ["copilot", "copilot-cli", "@github/copilot"],
  },
  OpenCode: {
    company: "Anomaly",
    icon: "opencode",
    invertIcon: true,
    aliases: ["opencode", "opencode-ai"],
  },
  Cline: {
    company: "Replit",
    icon: "cline",
    invertIcon: true,
    aliases: ["cline", "@cline/cli"],
  },
  "Qwen Code": {
    company: "Alibaba",
    icon: "qwen",
    aliases: ["qwen", "@qwen-code/qwen-code"],
  },
  OpenHands: {
    company: "OpenHands",
    icon: "openhands",
    aliases: ["openhands"],
  },
  Goose: {
    company: "Agentic AI Foundation",
    icon: "goose",
    aliases: ["goose", "@block/goose"],
  },
  "Kilo Code": {
    company: "Kilo",
    icon: "kilocode",
    aliases: ["kilocode", "@kilocode/cli"],
  },
  "Mistral Vibe": {
    company: "Mistral AI",
    icon: "mistral",
    aliases: ["mistral-vibe", "@mistralai/mistral-vibe"],
  },
  ComfyUI: {
    company: "Comfy",
    icon: "comfyui",
    aliases: ["comfyui"],
  },
  Zed: {
    company: "Zed Industries",
    icon: "zed",
    aliases: ["zed", "@zed-industries/zed"],
  },
  DeepSeek: {
    company: "DeepSeek",
    icon: "deepseek",
    aliases: ["deepseek", "@deepseek-ai/sdk"],
  },
};

const configSections = [
  "mcpServers",
  "dependencies",
  "devDependencies",
  "optionalDependencies",
] as const;

/** Match installed tools by exact MCP server or package dependency key names without inspecting values. */
export function matchToolsFromConfig(rawJson: string): ToolName[] {
  const json = JSON.parse(rawJson) as Record<string, unknown>;
  const names = new Set<string>();
  for (const section of configSections) {
    const entries = json?.[section];
    if (entries && typeof entries === "object" && !Array.isArray(entries)) {
      for (const key of Object.keys(entries)) {
        names.add(key.toLowerCase());
      }
    }
  }
  return allTools.filter((tool) =>
    toolRegistry[tool].aliases.some((alias) => names.has(alias)),
  );
}
