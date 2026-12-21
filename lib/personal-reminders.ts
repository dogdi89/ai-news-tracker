import type { FeedItem } from "../types/radar";
import { showBrowserNotice } from "./service-alerts";
import type { ResetTool } from "./reset-alerts";
export const reminderKey = "ai-radar-personal-reminders-v1";
export type Reminder = { at: string; notify: boolean; delivered: boolean };
export type Reminders = Partial<Record<ResetTool, Reminder>>;
export function readReminders(): Reminders {
  try {
    const x = JSON.parse(localStorage.getItem(reminderKey) || "{}");
    const result: Reminders = {};
    for (const tool of ["Codex CLI", "Antigravity"] as const) {
      const r = x[tool];
      if (
        r &&
        typeof r.at === "string" &&
        Number.isFinite(Date.parse(r.at)) &&
        typeof r.notify === "boolean" &&
        typeof r.delivered === "boolean"
      )
        result[tool] = r;
    }
    return result;
  } catch {
    return {};
  }
}
export function intervals(items: FeedItem[], tool: ResetTool) {
  const times = [
    ...new Set(
      items
        .filter((i) => i.tool === tool && i.resetSource && i.announcedAt)
        .map((i) => Date.parse(i.announcedAt!))
        .filter(Number.isFinite),
    ),
  ].sort((a, b) => a - b);
  const buckets = [0, 0, 0, 0];
  for (let i = 1; i < times.length; i++) {
    const d = (times[i] - times[i - 1]) / 86400000;
    buckets[d < 1 ? 0 : d < 3 ? 1 : d < 7 ? 2 : 3]++;
  }
  return {
    reports: times.length,
    intervals: Math.max(0, times.length - 1),
    buckets,
  };
}
export async function notifyReminders(now = Date.now()) {
  if (!("Notification" in window) || Notification.permission !== "granted")
    return;
  const deliver = async () => {
    const reminders = readReminders();
    for (const tool of ["Codex CLI", "Antigravity"] as const) {
      const item = reminders[tool];
      if (!item || !item.notify || item.delivered) continue;
      const time = Date.parse(item.at);
      if (time > now || now - time > 86400000) continue;
      await showBrowserNotice(
        `${tool}: personal reminder`,
        "Your locally scheduled reminder is due.",
        `personal-${tool}-${item.at}`,
      );
      item.delivered = true;
      localStorage.setItem(reminderKey, JSON.stringify(reminders));
    }
  };
  if (navigator.locks) await navigator.locks.request(reminderKey, deliver);
  else await deliver();
}
