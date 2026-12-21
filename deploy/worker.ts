import { allTools } from "../lib/radar-tools";
import { feedEvents, filterFeed, type FeedEvent } from "../lib/feed-events";
import { rss } from "../lib/rss";
import type { FeedItem, ToolName } from "../types/radar";

type Snapshot = { schema: number; mode: string; updatedAt: string; items: FeedItem[]; sources: unknown[]; resetHistory?: FeedItem[]; summary?: unknown };
type Env = { RADAR_SNAPSHOT: { get(key: string, type: "json"): Promise<Snapshot | null> }; ASSETS: { fetch(request: Request): Promise<Response> } };
type Context = { waitUntil(promise: Promise<unknown>): void };
type CacheStorageWithDefault = CacheStorage & { default: Cache };

const worker = {
  async fetch(request: Request, env: Env, ctx: Context): Promise<Response> {
    const url = new URL(request.url);
    if (url.pathname !== "/feed.xml" && url.pathname !== "/data/feed.json") return env.ASSETS.fetch(request);
    if (request.method !== "GET" && request.method !== "HEAD") return new Response("Method not allowed", { status: 405 });
    const tools = url.searchParams.getAll("tool");
    const events = url.searchParams.getAll("event");
    if ((url.pathname === "/data/feed.json" && url.search) || tools.length > allTools.length || events.length > feedEvents.length || tools.some((tool) => !allTools.includes(tool as ToolName)) || events.some((event) => !feedEvents.includes(event as FeedEvent)) || [...url.searchParams.keys()].some((key) => key !== "tool" && key !== "event")) return new Response("Invalid RSS filters", { status: 400 });
    const cache = (caches as CacheStorageWithDefault).default;
    const key = new Request(url.toString(), { method: "GET" });
    const cached = await cache.match(key);
    if (cached) return request.method === "HEAD" ? new Response(null, cached) : cached;
    let snapshot: Snapshot | null;
    try { snapshot = await env.RADAR_SNAPSHOT.get("snapshot-v1", "json"); } catch { return new Response("Feed unavailable", { status: 503 }); }
    if (!snapshot || snapshot.schema !== 1 || snapshot.mode !== "live" || !Array.isArray(snapshot.items) || !Array.isArray(snapshot.sources)) return new Response("Feed unavailable", { status: 503 });
    const headers = { "Content-Type": url.pathname === "/feed.xml" ? "application/rss+xml; charset=utf-8" : "application/json; charset=utf-8", "Cache-Control": "public, max-age=60" };
    const body = url.pathname === "/feed.xml" ? rss(filterFeed(snapshot.items, tools as ToolName[], events as FeedEvent[]), url.origin, false) : JSON.stringify({ schema: 1, mode: "live", updatedAt: snapshot.updatedAt, items: snapshot.items, sources: snapshot.sources, resetHistory: snapshot.resetHistory, summary: snapshot.summary });
    const response = new Response(body, { headers });
    ctx.waitUntil(cache.put(key, response.clone()).catch(() => {}));
    return request.method === "HEAD" ? new Response(null, response) : response;
  },
};
export default worker;
