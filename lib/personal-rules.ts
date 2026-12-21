import type { FeedItem, ServiceStatus, ToolName } from "../types/radar";
import { allTools } from "./radar-tools";
import { eventForItem, type RuleEvent } from "./feed-events";
import {
  baselineServices,
  serviceChanges,
  isFresh,
  type AlertBaseline,
} from "./service-view";
import { showBrowserNotice } from "./service-alerts";
export const ruleEvents: RuleEvent[] = [
  "reset",
  "price",
  "model",
  "routine",
  "service",
];
export type RuleMode = "off" | "immediate" | "digest";
export type RuleSettings = {
  rules: Partial<Record<ToolName, Partial<Record<RuleEvent, RuleMode>>>>;
  quiet: boolean;
  quietStart: string;
  quietEnd: string;
  digestTime: string;
  serviceDelay: number;
};
export type QueuedRuleEvent = {
  id: string;
  tool: ToolName;
  event: RuleEvent;
  title: string;
  serviceKey?: string;
  incidentId?: string;
  serviceState?: "active" | "resolved";
  startedAt?: string;
};
export type RuleState = {
  enabledAt: number;
  seen: string[];
  services: AlertBaseline;
  pending: QueuedRuleEvent[];
  lastDigest: string;
  deliveredService: string[];
};
export const ruleConfigKey = "ai-radar-rules-config-v1",
  ruleStateKey = "ai-radar-rules-state-v1";
export const defaultRuleSettings: RuleSettings = {
  rules: {},
  quiet: false,
  quietStart: "22:00",
  quietEnd: "07:00",
  digestTime: "09:00",
  serviceDelay: 5,
};
const validTime = (v: unknown): v is string =>
  typeof v === "string" && /^(?:[01]\d|2[0-3]):[0-5]\d$/.test(v);
export function readRuleSettings(): RuleSettings {
  try {
    const x = JSON.parse(localStorage.getItem(ruleConfigKey) || "{}");
    const rules: RuleSettings["rules"] = {};
    for (const t of allTools) {
      for (const e of ruleEvents) {
        const value = x?.rules?.[t]?.[e];
        if (["off", "immediate", "digest"].includes(value)) {
          rules[t] ??= {};
          rules[t]![e] = value;
        }
      }
    }
    return {
      rules,
      quiet: x?.quiet === true,
      quietStart: validTime(x?.quietStart) ? x.quietStart : "22:00",
      quietEnd: validTime(x?.quietEnd) ? x.quietEnd : "07:00",
      digestTime: validTime(x?.digestTime) ? x.digestTime : "09:00",
      serviceDelay:
        Number.isInteger(x?.serviceDelay) &&
        x.serviceDelay >= 1 &&
        x.serviceDelay <= 1440
          ? x.serviceDelay
          : 5,
    };
  } catch {
    return structuredClone(defaultRuleSettings);
  }
}
export function modeFor(
  settings: RuleSettings,
  tool: ToolName,
  event: RuleEvent,
): RuleMode {
  return settings.rules[tool]?.[event] || "off";
}
export function readRuleState(): RuleState | null {
  try {
    const x = JSON.parse(localStorage.getItem(ruleStateKey) || "null");
    return x &&
      Number.isFinite(x.enabledAt) &&
      Array.isArray(x.seen) &&
      x.seen.every((v: unknown) => typeof v === "string") &&
      Array.isArray(x.pending) &&
      x.services &&
      typeof x.services === "object" &&
      typeof x.lastDigest === "string"
      ? {
          ...x,
          deliveredService: Array.isArray(x.deliveredService)
            ? x.deliveredService.filter((v: unknown) => typeof v === "string")
            : [],
        }
      : null;
  } catch {
    return null;
  }
}
export function startRules(
  items: FeedItem[],
  services: ServiceStatus[],
  now = Date.now(),
) {
  const state: RuleState = {
    enabledAt: now,
    seen: [...new Set(items.map((i) => i.id))].slice(-2000),
    services: baselineServices(services, now),
    pending: [],
    lastDigest: "",
    deliveredService: [],
  };
  localStorage.setItem(ruleStateKey, JSON.stringify(state));
}
export function stopRules() {
  localStorage.removeItem(ruleStateKey);
}
export function hasActiveRules() {
  const state = readRuleState();
  if (!state) return false;
  const settings = readRuleSettings();
  return allTools.some((tool) =>
    ruleEvents.some((event) => modeFor(settings, tool, event) !== "off"),
  );
}
export function suppressLegacy(tool: ToolName, event: "reset" | "service") {
  return (
    !!readRuleState() && modeFor(readRuleSettings(), tool, event) !== "off"
  );
}
const minute = (value: string) => {
  const [h, m] = value.split(":").map(Number);
  return h * 60 + m;
};
export function isQuiet(settings: RuleSettings, now: Date) {
  if (!settings.quiet) return false;
  if (settings.quietStart === settings.quietEnd) return true;
  const current = now.getHours() * 60 + now.getMinutes(),
    start = minute(settings.quietStart),
    end = minute(settings.quietEnd);
  return start < end
    ? current >= start && current < end
    : current >= start || current < end;
}
export function collectRules(
  state: RuleState,
  settings: RuleSettings,
  items: FeedItem[],
  services: ServiceStatus[],
  now: number,
): RuleState {
  const seen = new Set(state.seen),
    pending = [...state.pending];
  const ids = new Set(pending.map((x) => x.id));
  const today = new Date(now).toISOString().slice(0, 10),
    activationDay = new Date(state.enabledAt).toISOString().slice(0, 10);
  for (const item of items) {
    if (seen.has(item.id)) continue;
    seen.add(item.id);
    const event = eventForItem(item);
    const announced = item.announcedAt ? Date.parse(item.announcedAt) : null;
    if (
      !/^\d{4}-\d{2}-\d{2}$/.test(item.date) ||
      item.date < activationDay ||
      item.date > today ||
      (announced !== null &&
        (!Number.isFinite(announced) ||
          announced <= state.enabledAt ||
          announced > now + 300000)) ||
      modeFor(settings, item.tool, event) === "off"
    )
      continue;
    const id = "feed:" + item.id;
    if (!ids.has(id)) {
      pending.push({
        id,
        tool: item.tool,
        event,
        title: item.title.slice(0, 160),
      });
      ids.add(id);
    }
  }
  const updates = serviceChanges(
    services,
    allTools,
    state.services,
    state.enabledAt,
    now,
  );
  for (const { service, incident } of updates.changes) {
    for (const tool of service.tools) {
      const ref = service.key + "|" + incident.id + "|" + tool;
      if (incident.state === "resolved") {
        for (let index = pending.length - 1; index >= 0; index--)
          if (
            pending[index].serviceKey === service.key &&
            pending[index].incidentId === incident.id &&
            pending[index].tool === tool &&
            pending[index].serviceState === "active"
          )
            pending.splice(index, 1);
        if (!state.deliveredService.includes(ref)) continue;
      }
      if (modeFor(settings, tool, "service") === "off") continue;
      const id = `service:${service.key}:${incident.id}:${incident.state}:${tool}`;
      if (!ids.has(id)) {
        pending.push({
          id,
          tool,
          event: "service",
          title: `${service.label}: ${incident.state === "resolved" ? "recovered" : "incident reported"}`,
          serviceKey: service.key,
          incidentId: incident.id,
          serviceState: incident.state,
          startedAt: incident.startedAt,
        });
        ids.add(id);
      }
    }
  }
  // A fresh source that no longer contains an active incident must not release a delayed alert.
  const retained = pending.filter((e) => {
    if (e.event !== "service" || e.serviceState !== "active") return true;
    const service = services.find((s) => s.key === e.serviceKey);
    return (
      !service ||
      !isFresh(service, now) ||
      service.incidents.some(
        (i) => i.id === e.incidentId && i.state === "active",
      )
    );
  });
  return {
    ...state,
    seen: [...seen].slice(-2000),
    services: updates.next,
    pending: retained
      .filter((e) => modeFor(settings, e.tool, e.event) !== "off")
      .slice(-300),
  };
}
export async function processRules(
  items: FeedItem[],
  services: ServiceStatus[],
  now = Date.now(),
) {
  if (!("Notification" in window) || Notification.permission !== "granted")
    return;
  const run = async () => {
    let state = readRuleState();
    if (!state) return;
    const settings = readRuleSettings();
    state = collectRules(state, settings, items, services, now);
    localStorage.setItem(ruleStateKey, JSON.stringify(state));
    const date = new Date(now);
    if (isQuiet(settings, date)) return;
    const eligible = (e: QueuedRuleEvent) => {
      if (e.event !== "service") return true;
      const service = services.find((s) => s.key === e.serviceKey);
      if (!service || !isFresh(service, now)) return false;
      const incident = service.incidents.find(
        (i) => i.id === e.incidentId && i.state === e.serviceState,
      );
      if (!incident) return false;
      return (
        e.serviceState !== "active" ||
        (Number.isFinite(Date.parse(e.startedAt || "")) &&
          now - Date.parse(e.startedAt!) >= settings.serviceDelay * 60000 &&
          Date.parse(service.lastSuccess || "") >=
            Date.parse(e.startedAt!) + settings.serviceDelay * 60000)
      );
    };
    const markDelivered = (e: QueuedRuleEvent) => {
      if (e.event !== "service") return;
      const ref = e.serviceKey + "|" + e.incidentId + "|" + e.tool;
      state!.deliveredService = state!.deliveredService.filter(
        (v) => v !== ref,
      );
      if (e.serviceState === "active") state!.deliveredService.push(ref);
      state!.deliveredService = state!.deliveredService.slice(-500);
    };
    for (const e of [...state.pending]) {
      if (modeFor(settings, e.tool, e.event) !== "immediate" || !eligible(e))
        continue;
      await showBrowserNotice(
        e.event === "service" ? e.title : `${e.tool}: ${e.title}`,
        "AI News Tracker rule · observed update",
        `rule-${e.id}`,
      );
      markDelivered(e);
      state.pending = state.pending.filter((x) => x.id !== e.id);
      localStorage.setItem(ruleStateKey, JSON.stringify(state));
    }
    const day = `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;
    const ready =
      date.getHours() * 60 + date.getMinutes() >= minute(settings.digestTime);
    const digest = state.pending.filter(
      (e) => modeFor(settings, e.tool, e.event) === "digest" && eligible(e),
    );
    if (digest.length && ready && state.lastDigest !== day) {
      await showBrowserNotice(
        "AI News Tracker daily digest",
        digest
          .slice(0, 3)
          .map((e) =>
            e.event === "service"
              ? e.title.slice(0, 65)
              : `${e.tool}: ${e.title.slice(0, 65)}`,
          )
          .join(" • ") +
          (digest.length > 3 ? ` • +${digest.length - 3} more` : ""),
        `radar-digest-${day}`,
      );
      digest.forEach(markDelivered);
      const ids = new Set(digest.map((e) => e.id));
      state.pending = state.pending.filter((e) => !ids.has(e.id));
      state.lastDigest = day;
      localStorage.setItem(ruleStateKey, JSON.stringify(state));
    }
  };
  if (navigator.locks) await navigator.locks.request(ruleStateKey, run);
  else await run();
}
