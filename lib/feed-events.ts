import type { FeedItem, ToolName } from "../types/radar";
export const feedEvents = ["reset", "price", "model", "routine"] as const;
export type FeedEvent = (typeof feedEvents)[number];
export type RuleEvent = FeedEvent | "service";
export function eventForItem(item: FeedItem): FeedEvent {
  if (item.resetSource) return "reset";
  if (
    item.version === "Observed change" &&
    /\bpric(?:e|ing)\b/i.test(item.title + " " + item.description)
  )
    return "price";
  const text = item.title + " " + item.description;
  const named =
    /\b(?:gpt[- ]?\d[\w.-]*|claude\s+(?:opus|sonnet|haiku|fable)(?:\s+[\w.-]+)?|gemini\s+(?!(?:cli|api|app|web|model)\b)[a-z0-9][\w.-]*|llama[- ]?\d[\w.-]*|qwen[- ]?\d[\w.-]*|new (?:ai )?model\b)/i.test(
      text,
    );
  const launch =
    /\b(?:introduc(?:e|es|ed|ing)|launch(?:es|ed|ing)?|announc(?:e|es|ed|ing)|now available|is available|available now)\b/i.test(
      text,
    );
  if (
    named &&
    launch &&
    !/\b(?:retir(?:e|es|ed|ement|ing)|deprecat(?:e|ed|ion|ing)|catalog(?:ue)? (?:refresh|update))\b/i.test(
      text,
    )
  )
    return "model";
  return "routine";
}
export function filterFeed(
  items: FeedItem[],
  tools: ToolName[],
  events: FeedEvent[],
) {
  return items.filter(
    (i) =>
      (!tools.length || tools.includes(i.tool)) &&
      (!events.length || events.includes(eventForItem(i))),
  );
}
