import {
  baselineServices,
  serviceChanges,
  type AlertBaseline,
} from "./service-view";
import type { ServiceStatus, ToolName } from "../types/radar";
const key = "ai-radar-service-alerts-v1";
type State = { enabledAt: number; baseline: AlertBaseline };
export function readServiceAlerts(): State | null {
  try {
    const x = JSON.parse(localStorage.getItem(key) || "null");
    return x &&
      Number.isFinite(x.enabledAt) &&
      x.baseline &&
      typeof x.baseline === "object"
      ? x
      : null;
  } catch {
    return null;
  }
}
export function enableServiceAlerts(
  services: ServiceStatus[],
  now = Date.now(),
) {
  localStorage.setItem(
    key,
    JSON.stringify({
      enabledAt: now,
      baseline: baselineServices(services, now),
    }),
  );
}
export function disableServiceAlerts() {
  localStorage.removeItem(key);
}
export async function showBrowserNotice(
  title: string,
  body: string,
  tag: string,
  url?: string,
) {
  if ("serviceWorker" in navigator) {
    await navigator.serviceWorker.register("/reset-alerts.js");
    const registration = await navigator.serviceWorker.ready;
    await registration.showNotification(title, { body, tag, data: { url } });
  } else new Notification(title, { body, tag });
}
export async function notifyServices(
  services: ServiceStatus[],
  selected: ToolName[],
  now = Date.now(),
  suppress: (tool: ToolName) => boolean = () => false,
) {
  if (!("Notification" in window) || Notification.permission !== "granted")
    return;
  const deliver = async () => {
    const state = readServiceAlerts();
    if (!state) return;
    const { next, changes } = serviceChanges(
      services,
      selected.filter((tool) => !suppress(tool)),
      state.baseline,
      state.enabledAt,
      now,
    );
    for (const { service, incident } of changes)
      await showBrowserNotice(
        `${service.label}: ${incident.state === "resolved" ? "recovered" : "incident reported"}`,
        incident.name,
        `service-${service.key}-${incident.id}-${incident.state}`,
        incident.url,
      );
    localStorage.setItem(key, JSON.stringify({ ...state, baseline: next }));
  };
  if (navigator.locks) await navigator.locks.request(key, deliver);
  else await deliver();
}
