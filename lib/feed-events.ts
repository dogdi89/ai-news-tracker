import type { FeedItem, ToolName } from "../types/radar";
import { allTools } from "./radar-tools";
export const feedEvents = ["reset", "price", "model", "routine"] as const;
export type FeedEvent = (typeof feedEvents)[number];
export type RuleEvent = FeedEvent | "service";

/** Validate and extract RSS tool and event query parameters. */
export function parseRssFilters(
  url: URL,
): { ok: true; tools: ToolName[]; events: FeedEvent[] } | { ok: false } {
  const tools = url.searchParams.getAll("tool");
  const events = url.searchParams.getAll("event");
  if (
    tools.length > allTools.length ||
    events.length > feedEvents.length ||
    tools.some((tool) => !allTools.includes(tool as ToolName)) ||
    events.some((event) => !feedEvents.includes(event as FeedEvent)) ||
    [...url.searchParams.keys()].some(
      (key) => key !== "tool" && key !== "event",
    )
  ) {
    return { ok: false };
  }
  return {
    ok: true,
    tools: tools as ToolName[],
    events: events as FeedEvent[],
  };
}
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
