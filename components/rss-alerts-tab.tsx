"use client";

import { useEffect, useState } from "react";
import { ArrowUpRight, Bell, Rss } from "lucide-react";
import { Brand } from "@/components/brand-icon";
import { NotificationRules } from "@/components/notification-rules";
import { PersonalRss } from "@/components/personal-rss";
import {
  alertKey,
  readAlerts,
  resetTools,
  type AlertSettings,
  type ResetTool,
} from "@/lib/reset-alerts";
import type { FeedItem, ServiceStatus } from "@/types/radar";

export function RssAlertsTab({
  sample,
  updatedAt,
  feed,
  resetHistory,
  services,
  externalAlertMessage,
}: {
  sample: boolean;
  updatedAt: string;
  feed: FeedItem[];
  resetHistory: FeedItem[];
  services: ServiceStatus[];
  externalAlertMessage: string;
}) {
  const [alerts, setAlerts] = useState<AlertSettings>({});
  const [alertMessage, setAlertMessage] = useState("");
  const [asking, setAsking] = useState(false);

  useEffect(() => {
    function restore() {
      setAlerts(readAlerts());
      setAlertMessage(
        !("Notification" in window)
          ? "This browser does not support desktop alerts. Open AI News Tracker in Chrome or Edge."
          : Notification.permission === "denied"
            ? "Allow notifications in your browser’s site settings, then try again."
            : "",
      );
    }
    restore();
    window.addEventListener("storage", restore);
    window.addEventListener("focus", restore);
    return () => {
      window.removeEventListener("storage", restore);
      window.removeEventListener("focus", restore);
    };
  }, []);

  async function toggleAlert(tool: ResetTool) {
    setAsking(true);
    try {
      const next = readAlerts();
      if (next[tool]) delete next[tool];
      else {
        if (!("Notification" in window)) return;
        if (
          Notification.permission !== "granted" &&
          (await Notification.requestPermission()) !== "granted"
        ) {
          setAlertMessage(
            "Notifications are off. Allow them in your browser’s site settings to receive alerts.",
          );
          return;
        }
        if ("serviceWorker" in navigator) {
          await navigator.serviceWorker.register("/reset-alerts.js");
        }
        next[tool] = Date.now();
      }
      localStorage.setItem(alertKey, JSON.stringify(next));
      setAlerts(next);
      setAlertMessage("");
    } catch {
      setAlertMessage(
        "Could not save alerts. Check browser permissions and storage.",
      );
    } finally {
      setAsking(false);
    }
  }

  const displayedMessage = externalAlertMessage || alertMessage;

  return (
    <>
      <div className="intro">
        <div>
          <div className="eyebrow">STAY UPDATED</div>
          <h1>RSS & alerts</h1>
          <p>Bring updates into your own reading workflow.</p>
        </div>
      </div>
      <NotificationRules
        items={[...feed, ...resetHistory]}
        services={services}
        liveReady={!sample && !!updatedAt}
      />
      <PersonalRss />
      <div className="rss-grid">
        <div className="rss-card">
          <div className="feature-icon">
            <Rss size={19} aria-hidden="true" />
          </div>
          <h2>{sample ? "Sample RSS feed" : "RSS feed"}</h2>
          <p>Follow updates in your RSS reader.</p>
          <a
            className="secondary link-button"
            href="/feed.xml"
            target="_blank"
            rel="noreferrer"
          >
            {sample ? "Open sample RSS feed" : "Open RSS feed"}{" "}
            <ArrowUpRight size={15} aria-hidden="true" />
          </a>
        </div>
        <div className="rss-card">
          <div className="feature-icon">
            <Bell size={19} aria-hidden="true" />
          </div>
          <h2>Reset alerts</h2>
          <p>
            Get browser notifications for new public reset reports while this
            tab is open.
          </p>
          {resetTools.map((tool) => (
            <button
              type="button"
              key={tool}
              className="alert-switch"
              disabled={asking}
              role="switch"
              aria-checked={!!alerts[tool]}
              onClick={() => void toggleAlert(tool)}
            >
              <Brand name={tool} small />
              {tool}
              <span aria-hidden="true" />
            </button>
          ))}
          {displayedMessage && <p role="status">{displayedMessage}</p>}
          <div className="native-alert-info">
            <strong>Windows alerts</strong>
            <p>
              For alerts with the browser closed, run the local watcher in a
              terminal. Keep it running; no system task is installed. Browser
              and Windows alerts can both notify for the same report.
            </p>
            <code>npm run sync -- --watch --windows-alerts</code>
            <p>
              Check Windows delivery with <code>npm run alerts:test</code>.
              Status appears in the watcher terminal.
            </p>
          </div>
          <div className="native-alert-info">
            <strong>Telegram alerts</strong>
            <p>
              Send new Codex and Antigravity reset reports to your own Telegram
              chat while a watcher runs. Add a bot token and numeric chat ID to
              your local environment, then run:
            </p>
            <code>npm run sync -- --watch --telegram-alerts</code>
            <p>
              First setup is silent. Delivery state is saved locally; use the
              README for bot setup and an optional always-on Linux service.
              Telegram and other alerts are independent.
            </p>
          </div>
        </div>
      </div>
    </>
  );
}
