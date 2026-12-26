import type { ServiceIncident, ServiceStatus, ToolName } from "../types/radar";
export const statusCatalog: ServiceStatus[] = [
  {
    key: "openai-chatgpt",
    label: "ChatGPT conversations",
    tools: ["ChatGPT"],
    scope: "OpenAI Conversations component",
    url: "https://status.openai.com/",
    level: "unknown",
    incidents: [],
  },
  {
    key: "openai-codex",
    label: "Codex CLI",
    tools: ["Codex CLI"],
    scope: "OpenAI CLI component",
    url: "https://status.openai.com/",
    level: "unknown",
    incidents: [],
  },
  {
    key: "status-claude",
    label: "Claude Code",
    tools: ["Claude Code"],
    scope: "Claude Code component only",
    url: "https://status.claude.com/",
    level: "unknown",
    incidents: [],
  },
  {
    key: "status-copilot",
    label: "GitHub Copilot",
    tools: ["Copilot CLI"],
    scope: "Copilot components",
    url: "https://www.githubstatus.com/",
    level: "unknown",
    incidents: [],
  },
  {
    key: "status-gemini",
    label: "Gemini",
    tools: ["Gemini"],
    scope:
      "Google Workspace public Gemini incident feed; not Gemini CLI health.",
    url: "https://www.google.com/appsstatus/dashboard/",
    level: "unknown",
    incidents: [],
  },
];
export function isFresh(service: ServiceStatus, now: number) {
  const time = Date.parse(service.lastSuccess || "");
  return (
    !service.error &&
    Number.isFinite(time) &&
    time <= now + 300000 &&
    now - time <= 15 * 60000 &&
    service.level !== "unknown"
  );
}

/** Summarize active issues vs unknown/stale service states for the status header. */
export function summarizeServices(services: ServiceStatus[], now: number) {
  const issues = services.filter(
    (s) =>
      isFresh(s, now) &&
      ["degraded", "outage", "maintenance"].includes(s.level),
  ).length;
  const unknown = services.filter(
    (s) => !isFresh(s, now) || s.level === "unknown",
  ).length;
  const label =
    [
      issues ? `${issues} active ${issues === 1 ? "issue" : "issues"}` : "",
      unknown ? `${unknown} status unknown` : "",
    ]
      .filter(Boolean)
      .join(" · ") || "No active issues reported";
  return { issues, unknown, label };
}
export type AlertBaseline = Record<
  string,
  Record<string, "active" | "resolved">
>;
export function baselineServices(
  services: ServiceStatus[],
  now: number,
): AlertBaseline {
  return Object.fromEntries(
    services
      .filter((s) => isFresh(s, now))
      .map((s) => [
        s.key,
        Object.fromEntries(s.incidents.map((i) => [i.id, i.state])),
      ]),
  );
}
export function serviceChanges(
  services: ServiceStatus[],
  selected: ToolName[],
  baseline: AlertBaseline,
  enabledAt: number,
  now: number,
) {
  const next: AlertBaseline = { ...baseline };
  const changes: { service: ServiceStatus; incident: ServiceIncident }[] = [];
  for (const service of services) {
    if (!isFresh(service, now)) continue;
    const prev = baseline[service.key];
    for (const incident of service.incidents) {
      if (!prev || !service.tools.some((t) => selected.includes(t))) continue;
      const previous = prev[incident.id];
      const time = Date.parse(
        incident.state === "resolved"
          ? incident.resolvedAt || ""
          : incident.startedAt,
      );
      if (
        !Number.isFinite(time) ||
        time <= enabledAt ||
        time > now + 300000 ||
        now - time > 86400000
      )
        continue;
      if (
        (!previous && incident.state === "active") ||
        (previous === "active" && incident.state === "resolved")
      )
        changes.push({ service, incident });
    }
    next[service.key] = Object.fromEntries(
      service.incidents.map((i) => [i.id, i.state]),
    );
  }
  return { next, changes };
}
