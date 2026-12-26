import { filterFeed, parseRssFilters } from "../lib/feed-events";
import { rss } from "../lib/rss";
import type { FeedItem } from "../types/radar";

type Snapshot = {
  schema: number;
  mode: string;
  updatedAt: string;
  items: FeedItem[];
  sources: unknown[];
  resetHistory?: FeedItem[];
  summary?: unknown;
};
type Env = {
  RADAR_SNAPSHOT: {
    get(key: string, type: "json"): Promise<Snapshot | null>;
  };
  ASSETS: { fetch(request: Request): Promise<Response> };
};
type Context = { waitUntil(promise: Promise<unknown>): void };
type CacheStorageWithDefault = CacheStorage & { default: Cache };

const CACHE_CONTROL = "public, max-age=60";

async function computeEtag(body: string): Promise<string> {
  const digest = await crypto.subtle.digest(
    "SHA-256",
    new TextEncoder().encode(body),
  );
  const hex = [...new Uint8Array(digest.slice(0, 12))]
    .map((byte) => byte.toString(16).padStart(2, "0"))
    .join("");
  return `"${hex}"`;
}

function matchesIfNoneMatch(header: string | null, etag: string): boolean {
  if (!header) return false;
  const target = etag.replace(/^W\//i, "").trim();
  return header.split(",").some((part) => {
    const token = part.trim();
    return token === "*" || token.replace(/^W\//i, "").trim() === target;
  });
}

function notModifiedResponse(etag: string): Response {
  return new Response(null, {
    status: 304,
    headers: {
      ETag: etag,
      "Cache-Control": CACHE_CONTROL,
    },
  });
}

const worker = {
  async fetch(request: Request, env: Env, ctx: Context): Promise<Response> {
    const url = new URL(request.url);
    if (url.pathname !== "/feed.xml" && url.pathname !== "/data/feed.json") {
      return env.ASSETS.fetch(request);
    }
    if (request.method !== "GET" && request.method !== "HEAD") {
      return new Response("Method not allowed", { status: 405 });
    }
    if (url.pathname === "/data/feed.json" && url.search) {
      return new Response("Invalid RSS filters", { status: 400 });
    }
    const filters = parseRssFilters(url);
    if (!filters.ok) {
      return new Response("Invalid RSS filters", { status: 400 });
    }

    const cache = (caches as CacheStorageWithDefault).default;
    const key = new Request(url.toString(), { method: "GET" });
    const cached = await cache.match(key);
    if (cached) {
      const cachedEtag = cached.headers.get("etag");
      if (
        cachedEtag &&
        matchesIfNoneMatch(request.headers.get("if-none-match"), cachedEtag)
      ) {
        return notModifiedResponse(cachedEtag);
      }
      return request.method === "HEAD" ? new Response(null, cached) : cached;
    }

    let snapshot: Snapshot | null;
    try {
      snapshot = await env.RADAR_SNAPSHOT.get("snapshot-v1", "json");
    } catch {
      return new Response("Feed unavailable", { status: 503 });
    }
    if (
      !snapshot ||
      snapshot.schema !== 1 ||
      snapshot.mode !== "live" ||
      !Array.isArray(snapshot.items) ||
      !Array.isArray(snapshot.sources)
    ) {
      return new Response("Feed unavailable", { status: 503 });
    }

    const body =
      url.pathname === "/feed.xml"
        ? rss(
            filterFeed(snapshot.items, filters.tools, filters.events),
            url.origin,
            false,
          )
        : JSON.stringify({
            schema: 1,
            mode: "live",
            updatedAt: snapshot.updatedAt,
            items: snapshot.items,
            sources: snapshot.sources,
            resetHistory: snapshot.resetHistory,
            summary: snapshot.summary,
          });
    const etag = await computeEtag(body);
    const headers = {
      "Content-Type":
        url.pathname === "/feed.xml"
          ? "application/rss+xml; charset=utf-8"
          : "application/json; charset=utf-8",
      "Cache-Control": CACHE_CONTROL,
      ETag: etag,
    };
    const response = new Response(body, { headers });
    ctx.waitUntil(cache.put(key, response.clone()).catch(() => {}));

    if (matchesIfNoneMatch(request.headers.get("if-none-match"), etag)) {
      return notModifiedResponse(etag);
    }
    return request.method === "HEAD" ? new Response(null, response) : response;
  },
};

export default worker;
