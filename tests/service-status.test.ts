import test from "node:test";
import assert from "node:assert/strict";
import { parseService } from "../lib/service-status";
import { baselineServices, serviceChanges, isFresh, statusCatalog, summarizeServices } from "../lib/service-view";
import { intervals } from "../lib/personal-reminders";
import type { FeedItem, ServiceStatus } from "../types/radar";
const at = "2026-01-02T00:00:00.000Z",
  later = "2026-01-02T00:05:00.000Z",
  end = "2026-01-02T00:10:00.000Z";
const openai = (cli = "operational") =>
  JSON.stringify({
    components: [
      { id: "chat", name: "Conversations", status: "operational" },
      { id: "cli", name: "CLI", status: cli },
    ],
  });
test("OpenAI CLI transitions are timed observations, preserve history and do not mutate previous snapshots", () => {
  const first = parseService("status-openai", openai(), undefined, at);
  assert.deepEqual(
    first.map((x) => x.level),
    ["operational", "operational"],
  );
  const second = parseService(
    "status-openai",
    openai("partial_outage"),
    undefined,
    later,
    first,
  );
  assert.equal(second[1].incidents[0].startedAt, later);
  assert.equal(second[1].incidents[0].observed, true);
  const third = parseService("status-openai", openai(), undefined, end, second);
  assert.equal(third[1].incidents[0].state, "resolved");
  assert.equal(third[1].incidents[0].resolvedAt, end);
  assert.equal(second[1].incidents[0].state, "active");
  assert.throws(() =>
    parseService(
      "status-openai",
      JSON.stringify({ components: [] }),
      undefined,
      at,
    ),
  );
});
test("statuspage incident scope excludes unrelated components and uses provider start and resolved time", () => {
  const c = (id: string, name: string) => ({ id, name, status: "operational" });
  const summary = JSON.stringify({
    components: [c("code", "Claude Code"), c("ios", "claude.ai")],
    incidents: [],
  });
  const incident = (id: string, component: string) => ({
    id,
    name: "Service incident",
    status: "resolved",
    created_at: later,
    started_at: at,
    updated_at: end,
    resolved_at: end,
    components: [{ id: component }],
  });
  const history = JSON.stringify({
    incidents: [incident("one", "code"), incident("two", "ios")],
  });
  const [service] = parseService("status-claude", summary, history, end);
  assert.deepEqual(
    service.incidents.map((i) => i.id),
    ["one"],
  );
  assert.equal(service.incidents[0].startedAt, at);
  assert.equal(service.incidents[0].resolvedAt, end);
  assert.throws(() => parseService("status-claude", summary, "{}", end));
});
test("Google feed is incident-only and excludes Gemini Notebook and malformed records", () => {
  const input = JSON.stringify([
    {
      id: "abc123",
      service_name: "Gemini",
      begin: at,
      modified: later,
      end,
      external_desc: "**Summary:** Reported disruption. **Description:** More",
    },
    {
      id: "abc124",
      service_name: "Gemini Notebook",
      begin: at,
      modified: later,
    },
  ]);
  const [s] = parseService("status-gemini", input, undefined, end);
  assert.equal(s.level, "no_active_reported");
  assert.deepEqual(
    s.incidents.map((i) => i.id),
    ["abc123"],
  );
});
test("service alerts silently baseline, restrict selected tools, reject stale data and report transitions once", () => {
  const now = Date.parse(at);
  const base: ServiceStatus = {
    key: "x",
    label: "Codex CLI",
    tools: ["Codex CLI"],
    scope: "component",
    url: "https://status.openai.com/",
    level: "operational",
    incidents: [],
    lastSuccess: at,
  };
  const baseline = baselineServices([base], now);
  const start = {
    ...base,
    level: "degraded" as const,
    lastSuccess: later,
    incidents: [
      {
        id: "incident",
        name: "Issue",
        state: "active" as const,
        startedAt: later,
        updatedAt: later,
        url: base.url,
      },
    ],
  };
  assert.equal(
    serviceChanges([start], ["ChatGPT"], baseline, now, Date.parse(later))
      .changes.length,
    0,
  );
  assert.equal(
    serviceChanges([start], ["Codex CLI"], {}, now, Date.parse(later)).changes
      .length,
    0,
  );
  assert.equal(
    serviceChanges(
      [{ ...start, error: "failed" }],
      ["Codex CLI"],
      baseline,
      now,
      Date.parse(later),
    ).changes.length,
    0,
  );
  const first = serviceChanges(
    [start],
    ["Codex CLI"],
    baseline,
    now,
    Date.parse(later),
  );
  assert.equal(first.changes.length, 1);
  assert.equal(
    serviceChanges([start], ["Codex CLI"], first.next, now, Date.parse(later))
      .changes.length,
    0,
  );
  const resolved = {
    ...start,
    level: "operational" as const,
    lastSuccess: end,
    incidents: [
      {
        ...start.incidents[0],
        state: "resolved" as const,
        resolvedAt: end,
        updatedAt: end,
      },
    ],
  };
  assert.equal(
    serviceChanges([resolved], ["Codex CLI"], first.next, now, Date.parse(end))
      .changes.length,
    1,
  );
  assert.equal(isFresh(start, Date.parse(later) + 16 * 60000), false);
});
test("reset distribution uses observed intervals and reports sample size", () => {
  const mk = (n: number, time: string) =>
    ({
      id: String(n),
      tool: "Codex CLI",
      announcedAt: time,
      resetSource: "https://codexresettracker.com/",
    }) as FeedItem;
  const data = [
    mk(1, at),
    mk(2, later),
    mk(3, "2026-01-04T00:05:00.000Z"),
    mk(4, "2026-01-09T00:05:00.000Z"),
    mk(5, "2026-01-20T00:05:00.000Z"),
  ];
  assert.deepEqual(intervals(data, "Codex CLI"), {
    reports: 5,
    intervals: 4,
    buckets: [1, 1, 1, 1],
  });
  assert.deepEqual(intervals([], "Antigravity"), {
    reports: 0,
    intervals: 0,
    buckets: [0, 0, 0, 0],
  });
});

test("personal reminders notify only due opted-in values and persist deduplication", async () => {
  const { notifyReminders, reminderKey } =
    await import("../lib/personal-reminders");
  const store = new Map<string, string>();
  const sent: string[] = [];
  const storage = {
    getItem: (k: string) => store.get(k) ?? null,
    setItem: (k: string, v: string) => store.set(k, v),
  };
  class FakeNotification {
    static permission = "granted";
    constructor(public title: string) {
      sent.push(title);
    }
  }
  const keys = ["window", "Notification", "navigator", "localStorage"] as const;
  const original = keys.map((key) =>
    Object.getOwnPropertyDescriptor(globalThis, key),
  );
  try {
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
    const now = Date.parse(at);
    storage.setItem(
      reminderKey,
      JSON.stringify({
        "Codex CLI": {
          at: new Date(now - 60000).toISOString(),
          notify: true,
          delivered: false,
        },
        Antigravity: {
          at: new Date(now + 60000).toISOString(),
          notify: true,
          delivered: false,
        },
      }),
    );
    await notifyReminders(now);
    await notifyReminders(now);
    assert.deepEqual(sent, ["Codex CLI: personal reminder"]);
    assert.equal(
      JSON.parse(storage.getItem(reminderKey)!).Antigravity.delivered,
      false,
    );
    await notifyReminders(now + 120000);
    assert.deepEqual(sent, [
      "Codex CLI: personal reminder",
      "Antigravity: personal reminder",
    ]);
  } finally {
    keys.forEach((key, i) => {
      const d = original[i];
      if (d) Object.defineProperty(globalThis, key, d);
      else Reflect.deleteProperty(globalThis, key);
    });
  }
});

test("summarizeServices distinguishes active issues from stale or unknown services", () => {
  const now = Date.parse("2026-12-26T00:00:00Z");
  const fresh = new Date(now - 60_000).toISOString();
  const stale = new Date(now - 30 * 60_000).toISOString();
  assert.deepEqual(
    summarizeServices(
      [
        { ...statusCatalog[0], level: "operational", lastSuccess: fresh },
        { ...statusCatalog[1], level: "degraded", lastSuccess: fresh },
        { ...statusCatalog[2], level: "operational", lastSuccess: stale },
      ],
      now,
    ),
    { issues: 1, unknown: 1, label: "1 active issue · 1 status unknown" },
  );
  assert.deepEqual(
    summarizeServices(
      [
        { ...statusCatalog[0], level: "operational", lastSuccess: fresh },
        { ...statusCatalog[1], level: "no_active_reported", lastSuccess: fresh },
      ],
      now,
    ),
    { issues: 0, unknown: 0, label: "No active issues reported" },
  );
});
