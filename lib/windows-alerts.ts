import { spawn } from "node:child_process";
import {
  mkdir,
  open,
  readFile,
  rename,
  unlink,
  writeFile,
} from "node:fs/promises";
import { join } from "node:path";
import { randomUUID } from "node:crypto";
import type { FeedItem } from "../types/radar";

const powershell = String.raw`
$ErrorActionPreference = 'Stop'
$payload = [Console]::In.ReadToEnd() | ConvertFrom-Json
[Windows.UI.Notifications.ToastNotificationManager, Windows.UI.Notifications, ContentType = WindowsRuntime] > $null
[Windows.Data.Xml.Dom.XmlDocument, Windows.Data.Xml.Dom.XmlDocument, ContentType = WindowsRuntime] > $null
$sender = '{1AC14E77-02E7-4E5D-B744-2EB1AE5198B7}\WindowsPowerShell\v1.0\powershell.exe'
$mode = 'toast'
try {
  $notifier = [Windows.UI.Notifications.ToastNotificationManager]::CreateToastNotifier($sender)
  if ($notifier.get_Setting().ToString() -ne 'Enabled') { exit 2 }
} catch {
  if ($_.Exception.ToString() -notmatch '80070490|80073D54') { throw }
  $setting = (Get-ItemProperty -Path 'HKCU:\SOFTWARE\Microsoft\Windows\CurrentVersion\PushNotifications' -Name ToastEnabled -ErrorAction SilentlyContinue).ToastEnabled
  if ($setting -eq 0) { exit 2 }
  Add-Type -AssemblyName System.Windows.Forms
  Add-Type -AssemblyName System.Drawing
  $mode = 'balloon'
}
if ($payload.action -eq 'test' -or $payload.action -eq 'notify') {
  if ($mode -eq 'toast') {
    $doc = New-Object Windows.Data.Xml.Dom.XmlDocument
    $doc.LoadXml('<toast><visual><binding template="ToastGeneric"><text></text><text></text></binding></visual></toast>')
    $texts = $doc.GetElementsByTagName('text')
    $texts.Item(0).AppendChild($doc.CreateTextNode([string]$payload.title)) > $null
    $texts.Item(1).AppendChild($doc.CreateTextNode([string]$payload.body)) > $null
    $notifier.Show([Windows.UI.Notifications.ToastNotification]::new($doc))
  } else {
    $icon = New-Object System.Windows.Forms.NotifyIcon
    try {
      $icon.Icon = [System.Drawing.SystemIcons]::Information
      $icon.Text = 'AI News Tracker'
      $icon.Visible = $true
      $icon.ShowBalloonTip(5000, [string]$payload.title, [string]$payload.body, [System.Windows.Forms.ToolTipIcon]::Info)
      Start-Sleep -Seconds 6
    } finally { $icon.Visible = $false; $icon.Dispose() }
  }
}
[Console]::Out.Write($mode)

`;
export type NativeSender = (
  action: "check" | "test" | "notify",
  tool?: "Codex CLI" | "Antigravity",
) => Promise<"toast" | "balloon" | void>;
export const windowsSender: NativeSender = async (action, tool) => {
  if (process.platform !== "win32")
    throw Error("Windows notifications require Windows.");
  const payload = {
    action,
    title:
      action === "test" ? "AI News Tracker test" : `AI News Tracker: ${tool} reset report`,
    body:
      action === "test"
        ? "Windows notifications are available for AI News Tracker."
        : "A new public tracker report is available in AI News Tracker.",
  };
  return await new Promise<"toast" | "balloon">((resolve, reject) => {
    const child = spawn(
      "powershell.exe",
      [
        "-NoProfile",
        "-NonInteractive",
        "-EncodedCommand",
        Buffer.from(powershell, "utf16le").toString("base64"),
      ],
      { windowsHide: true, stdio: ["pipe", "pipe", "ignore"] },
    );
    let output = "";
    child.stdout.on("data", (chunk: Buffer) => {
      output += chunk.toString().slice(0, 32);
    });
    const timer = setTimeout(() => {
      child.kill();
      reject(Error("Windows notification sender timed out."));
    }, 15000);
    child.on("error", () => {
      clearTimeout(timer);
      reject(Error("Could not start Windows notification sender."));
    });
    child.on("close", (code) => {
      clearTimeout(timer);
      if (code === 0 && (output === "toast" || output === "balloon"))
        resolve(output);
      else
        reject(
          Error(
            "Windows notifications are unavailable or disabled for PowerShell.",
          ),
        );
    });
    child.stdin.on("error", () => {});
    child.stdin.end(JSON.stringify(payload));
  });
};
export function eligibleResetAlert(
  item: FeedItem,
  enabledAt: number,
  now: number,
  seen: Set<string>,
) {
  const tool =
    item.tool === "Codex CLI"
      ? "thsottiaux"
      : item.tool === "Antigravity"
        ? "_mohansolo"
        : null;
  const tracker =
    item.tool === "Codex CLI"
      ? "https://codexresettracker.com/"
      : "https://www.geminireset.net/antigravity-reset/";
  const posted = Date.parse(item.announcedAt || "");
  return (
    !!tool &&
    (item.tool === "Codex CLI"
      ? item.resetStatus === "completed"
      : item.resetStatus === "announced" || item.resetStatus === "completed") &&
    item.resetSource === tracker &&
    new RegExp(`^https://x\\.com/${tool}/status/\\d+$`).test(item.url) &&
    item.id === `reset-${item.url.split("/").pop()}` &&
    Number.isFinite(posted) &&
    posted > enabledAt &&
    posted <= now &&
    now - posted < 86400000 &&
    !seen.has(item.id)
  );
}
export class NativeAlerts {
  private constructor(
    private dir: string,
    private enabledAt: number,
    private seen: Set<string>,
    private lock: Awaited<ReturnType<typeof open>>,
    private send: NativeSender,
    private token: string,
    readonly method: string,
  ) {}
  static async start(
    dir: string,
    send: NativeSender = windowsSender,
    now = Date.now(),
  ) {
    await mkdir(dir, { recursive: true });
    const lockPath = join(dir, "windows-alerts.lock");
    const token = randomUUID();
    let lock: Awaited<ReturnType<typeof open>>;
    try {
      lock = await open(lockPath, "wx");
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== "EEXIST") throw error;
      const prior = await readFile(lockPath, "utf8");
      let pid: number;
      try {
        pid = JSON.parse(prior).pid;
      } catch {
        throw Error("Windows alert lock is unreadable.");
      }
      if (!Number.isInteger(pid) || pid <= 0)
        throw Error("Windows alert lock is unreadable.");
      try {
        process.kill(pid, 0);
        throw Error("A Windows alert watcher is already running.");
      } catch (e) {
        if ((e as NodeJS.ErrnoException).code !== "ESRCH") throw e;
      }
      if ((await readFile(lockPath, "utf8")) !== prior)
        throw Error("Windows alert lock changed.");
      await unlink(lockPath);
      lock = await open(lockPath, "wx");
    }
    try {
      await lock.writeFile(JSON.stringify({ pid: process.pid, token }));
      const method = await send("check");
      let seen: string[] = [];
      try {
        const value = JSON.parse(
          await readFile(join(dir, "windows-alerts.json"), "utf8"),
        );
        if (Array.isArray(value.seen))
          seen = value.seen.filter(
            (x: unknown): x is string => typeof x === "string",
          );
      } catch (e) {
        if ((e as NodeJS.ErrnoException).code !== "ENOENT")
          throw Error("Windows alert state is unreadable.");
      }
      return new NativeAlerts(
        dir,
        now,
        new Set(seen),
        lock,
        send,
        token,
        method || "test",
      );
    } catch (e) {
      await lock.close();
      await unlink(join(dir, "windows-alerts.lock")).catch(() => {});
      throw e;
    }
  }
  async deliver(items: FeedItem[], now = Date.now()) {
    let failed = false;
    for (const event of items) {
      if (!eligibleResetAlert(event, this.enabledAt, now, this.seen)) continue;
      try {
        await this.send("notify", event.tool as "Codex CLI" | "Antigravity");
      } catch {
        failed = true;
        continue;
      }
      this.seen.add(event.id);
      const temp = join(this.dir, `.windows-alerts-${randomUUID()}.tmp`);
      try {
        await writeFile(
          temp,
          JSON.stringify({ seen: [...this.seen].slice(-1000) }),
          { flag: "wx" },
        );
        await rename(temp, join(this.dir, "windows-alerts.json"));
      } finally {
        await unlink(temp).catch(() => {});
      }
    }
    if (failed) throw Error("Windows notification delivery failed.");
  }
  async close() {
    await this.lock.close();
    const path = join(this.dir, "windows-alerts.lock");
    try {
      if (JSON.parse(await readFile(path, "utf8")).token === this.token)
        await unlink(path);
    } catch {}
  }
}
