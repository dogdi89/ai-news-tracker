import test from "node:test";
import assert from "node:assert/strict";
import { createOllamaEnricher, validLocalModel } from "../lib/ollama-enricher";
import { extract, enrich } from "../lib/radar-sync";
import { configs } from "../lib/radar-sync-types";
import { migrateSelected, allTools } from "../lib/radar-tools";
import { displayItem } from "../lib/feed-quality";
import { runSync } from "../scripts/sync-radar";
import type { SummaryReport } from "../types/radar";
const raw = {
  id: "123",
  tool: "Goose" as const,
  date: "2026-12-20",
  title: "Added a new terminal search feature.",
  note: "Added a new terminal search feature. Users can filter results across recent sessions.",
  url: "https://github.com/aaif-goose/goose/releases/tag/v1.2.3",
  version: "v1.2.3",
};
const report = (): SummaryReport => ({
  requested: "ollama",
  checkedAt: "2026-12-20T00:00:00Z",
  accepted: 0,
  fallbacks: 0,
  deterministic: 0,
});
test("local mode accepts only non-overlapping exact source excerpts, ignoring model material=false", async () => {
  const stats = report(),
    calls: string[] = [];
  const fake: typeof fetch = async (input, init) => {
    calls.push(String(input));
    assert.equal(init?.redirect, "manual");
    assert.equal(
      (init?.headers as Record<string, string>)["Authorization"],
      undefined,
    );
    return Response.json(
      String(input).endsWith("/show")
        ? { model_info: { "general.architecture": "qwen2" } }
        : {
            response: JSON.stringify({
              title: "Added a new terminal search feature.",
              description: "Users can filter results across recent sessions.",
              material: false,
            }),
          },
    );
  };
  const item = await enrich(raw, createOllamaEnricher("qwen3:4b", stats, fake));
  assert.ok(item);
  assert.equal(item.title, raw.title);
  assert.equal(stats.accepted, 1);
  assert.deepEqual(calls, [
    "http://127.0.0.1:11434/api/show",
    "http://127.0.0.1:11434/api/generate",
  ]);
});
test("unsupported local output, overlap, remote metadata and redirects fall back without losing source", async () => {
  for (const result of [
    {
      title: "Invented a payment bypass",
      description: "Users can filter results across recent sessions.",
    },
    {
      title: "Added a new terminal search feature.",
      description: "a new terminal search feature.",
    },
  ]) {
    const stats = report();
    const fake: typeof fetch = async (input) =>
      Response.json(
        String(input).endsWith("/show")
          ? { model_info: { "general.architecture": "qwen2" } }
          : { response: JSON.stringify(result) },
      );
    assert.ok(await enrich(raw, createOllamaEnricher("qwen3:4b", stats, fake)));
    assert.equal(stats.fallbacks, 1);
  }
  for (const show of [
    Response.json({
      model_info: { "general.architecture": "qwen2" },
      remote_host: "https://cloud.example",
    }),
    new Response(null, {
      status: 302,
      headers: { location: "https://cloud.example" },
    }),
  ]) {
    let calls = 0;
    const stats = report();
    const fake: typeof fetch = async () => {
      calls++;
      return show;
    };
    const fn = createOllamaEnricher("qwen3:4b", stats, fake);
    assert.ok(await enrich(raw, fn));
    assert.ok(await enrich({ ...raw, id: "other" }, fn));
    assert.equal(calls, 1);
    assert.equal(stats.fallbacks, 2);
  }
  assert.equal(validLocalModel("qwen3:4b"), true);
  for (const name of [
    "qwen:cloud",
    "host/model",
    "http://localhost",
    "../../foo",
  ])
    assert.equal(validLocalModel(name), false);
});
test("offline local model opens a circuit, price comparisons stay deterministic", async () => {
  let calls = 0;
  const stats = report();
  const fake: typeof fetch = async () => {
    calls++;
    throw Error("offline");
  };
  const fn = createOllamaEnricher("qwen3:4b", stats, fake);
  assert.ok(await enrich(raw, fn));
  assert.ok(await enrich({ ...raw, id: "2" }, fn));
  assert.equal(calls, 1);
  assert.equal(stats.fallbacks, 2);
  await fn({
    ...raw,
    version: "Observed change",
    before: "Pro $10 per month",
    after: "Pro $12 per month",
  });
  assert.equal(calls, 1);
  assert.equal(stats.deterministic, 1);
});
test("new sources accept stable release tags and reject prerelease titles and empty ComfyUI content", () => {
  for (const id of ["goose", "kilocode", "mistral-vibe", "comfyui", "zed"]) {
    const cfg = configs.find((c) => c.id === id)!;
    const entry = (title: string, tag: string, body: string) =>
      `<entry><title>${title}</title><link href="${cfg.page}/tag/${tag}"/><updated>2026-12-20T00:00:00Z</updated><content type="html">${body}</content></entry>`;
    const body =
      "&lt;ul&gt;&lt;li&gt;Add a useful new terminal search feature for users&lt;/li&gt;&lt;/ul&gt;";
    const xml = `<feed>${entry("v1.2.3 (release)", "v1.2.3", body)}${entry("v1.2.4 (pre-release)", "v1.2.4", body)}${entry("v1.2.5", "v1.2.5", "&lt;p&gt;ComfyUI v1.2.5&lt;/p&gt;")}</feed>`;
    const found = extract(cfg, xml);
    assert.equal(found.length, 1, id);
    assert.equal(found[0].version, "v1.2.3");
  }
  const cfg = configs.find((c) => c.id === "deepseek")!;
  const html =
    '<h2>Date: 2026-12-14</h2><h3 id="update">A model update</h3><p>The new model is available across Web, App and API.</p>';
  assert.equal(extract(cfg, html)[0].date, "2026-12-14");
  assert.deepEqual(migrateSelected(allTools.slice(0, 15), "3"), allTools);
  assert.deepEqual(migrateSelected(["Cursor"], "3"), ["Cursor"]);
});
test("display cleanup preserves original notes and first interval checks prioritize reset/status", async () => {
  const item = {
    ...raw,
    description: "",
    signal: "General" as const,
    title: "#17267 b843dec Thanks @rgbkrk! - Add a useful feature",
  };
  const cleaned = displayItem(item);
  assert.equal(cleaned.title, "Add a useful feature");
  assert.equal(cleaned.note, item.note);
  const seen: string[] = [];
  const fake: typeof fetch = async (input) => {
    seen.push(String(input));
    return new Response("", { status: 503 });
  };
  await runSync({
    dir: ".",
    dryRun: true,
    force: true,
    enricher: async () => {
      throw Error();
    },
    fetcher: fake,
  });
  const firstSix = seen.slice(0, 6);
  assert.ok(firstSix.includes("https://codexresettracker.com/feed.xml"));
  assert.ok(
    firstSix.includes("https://www.geminireset.net/api/v1/resets.json"),
  );
  assert.ok(!firstSix.some((url) => url.includes("releases.atom")));
});
