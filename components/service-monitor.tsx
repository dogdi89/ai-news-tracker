"use client";
import { useEffect, useState } from "react";
import type { ServiceStatus } from "../types/radar";
import { isFresh } from "../lib/service-view";
import {
  disableServiceAlerts,
  enableServiceAlerts,
  readServiceAlerts,
} from "../lib/service-alerts";
function duration(start: string, end: number) {
  const minutes = Math.max(0, Math.floor((end - Date.parse(start)) / 60000));
  return minutes < 60
    ? `${minutes}m`
    : minutes < 1440
      ? `${Math.floor(minutes / 60)}h ${minutes % 60}m`
      : `${Math.floor(minutes / 1440)}d ${Math.floor((minutes % 1440) / 60)}h`;
}
function label(service: ServiceStatus, now: number) {
  if (service.error) return "Check failed";
  if (!service.lastSuccess) return "Not checked";
  if (!isFresh(service, now)) return "Stale";
  return {
    operational: "Operational",
    degraded: "Degraded",
    outage: "Outage",
    maintenance: "Maintenance",
    no_active_reported: "No active incidents reported",
    unknown: "Unknown",
  }[service.level];
}
export function ServiceMonitor({
  services,
  now,
}: {
  services: ServiceStatus[];
  now: number;
}) {
  const [enabled, setEnabled] = useState(false);
  const [message, setMessage] = useState("");
  useEffect(() => {
    const restore = () => setEnabled(!!readServiceAlerts());
    restore();
    window.addEventListener("storage", restore);
    return () => window.removeEventListener("storage", restore);
  }, []);
  if (!services.length) return null;
  const issues = services.filter(
    (s) =>
      !isFresh(s, now) ||
      !["operational", "no_active_reported"].includes(s.level),
  ).length;
  async function toggle() {
    try {
      if (enabled) {
        disableServiceAlerts();
        setEnabled(false);
        setMessage("");
        return;
      }
      if (
        !("Notification" in window) ||
        (await Notification.requestPermission()) !== "granted"
      ) {
        setMessage("Allow browser notifications to enable status alerts.");
        return;
      }
      enableServiceAlerts(services);
      setEnabled(true);
      setMessage("Alerts enabled. Current incidents form a silent baseline.");
    } catch {
      setMessage("Could not save status alert settings.");
    }
  }
  return (
    <details className="service-panel">
      <summary>
        <span>Service status</span>
        <span className={issues ? "service-attention" : "service-healthy"}>
          {issues ? `${issues} need attention` : "No active issues reported"}
        </span>
      </summary>
      <div className="service-panel-body">
        <p>
          Public component reports, not a guarantee for your account. Checked
          every five minutes while sync runs.
        </p>
        <button
          className="service-alert-button"
          aria-pressed={enabled}
          onClick={() => void toggle()}
        >
          {enabled ? "Disable status alerts" : "Enable status alerts"}
        </button>
        <p>
          Alerts cover selected tools while this tab is open. First activation
          is silent.
        </p>
        {message && <p role="status">{message}</p>}
        <div className="service-grid">
          {services.map((service) => (
            <section
              className="service-card"
              key={service.key}
              data-service={service.key}
            >
              <div className="service-card-top">
                <strong>{service.label}</strong>
                <span
                  data-level={isFresh(service, now) ? service.level : "unknown"}
                >
                  {label(service, now)}
                </span>
              </div>
              <p>{service.scope}</p>
              <small>
                Last successful check:{" "}
                {service.lastSuccess
                  ? new Date(service.lastSuccess).toLocaleString("en-US", {
                      dateStyle: "short",
                      timeStyle: "short",
                    })
                  : "not yet"}
              </small>
              {service.error && (
                <small>Previous data retained; current state is unknown.</small>
              )}
              {service.incidents.length > 0 && (
                <ul>
                  {service.incidents.slice(0, 5).map((i) => (
                    <li key={i.id}>
                      <a href={i.url} target="_blank" rel="noreferrer">
                        {i.name}
                      </a>
                      <small>
                        {i.state === "active" ? "Ongoing" : "Resolved"} ·{" "}
                        {i.observed ? "Observed " : ""}
                        {duration(
                          i.startedAt,
                          i.resolvedAt ? Date.parse(i.resolvedAt) : now,
                        )}
                      </small>
                    </li>
                  ))}
                </ul>
              )}
              <a href={service.url} target="_blank" rel="noreferrer">
                Official status page ↗
              </a>
            </section>
          ))}
        </div>
      </div>
    </details>
  );
}
