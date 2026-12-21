import test from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { copilotPrices, extract, extractiveEnricher } from "../lib/radar-sync";
import { configs } from "../lib/radar-sync-types";
import { allTools, migrateSelected } from "../lib/radar-tools";
import { runSync } from "../scripts/sync-radar";

const page = (pro = "10", plus = "39") =>
  `<main><section><h3>Pro</h3><p>$${pro} USD per user / month</p></section><section><h3>Pro+</h3><p>$${plus} USD per user / month</p></section></main>`;
test("structured prices require both unambiguous monthly USD cards", () => {
  assert.deepEqual(copilotPrices(page()), [
    { plan: "Pro", amount: "10", currency: "USD", basis: "per user / month" },
    { plan: "Pro+", amount: "39", currency: "USD", basis: "per user / month" },
  ]);
  assert.deepEqual(
    copilotPrices(page().replace("per user / month", "per year")),
    [],
  );
  assert.deepEqual(
    copilotPrices(
      page().replace("$10 USD", "$10 USD per user / month $20 USD"),
    ),
    [],
  );
  assert.deepEqual(copilotPrices(page().replace("USD", "EUR")), []);
});
test("price sync is silent at baseline, emits exact changes, retains failed observations", async () => {
  const dir = await mkdtemp(join(tmpdir(), "radar-prices-"));
  try {
    let html = page();
    const fetcher: typeof fetch = async (input) =>
      new Response(
        String(input).includes("features/copilot/plans") ? html : "unavailable",
        {
          status: String(input).includes("features/copilot/plans") ? 200 : 503,
        },
      );
    const run = (date: string) =>
      runSync({
        dir,
        force: true,
        dryRun: false,
        enricher: extractiveEnricher,
        fetcher,
        now: new Date(date),
      });
    const first = await run("2026-01-01T00:00:00Z");
    assert.equal(first.added, 0);
    assert.deepEqual(
      first.snapshot.state["copilot-prices"].priceHistory?.map((p) => p.amount),
      ["10", "39"],
    );
    assert.equal(
      first.snapshot.state["copilot-prices"].prices?.[0].amount,
      "10",
    );
    html = page("10.00", "39.0");
    const formatted = await run("2026-01-01T12:00:00Z");
    assert.equal(formatted.added, 0);
    assert.equal(
      formatted.snapshot.state["copilot-prices"].priceHistory?.length,
      2,
    );
    html = page("12");
    const second = await run("2026-01-02T00:00:00Z");
    assert.equal(second.newItems.length, 1);
    assert.deepEqual(
      second.snapshot.state["copilot-prices"].priceHistory?.map(
        (p) => p.amount,
      ),
      ["10", "39", "12"],
    );
    assert.match(
      second.newItems[0].description,
      /USD 10 per user \/ month to USD 12 per user \/ month/,
    );
    html = "layout changed";
    const third = await run("2026-01-03T00:00:00Z");
    assert.equal(third.added, 0);
    assert.equal(
      third.snapshot.state["copilot-prices"].prices?.[0].amount,
      "12",
    );
    assert.ok(third.snapshot.state["copilot-prices"].error);
    assert.equal(
      third.snapshot.state["copilot-prices"].priceHistory?.length,
      3,
    );
    assert.equal(
      JSON.parse(await readFile(join(dir, "feed.json"), "utf8")).items.length,
      1,
    );
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});
test("new tool migrations preserve deliberate subsets", () => {
  assert.deepEqual(migrateSelected(allTools.slice(0, 13), "2"), allTools);
  assert.deepEqual(migrateSelected(["Cursor"], "2"), ["Cursor"]);
  assert.deepEqual(migrateSelected(["Cursor"], "3"), ["Cursor"]);
  assert.deepEqual(
    migrateSelected(allTools.slice(0, 15), "4"),
    allTools.slice(0, 15),
  );
  assert.deepEqual(migrateSelected(allTools.slice(0, 15), "3"), allTools);
});
test("new release feeds reject prereleases and accept stable bullets", () => {
  for (const id of ["qwen-code", "openhands"]) {
    const cfg = configs.find((c) => c.id === id)!;
    const entry = (tag: string) =>
      `<entry><title>${tag}</title><link href="${cfg.page}/tag/${tag}"/><updated>2026-01-02T00:00:00Z</updated><content type="html">&lt;ul&gt;&lt;li&gt;Add support for a useful new feature in the terminal&lt;/li&gt;&lt;/ul&gt;</content></entry>`;
    assert.equal(
      extract(cfg, `<feed>${entry("v1.2.3")}${entry("v1.2.4-rc.1")}</feed>`)
        .length,
      1,
    );
  }
});
