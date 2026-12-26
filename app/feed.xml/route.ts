import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { NextResponse } from "next/server";
import { getLive, rss } from "@/lib/radar-sync";
import { filterFeed, parseRssFilters } from "@/lib/feed-events";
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
    const filters = parseRssFilters(new URL(request.url));
    if (!filters.ok) {
      return new NextResponse("Invalid RSS filters", { status: 400 });
    }
    return new NextResponse(
      rss(
        filterFeed(items, filters.tools, filters.events),
        new URL(request.url).origin,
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
