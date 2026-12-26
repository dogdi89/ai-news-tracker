import test from "node:test";
import assert from "node:assert/strict";
import type { FeedItem } from "../types/radar";
import {
  buildFeedGroups,
  groupFeed,
  matchesFeedSearch,
  parseReadIds,
  partitionReadingFeed,
  pruneKnownIds,
  toggleReadId,
  markVisibleRead,
  resetAuthor,
} from "../lib/feed-view";
const base: FeedItem = {
  id: "1",
  tool: "Claude Code",
  version: "v2.1.353",
  date: "2026-12-18",
  title: "A new capability",
  description: "A useful source excerpt.",
  note: "A useful source excerpt.",
  url: "https://github.com/anthropics/claude-code/releases/tag/v2.1.353",
  signal: "New Feature",
};
test("same exact versioned release groups while preserving distinct item signals and details", () => {
  const critical = {
    ...base,
    id: "2",
    title: "Old model support is ending",
    signal: "Critical" as const,
  };
  const groups = groupFeed([base, critical]);
  assert.equal(groups.length, 1);
  assert.deepEqual(
    groups[0].items.map((i) => i.id),
    ["1", "2"],
  );
  assert.deepEqual(
    groups[0].items.map((i) => i.signal),
    ["New Feature", "Critical"],
  );
  assert.equal(groups[0].items[1].title, critical.title);
  assert.equal(groupFeed([critical]).length, 1);
});
test("only same tool, version, day and exact trusted release are grouped", () => {
  const otherVersion = { ...base, id: "2", version: "v2.1.354" },
    otherDay = { ...base, id: "3", date: "2026-12-19" },
    otherTool = { ...base, id: "4", tool: "Codex CLI" as const },
    otherURL = {
      ...base,
      id: "5",
      url: "https://github.com/anthropics/claude-code/releases/tag/v2.1.354",
    };
  assert.equal(
    groupFeed([base, otherVersion, otherDay, otherTool, otherURL]).length,
    5,
  );
  const reset = {
    ...base,
    id: "6",
    resetSource: "https://codexresettracker.com/",
  };
  assert.equal(groupFeed([base, reset]).length, 2);
});
test("generic same-day articles stay separate, while explicit Devin Desktop versions group", () => {
  const generic = {
    ...base,
    tool: "ChatGPT" as const,
    version: "Release notes",
    url: "https://help.openai.com/en/articles/6825453-chatgpt-release-notes",
  };
  assert.equal(groupFeed([generic, { ...generic, id: "7" }]).length, 2);
  const devin = {
    ...base,
    tool: "Windsurf" as const,
    version: "Devin Desktop v3.17.21",
    url: "https://docs.devin.ai/desktop/changelog",
  };
  assert.equal(groupFeed([devin, { ...devin, id: "8" }]).length, 1);
  assert.equal(
    groupFeed([devin, { ...devin, id: "9", version: "Devin Desktop v3.17.20" }])
      .length,
    2,
  );
});
test("search uses AND tokens across tool, company, version, signal, author and notes", () => {
  const codex = {
    ...base,
    tool: "Codex CLI" as const,
    version: "v0.179.0",
    signal: "Critical" as const,
  };
  assert.equal(matchesFeedSearch(codex, "codex 0.179"), true);
  assert.equal(matchesFeedSearch(base, "claude critical"), false);
  assert.equal(
    matchesFeedSearch({ ...base, signal: "Critical" }, "Claude critical"),
    true,
  );
  assert.equal(matchesFeedSearch(base, "anthropic excerpt", "Anthropic"), true);
  const reset = {
    ...codex,
    resetSource: "https://codexresettracker.com/",
    url: "https://x.com/thsottiaux/status/2134413765903069224",
  };
  assert.equal(resetAuthor(reset), "thsottiaux");
  assert.equal(matchesFeedSearch(reset, "codex tibo"), true);
  assert.equal(matchesFeedSearch(reset, "@thsottiaux 0.179"), true);
  assert.equal(matchesFeedSearch(reset, "codex missing"), false);
});
test("read state is immutable, toggleable, and bulk marking affects visible items only", () => {
  const original = new Set(["existing"]);
  const read = markVisibleRead(original, [base]);
  assert.deepEqual([...original], ["existing"]);
  assert.deepEqual([...read], ["existing", "1"]);
  const unread = toggleReadId(read, "1");
  assert.equal(unread.has("1"), false);
  assert.equal(unread.has("existing"), true);
  assert.deepEqual(parseReadIds(["1", "1", "", 3, "2"]), ["1", "2"]);
  assert.deepEqual(parseReadIds(null), []);
});

test("unread updates are one global time-sorted list, separate from grouped read updates", () => {
  const older = { ...base, id: "older", publishedAt: "2026-12-18T01:00:00Z", signal: "Critical" as const };
  const newer = { ...base, id: "newer", tool: "Gemini" as const, publishedAt: "2026-12-18T20:00:00Z" };
  const read = { ...base, id: "read", publishedAt: "2026-12-18T23:00:00Z" };
  const ids = new Set(["read"]);
  const input = [older, read, newer];
  const result = partitionReadingFeed(input, ids, "published");
  assert.deepEqual(result.unread.map(i => i.id), ["newer", "older"]);
  assert.deepEqual(result.read.map(i => i.id), ["read"]);
  const next = partitionReadingFeed(input, toggleReadId(ids, "newer"), "published");
  assert.deepEqual(next.unread.map(i => i.id), ["older"]);
  assert.deepEqual(next.read.map(i => i.id), ["read", "newer"]);
  assert.deepEqual(input.map(i => i.id), ["older", "read", "newer"]);
  assert.equal(partitionReadingFeed(input, markVisibleRead(ids, input), "published").unread.length, 0);
  assert.deepEqual(partitionReadingFeed([
    {...older, detectedAt: "2026-12-19T10:00:00Z"},
    {...newer, detectedAt: "2026-12-19T09:00:00Z"},
  ], ids, "detected").unread.map(i => i.id), ["older", "newer"]);
});

test("importance sorting and release grouping apply consistently to unread updates", () => {
  const critical = { ...base, id: "crit", publishedAt: "2026-12-18T01:00:00Z", signal: "Critical" as const };
  const feature = { ...base, id: "feat", publishedAt: "2026-12-18T20:00:00Z", signal: "New Feature" as const };
  const sameRelease = { ...base, id: "feat2", publishedAt: "2026-12-18T19:00:00Z", signal: "New Feature" as const };

  const importanceOrdered = partitionReadingFeed([feature, critical, sameRelease], new Set(), "published", true);
  assert.deepEqual(importanceOrdered.unread.map((i) => i.id), ["crit", "feat", "feat2"]);

  const groupedByDefault = buildFeedGroups([feature, critical, sameRelease], "published", false);
  assert.equal(groupedByDefault.length, 1);
  assert.deepEqual(groupedByDefault[0].items.map((i) => i.id), ["feat", "crit", "feat2"]);

  const groupedByImportance = buildFeedGroups(importanceOrdered.unread, "published", true);
  assert.equal(groupedByImportance.length, 2);
  assert.deepEqual(groupedByImportance[0].items.map((i) => i.id), ["crit"]);
  assert.deepEqual(groupedByImportance[1].items.map((i) => i.id), ["feat", "feat2"]);
});

test("pruneKnownIds retains only IDs present in a non-empty feed", () => {
  const stored = new Set(["a", "stale", "b"]);
  assert.deepEqual([...pruneKnownIds(stored, [{ id: "b" }, { id: "c" }])], ["b"]);
  assert.deepEqual([...pruneKnownIds(stored, [])], ["a", "stale", "b"]);
});
