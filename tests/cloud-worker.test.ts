import test from "node:test";
import assert from "node:assert/strict";
import worker from "../deploy/worker";

test("public endpoints omit internal state, support ETag 304, and keep RSS filters", async () => {
  const cache = new Map<string, Response>();
  Object.defineProperty(globalThis, "caches", {
    configurable: true,
    value: {
      default: {
        match: async (request: Request) => cache.get(request.url)?.clone(),
        put: async (request: Request, response: Response) => {
          cache.set(request.url, response);
        },
      },
    },
  });
  const item = {
    id: "1",
    tool: "Cursor" as const,
    version: "1",
    date: "2026-01-01",
    signal: "General" as const,
    title: "Test",
    description: "Update",
    note: "Update",
    url: "https://cursor.com/",
  };
  let reads = 0;
  const env = {
    RADAR_SNAPSHOT: {
      get: async () => {
        reads++;
        return {
          schema: 1,
          mode: "live",
          updatedAt: "2026-01-01",
          items: [item],
          sources: [],
          state: { secret: "baseline" },
          seen: { private: "hash" },
        };
      },
    },
    ASSETS: { fetch: async () => new Response("asset") },
  };
  const pending: Promise<unknown>[] = [];
  const ctx = { waitUntil: (p: Promise<unknown>) => { pending.push(p); } };

  const json = await worker.fetch(new Request("https://example.com/data/feed.json"), env, ctx);
  assert.equal(json.status, 200);
  const etag = json.headers.get("etag");
  assert.ok(etag && etag.startsWith('"'));
  const data = await json.json();
  assert.equal(data.items.length, 1);
  assert.equal("state" in data, false);
  assert.equal("seen" in data, false);
  await Promise.all(pending);

  const cached304 = await worker.fetch(
    new Request("https://example.com/data/feed.json", {
      headers: { "If-None-Match": etag },
    }),
    env,
    ctx,
  );
  assert.equal(cached304.status, 304);
  assert.equal(reads, 1);

  const weak304 = await worker.fetch(
    new Request("https://example.com/data/feed.json", {
      headers: { "If-None-Match": `W/${etag}` },
    }),
    env,
    ctx,
  );
  assert.equal(weak304.status, 304);

  const rss = await worker.fetch(new Request("https://example.com/feed.xml?tool=Cursor"), env, ctx);
  assert.match(await rss.text(), /Cursor: Test/);
  assert.equal((await worker.fetch(new Request("https://example.com/feed.xml?tool=invalid"), env, ctx)).status, 400);
  assert.equal((await worker.fetch(new Request("https://example.com/data/feed.json?tool=Cursor"), env, ctx)).status, 400);
  assert.equal((await worker.fetch(new Request("https://example.com/"), env, ctx)).status, 200);
});
