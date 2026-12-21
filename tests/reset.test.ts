import test from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import {
  extractAntigravityResets,
  extractCodexResets,
} from "../lib/reset-ingest";
import { rss, sourcesView } from "../lib/radar-sync";
import { runSync } from "../scripts/sync-radar";

const x = "https://x.com/thsottiaux/status/2131602423676641488";
const anti = "https://x.com/_mohansolo/status/2129336314948681895";
const codexAtom = `<feed><entry><title>Global Codex reset confirmed.</title><content type="text">Global Codex reset confirmed.\nPosted: Dec 12, 2026, 04:09:55 · UTC\n“Happy day. Reset landed. https://t.co/abc”\nOriginal post: ${x}</content></entry></feed>`;
const verify = JSON.stringify({
  events: [
    {
      resetType: "automatic_global",
      lifecycle: "confirmed",
      verificationStatus: "primary_verified",
      confirmedAt: "2026-12-12T04:09:55.000Z",
      evidence: [
        {
          role: "confirmation",
          tier: "primary",
          verificationStatus: "primary_verified",
          sourceUrl: x,
          publishedAt: "2026-12-12T04:09:55.000Z",
        },
      ],
    },
  ],
});
const row = {
  kind: "reset",
  author: "@_mohansolo",
  date: "2026-12-05",
  iso: "2026-12-05T22:05:13Z",
  source: anti,
  quote:
    "Great news 🚀\nResetting Gemini quota for everyone!\nThanks for building.",
};
const antijson = (x: unknown) =>
  JSON.stringify({ resets: Array.isArray(x) ? x : [x] });
test("Codex requires a matching global primary confirmation, permalink and post time", () => {
  const items = extractCodexResets(codexAtom, verify);
  assert.equal(items.length, 1);
  const i = items[0];
  assert.equal(i.url, x);
  assert.equal(i.resetSource, "https://codexresettracker.com/");
  assert.equal(i.announcedAt, "2026-12-12T04:09:55.000Z");
  assert.equal(i.resetStatus, "completed");
  assert.equal(i.description, "“Reset landed.”");
  assert.equal(i.signal, "Quota & Reset");
  assert.equal(
    extractCodexResets(codexAtom, verify.replace("04:09:55", "04:09:56"))
      .length,
    0,
  );
  assert.equal(
    extractCodexResets(codexAtom, verify.replace('"confirmed"', '"scheduled"'))
      .length,
    0,
  );
  assert.equal(
    extractCodexResets(
      codexAtom,
      verify.replace('"automatic_global"', '"banked"'),
    ).length,
    0,
  );
  assert.equal(
    extractCodexResets(
      codexAtom.replace("Reset landed.", "Reset will land tomorrow."),
      verify,
    ).length,
    0,
  );
});
test("Antigravity announces current resets without claiming completion or adding emoji/punctuation", () => {
  const items = extractAntigravityResets(antijson([row, row]));
  assert.equal(items.length, 1);
  const i = items[0];
  assert.equal(i.url, anti);
  assert.equal(i.resetSource, "https://www.geminireset.net/antigravity-reset/");
  assert.equal(i.announcedAt, "2026-12-05T22:05:13.000Z");
  assert.equal(i.resetStatus, "announced");
  assert.equal(i.description, "“Resetting Gemini quota for everyone!”");
  assert.match(i.note, /CC BY 4\.0/);
  assert.doesNotMatch(i.description, /\p{Extended_Pictographic}|!\./u);
  assert.match(
    rss([i], "http://localhost:3000", false),
    /Fri, 05 Dec 2026 22:05:13 GMT|Sat, 05 Dec 2026 22:05:13 GMT/,
  );
  const a = extractAntigravityResets(
    antijson({
      ...row,
      quote:
        "Resetting Gemini quota on AGY for all users 🚀\nSome models are leaving.",
    }),
  );
  assert.equal(
    a[0].description,
    "“Resetting Gemini quota on AGY for all users”",
  );
});
test("rejects promises, questions, conditions, negation, individual resets and wrong authors", () => {
  for (const quote of [
    "We will reset Gemini quota for everyone tomorrow.",
    "Did not reset everyone's quota.",
    "If we reset everyone's quota, then check again.",
    "Can you reset all users' quotas?",
    "We are not resetting quota for everyone.",
    "Resetting quota for my account.",
    "Resetting Gemini quota for everyone isn't happening.",
  ])
    assert.equal(
      extractAntigravityResets(antijson({ ...row, quote })).length,
      0,
      quote,
    );
  for (const extra of [
    { kind: "promise" },
    { author: "@someone" },
    { source: "https://x.com/other/status/2129336314948681895" },
    { source: anti + "?ref=tracker" },
    { iso: "2026-02-30T22:05:13Z" },
    { iso: "2099-12-05T22:05:13Z" },
  ])
    assert.equal(
      extractAntigravityResets(antijson({ ...row, ...extra })).length,
      0,
    );
});
test("reset-only sync is isolated, avoids Gemini and deduplicates on the X permalink", async () => {
  const dir = await mkdtemp(join(tmpdir(), "radar-resets-"));
  try {
    let calls = 0;
    const f = (async (input: string | URL | Request) => {
      const u = String(input);
      if (u === "https://codexresettracker.com/feed.xml")
        return new Response(codexAtom);
      if (u === "https://nextreset.org/api/v1/events.json")
        return new Response(verify);
      if (u === "https://www.geminireset.net/api/v1/resets.json")
        return new Response(antijson(row));
      return new Response("", { status: 503 });
    }) as typeof fetch;
    const provider = async () => {
      calls++;
      throw new Error("provider should not be called");
    };
    const first = await runSync({
      dir,
      dryRun: false,
      force: true,
      fetcher: f,
      enricher: provider,
    });
    assert.equal(first.added, 2);
    assert.equal(calls, 0);
    assert.ok(
      first.snapshot.items.every((i) => i.resetSource && i.announcedAt),
    );
    const second = await runSync({
      dir,
      dryRun: false,
      force: true,
      fetcher: f,
      enricher: provider,
    });
    assert.equal(second.added, 0);
    assert.equal(second.snapshot.items.length, 2);
    assert.equal(calls, 0);
    const labels = sourcesView(second.snapshot.state).filter((s) =>
      s.id?.includes("-reset"),
    );
    assert.equal(labels.length, 2);
    assert.ok(labels.every((s) => s.frequency === "Every 5 minutes"));
    for (const [elapsed, checked] of [
      [299999, 0],
      [300000, 6],
    ]) {
      const run = await runSync({
        dir,
        dryRun: true,
        force: false,
        fetcher: f,
        enricher: provider,
        now: new Date(Date.parse(second.snapshot.updatedAt) + elapsed),
      });
      assert.equal(run.checked, checked);
      assert.equal(run.added, 0);
    }
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});

test("contextual Codex confirmation requires matching prior primary announcement", async () => {
  const { assessCodexReset } = await import("../lib/reset-ingest");
  const u = "https://x.com/thsottiaux/status/2134413765903069224";
  const prior = "https://x.com/thsottiaux/status/2134162240869916889";
  const atom = `<feed><entry><title>Global Codex reset confirmed.</title><content type="text">Global Codex reset confirmed.\nPosted: Dec 19, 2026, 22:21:11 · UTC\n“Back to 100%. What will you do?”\nOriginal post: ${u}</content></entry></feed>`;
  const data = {
    events: [
      {
        resetType: "automatic_global",
        lifecycle: "confirmed",
        verificationStatus: "primary_verified",
        announcementAt: "2026-12-19T05:41:43.000Z",
        confirmedAt: "2026-12-19T22:21:11.000Z",
        sourceUrl: prior,
        evidence: [
          {
            role: "announcement",
            tier: "primary",
            verificationStatus: "primary_verified",
            sourceUrl: prior,
            publishedAt: "2026-12-19T05:41:43.000Z",
          },
          {
            role: "confirmation",
            tier: "primary",
            verificationStatus: "primary_verified",
            sourceUrl: u,
            publishedAt: "2026-12-19T22:21:11.000Z",
          },
        ],
      },
    ],
  };
  const raw = JSON.stringify(data);
  const found = extractCodexResets(atom, raw);
  assert.equal(found[0].description, "“Back to 100%.”");
  assert.equal(assessCodexReset(atom, raw, found).status, "confirmed");
  data.events[0].evidence.shift();
  assert.equal(extractCodexResets(atom, JSON.stringify(data)).length, 0);
  assert.equal(
    assessCodexReset(atom, JSON.stringify(data), []).status,
    "conflict",
  );
});
test("contextual variants require matching evidence, and newer unmatched posts indicate conflict", async () => {
  const { assessCodexReset } = await import("../lib/reset-ingest");
  const u = "https://x.com/thsottiaux/status/2134413765903069224",
    prior = "https://x.com/thsottiaux/status/2134162240869916889";
  const atom = (quote: string) =>
    `<feed><entry><title>Global Codex reset confirmed.</title><content type="text">Global Codex reset confirmed.\nPosted: Dec 19, 2026, 22:21:11 · UTC\n“${quote}”\nOriginal post: ${u}</content></entry></feed>`;
  const event = {
    resetType: "automatic_global",
    lifecycle: "confirmed",
    verificationStatus: "primary_verified",
    announcementAt: "2026-12-19T05:41:43.000Z",
    confirmedAt: "2026-12-19T22:21:11.000Z",
    evidence: [
      {
        role: "announcement",
        tier: "primary",
        verificationStatus: "primary_verified",
        sourceUrl: prior,
        publishedAt: "2026-12-19T05:41:43.000Z",
      },
      {
        role: "confirmation",
        tier: "primary",
        verificationStatus: "primary_verified",
        sourceUrl: u,
        publishedAt: "2026-12-19T22:21:11.000Z",
      },
    ],
  };
  for (const v of ["All done.", "Back at 100%!"])
    assert.equal(
      extractCodexResets(atom(v), JSON.stringify({ events: [event] })).length,
      1,
    );
  for (const v of ["Not all done.", "Are we back at 100%?", "Maybe all done."])
    assert.equal(
      extractCodexResets(atom(v), JSON.stringify({ events: [event] })).length,
      0,
    );
  const old = {
    ...event,
    confirmedAt: "2026-12-12T04:09:55.000Z",
    evidence: [
      {
        role: "confirmation",
        tier: "primary",
        verificationStatus: "primary_verified",
        sourceUrl: x,
        publishedAt: "2026-12-12T04:09:55.000Z",
      },
    ],
  };
  assert.equal(
    assessCodexReset(atom("All done."), JSON.stringify({ events: [old] }), [])
      .status,
    "conflict",
  );
  const pending = {
    ...event,
    lifecycle: "scheduled",
    confirmedAt: undefined,
    evidence: [event.evidence[0]],
  };
  const pendingReview = assessCodexReset(
    "<feed></feed>",
    JSON.stringify({ events: [pending] }),
    [],
  );
  assert.equal(pendingReview.status, "pending");
  assert.equal(pendingReview.sourceUrl, prior);
});

test("reset history remains separate from the 250-card feed limit", async () => {
  const { writeFile } = await import("node:fs/promises");
  const dir = await mkdtemp(join(tmpdir(), "radar-reset-history-"));
  try {
    const history = Array.from({ length: 260 }, (_, i) => ({
      id: `reset-${100000000000 + i}`,
      tool: "Codex CLI",
      date: "2026-12-12",
      announcedAt: "2026-12-12T04:09:55.000Z",
      title: "Codex reset confirmed by tracker",
      description: "Reset landed.",
      note: "Tracker report.",
      url: `https://x.com/thsottiaux/status/${100000000000 + i}`,
      resetSource: "https://codexresettracker.com/",
      resetStatus: "completed",
      signal: "Quota & Reset",
      version: "Tracker report",
    }));
    await writeFile(
      join(dir, "feed.json"),
      JSON.stringify({
        schema: 1,
        mode: "live",
        updatedAt: "2026-12-19T00:00:00Z",
        items: history.slice(0, 250),
        resetHistory: history,
        sources: [],
        state: {},
        seen: {},
      }),
    );
    const fetcher = (async () =>
      new Response("", { status: 503 })) as typeof fetch;
    const result = await runSync({
      dir,
      dryRun: false,
      force: true,
      fetcher,
      enricher: async () => {
        throw Error("unused");
      },
    });
    assert.equal(result.snapshot.items.length, 250);
    assert.equal(result.snapshot.resetHistory?.length, 260);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});
