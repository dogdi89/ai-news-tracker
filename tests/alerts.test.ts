import assert from "node:assert/strict";
import test from "node:test";
import { newReports } from "../lib/reset-alerts";
import type { FeedItem } from "../types/radar";

test("alert only on fresh, unseen, opted-in tracker announcements", () => {
  const now = Date.parse("2026-12-19T03:00:00Z");
  const item: FeedItem = {
    id: "reset-a",
    tool: "Codex CLI",
    title: "Reset",
    version: "Tracker report",
    description: "",
    note: "",
    date: "2026-12-19",
    url: "https://x.com/thsottiaux/status/1234567890",
    signal: "Quota & Reset",
    announcedAt: new Date(now - 5000).toISOString(),
    resetSource: "https://codexresettracker.com/",
  };
  const both = { Antigravity: now - 10000, "Codex CLI": now - 10000 };
  const other: FeedItem = { ...item, tool: "Antigravity", id: "reset-b" };
  assert.deepEqual(newReports([item, item, other], both, [], now), [
    item,
    other,
  ]);
  assert.deepEqual(newReports([item, other], both, [item.id], now), [other]);
  assert.deepEqual(
    newReports([item, other], { "Codex CLI": now - 10000 }, [], now),
    [item],
  );
  assert.deepEqual(newReports([item], { "Codex CLI": now }, [], now), []);
  assert.deepEqual(newReports([item], both, [], now + 86400000), []);
  assert.deepEqual(newReports([item], both, [], now - 6000), []);
  assert.deepEqual(
    newReports([{ ...item, resetSource: undefined }], both, [], now),
    [],
  );
});
