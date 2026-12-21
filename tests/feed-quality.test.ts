import test from "node:test";
import assert from "node:assert/strict";
import {
  classify,
  displayItem,
  isInfrastructure,
  importance,
} from "../lib/feed-quality";
import { groupFeed } from "../lib/feed-view";
import { rss } from "../lib/radar-sync";
import type { FeedItem } from "../types/radar";
const base: FeedItem = {
  id: "1",
  tool: "OpenCode",
  version: "v1.0.0",
  date: "2026-12-20",
  title: "Lower idle GPU usage",
  description: "",
  note: "Original unmodified source note",
  url: "https://github.com/anomalyco/opencode/releases/tag/v1.0.0",
  signal: "General",
};
test("critical classifications distinguish real retirements and technical cleanup", () => {
  assert.equal(
    classify("We are retiring the Gemini model in June"),
    "Critical",
  );
  assert.equal(
    classify("Support for Intel-based Macs ends January 15, 2027"),
    "Critical",
  );
  assert.equal(
    classify(
      "Added retirement warnings for Claude Opus 4.1, which retires on Bedrock",
    ),
    "Critical",
  );
  assert.equal(
    classify(
      "Deprecated connections from cloud sessions to servers that support only DSA",
    ),
    "Critical",
  );
  assert.notEqual(
    classify("Lower GPU usage by retiring the idle storage writer thread"),
    "Critical",
  );
  assert.notEqual(
    classify(
      "Shared external workspace retirement now admits historical sessions",
    ),
    "Critical",
  );
  assert.equal(
    displayItem({
      ...base,
      signal: "Critical",
      title: "Urgent security advisory",
    }).signal,
    "Critical",
  );
  assert.equal(
    displayItem({
      ...base,
      signal: "Critical",
      version: "Observed change",
      title: "Pro price changed",
    }).signal,
    "Critical",
  );
});
test("old and new display copy drops author debris and duplicate prefixes, keeping original notes and identity", () => {
  const original = {
    ...base,
    title: "Expanded GUI plugin SDK",
    description:
      "Expanded GUI plugin SDK: Desktop adds new slots and menus. (#123) by @contributor",
  };
  const item = displayItem(original);
  assert.equal(item.description, "Desktop adds new slots and menus.");
  assert.equal(item.note, original.note);
  assert.equal(item.id, original.id);
  const raw = {
    ...base,
    title:
      "Lower idle and background CPU and GPU usage by releasing GPU resources when minimized or closed",
    description:
      "pausing background polling, skipping streaming wakes for hidden windows, lowering idle polling for settled browser tabs, and retiring the idle storage writer thread with additional unrelated implementation details that continue for a long time, including more detailed implementation notes about the background scheduling and caching behavior across multiple different interfaces and environments.",
    signal: "Critical" as const,
  };
  const cleaned = displayItem(raw);
  assert.equal(cleaned.signal, "General");
  assert.ok(cleaned.description.length < raw.description.length);
  assert.equal(cleaned.note, raw.note);
  assert.match(
    rss([original], "https://radar.example", false),
    /Desktop adds new slots and menus/,
  );
});
test("long titles split without losing deadline and infrastructure filtering is conservative", () => {
  const title =
    "Deprecated connections from cloud sessions to servers that support only DSA or the original Diffie-Hellman: they end on or after January 4, 2027; update such servers by then";
  const item = displayItem({ ...base, title, signal: "Critical" });
  assert.ok(item.title.length < title.length);
  assert.match(item.title + item.description, /January 4, 2027/);
  assert.equal(item.signal, "Critical");
  assert.equal(
    isInfrastructure({ ...base, title: "chore: update dependencies" }),
    true,
  );
  assert.equal(
    isInfrastructure({
      ...base,
      title: "chore: update dependencies",
      signal: "Critical",
    }),
    false,
  );
  assert.ok(importance({ ...base, signal: "Critical" }) > importance(base));
});
test("only exact same-day same-company cross-source titles group, preserving each source", () => {
  const title =
    "This exact long announcement is shared across two official sources";
  const a = {
      ...base,
      tool: "Gemini" as const,
      title,
      url: "https://blog.google/one",
    },
    b = {
      ...base,
      id: "2",
      tool: "Gemini CLI" as const,
      title,
      url: "https://github.com/google-gemini/gemini-cli/releases/tag/v1.0.0",
    };
  const group = groupFeed([a, b]);
  assert.equal(group.length, 1);
  assert.equal(group[0].kind, "duplicate");
  assert.deepEqual(
    group[0].items.map((x) => x.url),
    [a.url, b.url],
  );
  assert.equal(
    groupFeed([a, { ...b, title: title + " for different users" }]).length,
    2,
  );
  assert.equal(groupFeed([a, { ...b, date: "2026-12-19" }]).length, 2);
  assert.equal(groupFeed([a, { ...b, tool: "ChatGPT" }]).length, 2);
});

test("internal infrastructure criteria spare user-facing deletion and preserve unsplittable titles", () => {
  assert.equal(
    isInfrastructure({
      ...base,
      title: "Daemon ownership improved",
      note: "Internal daemon lifecycle ownership is reconciled.",
    }),
    true,
  );
  assert.equal(
    isInfrastructure({
      ...base,
      title: "Delete retained sessions",
      note: "Trusted users can now delete retained sessions after the external workspace is retired.",
    }),
    false,
  );
  const title =
    "A detailed announcement " +
    "with carefully described functionality ".repeat(5) +
    "without any safe clause boundary";
  assert.equal(displayItem({ ...base, title }).title, title);
});

test("long headings split at explanatory parentheses and GPU mechanism reads as a sentence", () => {
  const title =
    "Add optional include=files and conditional revision query parameters to GET /api/plugin/gui (plus files and filesError fields and updated bindings) so remote clients fetch bundles once with extension and size checks.";
  const result = displayItem({ ...base, title });
  assert.equal(
    result.title,
    "Add optional include=files and conditional revision query parameters to GET /api/plugin/gui",
  );
  assert.ok(result.description.startsWith("(plus files"));
  const gpu = displayItem({
    ...base,
    title:
      "Lower idle and background CPU and GPU usage by releasing GPU resources when minimized or closed",
    description: "Additional detailed implementation details, ".repeat(12),
  });
  assert.equal(
    gpu.description,
    "GPU resources are released when minimized or closed.",
  );
});
