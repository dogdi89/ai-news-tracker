import type {
  ServiceIncident,
  ServiceLevel,
  ServiceStatus,
} from "../types/radar";
const validTime = (x: unknown): x is string =>
  typeof x === "string" && Number.isFinite(Date.parse(x));
const text = (x: unknown) =>
  typeof x === "string" ? x.replace(/\s+/g, " ").trim().slice(0, 300) : "";
function level(status: unknown): ServiceLevel {
  switch (status) {
    case "operational":
      return "operational";
    case "degraded_performance":
      return "degraded";
    case "partial_outage":
    case "major_outage":
      return "outage";
    case "under_maintenance":
      return "maintenance";
    default:
      return "unknown";
  }
}
type Row = { name?: unknown; id?: unknown; status?: unknown };
function component(
  data: { components?: unknown },
  name: string,
): { id: string; status: unknown } {
  if (!Array.isArray(data.components)) throw Error("Missing components");
  const rows = data.components.filter(
    (c: Row) => c && c.name === name && typeof c.id === "string",
  );
  if (rows.length !== 1 || level(rows[0].status) === "unknown")
    throw Error("Component unavailable");
  return rows[0] as { id: string; status: unknown };
}
function statusIncidents(
  rows: unknown,
  componentIds: string[],
  origin: string,
): ServiceIncident[] {
  if (!Array.isArray(rows)) throw Error("Missing incidents");
  const result: ServiceIncident[] = [];
  for (const row of rows) {
    if (
      !row ||
      !Array.isArray(row.components) ||
      !row.components.some(
        (c: Row) => typeof c?.id === "string" && componentIds.includes(c.id),
      )
    )
      continue;
    if (
      typeof row.id !== "string" ||
      !/^[a-z0-9]+$/i.test(row.id) ||
      !text(row.name) ||
      !validTime(row.created_at) ||
      !validTime(row.updated_at)
    )
      continue;
    const resolved = row.status === "resolved" || row.status === "postmortem";
    if (resolved && !validTime(row.resolved_at)) continue;
    if (
      !resolved &&
      !["investigating", "identified", "monitoring"].includes(row.status)
    )
      continue;
    result.push({
      id: row.id,
      name: text(row.name),
      state: resolved ? "resolved" : "active",
      startedAt: validTime(row.started_at) ? row.started_at : row.created_at,
      updatedAt: row.updated_at,
      resolvedAt: resolved ? row.resolved_at : undefined,
      url: `${origin}/incidents/${row.id}`,
    });
  }
  return result.slice(0, 50);
}
function observed(
  service: ServiceStatus,
  old: ServiceStatus | undefined,
  now: string,
): ServiceStatus {
  const incidents = (old?.incidents || []).map((item) => ({ ...item }));
  const active = incidents.find((i) => i.observed && i.state === "active");
  if (service.level !== "operational" && !active)
    incidents.unshift({
      id: `observed-${service.key}-${now}`,
      name: `${service.label} disruption observed`,
      state: "active",
      startedAt: now,
      updatedAt: now,
      url: service.url,
      observed: true,
    });
  else if (service.level === "operational" && active) {
    active.state = "resolved";
    active.updatedAt = now;
    active.resolvedAt = now;
  }
  return { ...service, incidents: incidents.slice(0, 50) };
}
export function parseService(
  id: string,
  input: string,
  history: string | undefined,
  now: string,
  previous: ServiceStatus[] = [],
): ServiceStatus[] {
  const data = JSON.parse(input);
  if (id === "status-openai") {
    return (
      [
        {
          key: "openai-chatgpt",
          label: "ChatGPT conversations",
          name: "Conversations",
          tools: ["ChatGPT"] as const,
        },
        {
          key: "openai-codex",
          label: "Codex CLI",
          name: "CLI",
          tools: ["Codex CLI"] as const,
        },
      ] as const
    ).map((spec) => {
      const c = component(data, spec.name);
      return observed(
        {
          key: spec.key,
          label: spec.label,
          tools: [...spec.tools],
          scope:
            "OpenAI component status; changes timed when observed, not incident attribution.",
          url: "https://status.openai.com/",
          level: level(c.status),
          incidents: [],
        },
        previous.find((s) => s.key === spec.key),
        now,
      );
    });
  }
  if (id === "status-claude" || id === "status-copilot") {
    const isClaude = id === "status-claude",
      names = isClaude
        ? ["Claude Code"]
        : ["Copilot", "Copilot AI Model Providers"],
      parts = names.map((n) => component(data, n));
    const l = parts.map((c) => level(c.status));
    const state: ServiceLevel = l.includes("outage")
      ? "outage"
      : l.includes("degraded")
        ? "degraded"
        : l.includes("maintenance")
          ? "maintenance"
          : "operational";
    const host = isClaude
      ? "https://status.claude.com"
      : "https://www.githubstatus.com";
    const historic = JSON.parse(history || "null");
    const combined = [
      ...(Array.isArray(data.incidents) ? data.incidents : []),
      ...(Array.isArray(historic?.incidents) ? historic.incidents : []),
    ];
    if (!Array.isArray(data.incidents) || !Array.isArray(historic?.incidents))
      throw Error("Incident history unavailable");
    const incidents = statusIncidents(
      combined,
      parts.map((c) => c.id),
      host,
    );
    return [
      {
        key: id,
        label: isClaude ? "Claude Code" : "GitHub Copilot",
        tools: isClaude ? ["Claude Code"] : ["Copilot CLI"],
        scope: isClaude
          ? "Claude Code component only"
          : "Copilot and Copilot AI Model Providers components",
        url: host + "/",
        level: state,
        incidents: [...new Map(incidents.map((i) => [i.id, i])).values()],
      },
    ];
  }
  if (id === "status-gemini") {
    if (!Array.isArray(data)) throw Error("Invalid Google feed");
    const incidents: ServiceIncident[] = [];
    for (const row of data) {
      if (
        row?.service_name !== "Gemini" ||
        typeof row.id !== "string" ||
        !/^[a-z0-9]+$/i.test(row.id) ||
        !validTime(row.begin) ||
        !validTime(row.modified)
      )
        continue;
      if (row.end != null && !validTime(row.end)) continue;
      const summary = text(row.external_desc)
        .replace(/^\*\*Summary:\*\*\s*/i, "")
        .split(/\*\*Description:\*\*/i)[0]
        .trim()
        .slice(0, 220);
      incidents.push({
        id: row.id,
        name: summary || "Gemini incident",
        state: row.end ? "resolved" : "active",
        startedAt: row.begin,
        updatedAt: row.modified,
        resolvedAt: row.end || undefined,
        url: `https://www.google.com/appsstatus/dashboard/incidents/${row.id}`,
      });
    }
    return [
      {
        key: id,
        label: "Gemini",
        tools: ["Gemini"],
        scope:
          "Google Workspace public Gemini incident feed; not Gemini CLI health.",
        url: "https://www.google.com/appsstatus/dashboard/",
        level: incidents.some((i) => i.state === "active")
          ? "degraded"
          : "no_active_reported",
        incidents: incidents.slice(0, 50),
      },
    ];
  }
  throw Error("Unknown status source");
}
