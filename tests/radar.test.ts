import test from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, readFile, writeFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { configs } from "../lib/radar-sync-types";
import {
  baseline,
  enrich,
  extract,
  fetchSource,
  mockEnricher,
  rss,
} from "../lib/radar-sync";
import { runSync } from "../scripts/sync-radar";

const cursor = configs.find((c) => c.id === "cursor")!;
const rssFixture = `<rss><channel><item><title>New editor feature</title><link>https://cursor.com/changelog/feature</link><pubDate>Fri, 18 Dec 2026 12:00:00 GMT</pubDate><description>We added a useful new capability for editing projects safely.</description></item></channel></rss>`;
test("dated RSS entries have stable IDs, validated sources, and escaped RSS output", async () => {
  const a = extract(cursor, rssFixture);
  assert.equal(a.length, 1);
  assert.equal(a[0].date, "2026-12-18");
  assert.equal(extract(cursor, rssFixture)[0].id, a[0].id);
  assert.equal(
    extract(
      cursor,
      rssFixture.replace(
        "https://cursor.com/changelog/feature",
        "https://evil.example/",
      ),
    ).length,
    0,
  );
  const item = await enrich(a[0], mockEnricher);
  assert.ok(item);
  assert.match(
    rss([{ ...item, title: "A & B" }], "http://localhost:3000", false),
    /A &amp; B/,
  );
});
test("v0 parser handles a dated article and rejects undated text", () => {
  const v = configs.find((c) => c.id === "v0")!;
  const html =
    '<article><header><h2>v0 Spend Caps for enterprise teams</h2></header><time datetime="2026-11-20"></time><p>Spend Caps are now available for enterprise customers.</p></article>';
  assert.equal(extract(v, html)[0].title, "v0 Spend Caps for enterprise teams");
  assert.equal(extract(v, html.replace("2026-11-20", "bad date")).length, 0);
});
test("pricing extracts numeric plan details and ignores navigation", () => {
  const text = baseline(
    "<nav>Plan $999</nav><main><h2>Pro plan</h2><div><div><p>$17</p><p>Per month, billed annually.</p></div></div><p>Usage quota resets each month.</p></main>",
  );
  assert.match(text, /\$17/);
  assert.doesNotMatch(text, /999/);
});
test("rejects source redirect before requesting unrelated host", async () => {
  let called = 0;
  const f = (async () => {
    called++;
    return new Response("", {
      status: 302,
      headers: { location: "https://unrelated.example/" },
    });
  }) as typeof fetch;
  await assert.rejects(fetchSource(cursor, f));
  assert.equal(called, 1);
});
test("rejects fabricated evidence and ignores arbitrary command output", async () => {
  const raw = extract(cursor, rssFixture)[0];
  await assert.rejects(
    enrich(raw, async () => ({
      title: "Test title",
      description: "A valid-looking description for a test.",
      signal: "General",
      evidence: "invented evidence",
    })),
  );
  const result = await enrich(raw, async () => ({
    ...(await mockEnricher(raw)),
    command: "rm -rf /",
  }));
  assert.ok(result);
  assert.equal(result.command, undefined);
});
test("isolated sync: no sample mixing, deduplication, price failure retains baseline, skip no write, corrupt snapshot safe", async () => {
  const dir = await mkdtemp(join(tmpdir(), "ai-radar-test-"));
  try {
    const path = join(dir, "feed.json");
    await writeFile(path, JSON.stringify([{ id: "sample", tool: "Cursor" }]));
    let price = "$17";
    let calls = 0;
    const fetcher = (async (input: string | URL | Request) => {
      calls++;
      const url = String(input);
      const cfg = configs.find((c) => c.url === url)!;
      if (cfg.id === "cursor") return new Response(rssFixture, { status: 200 });
      if (cfg.id === "claude-plans")
        return new Response(
          `<main><h2>Pro plan</h2><p>${price} per month with annual billing.</p><p>Usage quota resets monthly.</p></main>`,
        );
      return new Response("unavailable", { status: 503 });
    }) as typeof fetch;
    const first = await runSync({
      dir,
      dryRun: false,
      force: true,
      enricher: mockEnricher,
      fetcher,
      now: new Date("2026-12-19T00:00:00Z"),
    });
    assert.equal(first.added, 1);
    assert.ok(first.snapshot.items.every((x) => x.id !== "sample"));
    assert.ok(first.snapshot.state["claude-plans"].baseline);
    assert.equal(first.snapshot.state["claude-plans"].changedAt, undefined);
    let enrichCalls = 0;
    const enrichCounter = async (raw: Parameters<typeof mockEnricher>[0]) => {
      enrichCalls++;
      return mockEnricher(raw);
    };
    const second = await runSync({
      dir,
      dryRun: false,
      force: true,
      enricher: enrichCounter,
      fetcher,
      now: new Date("2026-12-19T01:00:00Z"),
    });
    assert.equal(second.added, 0);
    assert.equal(enrichCalls, 0);
    const saved = await readFile(path, "utf8");
    const noop = await runSync({
      dir,
      dryRun: false,
      force: false,
      enricher: enrichCounter,
      fetcher,
      now: new Date("2026-12-19T01:01:00Z"),
    });
    assert.equal(noop.checked, 0);
    assert.equal(noop.published, false);
    assert.equal(await readFile(path, "utf8"), saved);
    price = "$22";
    const failed = await runSync({
      dir,
      dryRun: false,
      force: true,
      enricher: async () => {
        throw Error("mock failure");
      },
      fetcher,
      now: new Date("2026-12-20T01:00:00Z"),
    });
    assert.equal(
      failed.snapshot.state["claude-plans"].baseline,
      second.snapshot.state["claude-plans"].baseline,
    );
    assert.equal(failed.snapshot.items.length, 1);
    const beforeDry = await readFile(path, "utf8");
    await runSync({
      dir,
      dryRun: true,
      force: true,
      enricher: mockEnricher,
      fetcher,
      now: new Date("2026-12-21T01:00:00Z"),
    });
    assert.equal(await readFile(path, "utf8"), beforeDry);
    await writeFile(path, "{corrupt");
    await assert.rejects(
      runSync({
        dir,
        dryRun: false,
        force: true,
        enricher: mockEnricher,
        fetcher,
      }),
    );
    assert.equal(await readFile(path, "utf8"), "{corrupt");
    assert.ok(calls > 0);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});

test("bootstrap ignores old backfill but later overflow remains retryable", async () => {
  const dir = await mkdtemp(join(tmpdir(), "ai-radar-history-"));
  try {
    const makeFeed = (count: number) =>
      `<rss><channel>${Array.from({ length: count }, (_, i) => `<item><title>Feature ${i}</title><link>https://cursor.com/changelog/${i}</link><pubDate>Fri, 18 Dec 2026 12:00:00 GMT</pubDate><description>Detailed release note number ${i} with enough evidence to summarize.</description></item>`).join("")}</channel></rss>`;
    let body = makeFeed(5);
    let calls = 0;
    const fetcher = (async (input: string | URL | Request) =>
      String(input) === cursor.url
        ? new Response(body)
        : new Response("", { status: 503 })) as typeof fetch;
    const provider = async (raw: Parameters<typeof mockEnricher>[0]) => {
      calls++;
      return mockEnricher(raw);
    };
    await runSync({
      dir,
      dryRun: false,
      force: true,
      fetcher,
      enricher: provider,
    });
    assert.equal(calls, 3);
    await runSync({
      dir,
      dryRun: false,
      force: true,
      fetcher,
      enricher: provider,
    });
    assert.equal(calls, 3);
    body = makeFeed(9);
    await runSync({
      dir,
      dryRun: false,
      force: true,
      fetcher,
      enricher: provider,
    });
    assert.equal(calls, 6);
    await runSync({
      dir,
      dryRun: false,
      force: true,
      fetcher,
      enricher: provider,
    });
    assert.equal(calls, 7);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});
test("Windsurf successor parser only accepts identified Desktop release notes", () => {
  const cfg = configs.find((c) => c.id === "windsurf")!;
  const text =
    "# Devin Desktop Changelog\n\n> Release notes for every Devin Desktop (Windsurf) stable release\n\n**v3.17.21**\n\nDecember 15, 2026\n\n**Fixed**\n\n* Picking another organization now switches to it.\n";
  const item = extract(cfg, text)[0];
  assert.equal(item.date, "2026-12-15");
  assert.equal(item.version, "Devin Desktop v3.17.21");
  assert.equal(
    extract(
      cfg,
      text.replace(
        "Devin Desktop (Windsurf) stable release",
        "Devin product release",
      ),
    ).length,
    0,
  );
});
test("non-material plan edits are skipped", async () => {
  const cfg = configs.find((c) => c.id === "claude-plans")!;
  const { pricingRaw } = await import("../lib/radar-sync");
  const raw = pricingRaw(
    cfg,
    "Pro plan $17 per month",
    "Pro plan $17 monthly",
    "2026-12-19T00:00:00Z",
  );
  assert.ok(raw);
  const result = await enrich(raw, async () => ({
    ...(await mockEnricher(raw)),
    material: false,
  }));
  assert.equal(result, null);
});

test("Gemini handler uses a server-side key and parses a mocked response without network", async () => {
  const oldFetch = globalThis.fetch,
    oldKey = process.env.GEMINI_API_KEY,
    oldModel = process.env.GEMINI_MODEL;
  try {
    process.env.GEMINI_API_KEY = "dummy-test-key";
    process.env.GEMINI_MODEL = "gemini-test-model";
    let called = 0;
    globalThis.fetch = (async (
      input: string | URL | Request,
      init?: RequestInit,
    ) => {
      called++;
      assert.match(
        String(input),
        /^https:\/\/generativelanguage\.googleapis\.com\/v1beta\/models\/gemini-test-model:generateContent$/,
      );
      assert.equal(
        (init?.headers as Record<string, string>)["x-goog-api-key"],
        "dummy-test-key",
      );
      return Response.json({
        candidates: [
          {
            content: {
              parts: [
                {
                  text: JSON.stringify({
                    title: "New feature",
                    description: "Read the details of the official update.",
                    signal: "New Feature",
                    evidence: "We added a useful new capability",
                  }),
                },
              ],
            },
          },
        ],
      });
    }) as typeof fetch;
    const { gemini } = await import("../scripts/sync-radar");
    const raw = extract(cursor, rssFixture)[0];
    const item = await enrich(raw, gemini);
    assert.equal(item?.title, "New feature");
    assert.equal(called, 1);
  } finally {
    globalThis.fetch = oldFetch;
    if (oldKey === undefined) delete process.env.GEMINI_API_KEY;
    else process.env.GEMINI_API_KEY = oldKey;
    if (oldModel === undefined) delete process.env.GEMINI_MODEL;
    else process.env.GEMINI_MODEL = oldModel;
  }
});

test("deterministic signals classify support endings, quota changes and capabilities without false reset warnings", async () => {
  const { classify } = await import("../lib/radar-sync");
  assert.equal(
    classify("Support for Intel-based Macs ends January 15, 2027"),
    "Critical",
  );
  assert.equal(classify("v0 Spend Caps for enterprise teams"), "Quota & Reset");
  assert.equal(
    classify("Fixed workflow agents starting over after a usage limit reset"),
    "General",
  );
  assert.equal(
    classify("We’re rolling out Live 1.2 in ChatGPT Voice"),
    "New Feature",
  );
});
test("source-only extractor preserves evidence, skips generic notes and labels price and quota changes", async () => {
  const { extractiveEnricher, pricingRaw } = await import("../lib/radar-sync");
  const cfg = configs.find((c) => c.id === "claude-plans")!;
  const money = pricingRaw(
    cfg,
    "Pro plan costs $17 per month",
    "Pro plan costs $20 per month",
    "2026-12-19T00:00:00Z",
  );
  assert.ok(money);
  assert.equal((await enrich(money, extractiveEnricher))?.signal, "Critical");
  const quota = pricingRaw(
    cfg,
    "Usage limit 100 requests per month",
    "Usage limit 200 requests per month",
    "2026-12-19T00:00:00Z",
  );
  assert.ok(quota);
  assert.equal(
    (await enrich(quota, extractiveEnricher))?.signal,
    "Quota & Reset",
  );
  const copy = pricingRaw(
    cfg,
    "Pro costs $17 per month",
    "Pro now costs $17 per month",
    "2026-12-19T00:00:00Z",
  );
  assert.ok(copy);
  assert.equal(await enrich(copy, extractiveEnricher), null);
  const raw = extract(cursor, rssFixture)[0];
  const value = await enrich(raw, extractiveEnricher);
  assert.ok(value);
  assert.ok(raw.note.includes(value.description));
});
test("release bullets remain separate, drop rc versions and do not append contributor credits", () => {
  const c = configs.find((x) => x.id === "claude")!;
  const xml = `<feed><entry><title>v2.1.1-rc1</title><link href="https://github.com/anthropics/claude-code/releases/tag/v2.1.1-rc1"/><updated>2026-12-19T12:00:00Z</updated><content type="html"><![CDATA[<ul><li>A prerelease capability should never be included here</li></ul>]]></content></entry><entry><title>v2.1.1</title><link href="https://github.com/anthropics/claude-code/releases/tag/v2.1.1"/><updated>2026-12-18T12:00:00Z</updated><content type="html"><![CDATA[<ul><li>Added a meaningful new capability for projects by @person in #123</li><li>Bug fixes and reliability improvements</li><li>Added an unrelated second capability for projects</li></ul>]]></content></entry></feed>`;
  const items = extract(c, xml);
  assert.equal(items.length, 2);
  assert.ok(items.every((i) => i.version === "v2.1.1"));
  assert.ok(items.every((i) => !i.note.includes("@person")));
  assert.ok(items.every((i) => !i.note.includes("\n")));
});
test("search handles Turkish and English dotted and dotless i", async () => {
  const { normalizeSearch } = await import("../lib/search");
  assert.ok(
    normalizeSearch("Intel işlemci").includes(normalizeSearch("intel")),
  );
  assert.equal(normalizeSearch("İSTANBUL"), normalizeSearch("istanbul"));
  assert.equal(normalizeSearch("IŞIK"), normalizeSearch("ışık"));
});
test("source-only sync publishes an isolated live snapshot without any API key", async () => {
  const { extractiveEnricher } = await import("../lib/radar-sync");
  const dir = await mkdtemp(join(tmpdir(), "ai-radar-no-api-"));
  const old = process.env.GEMINI_API_KEY;
  delete process.env.GEMINI_API_KEY;
  try {
    const fetcher = (async (input: string | URL | Request) =>
      String(input) === cursor.url
        ? new Response(rssFixture)
        : new Response("", { status: 503 })) as typeof fetch;
    const result = await runSync({
      dir,
      dryRun: false,
      force: true,
      enricher: extractiveEnricher,
      fetcher,
    });
    assert.equal(result.added, 1);
    assert.equal(result.published, true);
    assert.equal(result.snapshot.mode, "live");
    assert.ok(result.snapshot.items[0].description);
  } finally {
    if (old !== undefined) process.env.GEMINI_API_KEY = old;
    await rm(dir, { recursive: true, force: true });
  }
});

test("extractive long bullet splits at natural punctuation without duplicating text", async () => {
  const { extractiveEnricher } = await import("../lib/radar-sync");
  const text =
    "Added retirement warnings for Claude Opus 4.1, which retires on Bedrock on January 8, 2027 and was retired on Vertex on September 14, 2026; use /model to switch";
  const raw = {
    id: "1",
    tool: "Claude Code" as const,
    date: "2026-12-19",
    title: text,
    note: text,
    url: "https://github.com/anthropics/claude-code/releases",
    version: "v2.1.353",
  };
  const item = await enrich(raw, extractiveEnricher);
  assert.ok(item);
  assert.equal(item.title, text);
  assert.equal(item.description, "");
});

test("Ollama extracts user-facing model additions and suppresses internal-only changes", () => {
  const cfg = configs.find((c) => c.id === "ollama")!;
  const xml = `<feed><entry><title>v1.2.3</title><link href="https://github.com/ollama/ollama/releases/tag/v1.2.3"/><updated>2026-12-19T12:00:00Z</updated><content type="html"><![CDATA[<ul><li>mlxrunner: draft the next block behind a lone verification by @dev in #10</li><li>mlxrunner: add NemoChonk (Mistral 5) with quantized trunk import by @dev in #11</li><li>Add muse-glimmer-1.5 by @dev in #12</li><li>llama.cpp: version bump b13494 by @dev in #13</li></ul>]]></content></entry></feed>`;
  const found = extract(cfg, xml);
  assert.deepEqual(
    found.map((x) => x.title),
    ["add NemoChonk (Mistral 5)", "Add muse-glimmer-1.5"],
  );
  assert.ok(found.every((x) => !x.title.includes("mlxrunner")));
});

test("skips prerelease tag URLs even when their display titles look stable, before deduplication", () => {
  const cfg = configs.find((c) => c.id === "ollama")!;
  const xml = `<feed><entry><title>v1.2.3</title><link href="https://github.com/ollama/ollama/releases/tag/v1.2.3-rc0"/><updated>2026-12-19T12:00:00Z</updated><content type="html"><![CDATA[<ul><li>Add muse-glimmer-1.5</li></ul>]]></content></entry><entry><title>v1.2.3</title><link href="https://github.com/ollama/ollama/releases/tag/v1.2.3"/><updated>2026-12-19T12:00:00Z</updated><content type="html"><![CDATA[<ul><li>Add muse-glimmer-1.5</li></ul>]]></content></entry><entry><title>v1.2.4-rc1: Add an experimental model</title><link href="https://github.com/ollama/ollama/releases/tag/v1.2.4-rc1"/><updated>2026-12-19T12:00:00Z</updated><content type="html"><![CDATA[<p>Experimental model support is now available for testing.</p>]]></content></entry></feed>`;
  const items = extract(cfg, xml);
  assert.equal(items.length, 1);
  assert.equal(
    items[0].url,
    "https://github.com/ollama/ollama/releases/tag/v1.2.3",
  );
  assert.equal(items[0].version, "v1.2.3");
});
test("password or factory reset alone does not imply a quota change", async () => {
  const { classify } = await import("../lib/radar-sync");
  assert.notEqual(
    classify("Reset your password with the new recovery screen"),
    "Quota & Reset",
  );
  assert.notEqual(
    classify("Factory reset is available in the device settings"),
    "Quota & Reset",
  );
  assert.equal(
    classify("Daily usage quota resets after 24 hours"),
    "Quota & Reset",
  );
});

test("signal migration is idempotent and preserves all legacy categories", async () => {
  const { migrateSignal } = await import("../lib/radar-tools");
  for (const [legacy, current] of [
    ["Kota & Reset", "Quota & Reset"],
    ["Yeni Yetenek", "New Feature"],
    ["Kritik Değişiklik", "Critical"],
    ["Genel Güncelleme", "General"],
  ]) {
    assert.equal(migrateSignal(legacy), current);
    assert.equal(migrateSignal(current), current);
  }
});
test("legacy tool selections migrate without overriding later explicit choices", async () => {
  const { legacyTools, allTools, migrateSelected } =
    await import("../lib/radar-tools");
  assert.deepEqual(migrateSelected(legacyTools, null), allTools);
  assert.deepEqual(migrateSelected(["Cursor", "Ollama"], null), [
    "Cursor",
    "Ollama",
  ]);
  assert.deepEqual(migrateSelected(legacyTools, "2"), legacyTools);
  assert.equal(allTools.length, 21);
});
test("legacy snapshot migration preserves historical items, source state and deduplication", async () => {
  const { getLive } = await import("../lib/radar-sync");
  const old = {
    schema: 1,
    mode: "live",
    updatedAt: "2026-12-19T00:00:00Z",
    items: [
      {
        id: "old",
        tool: "Cursor",
        version: "v1",
        date: "2026-12-18",
        title: "Historical release",
        note: "A preserved historical release note.",
        description: "A preserved historical release note.",
        signal: "Yeni Yetenek",
        url: "https://cursor.com/changelog",
      },
    ],
    sources: [],
    state: {
      "claude-plans": { id: "claude-plans", baseline: "Pro $17 per month" },
    },
    seen: { old: "abc" },
  };
  const migrated = getLive(old);
  assert.ok(migrated);
  assert.equal(migrated.items[0].signal, "New Feature");
  assert.equal(migrated.items[0].id, "old");
  assert.equal(migrated.state["claude-plans"].baseline, "Pro $17 per month");
  assert.deepEqual(migrated.seen, { old: "abc" });
  assert.equal(getLive(migrated)?.items[0].signal, "New Feature");
});
test("stable release extraction suppresses routine contributor metadata, prereleases and mechanical patches", () => {
  const cfg = configs.find((c) => c.id === "gemini-cli")!;
  const xml = `<feed><entry><title>Release v0.75.0-preview.1</title><link href="https://github.com/google-gemini/gemini-cli/releases/tag/v0.75.0-preview.1"/><updated>2026-12-18T12:00:00Z</updated><content type="html"><![CDATA[<ul><li>Add a feature in preview builds only</li></ul>]]></content></entry><entry><title>Release v0.74.1</title><link href="https://github.com/google-gemini/gemini-cli/releases/tag/v0.74.1"/><updated>2026-12-17T12:00:00Z</updated><content type="html"><![CDATA[<ul><li>fix(patch): cherry-pick a patch from the prior branch</li><li>@person made their first contribution in #123</li><li>feat(cli): Add a useful project configuration feature</li></ul>]]></content></entry></feed>`;
  const items = extract(cfg, xml);
  assert.equal(items.length, 1);
  assert.equal(items[0].version, "v0.74.1");
  assert.equal(items[0].title, "Add a useful project configuration feature");
});
test("Codex stable release parsing uses the dated official page and rejects alpha tags", () => {
  const cfg = configs.find((c) => c.id === "codex-cli")!;
  const html =
    '<meta property="og:url" content="/openai/codex/releases/tag/rust-v0.179.0"><relative-time datetime="2026-12-17T22:51:58Z"></relative-time><div class="markdown-body"><ul><li>Open files from the terminal sidebar on your desktop.</li></ul></div>';
  const result = extract(cfg, html);
  assert.equal(result[0].date, "2026-12-17");
  assert.equal(result[0].version, "v0.179.0");
  assert.equal(
    extract(cfg, html.replace("rust-v0.179.0", "rust-v0.180.0-alpha.1")).length,
    0,
  );
});
test("technical quota errors and retired experimental flags are not policy alerts", async () => {
  const { classify } = await import("../lib/radar-sync");
  assert.notEqual(
    classify("Preserve provider.quota errors in sessions"),
    "Quota & Reset",
  );
  assert.notEqual(
    classify("Retiring the experimental toggle in settings"),
    "Critical",
  );
});

test("long release headlines use short source boundaries without repeating the full note", async () => {
  const cfg = configs.find((c) => c.id === "cline")!;
  const xml = `<feed><entry><title>v4.1.29</title><link href="https://github.com/cline/cline/releases/tag/v4.1.29"/><updated>2026-12-16T12:00:00Z</updated><content type="html"><![CDATA[<ul><li>Refreshed the model catalog. Adds 8 providers and drops four older providers. Default models change for 90 providers.</li><li>Expanded GUI plugin SDK: Desktop expands the SDK with zero-build TypeScript and JSX, several widgets, and scoped command permissions for plugins.</li></ul>]]></content></entry></feed>`;
  const items = extract(cfg, xml);
  assert.equal(items[0].title, "Refreshed the model catalog.");
  assert.equal(items[1].title, "Expanded GUI plugin SDK");
  const { extractiveEnricher } = await import("../lib/radar-sync");
  const output = await enrich(items[0], extractiveEnricher);
  assert.ok(output);
  assert.notEqual(output.title, output.description);
  assert.ok(output.description.startsWith("Adds 8 providers"));
});

test("legacy sample copy is English in both feed and RSS", async () => {
  const { migrateSampleItem } = await import("../lib/sample-copy");
  const item = migrateSampleItem({
    id: "3",
    tool: "Gemini",
    date: "2026-12-16",
    title: "Kullanım limitleri",
    description: "Günlük kullanım sınırı.",
    version: "Güncelleme",
    signal: "Kota & Reset" as never,
    note: "Sample release note about limits.",
    url: "https://gemini.google.com/updates",
  });
  assert.equal(item.signal, "Quota & Reset");
  assert.equal(item.title, "Example: daily usage allowance");
  assert.equal(item.version, "Update");
  assert.match(rss([item], "http://localhost:3000", true), /Sample Feed/);
  assert.doesNotMatch(rss([item], "http://localhost:3000", true), /Kullanım/);
});
