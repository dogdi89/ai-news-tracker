"use client";
import { useState } from "react";
import { allTools } from "../lib/radar-tools";
import { feedEvents, type FeedEvent } from "../lib/feed-events";
import type { ToolName } from "../types/radar";
const labels: Record<FeedEvent, string> = {
  reset: "Reset reports",
  price: "Price changes",
  model: "New models",
  routine: "Routine updates",
};
export function PersonalRss() {
  const [tools, setTools] = useState<ToolName[]>([]),
    [events, setEvents] = useState<FeedEvent[]>([]),
    [copied, setCopied] = useState(false);
  const q = new URLSearchParams();
  for (const t of tools) q.append("tool", t);
  for (const e of events) q.append("event", e);
  const path = "/feed.xml" + (q.size ? `?${q}` : "");
  return (
    <details className="personal-rss">
      <summary>Customize RSS</summary>
      <p>
        Choose tools and event types. No selection means all. The URL contains
        your choices, so anyone with it can see them. Service status is not in
        RSS.
      </p>
      <div className="rss-selectors">
        <fieldset>
          <legend>Tools</legend>
          {allTools.map((t) => (
            <label key={t}>
              <input
                type="checkbox"
                checked={tools.includes(t)}
                onChange={() =>
                  setTools((old) =>
                    old.includes(t) ? old.filter((x) => x !== t) : [...old, t],
                  )
                }
              />
              {t}
            </label>
          ))}
        </fieldset>
        <fieldset>
          <legend>Events</legend>
          {feedEvents.map((e) => (
            <label key={e}>
              <input
                type="checkbox"
                checked={events.includes(e)}
                onChange={() =>
                  setEvents((old) =>
                    old.includes(e) ? old.filter((x) => x !== e) : [...old, e],
                  )
                }
              />
              {labels[e]}
            </label>
          ))}
        </fieldset>
      </div>
      <div className="rss-actions">
        <a href={path} target="_blank" rel="noreferrer">
          Open customized feed ↗
        </a>
        <button
          onClick={() => {
            void navigator.clipboard
              .writeText(new URL(path, window.location.origin).toString())
              .then(() => {
                setCopied(true);
                setTimeout(() => setCopied(false), 1800);
              })
              .catch(() => {});
          }}
        >
          {copied ? "Copied" : "Copy feed URL"}
        </button>
      </div>
    </details>
  );
}
