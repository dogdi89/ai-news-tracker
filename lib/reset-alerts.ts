import type { FeedItem } from "@/types/radar";

export const resetTools = ["Codex CLI", "Antigravity"] as const;
export type ResetTool = (typeof resetTools)[number];
export type AlertSettings = Partial<Record<ResetTool, number>>;
export const alertKey = "ai-radar-reset-alerts-v1";

export function readAlerts(): AlertSettings {
  try {
    const data = JSON.parse(localStorage.getItem(alertKey) || "{}");
    return Object.fromEntries(
      resetTools
        .filter((t) => Number.isFinite(data[t]) && data[t] > 0)
        .map((t) => [t, data[t]]),
    );
  } catch {
    return {};
  }
}

export function newReports(
  items: FeedItem[],
  settings: AlertSettings,
  seen: string[],
  now: number,
) {
  const ids = new Set(seen);
  return items.filter((item) => {
    if (
      !item.resetSource ||
      !item.announcedAt ||
      !resetTools.some((t) => t === item.tool)
    )
      return false;
    const since = settings[item.tool as ResetTool];
    const when = Date.parse(item.announcedAt);
    if (
      !since ||
      !(when > since && when <= now && now - when < 86400000) ||
      ids.has(item.id)
    )
      return false;
    ids.add(item.id);
    return true;
  });
}

export async function notifyResets(
  items: FeedItem[],
  suppress: (tool: ResetTool) => boolean = () => false,
) {
  if (!("Notification" in window) || Notification.permission !== "granted")
    return;
  const deliver = async () => {
    const key = alertKey + "-seen";
    const seen: string[] = JSON.parse(localStorage.getItem(key) || "[]");
    const reports = newReports(items, readAlerts(), seen, Date.now());
    if (!reports.length) return;
    for (const report of reports) {
      if (suppress(report.tool as ResetTool)) {
        seen.push(report.id);
        localStorage.setItem(key, JSON.stringify(seen.slice(-250)));
        continue;
      }
      const options = {
        body: report.description,
        tag: report.id,
        data: { url: report.url },
      };
      if ("serviceWorker" in navigator) {
        await navigator.serviceWorker.register("/reset-alerts.js");
        const worker = await navigator.serviceWorker.ready;
        await worker.showNotification(report.title, options);
      } else {
        const notice = new Notification(report.title, options);
        notice.onclick = () => {
          window.focus();
          notice.close();
        };
      }
      seen.push(report.id);
      localStorage.setItem(key, JSON.stringify(seen.slice(-250)));
    }
  };
  if (navigator.locks) await navigator.locks.request(alertKey, deliver);
  else await deliver();
}
