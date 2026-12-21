import test from "node:test";
import assert from "node:assert/strict";
import type { FeedItem } from "../types/radar";
import {
  groupFeed,
  matchesFeedSearch,
  parseReadIds,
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
