import test from "node:test";
import assert from "node:assert/strict";
import { normalizeSnapshot, staleSyncWarning } from "../lib/feed-snapshot";
import type { Source } from "../types/radar";

const catalog: Source[] = [
  {
    id: "cursor",
    tool: "Cursor",
    url: "https://cursor.com/changelog",
    frequency: "Every 6 hours",
  },
  {
    id: "status-openai",
    tool: "Codex CLI",
    url: "https://status.openai.com/",
    frequency: "Every 5 minutes",
  },
];

test("normalizeSnapshot handles sample arrays and rejects malformed payloads", () => {
  const sample = normalizeSnapshot(
    [
      {
        id: "1",
        tool: "Claude Code",
        version: "Update",
        date: "2026-01-01",
        signal: "Yeni Yetenek",
        title: "Old title",
        description: "Old desc",
        note: "Note",
        url: "https://example.com",
      },
    ],
    catalog,
  );
  assert.equal(sample.sample, true);
  assert.equal(sample.items[0].signal, "New Feature");
  assert.equal(sample.items[0].title, "Continue long conversations");
  assert.equal(sample.services.length, 5);
  assert.throws(() => normalizeSnapshot({ schema: 2 }, catalog));
});

test("normalizeSnapshot merges live items, service states, sources, and masks raw errors", () => {
  const live = normalizeSnapshot(
    {
      schema: 1,
      mode: "live",
      updatedAt: "2026-12-20T00:00:00Z",
      summary: {
        requested: "extractive",
        checkedAt: "2026-12-20T00:00:00Z",
        accepted: 0,
        fallbacks: 0,
        deterministic: 1,
      },
      items: [
        {
          id: "live-1",
          tool: "Cursor",
          version: "1.0",
          date: "2026-12-20",
          signal: "General",
          title: "Release note",
          description: "Details",
          note: "Details",
          url: "https://cursor.com/changelog",
        },
      ],
      sources: [
        {
          id: "cursor",
          tool: "Cursor",
          url: "https://cursor.com/changelog",
          frequency: "Every 6 hours",
          error: "raw internal stack trace",
          lastChecked: "2026-12-20T00:00:00Z",
        },
        {
          id: "status-openai",
          tool: "Codex CLI",
          url: "https://status.openai.com/",
          frequency: "Every 5 minutes",
          lastSuccess: "2026-12-20T00:00:00Z",
          services: [
            {
              key: "openai-codex",
              label: "Codex CLI",
              tools: ["Codex CLI"],
              scope: "OpenAI CLI component",
              url: "https://status.openai.com/",
              level: "degraded",
              incidents: [],
              lastSuccess: "2026-12-20T00:00:00Z",
            },
          ],
        },
      ],
    },
    catalog,
  );

  assert.equal(live.sample, false);
  assert.equal(live.summaryReport?.requested, "extractive");
  assert.equal(live.sources[0].error, "Check failed; previous data was retained.");
  assert.equal(live.services.find((s) => s.key === "openai-codex")?.level, "degraded");
  assert.equal(live.services.find((s) => s.key === "openai-chatgpt")?.lastSuccess, "2026-12-20T00:00:00Z");
});

test("staleSyncWarning flags snapshots past threshold and ignores fresh or invalid dates", () => {
  const now = Date.parse("2026-12-26T03:00:00Z");
  assert.equal(staleSyncWarning("2026-12-26T02:30:00Z", now), null);
  assert.equal(staleSyncWarning("2026-12-25T21:00:00Z", now), "6h ago");
  assert.equal(staleSyncWarning("2026-12-22T03:00:00Z", now), "4d ago");
  assert.equal(staleSyncWarning("invalid", now), null);
});
