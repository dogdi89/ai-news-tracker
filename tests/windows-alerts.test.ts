import test from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { spawn } from "node:child_process";
import { NativeAlerts, type NativeSender } from "../lib/windows-alerts";
import type { FeedItem } from "../types/radar";
function report(
  id: string,
  time: number,
  tool: "Codex CLI" | "Antigravity" = "Codex CLI",
): FeedItem {
  const handle = tool === "Codex CLI" ? "thsottiaux" : "_mohansolo";
  return {
    id: `reset-${id}`,
    tool,
    date: new Date(time).toISOString().slice(0, 10),
    title: "Report",
    description: "A public tracker report.",
    note: "A public tracker report.",
    url: `https://x.com/${handle}/status/${id}`,
    signal: "Quota & Reset",
    version: "Tracker report",
    resetSource:
      tool === "Codex CLI"
        ? "https://codexresettracker.com/"
        : "https://www.geminireset.net/antigravity-reset/",
    announcedAt: new Date(time).toISOString(),
    resetStatus: tool === "Codex CLI" ? "completed" : "announced",
  };
}
test("native alerts opt in at start, reject historic or invalid reports, and deduplicate a batch and restart", async () => {
  const dir = await mkdtemp(join(tmpdir(), "radar-win-"));
  const now = Date.now();
  const sent: string[] = [];
  const send: NativeSender = async (action, tool) => {
    if (action === "notify") sent.push(tool!);
  };
  try {
    const session = await NativeAlerts.start(dir, send, now);
    const old = report("123456789012", now - 1000);
    const fresh = report("123456789013", now + 1000);
    const pending = {
      ...report("123456789014", now + 1000),
      resetStatus: "announced" as const,
    };
    const hostile = {
      ...report("123456789015", now + 1000),
      url: "https://evil.example/",
    };
    await session.deliver([old, fresh, fresh, pending, hostile], now + 2000);
    assert.deepEqual(sent, ["Codex CLI"]);
    assert.deepEqual(
      JSON.parse(await readFile(join(dir, "windows-alerts.json"), "utf8")).seen,
      [fresh.id],
    );
    await session.close();
    const second = await NativeAlerts.start(dir, send, now + 3000);
    await second.deliver([fresh], now + 4000);
    assert.equal(sent.length, 1);
    await second.close();
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});
test("native alert failures do not mark delivery and retry without blocking later events", async () => {
  const dir = await mkdtemp(join(tmpdir(), "radar-win-"));
  const now = Date.now();
  let fail = true;
  let successes = 0;
  const send: NativeSender = async (action) => {
    if (action === "notify") {
      if (fail) {
        fail = false;
        throw Error("unavailable");
      }
      successes++;
    }
  };
  try {
    const session = await NativeAlerts.start(dir, send, now);
    const a = report("123456789021", now + 1000),
      b = report("123456789022", now + 1000, "Antigravity");
    await assert.rejects(session.deliver([a, b], now + 2000));
    let state = JSON.parse(
      await readFile(join(dir, "windows-alerts.json"), "utf8"),
    );
    assert.deepEqual(state.seen, [b.id]);
    await session.deliver([a, b], now + 3000);
    state = JSON.parse(
      await readFile(join(dir, "windows-alerts.json"), "utf8"),
    );
    assert.deepEqual(new Set(state.seen), new Set([a.id, b.id]));
    assert.equal(successes, 2);
    await session.close();
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});
test("native watcher rejects a live lock and recovers a verified dead PID", async () => {
  const dir = await mkdtemp(join(tmpdir(), "radar-lock-"));
  const send: NativeSender = async () => {};
  try {
    const live = await NativeAlerts.start(dir, send);
    await assert.rejects(NativeAlerts.start(dir, send));
    await live.close();
    const child = spawn(process.execPath, ["-e", ""], { stdio: "ignore" });
    const pid = child.pid!;
    await new Promise<void>((done) => child.on("exit", () => done()));
    await writeFile(
      join(dir, "windows-alerts.lock"),
      JSON.stringify({ pid, token: "stale" }),
    );
    const next = await NativeAlerts.start(dir, send);
    await next.close();
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});
