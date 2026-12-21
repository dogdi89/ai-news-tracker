import test from "node:test";
import assert from "node:assert/strict";
import type { FeedItem, ServiceStatus } from "../types/radar";
import { eventForItem, filterFeed } from "../lib/feed-events";
import { monthlyEquivalent, retirementDays } from "../lib/pricing";
import {
  defaultRuleSettings,
  isQuiet,
  ruleConfigKey,
  ruleStateKey,
  startRules,
  processRules,
  suppressLegacy,
  readRuleState,
  type RuleSettings,
} from "../lib/personal-rules";
const base: FeedItem = {
  id: "base",
  tool: "Gemini",
  version: "Release notes",
  date: "2026-12-20",
  title: "Update",
  description: "",
  note: "Source",
  url: "https://example.com",
  signal: "General",
};
test("model event requires an explicit named launch and excludes retirement and catalog updates", () => {
  assert.equal(
    eventForItem({ ...base, title: "Introducing Gemini Helium" }),
    "model",
  );
  assert.equal(
    eventForItem({
      ...base,
      title: "Gemini Helium",
      description: "Gemini Helium is now available across all plans.",
    }),
    "model",
  );
  assert.equal(
    eventForItem({ ...base, title: "Claude Opus 4.1 retirement warnings" }),
    "routine",
  );
  assert.equal(
    eventForItem({
      ...base,
      title: "Model catalog refresh adds Claude Opus 4.1",
    }),
    "routine",
  );
  assert.equal(
    eventForItem({
      ...base,
      title: "Change the default model to Gemini Helium",
    }),
    "routine",
  );
  assert.deepEqual(
    filterFeed(
      [
        base,
        { ...base, id: "reset", tool: "Codex CLI", resetSource: "tracker" },
      ],
      ["Codex CLI"],
      ["reset"],
    ).map((i) => i.id),
    ["reset"],
  );
  assert.equal(monthlyEquivalent(200, "year"), 200 / 12);
  assert.equal(
    retirementDays("2027-01-14", new Date("2027-01-13T12:00:00Z")),
    1,
  );
});
function fakeBrowser() {
  const data = new Map<string, string>();
  const notices: { title: string; body: string }[] = [];
  const storage = {
    getItem: (k: string) => data.get(k) ?? null,
    setItem: (k: string, v: string) => data.set(k, v),
    removeItem: (k: string) => data.delete(k),
  };
  class FakeNotification {
    static permission = "granted";
    constructor(title: string, options: { body: string }) {
      notices.push({ title, body: options.body });
    }
  }
  const keys = ["window", "Notification", "navigator", "localStorage"] as const;
  const saved = keys.map((k) => Object.getOwnPropertyDescriptor(globalThis, k));
  Object.defineProperty(globalThis, "window", {
    configurable: true,
    value: { Notification: FakeNotification },
  });
  Object.defineProperty(globalThis, "Notification", {
    configurable: true,
    value: FakeNotification,
  });
  Object.defineProperty(globalThis, "navigator", {
    configurable: true,
    value: {},
  });
  Object.defineProperty(globalThis, "localStorage", {
    configurable: true,
    value: storage,
  });
  return {
    storage,
    notices,
    restore: () =>
      keys.forEach((k, i) => {
        const d = saved[i];
        if (d) Object.defineProperty(globalThis, k, d);
        else Reflect.deleteProperty(globalThis, k);
      }),
  };
}
function service(
  now: number,
  status: "operational" | "active" | "resolved",
  id = "a",
): ServiceStatus {
  const iso = (n: number) => new Date(n).toISOString();
  return {
    key: "codex",
    label: "Codex CLI",
    tools: ["Codex CLI"],
    scope: "component",
    url: "https://status.openai.com/",
    level: status === "active" ? "degraded" : "operational",
    lastSuccess: iso(now),
    incidents:
      status === "operational"
        ? []
        : [
            {
              id,
              name: "Issue",
              state: status,
              startedAt: iso(start + 60000),
              updatedAt: iso(now),
              resolvedAt: status === "resolved" ? iso(now) : undefined,
              url: "https://status.openai.com/",
            },
          ],
  };
}
const start = Date.parse("2026-12-20T12:00:00.000Z");
test("service rule waits for a fresh check after threshold, discards brief incidents and avoids phantom recovery", async () => {
  const mock = fakeBrowser();
  try {
    const config: RuleSettings = {
      ...defaultRuleSettings,
      rules: { "Codex CLI": { service: "immediate" } },
      serviceDelay: 5,
    };
    mock.storage.setItem(ruleConfigKey, JSON.stringify(config));
    startRules([], [service(start, "operational")], start);
    assert.equal(suppressLegacy("Codex CLI", "service"), true);
    assert.equal(suppressLegacy("Codex CLI", "reset"), false);
    await processRules([], [service(start + 60000, "active")], start + 60000);
    await processRules(
      [],
      [service(start + 60000, "active")],
      start + 7 * 60000,
    );
    assert.equal(mock.notices.length, 0);
    await processRules(
      [],
      [service(start + 8 * 60000, "resolved")],
      start + 8 * 60000,
    );
    assert.equal(mock.notices.length, 0);
    const laterStart = start + 10 * 60000;
    const active = service(laterStart, "active", "b");
    active.incidents[0].startedAt = new Date(laterStart).toISOString();
    await processRules([], [active], laterStart);
    const sustained = {
      ...active,
      lastSuccess: new Date(laterStart + 5 * 60000).toISOString(),
    };
    await processRules([], [sustained], laterStart + 5 * 60000);
    assert.equal(mock.notices.length, 1);
    assert.equal(mock.notices[0].title, "Codex CLI: incident reported");
    const resolved = {
      ...sustained,
      level: "operational" as const,
      lastSuccess: new Date(laterStart + 6 * 60000).toISOString(),
      incidents: [
        {
          ...active.incidents[0],
          state: "resolved" as const,
          resolvedAt: new Date(laterStart + 6 * 60000).toISOString(),
        },
      ],
    };
    await processRules([], [resolved], laterStart + 6 * 60000);
    await processRules([], [resolved], laterStart + 6 * 60000);
    assert.equal(mock.notices.length, 2);
    assert.match(mock.notices[1].title, /recovered/);
  } finally {
    mock.restore();
  }
});
test("quiet hours hold immediate events, digest includes headlines and silent baseline avoids replay", async () => {
  const mock = fakeBrowser();
  try {
    const evening = new Date(2026, 11, 20, 23, 0).getTime();
    const config: RuleSettings = {
      ...defaultRuleSettings,
      rules: { Gemini: { routine: "immediate" } },
      quiet: true,
      quietStart: "22:00",
      quietEnd: "07:00",
    };
    mock.storage.setItem(ruleConfigKey, JSON.stringify(config));
    startRules([base], [], evening);
    assert.equal(isQuiet(config, new Date(evening)), true);
    assert.equal(
      isQuiet(
        { ...config, quietStart: "22:00", quietEnd: "22:00" },
        new Date(evening),
      ),
      true,
    );
    await processRules([base], [], evening);
    assert.equal(mock.notices.length, 0);
    const next = { ...base, id: "new", title: "New release update" };
    await processRules([base, next], [], evening + 1000);
    assert.equal(mock.notices.length, 0);
    const morning = new Date(2026, 11, 21, 7, 1).getTime();
    await processRules([base, next], [], morning);
    assert.equal(mock.notices.length, 1);
    mock.storage.removeItem(ruleStateKey);
    mock.notices.length = 0;
    const config2: RuleSettings = {
      ...defaultRuleSettings,
      rules: { Gemini: { routine: "digest" } },
      digestTime: "09:00",
    };
    mock.storage.setItem(ruleConfigKey, JSON.stringify(config2));
    const t = new Date(2026, 11, 20, 8, 0).getTime();
    startRules([base], [], t);
    const updates = [1, 2, 3, 4].map((n) => ({
      ...base,
      id: String(n),
      title: `Headline ${n}`,
    }));
    await processRules([base, ...updates], [], t + 1000);
    assert.equal(mock.notices.length, 0);
    await processRules(
      [base, ...updates],
      [],
      new Date(2026, 11, 20, 9, 1).getTime(),
    );
    assert.equal(mock.notices.length, 1);
    assert.match(mock.notices[0].body, /Headline 1/);
    assert.match(mock.notices[0].body, /\+1 more/);
    assert.equal(readRuleState()?.pending.length, 0);
  } finally {
    mock.restore();
  }
});
