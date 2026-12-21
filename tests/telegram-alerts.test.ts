import test from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import {
  TelegramAlerts,
  TelegramRateLimit,
  telegramSender,
} from "../lib/telegram-alerts";
import type { FeedItem } from "../types/radar";
const token = "123456:mock_token",
  chat = "-123456";
function report(
  id: string,
  t: number,
  tool: "Codex CLI" | "Antigravity" = "Codex CLI",
): FeedItem {
  return {
    id: `reset-${id}`,
    tool,
    date: new Date(t).toISOString().slice(0, 10),
    title: "Report",
    description: "A tracker report.",
    note: "A tracker report.",
    url: `https://x.com/${tool === "Codex CLI" ? "thsottiaux" : "_mohansolo"}/status/${id}`,
    signal: "Quota & Reset",
    version: "Tracker report",
    resetSource:
      tool === "Codex CLI"
        ? "https://codexresettracker.com/"
        : "https://www.geminireset.net/antigravity-reset/",
    announcedAt: new Date(t).toISOString(),
    resetStatus: tool === "Codex CLI" ? "completed" : "announced",
  };
}
test("silent first baseline, validated reports, dedup and restart retry", async () => {
  const dir = await mkdtemp(join(tmpdir(), "radar-telegram-")),
    now = Date.now();
  let fail = true;
  const sent: string[] = [];
  const send = async (i: FeedItem) => {
    if (i.id.endsWith("2") && fail) {
      fail = false;
      throw Error("temporary");
    }
    sent.push(i.id);
  };
  try {
    let alerts = await TelegramAlerts.start(dir, token, chat, send, now);
    const old = report("1", now - 1000),
      a = report("2", now + 1000),
      b = report("3", now + 1000, "Antigravity");
    const bad = { ...report("4", now + 1000), url: "https://evil.example/" };
    await assert.rejects(alerts.deliver([old, a, b, b, bad], now + 2000));
    assert.deepEqual(sent, [b.id]);
    await alerts.close();
    alerts = await TelegramAlerts.start(dir, token, chat, send, now + 3000);
    await alerts.deliver([a, b, old], now + 4000);
    assert.deepEqual(sent, [b.id, a.id]);
    const raw = await readFile(join(dir, "telegram-alerts.json"), "utf8");
    assert.ok(!raw.includes(token) && !raw.includes(chat));
    await alerts.close();
    alerts = await TelegramAlerts.start(dir, token, "123456", send, now + 5000);
    await alerts.deliver([a, b], now + 6000);
    assert.equal(sent.length, 2);
    await alerts.close();
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});
test("Telegram sender uses fixed endpoint, no redirects and sanitized errors", async () => {
  let calls = 0;
  const sender = telegramSender(token, chat, async (input, init) => {
    calls++;
    assert.equal(
      String(input),
      `https://api.telegram.org/bot${token}/sendMessage`,
    );
    assert.equal(init?.redirect, "manual");
    const body = JSON.parse(String(init?.body));
    assert.equal(body.chat_id, chat);
    assert.match(body.text, /^AI News Tracker:/);
    assert.match(body.text, /Codex CLI/);
    return new Response(JSON.stringify({ ok: true }), { status: 200 });
  });
  await sender(report("7", Date.now()));
  assert.equal(calls, 1);
  const failed = telegramSender(token, chat, async () => {
    throw Error(token);
  });
  await assert.rejects(
    failed(report("8", Date.now())),
    (e: Error) => !e.message.includes(token),
  );
  const limited = telegramSender(
    token,
    chat,
    async () =>
      new Response(
        JSON.stringify({ ok: false, parameters: { retry_after: 120 } }),
        { status: 429 },
      ),
  );
  await assert.rejects(limited(report("8", Date.now())), TelegramRateLimit);
  assert.throws(() => telegramSender("bad", "123"));
});
test("rate limits persist across restart; active lock and corrupt state fail closed", async () => {
  const dir = await mkdtemp(join(tmpdir(), "radar-rate-")),
    now = Date.now();
  let attempts = 0;
  const send = async () => {
    attempts++;
    if (attempts === 1) throw new TelegramRateLimit(120);
  };
  try {
    let alerts = await TelegramAlerts.start(dir, token, chat, send, now);
    await assert.rejects(TelegramAlerts.start(dir, token, chat, send, now));
    const a = report("12", now + 1000);
    await assert.rejects(alerts.deliver([a], now + 2000));
    await alerts.close();
    alerts = await TelegramAlerts.start(dir, token, chat, send, now + 3000);
    await alerts.deliver([a], now + 120000);
    assert.equal(attempts, 1);
    await alerts.deliver([a], now + 122000);
    assert.equal(attempts, 2);
    await alerts.close();
    await writeFile(join(dir, "telegram-alerts.json"), "broken");
    await assert.rejects(TelegramAlerts.start(dir, token, chat, send, now));
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});
