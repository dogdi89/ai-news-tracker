import type { FeedItem } from "@/types/radar";
import { migrateItem } from "./radar-tools";
const sampleCopy: Record<
  string,
  { tool: string; title: string; description: string }
> = {
  "1": {
    tool: "Claude Code",
    title: "Continue long conversations",
    description:
      "Long sessions can be summarized so work can continue with the relevant context.",
  },
  "2": {
    tool: "Cursor",
    title: "Example: legacy model retirement",
    description:
      "Review the model used by your project and plan a move to a supported option.",
  },
  "3": {
    tool: "Gemini",
    title: "Example: daily usage allowance",
    description:
      "This sample illustrates how an allowance and its reset period could be displayed.",
  },
  "4": {
    tool: "v0",
    title: "Bring existing components into a draft",
    description:
      "This example shows how a draft could use your project's existing components.",
  },
  "5": {
    tool: "Ollama",
    title: "Review local model storage",
    description:
      "This example highlights disk usage when managing local models.",
  },
  "6": {
    tool: "ChatGPT",
    title: "Example: message allowance",
    description:
      "This sample illustrates a message allowance and its renewal window.",
  },
  "7": {
    tool: "Windsurf",
    title: "Review proposed agent changes",
    description:
      "This example presents agent changes for review before they are applied.",
  },
  "8": {
    tool: "Antigravity",
    title: "Resume a task from a checkpoint",
    description:
      "This example shows how checkpoints could help continue a long task.",
  },
};
export function migrateSampleItem(item: FeedItem): FeedItem {
  const entry = sampleCopy[item.id];
  const migrated = migrateItem(item);
  return entry && entry.tool === item.tool
    ? {
        ...migrated,
        title: entry.title,
        description: entry.description,
        version: item.version === "Güncelleme" ? "Update" : item.version,
      }
    : migrated;
}
