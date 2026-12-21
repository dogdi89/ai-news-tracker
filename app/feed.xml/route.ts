import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { NextResponse } from "next/server";
import { getLive, rss } from "@/lib/radar-sync";
import { allTools } from "@/lib/radar-tools";
import { feedEvents, filterFeed, type FeedEvent } from "@/lib/feed-events";
import type { ToolName } from "@/types/radar";
import type { FeedItem } from "@/types/radar";
import { migrateSampleItem } from "@/lib/sample-copy";
export const dynamic = "force-dynamic";
export async function GET(request: Request) {
  try {
    const data = JSON.parse(
      await readFile(join(process.cwd(), "public/data/feed.json"), "utf8"),
    );
    const live = getLive(data);
    const items =
      live?.items ??
      (Array.isArray(data) ? (data as FeedItem[]).map(migrateSampleItem) : []);
    const url = new URL(request.url);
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
    )
      return new NextResponse("Invalid RSS filters", { status: 400 });
    return new NextResponse(
      rss(
        filterFeed(items, tools as ToolName[], events as FeedEvent[]),
        url.origin,
        !live,
      ),
      {
        headers: {
          "Content-Type": "application/rss+xml; charset=utf-8",
          "Cache-Control": "no-store",
        },
      },
    );
  } catch {
    return new NextResponse("Feed unavailable", { status: 503 });
  }
}
