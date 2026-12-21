import { createHash, randomUUID } from "node:crypto";
import {
  mkdir,
  open,
  readFile,
  rename,
  unlink,
  writeFile,
} from "node:fs/promises";
import { join } from "node:path";
import type { FeedItem } from "../types/radar";
import { eligibleResetAlert } from "./windows-alerts";

export type TelegramSender = (item: FeedItem) => Promise<void>;
type State = {
  version: 1;
  recipient: string;
  enabledAt: number;
  seen: string[];
  retryAt?: number;
};
export class TelegramRateLimit extends Error {
  constructor(readonly seconds: number) {
    super("Telegram rate limited.");
  }
}

export function telegramSender(
  token: string,
  chat: string,
  fetcher: typeof fetch = fetch,
): TelegramSender {
  if (!/^\d+:[A-Za-z0-9_-]+$/.test(token) || !/^-?\d+$/.test(chat))
    throw Error("Invalid Telegram configuration.");
  return async (item) => {
    const text = `AI News Tracker: ${item.tool} public reset report\n${item.resetStatus === "completed" ? "Reported completed" : "Reported underway"} · ${item.announcedAt}\n${item.url}`;
    try {
      const response = await fetcher(
        `https://api.telegram.org/bot${token}/sendMessage`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            chat_id: chat,
            text,
            disable_web_page_preview: true,
          }),
          signal: AbortSignal.timeout(15000),
          redirect: "manual",
        },
      );
      const result = (await response.json()) as {
        ok?: unknown;
        parameters?: { retry_after?: unknown };
      };
      if (
        response.status === 429 &&
        typeof result.parameters?.retry_after === "number" &&
        Number.isSafeInteger(result.parameters.retry_after) &&
        result.parameters.retry_after > 0
      )
        throw new TelegramRateLimit(result.parameters.retry_after);
      if (!response.ok || result.ok !== true) throw Error();
    } catch (e) {
      if (e instanceof TelegramRateLimit) throw e;
      throw Error("Telegram delivery failed.");
    }
  };
}

export class TelegramAlerts {
  private constructor(
    private dir: string,
    private state: State,
    private lock: Awaited<ReturnType<typeof open>>,
    private lockToken: string,
    private send: TelegramSender,
  ) {}
  static async start(
    dir: string,
    token: string,
    chat: string,
    sender?: TelegramSender,
    now = Date.now(),
  ) {
    const send = sender ?? telegramSender(token, chat);
    // Validate even when a test sender is injected.
    if (!/^\d+:[A-Za-z0-9_-]+$/.test(token) || !/^-?\d+$/.test(chat))
      throw Error("Invalid Telegram configuration.");
    await mkdir(dir, { recursive: true });
    const lockPath = join(dir, "telegram-alerts.lock");
    const lockToken = randomUUID();
    let lock: Awaited<ReturnType<typeof open>>;
    try {
      lock = await open(lockPath, "wx");
    } catch (e) {
      if ((e as NodeJS.ErrnoException).code !== "EEXIST") throw e;
      const raw = await readFile(lockPath, "utf8");
      let pid: unknown;
      try {
        pid = JSON.parse(raw).pid;
      } catch {
        throw Error("Telegram lock unreadable.");
      }
      if (!Number.isInteger(pid) || (pid as number) <= 0)
        throw Error("Telegram lock unreadable.");
      try {
        process.kill(pid as number, 0);
        throw Error("Telegram watcher already running.");
      } catch (error) {
        if ((error as NodeJS.ErrnoException).code !== "ESRCH") throw error;
      }
      if ((await readFile(lockPath, "utf8")) !== raw)
        throw Error("Telegram lock changed.");
      await unlink(lockPath);
      lock = await open(lockPath, "wx");
    }
    try {
      await lock.writeFile(
        JSON.stringify({ pid: process.pid, token: lockToken }),
      );
      const recipient = createHash("sha256")
        .update(token + "|" + chat)
        .digest("hex");
      let state: State;
      try {
        const parsed = JSON.parse(
          await readFile(join(dir, "telegram-alerts.json"), "utf8"),
        );
        if (
          parsed.version !== 1 ||
          typeof parsed.recipient !== "string" ||
          !Number.isFinite(parsed.enabledAt) ||
          (parsed.retryAt !== undefined && !Number.isFinite(parsed.retryAt)) ||
          !Array.isArray(parsed.seen) ||
          !parsed.seen.every((id: unknown) => typeof id === "string")
        )
          throw Error();
        state =
          parsed.recipient === recipient
            ? parsed
            : { version: 1, recipient, enabledAt: now, seen: [] };
      } catch (e) {
        if ((e as NodeJS.ErrnoException).code !== "ENOENT")
          throw Error("Telegram alert state is unreadable.");
        state = { version: 1, recipient, enabledAt: now, seen: [] };
      }
      const alerts = new TelegramAlerts(dir, state, lock, lockToken, send);
      await alerts.save();
      return alerts;
    } catch (e) {
      await lock.close();
      await unlink(lockPath).catch(() => {});
      throw e;
    }
  }
  private async save() {
    const temp = join(this.dir, `.telegram-alerts-${randomUUID()}.tmp`);
    try {
      await writeFile(temp, JSON.stringify(this.state), {
        flag: "wx",
        mode: 0o600,
      });
      await rename(temp, join(this.dir, "telegram-alerts.json"));
    } finally {
      await unlink(temp).catch(() => {});
    }
  }
  async deliver(items: FeedItem[], now = Date.now()) {
    if (this.state.retryAt && now < this.state.retryAt) return;
    let failed = false;
    for (const item of items) {
      if (
        !eligibleResetAlert(
          item,
          this.state.enabledAt,
          now,
          new Set(this.state.seen),
        )
      )
        continue;
      try {
        await this.send(item);
      } catch (e) {
        if (e instanceof TelegramRateLimit) {
          this.state.retryAt = Math.max(now, Date.now()) + e.seconds * 1000;
          await this.save();
          throw Error("Telegram rate limited; delivery will be retried later.");
        }
        failed = true;
        continue;
      }
      this.state.seen.push(item.id);
      this.state.seen = this.state.seen.slice(-1000);
      await this.save();
    }
    if (failed)
      throw Error(
        "Telegram delivery failed; eligible reports will be retried.",
      );
  }
  async close() {
    await this.lock.close();
    const path = join(this.dir, "telegram-alerts.lock");
    try {
      if (JSON.parse(await readFile(path, "utf8")).token === this.lockToken)
        await unlink(path);
    } catch {}
  }
}
