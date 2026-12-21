"use client";
import { useEffect, useState } from "react";
import {
  reminderKey,
  readReminders,
  type Reminders,
} from "../lib/personal-reminders";
import { resetTools, type ResetTool } from "../lib/reset-alerts";
export function PersonalReminders() {
  const [tool, setTool] = useState<ResetTool>("Codex CLI");
  const [value, setValue] = useState("");
  const [notify, setNotify] = useState(false);
  const [items, setItems] = useState<Reminders>({});
  const [message, setMessage] = useState("");
  useEffect(() => {
    const restore = () => setItems(readReminders());
    restore();
    window.addEventListener("storage", restore);
    const timer = window.setInterval(restore, 60000);
    return () => {
      window.removeEventListener("storage", restore);
      window.clearInterval(timer);
    };
  }, []);
  async function save() {
    const when = new Date(value);
    if (
      !value ||
      !Number.isFinite(when.getTime()) ||
      when.getTime() <= Date.now()
    ) {
      setMessage("Choose a future date and time.");
      return;
    }
    if (
      notify &&
      (!("Notification" in window) ||
        (await Notification.requestPermission()) !== "granted")
    ) {
      setMessage("Allow browser notifications or save without notification.");
      return;
    }
    try {
      const next = {
        ...readReminders(),
        [tool]: { at: when.toISOString(), notify, delivered: false },
      };
      localStorage.setItem(reminderKey, JSON.stringify(next));
      setItems(next);
      setMessage("Reminder saved on this device.");
    } catch {
      setMessage("Could not save reminder.");
    }
  }
  function remove(name: ResetTool) {
    const next = readReminders();
    delete next[name];
    localStorage.setItem(reminderKey, JSON.stringify(next));
    setItems(next);
  }
  return (
    <section className="personal-reminders">
      <h2>Personal reminder</h2>
      <p>
        Choose your own time. This does not predict or track your account quota.
      </p>
      <div className="reminder-form">
        <label>
          Tool{" "}
          <select
            value={tool}
            onChange={(e) => setTool(e.target.value as ResetTool)}
          >
            {resetTools.map((t) => (
              <option key={t}>{t}</option>
            ))}
          </select>
        </label>
        <label>
          Local date and time{" "}
          <input
            type="datetime-local"
            value={value}
            onChange={(e) => setValue(e.target.value)}
          />
        </label>
        <label>
          <input
            type="checkbox"
            checked={notify}
            onChange={(e) => setNotify(e.target.checked)}
          />{" "}
          Browser alert
        </label>
        <button onClick={() => void save()}>Save reminder</button>
      </div>
      <p>
        Browser alerts require this tab to stay open and notification
        permission.
      </p>
      {message && <p role="status">{message}</p>}
      {resetTools.map(
        (t) =>
          items[t] && (
            <div className="saved-reminder" key={t}>
              <span>
                <strong>{t}</strong> ·{" "}
                {new Date(items[t]!.at).toLocaleString("en-US", {
                  dateStyle: "medium",
                  timeStyle: "short",
                })}{" "}
                local ·{" "}
                {items[t]!.notify
                  ? items[t]!.delivered
                    ? "alert delivered"
                    : "alert enabled"
                  : "no alert"}
              </span>
              <button onClick={() => remove(t)}>Remove</button>
            </div>
          ),
      )}
    </section>
  );
}
