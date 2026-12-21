import type { FeedItem, Signal, ToolName } from "@/types/radar";
export const legacyTools: ToolName[] = [
  "Antigravity",
  "Cursor",
  "Claude Code",
  "Gemini",
  "ChatGPT",
  "v0",
  "Windsurf",
  "Ollama",
];
export const allTools: ToolName[] = [
  ...legacyTools,
  "Gemini CLI",
  "Codex CLI",
  "Copilot CLI",
  "OpenCode",
  "Cline",
  "Qwen Code",
  "OpenHands",
  "Goose",
  "Kilo Code",
  "Mistral Vibe",
  "ComfyUI",
  "Zed",
  "DeepSeek",
];
export function migrateSelected(
  input: unknown,
  version: string | null,
): ToolName[] {
  if (!Array.isArray(input)) return allTools;
  const valid = [
    ...new Set(
      input.filter(
        (item): item is ToolName =>
          typeof item === "string" && allTools.includes(item as ToolName),
      ),
    ),
  ];
  if (
    version !== "2" &&
    version !== "3" &&
    version !== "4" &&
    legacyTools.every((tool) => valid.includes(tool)) &&
    valid.every((tool) => legacyTools.includes(tool))
  )
    return [...allTools];
  if (
    version === "2" &&
    valid.length === 13 &&
    allTools.slice(0, 13).every((tool) => valid.includes(tool))
  )
    return [...allTools];
  if (
    version === "3" &&
    valid.length === 15 &&
    allTools.slice(0, 15).every((tool) => valid.includes(tool))
  )
    return [...allTools];
  return valid;
}
const signalMap: Record<string, Signal> = {
  "Kota & Reset": "Quota & Reset",
  "Yeni Yetenek": "New Feature",
  "Kritik Değişiklik": "Critical",
  "Genel Güncelleme": "General",
  "Quota & Reset": "Quota & Reset",
  "New Feature": "New Feature",
  General: "General",
  Limits: "Quota & Reset",
  New: "New Feature",
  Critical: "Critical",
  Update: "General",
};
export function migrateSignal(value: string): Signal {
  return signalMap[value] ?? "General";
}
export function migrateItem(item: FeedItem): FeedItem {
  return { ...item, signal: migrateSignal(item.signal as string) };
}
