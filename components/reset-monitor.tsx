"use client";

import { useMemo, useState } from "react";
import { ArrowUpRight } from "lucide-react";
import { Brand } from "@/components/brand-icon";
import { PersonalReminders } from "@/components/personal-reminders";
import { intervals } from "@/lib/personal-reminders";
import { resetTools, type ResetTool } from "@/lib/reset-alerts";
import type { FeedItem, Source } from "@/types/radar";

function elapsedTime(iso: string, now: number) {
  const hours = Math.max(0, Math.floor((now - Date.parse(iso)) / 3600000));
  return hours < 1
    ? "Less than an hour ago"
    : hours < 24
      ? `${hours}h ago`
      : `${Math.floor(hours / 24)}d ago`;
}

function utcTime(iso: string) {
  return (
    new Date(iso).toLocaleString("en-US", {
      timeZone: "UTC",
      month: "short",
      day: "numeric",
      year: "numeric",
      hour: "2-digit",
      minute: "2-digit",
      hour12: false,
    }) + " UTC"
  );
}

function localTime(iso: string) {
  return new Date(iso).toLocaleString("en-US", {
    dateStyle: "medium",
    timeStyle: "short",
  });
}

function istanbulTime(iso: string) {
  return (
    new Date(iso).toLocaleString("en-US", {
      timeZone: "Europe/Istanbul",
      month: "short",
      day: "numeric",
      year: "numeric",
      hour: "2-digit",
      minute: "2-digit",
      hour12: false,
    }) + " TRT"
  );
}

export function ResetMonitor({
  history,
  sources,
  now,
}: {
  history: FeedItem[];
  sources: Source[];
  now: number;
}) {
  const [tool, setTool] = useState<"All" | ResetTool>("All");
  const [month, setMonth] = useState(() => new Date().toISOString().slice(0, 7));
  const [day, setDay] = useState("");

  const ordered = useMemo(
    () =>
      [
        ...new Map(
          history
            .filter(
              (i) =>
                i.resetSource &&
                i.announcedAt &&
                resetTools.includes(i.tool as ResetTool),
            )
            .filter((i) => Number.isFinite(Date.parse(i.announcedAt || "")))
            .map((i) => [
              i.url,
              {
                ...i,
                date: new Date(i.announcedAt!).toISOString().slice(0, 10),
              },
            ]),
        ).values(),
      ].sort((a, b) =>
        (b.announcedAt || "").localeCompare(a.announcedAt || ""),
      ),
    [history],
  );

  const active = ordered.filter(
    (i) =>
      (tool === "All" || i.tool === tool) &&
      i.date.startsWith(month) &&
      (!day || i.date === day),
  );

  const [year, monthNumber] = month.split("-").map(Number);
  const validMonth =
    Number.isInteger(year) &&
    year >= 2000 &&
    year <= 2100 &&
    monthNumber >= 1 &&
    monthNumber <= 12;
  const offset = validMonth
    ? new Date(Date.UTC(year, monthNumber - 1, 1)).getUTCDay()
    : 0;
  const days = validMonth
    ? new Date(Date.UTC(year, monthNumber, 0)).getUTCDate()
    : 0;

  return (
    <div className="reset-monitor">
      <div className="monitor-heading">
        <div>
          <h1>Reset monitor</h1>
          <p>Public announcements, not your personal quota or a forecast.</p>
        </div>
      </div>
      <div className="monitor-latest">
        {resetTools.map((name) => {
          const latest = ordered.find((i) => i.tool === name);
          const source = sources.find(
            (s) =>
              s.id ===
              (name === "Codex CLI" ? "codex-reset" : "antigravity-reset"),
          );
          const since = source?.lastSuccess
            ? Date.parse(source.lastSuccess)
            : NaN;
          const stale = !Number.isFinite(since) || now - since > 15 * 60000;
          const health = source?.error
            ? "Check failed · showing retained reports"
            : stale
              ? "Source stale or not checked"
              : "Source checked recently";
          const status =
            source?.resetReview?.status === "conflict"
              ? "Tracker reports differ or one is delayed"
              : source?.resetReview?.status === "pending"
                ? "Announcement pending confirmation"
                : source?.resetReview?.status === "confirmed"
                  ? "Tracker confirmation matched"
                  : source?.resetReview?.status === "announced"
                    ? "Announcement tracked · rollout unverified"
                    : "No current tracker status";
          return (
            <section className="monitor-card" key={name}>
              <div className="monitor-card-title">
                <Brand name={name} small />
                <strong>{name}</strong>
              </div>
              <p className="monitor-status">{health}</p>
              <p className="monitor-status">{status}</p>
              {(source?.resetReview?.status === "pending" ||
                source?.resetReview?.status === "conflict") &&
                source.resetReview.sourceUrl && (
                  <a
                    href={source.resetReview.sourceUrl}
                    target="_blank"
                    rel="noreferrer"
                  >
                    {source.resetReview.status === "pending"
                      ? "View pending post"
                      : "View uncorroborated post"}{" "}
                    <ArrowUpRight size={13} />
                  </a>
                )}
              {latest?.announcedAt ? (
                <>
                  <strong className="monitor-elapsed">
                    {elapsedTime(latest.announcedAt, now)}
                  </strong>
                  <span className="monitor-time">
                    Last report · {utcTime(latest.announcedAt)}
                    <br />
                    Local · {localTime(latest.announcedAt)}
                    <br />
                    Istanbul · {istanbulTime(latest.announcedAt)}
                  </span>
                  <a href={latest.url} target="_blank" rel="noreferrer">
                    Original post <ArrowUpRight size={13} />
                  </a>
                </>
              ) : (
                <span className="monitor-time">
                  No reports in local history
                </span>
              )}
              <span className="monitor-check">
                Last successful check:{" "}
                {source?.lastSuccess ? utcTime(source.lastSuccess) : "not yet"}
              </span>
            </section>
          );
        })}
      </div>
      <PersonalReminders />
      <div className="reset-analytics">
        {resetTools.map((name) => {
          const stats = intervals(ordered, name);
          const reports = ordered.filter((i) => i.tool === name).slice(0, 5);
          return (
            <section className="reset-timeline" key={name}>
              <h2>{name} timeline</h2>
              <p>
                Observed intervals: {stats.intervals} from {stats.reports}{" "}
                reports in local history. Coverage may be incomplete; not a
                forecast.
              </p>
              <div className="interval-buckets">
                {["Under 1 day", "1–3 days", "3–7 days", "7+ days"].map(
                  (label, index) => (
                    <span key={label}>
                      {label}: <strong>{stats.buckets[index]}</strong>
                    </span>
                  ),
                )}
              </div>
              {reports.length ? (
                <ol>
                  {reports.map((i) => (
                    <li key={i.id}>
                      <a href={i.url} target="_blank" rel="noreferrer">
                        {elapsedTime(i.announcedAt!, now)} ·{" "}
                        {utcTime(i.announcedAt!)}
                      </a>
                    </li>
                  ))}
                </ol>
              ) : (
                <p>No reports in local history.</p>
              )}
            </section>
          );
        })}
      </div>
      <div className="monitor-history-heading">
        <div>
          <h2>History</h2>
          <p>Dates are when posts were published, in UTC.</p>
        </div>
        <label>
          Month{" "}
          <input
            type="month"
            value={month}
            onChange={(e) => {
              setMonth(e.target.value);
              setDay("");
            }}
          />
        </label>
      </div>
      <div className="monitor-filters">
        {(["All", ...resetTools] as const).map((name) => (
          <button
            type="button"
            key={name}
            aria-pressed={tool === name}
            onClick={() => {
              setTool(name);
              setDay("");
            }}
          >
            {name}
          </button>
        ))}
        {day && (
          <button type="button" onClick={() => setDay("")}>
            Clear day
          </button>
        )}
      </div>
      <div className="monitor-history-layout">
        <div className="monitor-calendar" aria-label="Announcement calendar">
          <div className="calendar-weekdays">
            {["S", "M", "T", "W", "T", "F", "S"].map((d, i) => (
              <span key={i}>{d}</span>
            ))}
          </div>
          <div className="calendar-grid">
            {Array.from({ length: offset }, (_, i) => (
              <span key={`blank-${i}`} />
            ))}
            {Array.from({ length: days }, (_, i) => {
              const date = `${month}-${String(i + 1).padStart(2, "0")}`;
              const count = ordered.filter(
                (item) =>
                  item.date === date && (tool === "All" || item.tool === tool),
              ).length;
              return (
                <button
                  type="button"
                  key={date}
                  aria-label={`${date}: ${count} reports`}
                  aria-pressed={day === date}
                  className={count ? "has-reports" : ""}
                  onClick={() => setDay(day === date ? "" : date)}
                >
                  {i + 1}
                  {count > 0 && <i />}
                </button>
              );
            })}
          </div>
        </div>
        <div className="monitor-events">
          {active.length ? (
            active.map((i) => (
              <article className="monitor-event" key={i.id}>
                <div>
                  <Brand name={i.tool} small />
                  <strong>{i.tool}</strong>
                  <span>
                    {i.resetStatus === "completed"
                      ? "Tracker confirmed"
                      : "Announced"}
                  </span>
                </div>
                <p>{i.description}</p>
                <time dateTime={i.announcedAt}>
                  {i.announcedAt && (
                    <>
                      {utcTime(i.announcedAt)} · Local{" "}
                      {localTime(i.announcedAt)} · Istanbul{" "}
                      {istanbulTime(i.announcedAt)}
                    </>
                  )}
                </time>
                <a href={i.url} target="_blank" rel="noreferrer">
                  Original post <ArrowUpRight size={13} />
                </a>
                {i.resetSource && (
                  <a href={i.resetSource} target="_blank" rel="noreferrer">
                    Tracker <ArrowUpRight size={13} />
                  </a>
                )}
              </article>
            ))
          ) : (
            <p className="monitor-empty">
              No tracked reports for this selection.
            </p>
          )}
        </div>
      </div>
    </div>
  );
}
