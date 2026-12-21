"use client";
import { useEffect, useState } from "react";
import type { FeedItem, ServiceStatus, ToolName } from "../types/radar";
import { allTools } from "../lib/radar-tools";
import {
  ruleEvents,
  readRuleSettings,
  readRuleState,
  startRules,
  stopRules,
  ruleConfigKey,
  modeFor,
  type RuleMode,
  type RuleSettings,
} from "../lib/personal-rules";
import type { RuleEvent } from "../lib/feed-events";
const names: Record<RuleEvent, string> = {
  reset: "Reset report",
  price: "Price change",
  model: "New model launch",
  routine: "Other release updates",
  service: "Service incident / recovery",
};
export function NotificationRules({
  items,
  services,
  liveReady,
}: {
  items: FeedItem[];
  services: ServiceStatus[];
  liveReady: boolean;
}) {
  const [settings, setSettings] = useState<RuleSettings | null>(null),
    [enabled, setEnabled] = useState(false),
    [tool, setTool] = useState<ToolName>("Codex CLI"),
    [message, setMessage] = useState("");
  useEffect(() => {
    const restore = () => {
      setSettings(readRuleSettings());
      setEnabled(!!readRuleState());
    };
    restore();
    window.addEventListener("storage", restore);
    return () => window.removeEventListener("storage", restore);
  }, []);
  function save(next: RuleSettings) {
    try {
      localStorage.setItem(ruleConfigKey, JSON.stringify(next));
      setSettings(next);
      setMessage("");
    } catch {
      setMessage("Could not save rules in this browser.");
    }
  }
  async function toggle() {
    if (!settings) return;
    try {
      if (enabled) {
        stopRules();
        setEnabled(false);
        setMessage("Rules paused; existing alert controls are independent.");
        return;
      }
      if (!liveReady || !items.length) {
        setMessage("Load a live feed with updates before enabling rules.");
        return;
      }
      if (settings.quiet && settings.quietStart === settings.quietEnd) {
        setMessage("Quiet start and end must be different.");
        return;
      }
      if (
        !allTools.some((t) =>
          ruleEvents.some((e) => modeFor(settings, t, e) !== "off"),
        )
      ) {
        setMessage("Choose at least one rule first.");
        return;
      }
      if (
        !("Notification" in window) ||
        (await Notification.requestPermission()) !== "granted"
      ) {
        setMessage("Allow browser notifications to enable rules.");
        return;
      }
      startRules(items, services);
      setEnabled(true);
      setMessage("Rules enabled with a silent baseline.");
    } catch {
      setMessage("Could not enable rules.");
    }
  }
  if (!settings) return null;
  return (
    <details className="rule-panel">
      <summary>
        Notification rules <span>{enabled ? "On" : "Off"}</span>
      </summary>
      <div className="rule-body">
        <p>
          Opt in per tool and event. Existing browser reset/status alerts are
          suppressed only when the matching custom rule is active; Windows and
          Telegram remain independent.
        </p>
        <label>
          Tool{" "}
          <select
            value={tool}
            onChange={(e) => setTool(e.target.value as ToolName)}
          >
            {allTools.map((t) => (
              <option key={t}>{t}</option>
            ))}
          </select>
        </label>
        <div className="rule-grid">
          {ruleEvents.map((event) => (
            <label key={event}>
              {names[event]}
              <select
                aria-label={`${tool} ${names[event]}`}
                value={modeFor(settings, tool, event)}
                onChange={(e) =>
                  save({
                    ...settings,
                    rules: {
                      ...settings.rules,
                      [tool]: {
                        ...settings.rules[tool],
                        [event]: e.target.value as RuleMode,
                      },
                    },
                  })
                }
              >
                <option value="off">Off</option>
                <option value="immediate">Immediate</option>
                <option value="digest">Daily digest</option>
              </select>
            </label>
          ))}
        </div>
        <p>
          Model launches use conservative source wording. Other release updates
          include items that do not match the other categories. Service rules
          cover supported official status sources only.
        </p>
        <div className="rule-time">
          <label>
            Service delay (minutes){" "}
            <input
              type="number"
              min="1"
              max="1440"
              value={settings.serviceDelay}
              onChange={(e) => {
                const n = Number(e.target.value);
                if (Number.isInteger(n) && n >= 1 && n <= 1440)
                  save({ ...settings, serviceDelay: n });
              }}
            />
          </label>
          <label>
            Digest time (local){" "}
            <input
              type="time"
              value={settings.digestTime}
              onChange={(e) =>
                e.target.value &&
                save({ ...settings, digestTime: e.target.value })
              }
            />
          </label>
          <label>
            <input
              type="checkbox"
              checked={settings.quiet}
              onChange={(e) => save({ ...settings, quiet: e.target.checked })}
            />{" "}
            Quiet hours (local)
          </label>
          {settings.quiet && (
            <>
              <label>
                From{" "}
                <input
                  type="time"
                  value={settings.quietStart}
                  onChange={(e) =>
                    e.target.value &&
                    save({ ...settings, quietStart: e.target.value })
                  }
                />
              </label>
              <label>
                Until{" "}
                <input
                  type="time"
                  value={settings.quietEnd}
                  onChange={(e) =>
                    e.target.value &&
                    save({ ...settings, quietEnd: e.target.value })
                  }
                />
              </label>
            </>
          )}
        </div>
        {settings.quiet && settings.quietStart === settings.quietEnd && (
          <p role="status">
            Quiet start and end must differ; delivery is paused until corrected.
          </p>
        )}
        <p>
          Delivery requires this tab to stay open and notification permission.
          Delayed service alerts require a fresh source and an ongoing incident;
          brief incidents are not replayed.
        </p>
        <button
          className="rule-enable"
          aria-pressed={enabled}
          onClick={() => void toggle()}
        >
          {enabled ? "Disable rules" : "Enable rules"}
        </button>
        {message && <p role="status">{message}</p>}
      </div>
    </details>
  );
}
