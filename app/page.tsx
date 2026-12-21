"use client";
import Image from "next/image";
import Link from "next/link";
import { Fragment, useEffect, useMemo, useRef, useState } from "react";
import { Tabs, TabsList, TabsTrigger, TabsContent } from "@/components/ui/tabs";
import {
  Dialog,
  DialogTrigger,
  DialogContent,
  DialogTitle,
  DialogDescription,
  DialogClose,
} from "@/components/ui/dialog";
import {
  Collapsible,
  CollapsibleTrigger,
  CollapsibleContent,
} from "@/components/ui/collapsible";
import {
  Table,
  TableHeader,
  TableBody,
  TableRow,
  TableHead,
  TableCell,
} from "@/components/ui/table";
import { Badge } from "@/components/ui/badge";

import {
  Radar,
  Search,
  ArrowUpRight,
  ChevronDown,
  Copy,
  Check,
  Upload,
  FileJson,
  X,
  Rss,
  Bell,
  CircleHelp,
  Building2,
  RotateCcw,
  Mail,
  MailOpen,
  Undo2,
  Bookmark,
  Link2,
  Pin,
} from "lucide-react";

import type {
  FeedItem,
  Source,
  ToolName,
  Signal,
  ServiceStatus,
  SummaryReport,
} from "@/types/radar";
import { ServiceMonitor } from "@/components/service-monitor";
import { PersonalReminders } from "@/components/personal-reminders";
import { PricingComparison } from "@/components/pricing-comparison";
import { SummaryInfo } from "@/components/summary-info";
import { PersonalRss } from "@/components/personal-rss";
import { NotificationRules } from "@/components/notification-rules";
import {
  processRules,
  suppressLegacy,
  hasActiveRules,
} from "@/lib/personal-rules";
import { statusCatalog } from "@/lib/service-view";
import { notifyServices, readServiceAlerts } from "@/lib/service-alerts";
import { intervals, notifyReminders } from "@/lib/personal-reminders";
import {
  groupFeed,
  matchesFeedSearch,
  parseReadIds,
  resetAuthor,
  toggleReadId,
  markVisibleRead,
} from "@/lib/feed-view";
import {
  groupDate,
  sortByTime,
  itemTime,
  relativeTime,
  publishedTime,
  detectedTime,
  fullLocal,
  localDay,
  type TimeSort,
} from "@/lib/feed-time";
import { displayItem, isInfrastructure, importance } from "@/lib/feed-quality";
import { allTools, migrateItem, migrateSelected } from "@/lib/radar-tools";
import { migrateSampleItem } from "@/lib/sample-copy";
import {
  alertKey,
  readAlerts,
  notifyResets,
  resetTools,
  type AlertSettings,
  type ResetTool,
} from "@/lib/reset-alerts";
import {
  companies,
  companyByTool,
  orderedTools,
  toolsForCompany,
  startsGroup,
} from "@/lib/companies";

const tools = allTools;
const signals = [
  "All",
  "Quota & Reset",
  "New Feature",
  "Critical",
  "General",
] as const;
const iconNames: Record<ToolName, string> = {
  Antigravity: "antigravity",
  Cursor: "cursor",
  "Claude Code": "claude",
  Gemini: "gemini",
  ChatGPT: "openai",
  v0: "v0",
  Windsurf: "windsurf",
  Ollama: "ollama",
  "Gemini CLI": "geminicli",
  "Codex CLI": "codex",
  "Copilot CLI": "githubcopilot",
  OpenCode: "opencode",
  Cline: "cline",
  "Qwen Code": "qwen",
  OpenHands: "openhands",
  Goose: "goose",
  "Kilo Code": "kilocode",
  "Mistral Vibe": "mistral",
  ComfyUI: "comfyui",
  Zed: "zed",
  DeepSeek: "deepseek",
};
function Brand({ name, small = false }: { name: ToolName; small?: boolean }) {
  return (
    <span className={`brand brand-${iconNames[name]} ${small ? "small" : ""}`}>
      <Image
        src={`/brands/${iconNames[name]}.svg`}
        width={20}
        height={20}
        alt=""
      />
    </span>
  );
}
function SignalBadge({ signal }: { signal: Signal }) {
  return (
    <Badge
      variant="outline"
      className={`signal signal-${signals.indexOf(signal)}`}
    >
      <i />
      {signal}
    </Badge>
  );
}
function dateLabel(date: string, now: number) {
  if (date === "unknown") return "Detection date unknown";
  const today = localDay(now),
    yesterday = new Date(now);
  yesterday.setDate(yesterday.getDate() - 1);
  return date === today
    ? "Today"
    : date === localDay(yesterday.getTime())
      ? "Yesterday"
      : new Date(date + "T00:00:00Z").toLocaleDateString("en-US", {
          month: "short",
          day: "numeric",
          year: "numeric",
          timeZone: "UTC",
        });
}
function sectionCount(
  groups: { date: string; items: FeedItem[] }[],
  index: number,
) {
  let count = 0;
  for (
    let i = index;
    i < groups.length && groups[i].date === groups[index].date;
    i++
  )
    count += groups[i].items.length;
  return count;
}
function FeedCard({
  item,
  sample,
  now,
  isNew,
  read,
  onToggleRead,
  bookmarked,
  onToggleBookmark,
  grouped = false,
  showSignal = true,
}: {
  item: FeedItem;
  sample: boolean;
  now: number;
  isNew: boolean;
  read: boolean;
  onToggleRead: () => void;
  bookmarked: boolean;
  onToggleBookmark: () => void;
  grouped?: boolean;
  showSignal?: boolean;
}) {
  const [copied, setCopied] = useState(false);
  const [linkCopied, setLinkCopied] = useState(false);
  const [questionCopied, setQuestionCopied] = useState(false);
  const author = resetAuthor(item);
  const time = itemTime(item, now);
  const published = publishedTime(item),
    detected = detectedTime(item);
  const timeTooltip = [
    published !== null
      ? `Published: ${fullLocal(published)}`
      : `Source date: ${item.date} (time unknown)`,
    detected !== null
      ? `Detected: ${fullLocal(detected)}`
      : "Detection time not recorded",
  ].join("\n");
  async function copy() {
    if (!item.command) return;
    await navigator.clipboard.writeText(item.command);
    setCopied(true);
    setTimeout(() => setCopied(false), 1800);
  }
  const readAction = read ? "Mark unread" : "Mark read";
  const actions = (
    <div className="card-signals">
      {showSignal && <SignalBadge signal={item.signal} />}
      <button
        className="read-toggle"
        data-unread={!read}
        onClick={onToggleRead}
        aria-label={`${readAction}: ${item.title}`}
        title={readAction}
      >
        {read ? <MailOpen size={16} /> : <Mail size={16} />}
      </button>
      <button
        className="read-toggle"
        aria-label={bookmarked ? "Remove bookmark" : "Bookmark update"}
        title={bookmarked ? "Remove bookmark" : "Bookmark update"}
        aria-pressed={bookmarked}
        onClick={onToggleBookmark}
      >
        <Bookmark size={15} fill={bookmarked ? "currentColor" : "none"} />
      </button>
      <button
        className="read-toggle"
        aria-label="Copy link to update"
        title={linkCopied ? "Link copied" : "Copy link to update"}
        onClick={() => {
          const url = new URL(window.location.href);
          url.searchParams.set("item", item.id);
          url.hash = "";
          void navigator.clipboard
            .writeText(url.toString())
            .then(() => {
              setLinkCopied(true);
              setTimeout(() => setLinkCopied(false), 1800);
            })
            .catch(() => {});
        }}
      >
        {linkCopied ? <Check size={15} /> : <Link2 size={15} />}
      </button>
      <a
        className="source-link"
        href={item.url}
        target="_blank"
        rel="noreferrer"
        aria-label={`Open ${item.tool} source`}
      >
        <ArrowUpRight size={15} />
      </a>
    </div>
  );
  return (
    <article
      className={`feed-card ${grouped ? "grouped-row" : ""}`}
      data-feed-item={item.id}
      tabIndex={-1}
      data-unread={!read}
    >
      {!grouped && (
        <div className="card-top">
          <div className="identity">
            <Brand name={item.tool} />
            <div className="name-line">
              <strong>{item.tool}</strong>
              {item.version !== "Release notes" && (
                <span className="version">{item.version}</span>
              )}
            </div>
          </div>
          {actions}
        </div>
      )}
      <div className="card-body">
        {grouped ? (
          <div className="grouped-line">
            <h3>{item.title}</h3>
            {actions}
          </div>
        ) : (
          <h3>{item.title}</h3>
        )}
        <div className="card-time-meta">
          <time
            className="item-timestamp"
            title={timeTooltip}
            aria-label={`${time.kind}: ${time.label}. ${timeTooltip.replaceAll("\n", ". ")}`}
            dateTime={
              published !== null ? new Date(published).toISOString() : item.date
            }
          >
            {time.label}
          </time>
          {isNew && (
            <span className="new-marker" aria-label="New since last visit">
              NEW
            </span>
          )}
        </div>
        {author && item.announcedAt && (
          <div className="announcement">
            <a href={item.url} target="_blank" rel="noreferrer">
              @{author}
            </a>
            <time dateTime={item.announcedAt}>
              {new Date(item.announcedAt).toLocaleString("en-US", {
                dateStyle: "medium",
                timeStyle: "short",
                timeZone: "UTC",
              })}{" "}
              UTC
            </time>
          </div>
        )}
        {item.description && <p>{item.description}</p>}
        {item.command && (
          <div className="command">
            <code>
              <span>$</span> {item.command}
            </code>
            <button onClick={copy} aria-label="Copy command">
              {copied ? <Check size={15} /> : <Copy size={15} />}
            </button>
          </div>
        )}
      </div>
      <Collapsible className="technical">
        <CollapsibleTrigger className="technical-trigger">
          <span>
            {item.resetSource ? "Announcement details" : "Source notes"}
          </span>
          <ChevronDown size={15} />
        </CollapsibleTrigger>
        <CollapsibleContent className="technical-content">
          <span className="eyebrow">
            {sample
              ? "SAMPLE SOURCE NOTE"
              : item.resetSource
                ? "TRACKER REPORT"
                : "OFFICIAL SOURCE NOTE"}
          </span>
          <p>{item.note}</p>
          <div className="time-details">
            <span>
              {published !== null
                ? `Published: ${fullLocal(published)}`
                : `Source date: ${item.date} (time unknown)`}
            </span>
            <span>
              {detected !== null
                ? `Detected: ${fullLocal(detected)}`
                : "Detection time not recorded"}
            </span>
          </div>
          <a href={item.url} target="_blank" rel="noreferrer">
            {author ? `@${author} on X` : "Open official source"}{" "}
            <ArrowUpRight size={14} />
          </a>
          <div className="research-actions">
            <span>Research this update</span>
            <a
              href={`https://www.google.com/search?${new URLSearchParams({ q: [item.tool, item.version, item.title].join(" ") })}`}
              target="_blank"
              rel="noreferrer"
            >
              Search Google ↗
            </a>
            <a
              href={`https://duckduckgo.com/?${new URLSearchParams({ q: [item.tool, item.version, item.title].join(" ") })}`}
              target="_blank"
              rel="noreferrer"
            >
              Search DuckDuckGo ↗
            </a>
            <button
              onClick={() => {
                const question = `Explain the practical impact of this ${item.tool} update (${item.version}): ${item.title}. Use the official source: ${item.url}`;
                void navigator.clipboard
                  .writeText(question)
                  .then(() => {
                    setQuestionCopied(true);
                    setTimeout(() => setQuestionCopied(false), 1800);
                  })
                  .catch(() => {});
              }}
            >
              {questionCopied ? "Question copied" : "Copy question"}
            </button>
            <a
              href="https://www.google.com/ai"
              target="_blank"
              rel="noreferrer"
            >
              Open Google AI Mode ↗
            </a>
            <small>Paste the copied question there if you choose.</small>
          </div>
          {item.resetSource && (
            <a
              className="tracker-link"
              href={item.resetSource}
              target="_blank"
              rel="noreferrer"
            >
              View tracker <ArrowUpRight size={14} />
            </a>
          )}
        </CollapsibleContent>
      </Collapsible>
    </article>
  );
}

function ReleaseGroup({
  items,
  sample,
  readIds,
  onToggleRead,
  bookmarks,
  onToggleBookmark,
  now,
  priorVisit,
}: {
  items: FeedItem[];
  sample: boolean;
  readIds: Set<string>;
  onToggleRead: (id: string) => void;
  bookmarks: Set<string>;
  onToggleBookmark: (id: string) => void;
  now: number;
  priorVisit: Set<string> | null;
}) {
  const first = items[0];
  const categories = [...new Set(items.map((item) => item.signal))];
  const unreadCount = items.filter((item) => !readIds.has(item.id)).length;
  return (
    <Collapsible className="release-group" defaultOpen>
      <CollapsibleTrigger className="release-trigger">
        <span className="release-identity">
          <Brand name={first.tool} />
          <strong>{first.tool}</strong>
          <span className="version">{first.version}</span>
          <span className="release-count">
            {items.length} updates
            {unreadCount > 0 ? ` · ${unreadCount} unread` : ""}
          </span>
        </span>
        <span className="release-summary">
          {categories.map((category) => (
            <SignalBadge key={category} signal={category} />
          ))}
          <ChevronDown size={15} />
        </span>
      </CollapsibleTrigger>
      <CollapsibleContent className="release-content">
        {items.map((item) => (
          <FeedCard
            key={item.id}
            item={item}
            sample={sample}
            now={now}
            isNew={priorVisit !== null && !priorVisit.has(item.id)}
            grouped
            showSignal={categories.length > 1}
            read={readIds.has(item.id)}
            onToggleRead={() => onToggleRead(item.id)}
            bookmarked={bookmarks.has(item.id)}
            onToggleBookmark={() => onToggleBookmark(item.id)}
          />
        ))}
      </CollapsibleContent>
    </Collapsible>
  );
}
function Matcher({ onMatch }: { onMatch: (names: ToolName[]) => void }) {
  const [text, setText] = useState("");
  const [error, setError] = useState("");
  const [matched, setMatched] = useState<ToolName[] | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  function analyze(value: string) {
    setText(value);
    setError("");
    setMatched(null);
    try {
      const json = JSON.parse(value);
      // Only recognize exact server/dependency names; never inspect secret values.
      const names = new Set<string>();
      for (const section of [
        "mcpServers",
        "dependencies",
        "devDependencies",
        "optionalDependencies",
      ]) {
        const entries = json?.[section];
        if (entries && typeof entries === "object" && !Array.isArray(entries))
          Object.keys(entries).forEach((key) => names.add(key.toLowerCase()));
      }
      const aliases: Record<ToolName, string[]> = {
        Antigravity: ["antigravity", "@google/antigravity"],
        Cursor: ["cursor", "@cursor/cli"],
        "Claude Code": ["claude", "claude-code", "@anthropic-ai/claude-code"],
        Gemini: ["gemini"],
        ChatGPT: ["chatgpt", "openai"],
        v0: ["v0", "v0-sdk"],
        Windsurf: ["windsurf", "codeium"],
        Ollama: ["ollama"],
        "Gemini CLI": ["gemini-cli", "@google/gemini-cli"],
        "Codex CLI": ["codex", "@openai/codex"],
        "Copilot CLI": ["copilot", "copilot-cli", "@github/copilot"],
        OpenCode: ["opencode", "opencode-ai"],
        Cline: ["cline", "@cline/cli"],
        "Qwen Code": ["qwen", "@qwen-code/qwen-code"],
        OpenHands: ["openhands"],
        Goose: ["goose", "@block/goose"],
        "Kilo Code": ["kilocode", "@kilocode/cli"],
        "Mistral Vibe": ["mistral-vibe", "@mistralai/mistral-vibe"],
        ComfyUI: ["comfyui"],
        Zed: ["zed", "@zed-industries/zed"],
        DeepSeek: ["deepseek", "@deepseek-ai/sdk"],
      };
      setMatched(
        tools.filter((t) => aliases[t].some((alias) => names.has(alias))),
      );
    } catch {
      setError("Add a valid JSON file or JSON content.");
    }
  }
  async function load(file?: File) {
    if (file) analyze(await file.text());
  }
  return (
    <Dialog
      onOpenChange={(open) => {
        if (!open) {
          setText("");
          setError("");
          setMatched(null);
          if (fileRef.current) fileRef.current.value = "";
        }
      }}
    >
      <DialogTrigger asChild>
        <button className="primary">
          <FileJson size={16} /> <span>Match mcp.json</span>
        </button>
      </DialogTrigger>
      <DialogContent className="modal" showCloseButton={false}>
        <DialogTitle>Match your tools</DialogTitle>
        <DialogDescription>
          Add an mcp.json or package.json file to select matching tools.
        </DialogDescription>
        <DialogClose className="close" aria-label="Close">
          <X size={18} />
        </DialogClose>
        <div
          className="drop"
          onDragOver={(e) => e.preventDefault()}
          onDrop={(e) => {
            e.preventDefault();
            void load(e.dataTransfer.files[0]);
          }}
        >
          <Upload size={20} />
          <strong>Drag a file here</strong>
          <span>
            or{" "}
            <button onClick={() => fileRef.current?.click()}>
              choose a file
            </button>
          </span>
          <input
            ref={fileRef}
            type="file"
            accept=".json,application/json"
            hidden
            onChange={(e) => void load(e.target.files?.[0])}
          />
        </div>
        <div className="or">
          <span />
          or paste JSON below
          <span />
        </div>
        <textarea
          value={text}
          onChange={(e) => {
            setText(e.target.value);
            setMatched(null);
            setError("");
          }}
          placeholder={'{\n  "mcpServers": { ... }\n}'}
        />
        <div className="privacy">
          Your file is processed locally in this browser and is never uploaded.
        </div>
        {error && <p className="error">{error}</p>}
        {matched && (
          <p className="match-result">
            {matched.length
              ? `Tools found: ${matched.join(", ")}`
              : "No known tools found. Try another file."}
          </p>
        )}
        <div className="modal-actions">
          <button className="secondary" onClick={() => analyze(text)}>
            Scan content
          </button>
          {matched && matched.length > 0 && (
            <DialogClose asChild>
              <button className="primary" onClick={() => onMatch(matched)}>
                Select tools
              </button>
            </DialogClose>
          )}
        </div>
      </DialogContent>
    </Dialog>
  );
}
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
function ResetMonitor({
  history,
  sources,
  now,
}: {
  history: FeedItem[];
  sources: Source[];
  now: number;
}) {
  const [tool, setTool] = useState<"All" | ResetTool>("All");
  const [month, setMonth] = useState(new Date().toISOString().slice(0, 7));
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
        {day && <button onClick={() => setDay("")}>Clear day</button>}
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

export default function Home() {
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
        if ("serviceWorker" in navigator)
          await navigator.serviceWorker.register("/reset-alerts.js");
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
  const [expandedTools, setExpandedTools] = useState(false);
  const [feed, setFeed] = useState<FeedItem[]>([]);
  const [resetHistory, setResetHistory] = useState<FeedItem[]>([]);
  const [monitorNow, setMonitorNow] = useState(Date.now());
  const [sources, setSources] = useState<Source[]>([]);
  const [services, setServices] = useState<ServiceStatus[]>(statusCatalog);
  const [summaryReport, setSummaryReport] = useState<SummaryReport | null>(
    null,
  );
  const [loadError, setLoadError] = useState(false);
  const [sample, setSample] = useState(true);
  const [updatedAt, setUpdatedAt] = useState("");
  const [savedTools, setSavedTools] = useState<ToolName[]>(tools);
  const [company, setCompany] = useState("");
  const [companyTools, setCompanyTools] = useState<ToolName[]>([]);
  const [ready, setReady] = useState(false);
  const choices = toolsForCompany(company);
  const selected = company ? companyTools : savedTools;
  const selectedRef = useRef(selected);
  useEffect(() => {
    selectedRef.current = selected;
  }, [selected]);
  useEffect(() => {
    if (ready)
      void notifyServices(services, selected, monitorNow, (tool) =>
        suppressLegacy(tool, "service"),
      ).catch(() => {});
  }, [services, selected, ready, monitorNow]);
  useEffect(() => {
    if (ready && !sample && updatedAt)
      void processRules([...feed, ...resetHistory], services, monitorNow).catch(
        () => {},
      );
  }, [ready, sample, updatedAt, feed, resetHistory, services, monitorNow]);
  useEffect(() => {
    const check = () => {
      setMonitorNow(Date.now());
      void notifyReminders().catch(() => {});
    };
    check();
    const timer = window.setInterval(check, 60000);
    return () => window.clearInterval(timer);
  }, []);
  const setSelected = company ? setCompanyTools : setSavedTools;
  function chooseCompany(value: string) {
    setCompany(value);
    setCompanyTools(toolsForCompany(value));
  }
  const [signal, setSignal] = useState<string>("All");
  const [readIds, setReadIds] = useState<Set<string>>(new Set());
  const [compact, setCompact] = useState(false);
  const [unreadOnly, setUnreadOnly] = useState(false);
  const [readingReady, setReadingReady] = useState(false);
  const [query, setQuery] = useState("");
  const [bookmarks, setBookmarks] = useState<Set<string>>(new Set());
  const [pinned, setPinned] = useState<ToolName[]>([]);
  const [bookmarksOnly, setBookmarksOnly] = useState(false);
  const [sinceVisit, setSinceVisit] = useState(false);
  const [priorVisit, setPriorVisit] = useState<Set<string> | null>(null);
  const visitInitialized = useRef(false);
  const [showInfra, setShowInfra] = useState(false);
  const [sortImportant, setSortImportant] = useState(false);
  const [timeSort, setTimeSort] = useState<TimeSort>("published");
  const [focusMode, setFocusMode] = useState(false);
  const [linkItem, setLinkItem] = useState("");
  const [searchOpen, setSearchOpen] = useState(false);
  const searchRef = useRef<HTMLInputElement>(null);
  useEffect(() => {
    function onKey(e: KeyboardEvent) {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        setSearchOpen(true);
        requestAnimationFrame(() => searchRef.current?.focus());
      }
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);
  useEffect(() => {
    setLinkItem(new URL(window.location.href).searchParams.get("item") || "");
  }, []);
  useEffect(() => {
    function keyboard(e: KeyboardEvent) {
      if (
        e.ctrlKey ||
        e.metaKey ||
        e.altKey ||
        e.shiftKey ||
        e.defaultPrevented
      )
        return;
      const target = e.target as HTMLElement;
      if (
        target.closest(
          "input,textarea,select,button,a,[contenteditable=true],[role=dialog]",
        )
      )
        return;
      const cards = [
        ...document.querySelectorAll<HTMLElement>("[data-feed-item]"),
      ].filter((card) => card.getClientRects().length > 0);
      if (!["j", "k", "b"].includes(e.key.toLowerCase()) || !cards.length)
        return;
      const index = cards.indexOf(document.activeElement as HTMLElement);
      if (e.key.toLowerCase() === "b") {
        const id = cards[index]?.dataset.feedItem;
        if (id) {
          e.preventDefault();
          setBookmarks((old) => toggleReadId(old, id));
        }
        return;
      }
      e.preventDefault();
      const next =
        e.key.toLowerCase() === "j"
          ? Math.min(index + 1, cards.length - 1)
          : index < 0
            ? 0
            : Math.max(index - 1, 0);
      cards[next].focus();
      cards[next].scrollIntoView({ block: "nearest" });
    }
    window.addEventListener("keydown", keyboard);
    return () => window.removeEventListener("keydown", keyboard);
  }, []);
  useEffect(() => {
    let disposed = false;
    let pending = false;
    let lastRead = 0;
    async function refresh() {
      if (
        disposed ||
        pending ||
        (lastRead &&
          document.hidden &&
          !hasActiveRules() &&
          !Object.keys(readAlerts()).length &&
          !(
            readServiceAlerts() &&
            selectedRef.current.some((tool) =>
              statusCatalog.some((service) => service.tools.includes(tool)),
            )
          )) ||
        Date.now() - lastRead < 30000
      )
        return;
      pending = true;
      lastRead = Date.now();
      try {
        const [data, sourceItems] = await Promise.all([
          fetch("/data/feed.json", { cache: "no-store" }).then((r) => {
            if (!r.ok) throw new Error();
            return r.json();
          }),
          fetch("/data/sources.json", { cache: "no-store" }).then((r) => {
            if (!r.ok) throw new Error();
            return r.json();
          }),
        ]);
        if (disposed) return;
        setLoadError(false);
        setMonitorNow(Date.now());
        const incoming: FeedItem[] = Array.isArray(data)
          ? data.map(migrateSampleItem)
          : Array.isArray(data?.items)
            ? data.items.map(migrateItem)
            : [];
        if (
          Array.isArray(data) ||
          (data?.schema === 1 &&
            data.mode === "live" &&
            Array.isArray(data.items) &&
            Array.isArray(data.sources))
        ) {
          const key = Array.isArray(data)
            ? "ai-radar-visit-sample-v1"
            : "ai-radar-visit-live-v1";
          try {
            if (!visitInitialized.current) {
              const previous = localStorage.getItem(key);
              setPriorVisit(
                previous === null
                  ? null
                  : new Set(parseReadIds(JSON.parse(previous))),
              );
              visitInitialized.current = true;
            }
            localStorage.setItem(
              key,
              JSON.stringify(incoming.map((item) => item.id)),
            );
          } catch {
            visitInitialized.current = true;
          }
        }
        if (Array.isArray(data)) {
          setFeed(incoming.map(displayItem));
          setServices(statusCatalog);
          setSummaryReport(null);
          setSources(sourceItems);
          setSample(true);
        } else if (
          data?.schema === 1 &&
          data.mode === "live" &&
          Array.isArray(data.items) &&
          Array.isArray(data.sources)
        ) {
          setFeed(incoming.map(displayItem));
          setSummaryReport(
            data.summary &&
              ["extractive", "ollama", "gemini", "mock"].includes(
                data.summary.requested,
              ) &&
              Number.isFinite(Date.parse(data.summary.checkedAt))
              ? data.summary
              : null,
          );
          setResetHistory(
            (Array.isArray(data.resetHistory)
              ? data.resetHistory
              : data.items
            ).map(migrateItem),
          );
          void notifyResets(data.items, (tool) =>
            suppressLegacy(tool, "reset"),
          ).catch(() =>
            setAlertMessage(
              "Could not deliver an alert. Check notification permissions.",
            ),
          );
          const statusMap = new Map<string, ServiceStatus>(
            data.sources
              .flatMap((source: Source) => source.services || [])
              .map((service: ServiceStatus) => [service.key, service]),
          );
          setServices(
            statusCatalog.map((item) => {
              const found = statusMap.get(item.key);
              if (found) return found;
              const id = item.key.startsWith("openai-")
                ? "status-openai"
                : item.key;
              const source = (data.sources as Source[]).find(
                (s) => s.id === id,
              );
              return {
                ...item,
                lastChecked: source?.lastChecked,
                lastSuccess: source?.lastSuccess,
                error: source?.error,
              };
            }),
          );
          const byId = new Map<string, Source>(
            data.sources.map((source: Source) => [
              source.id ?? source.url,
              source,
            ]),
          );
          const catalog: Source[] = [
            ...sourceItems,
            ...data.sources.filter(
              (s: Source) =>
                !sourceItems.some(
                  (entry: Source) =>
                    (s.id ?? s.url) === (entry.id ?? entry.url),
                ),
            ),
          ];
          setSources(
            catalog.map((source) => {
              const old = byId.get(source.id ?? source.url);
              return {
                ...source,
                services: old?.services,
                prices: old?.prices,
                priceHistory: old?.priceHistory,
                priceCoverage: old?.priceCoverage ?? source.priceCoverage,
                lastChecked: old?.lastChecked,
                lastSuccess: old?.lastSuccess,
                resetReview: old?.resetReview,
                error: old?.error
                  ? "Check failed; previous data was retained."
                  : undefined,
              };
            }),
          );
          setSample(false);
          setUpdatedAt(data.updatedAt);
        } else throw new Error();
      } catch {
        if (!disposed) setLoadError(true);
      } finally {
        pending = false;
      }
    }
    void refresh();
    const interval = window.setInterval(refresh, 60000);
    document.addEventListener("visibilitychange", refresh);
    return () => {
      disposed = true;
      window.clearInterval(interval);
      document.removeEventListener("visibilitychange", refresh);
    };
  }, []);
  useEffect(() => {
    try {
      const saved = localStorage.getItem("ai-radar-tools");
      if (saved) {
        const value = JSON.parse(saved);
        setSavedTools(
          migrateSelected(
            value,
            localStorage.getItem("ai-radar-tools-version"),
          ),
        );
      }
    } catch {}
    setReady(true);
  }, []);
  useEffect(() => {
    if (ready) {
      localStorage.setItem("ai-radar-tools", JSON.stringify(savedTools));
      localStorage.setItem("ai-radar-tools-version", "4");
    }
  }, [savedTools, ready]);
  useEffect(() => {
    function restoreReading() {
      try {
        setReadIds(
          new Set(
            parseReadIds(
              JSON.parse(localStorage.getItem("ai-radar-read-v1") || "[]"),
            ),
          ),
        );
        setBookmarks(
          new Set(
            parseReadIds(
              JSON.parse(localStorage.getItem("ai-radar-bookmarks-v1") || "[]"),
            ),
          ),
        );
        setPinned(
          parseReadIds(
            JSON.parse(localStorage.getItem("ai-radar-pinned-v1") || "[]"),
          ).filter((t): t is ToolName => tools.includes(t as ToolName)),
        );
        setShowInfra(localStorage.getItem("ai-radar-infra-v1") === "true");
        setSortImportant(
          localStorage.getItem("ai-radar-importance-v1") === "true",
        );
        setTimeSort(
          localStorage.getItem("ai-radar-sort-time-v1") === "detected"
            ? "detected"
            : "published",
        );
        setFocusMode(localStorage.getItem("ai-radar-focus-v1") === "true");
        setCompact(localStorage.getItem("ai-radar-compact-v1") === "true");
        setUnreadOnly(
          localStorage.getItem("ai-radar-unread-only-v1") === "true",
        );
      } catch {}
      setReadingReady(true);
    }
    restoreReading();
    window.addEventListener("storage", restoreReading);
    return () => window.removeEventListener("storage", restoreReading);
  }, []);
  useEffect(() => {
    if (!readingReady) return;
    try {
      localStorage.setItem(
        "ai-radar-bookmarks-v1",
        JSON.stringify([...bookmarks]),
      );
      localStorage.setItem("ai-radar-pinned-v1", JSON.stringify(pinned));
      localStorage.setItem("ai-radar-infra-v1", String(showInfra));
      localStorage.setItem("ai-radar-importance-v1", String(sortImportant));
      localStorage.setItem("ai-radar-sort-time-v1", timeSort);
      localStorage.setItem("ai-radar-focus-v1", String(focusMode));
      localStorage.setItem("ai-radar-read-v1", JSON.stringify([...readIds]));
      localStorage.setItem("ai-radar-compact-v1", String(compact));
      localStorage.setItem("ai-radar-unread-only-v1", String(unreadOnly));
    } catch {}
  }, [
    readIds,
    compact,
    unreadOnly,
    readingReady,
    bookmarks,
    pinned,
    showInfra,
    sortImportant,
    timeSort,
    focusMode,
  ]);
  const beforeInfra = useMemo(() => {
    if (linkItem) return feed.filter((item) => item.id === linkItem);
    return feed.filter(
      (i) =>
        selected.includes(i.tool) &&
        (signal === "All" ||
          i.signal === signal ||
          (signal === "Resets" && !!i.resetSource)) &&
        (!unreadOnly || !readIds.has(i.id)) &&
        (!bookmarksOnly || bookmarks.has(i.id)) &&
        (!focusMode ||
          i.signal === "Critical" ||
          i.signal === "Quota & Reset" ||
          !!i.resetSource) &&
        (!sinceVisit || (priorVisit !== null && !priorVisit.has(i.id))) &&
        matchesFeedSearch(i, query, companyByTool[i.tool]),
    );
  }, [
    feed,
    selected,
    signal,
    query,
    unreadOnly,
    readIds,
    bookmarksOnly,
    bookmarks,
    sinceVisit,
    priorVisit,
    linkItem,
    focusMode,
  ]);
  const hiddenInfraCount =
    linkItem || showInfra ? 0 : beforeInfra.filter(isInfrastructure).length;
  const visible = useMemo(() => {
    const items =
      linkItem || showInfra
        ? beforeInfra
        : beforeInfra.filter((item) => !isInfrastructure(item));
    return sortByTime(items, timeSort, sortImportant && !linkItem);
  }, [beforeInfra, linkItem, showInfra, sortImportant, timeSort]);
  const groups = useMemo(
    () =>
      sortImportant && !linkItem
        ? [3, 2, 1, 0].flatMap((rank) =>
            groupFeed(
              visible.filter((item) => importance(item) === rank),
              (item) => groupDate(item, timeSort),
            ),
          )
        : groupFeed(visible, (item) => groupDate(item, timeSort)),
    [visible, sortImportant, linkItem, timeSort],
  );
  function toggleRead(id: string) {
    setReadIds((current) => toggleReadId(current, id));
  }
  function toggleBookmark(id: string) {
    setBookmarks((current) => toggleReadId(current, id));
  }
  function toggle(t: ToolName) {
    setSelected((s) => (s.includes(t) ? s.filter((x) => x !== t) : [...s, t]));
  }
  return (
    <Tabs defaultValue="feed">
      <header className="header">
        <div className="header-inner">
          <Link className="logo" href="/">
            <span>
              <Radar size={19} />
            </span>
            AI News Tracker
          </Link>
          <TabsList className="nav">
            <TabsTrigger value="feed">Latest</TabsTrigger>
            <TabsTrigger value="resets">Resets</TabsTrigger>
            <TabsTrigger value="sources">Sources</TabsTrigger>
            <TabsTrigger value="rss">RSS & Alerts</TabsTrigger>
          </TabsList>
          <div className="header-actions">
            <button
              className="search-toggle"
              aria-label="Open search"
              aria-expanded={searchOpen}
              onClick={() => {
                setSearchOpen(!searchOpen);
                if (!searchOpen)
                  requestAnimationFrame(() => searchRef.current?.focus());
              }}
            >
              <Search size={16} />
            </button>
            <label className={`search ${searchOpen ? "search-open" : ""}`}>
              <Search size={16} />
              <input
                ref={searchRef}
                aria-label="Search updates"
                placeholder="Search updates..."
                value={query}
                onChange={(e) => setQuery(e.target.value)}
              />
              <kbd>Ctrl K</kbd>
            </label>
            <Matcher
              onMatch={(matches) => {
                chooseCompany("");
                setSavedTools(matches);
              }}
            />
          </div>
        </div>
      </header>
      <main>
        {loadError && (
          <div className="notice">Could not load the feed. Please refresh.</div>
        )}
        <TabsContent value="feed">
          <div className="feed-layout" data-focus={focusMode}>
            <section className="stack" data-expanded={expandedTools}>
              <button
                className="tools-disclosure"
                aria-controls="tool-choices"
                aria-expanded={expandedTools}
                onClick={() => setExpandedTools(!expandedTools)}
              >
                Tools ({selected.length}) <ChevronDown size={14} />
              </button>
              <label className="company-picker">
                <Building2 size={16} />
                <select
                  aria-label="Filter by company"
                  value={company}
                  onChange={(e) => chooseCompany(e.target.value)}
                >
                  <option value="">All companies</option>
                  {companies.map((name) => (
                    <option key={name} value={name}>
                      {name}
                    </option>
                  ))}
                </select>
                <ChevronDown size={15} />
              </label>
              <div className="section-heading">
                <div>
                  <strong>Tools</strong>
                </div>
                <button
                  onClick={() =>
                    setSelected(
                      selected.length === choices.length ? [] : choices,
                    )
                  }
                >
                  {selected.length === choices.length
                    ? "Clear all"
                    : "Select all"}
                </button>
              </div>
              <div className="tool-list" id="tool-choices">
                {[...choices]
                  .sort(
                    (a, b) =>
                      Number(pinned.includes(b)) - Number(pinned.includes(a)),
                  )
                  .map((t, index) => (
                    <div
                      key={t}
                      className="tool-row"
                      data-divider={
                        !company && pinned.length === 0 && startsGroup(index)
                      }
                    >
                      <button
                        onClick={() => toggle(t)}
                        aria-pressed={selected.includes(t)}
                        title={companyByTool[t]}
                        className={`tool-chip ${selected.includes(t) ? "selected" : ""}`}
                      >
                        <Brand name={t} small />
                        {t}
                        {selected.includes(t) && <Check size={13} />}
                      </button>
                      <button
                        className="pin-tool"
                        aria-label={`${pinned.includes(t) ? "Unpin" : "Pin"} ${t}`}
                        aria-pressed={pinned.includes(t)}
                        onClick={() =>
                          setPinned((old) =>
                            old.includes(t)
                              ? old.filter((x) => x !== t)
                              : [...old, t],
                          )
                        }
                      >
                        <Pin
                          size={13}
                          fill={pinned.includes(t) ? "currentColor" : "none"}
                        />
                      </button>
                      <button
                        className="only-tool"
                        onClick={() => setSelected([t])}
                        aria-label={`Only ${t}`}
                      >
                        Only
                      </button>
                    </div>
                  ))}
              </div>
            </section>
            <div className="feed-main" data-compact={compact}>
              <div className="feed-heading">
                <h1>Latest updates</h1>
                <span
                  className="sample-label"
                  title={
                    !sample && Number.isFinite(Date.parse(updatedAt))
                      ? `Last sync: ${fullLocal(Date.parse(updatedAt))}. Sources have different check intervals.`
                      : undefined
                  }
                >
                  {sample
                    ? "Sample feed"
                    : `Last checked · ${Number.isFinite(Date.parse(updatedAt)) ? relativeTime(Date.parse(updatedAt), monitorNow) : "unknown"}`}
                </span>
              </div>
              <ServiceMonitor
                services={services.filter((service) =>
                  service.tools.some((t) => selected.includes(t)),
                )}
                now={monitorNow}
              />
              <div className="filters sticky-filters">
                {["All", "Resets", ...signals.slice(1)].map((s) => (
                  <button
                    key={s}
                    aria-pressed={signal === s}
                    className={`${signal === s ? "active" : ""} ${s === "Resets" ? "reset-filter" : "filter-" + signals.findIndex((tag) => tag === s)}`}
                    onClick={() => setSignal(s)}
                  >
                    {s === "Resets" ? (
                      <RotateCcw size={13} />
                    ) : (
                      s !== "All" && <i />
                    )}
                    {s}
                  </button>
                ))}
              </div>
              <div
                className="reading-controls"
                role="group"
                aria-label="Reading controls"
              >
                <button
                  aria-pressed={unreadOnly}
                  onClick={() => setUnreadOnly(!unreadOnly)}
                >
                  Unread only
                </button>
                <button
                  aria-pressed={compact}
                  onClick={() => setCompact(!compact)}
                >
                  Compact
                </button>
                <button
                  disabled={!visible.some((item) => !readIds.has(item.id))}
                  onClick={() =>
                    setReadIds((current) => markVisibleRead(current, visible))
                  }
                >
                  Mark filtered read
                </button>
                {readIds.size > 0 && (
                  <button
                    className="reading-reset"
                    aria-label="Reset read history"
                    title="Reset read history"
                    onClick={() => {
                      if (window.confirm("Mark all updates as unread?"))
                        setReadIds(new Set());
                    }}
                  >
                    <Undo2 size={15} />
                  </button>
                )}
              </div>
              <details className="view-options">
                <summary>View options</summary>
                <div className="view-options-body">
                  <label className="time-sort-label">
                    Sort by{" "}
                    <select
                      aria-label="Sort by time"
                      value={timeSort}
                      onChange={(e) => setTimeSort(e.target.value as TimeSort)}
                    >
                      <option value="published">Published date</option>
                      <option value="detected">Detected time</option>
                    </select>
                  </label>
                  <button
                    aria-pressed={sinceVisit}
                    onClick={() => setSinceVisit(!sinceVisit)}
                  >
                    Since last visit
                  </button>
                  <button
                    aria-pressed={bookmarksOnly}
                    onClick={() => setBookmarksOnly(!bookmarksOnly)}
                  >
                    Bookmarks only
                  </button>
                  <button
                    aria-pressed={showInfra}
                    onClick={() => setShowInfra(!showInfra)}
                  >
                    Show infrastructure
                  </button>
                  <button
                    aria-pressed={sortImportant}
                    onClick={() => setSortImportant(!sortImportant)}
                  >
                    Sort by importance
                  </button>
                  <button
                    aria-pressed={focusMode}
                    onClick={() => setFocusMode(!focusMode)}
                  >
                    Focus mode
                  </button>
                  <span>J / K: move · B: bookmark</span>
                  {sinceVisit && !priorVisit && (
                    <span>First visit: the current feed is your baseline.</span>
                  )}
                </div>
              </details>
              {(sinceVisit ||
                bookmarksOnly ||
                showInfra ||
                sortImportant ||
                focusMode) && (
                <div className="active-views" aria-label="Active view options">
                  {sinceVisit && (
                    <button onClick={() => setSinceVisit(false)}>
                      Since last visit ×
                    </button>
                  )}
                  {bookmarksOnly && (
                    <button onClick={() => setBookmarksOnly(false)}>
                      Bookmarks only ×
                    </button>
                  )}
                  {showInfra && (
                    <button onClick={() => setShowInfra(false)}>
                      Show infrastructure ×
                    </button>
                  )}
                  {sortImportant && (
                    <button onClick={() => setSortImportant(false)}>
                      Sort by importance ×
                    </button>
                  )}
                  {focusMode && (
                    <button onClick={() => setFocusMode(false)}>
                      Focus mode ×
                    </button>
                  )}
                </div>
              )}
              {linkItem && (
                <div className="notice">
                  Showing a shared update, regardless of filters.{" "}
                  <button
                    onClick={() => {
                      setLinkItem("");
                      const url = new URL(window.location.href);
                      url.searchParams.delete("item");
                      window.history.replaceState(null, "", url);
                    }}
                  >
                    Show all updates
                  </button>
                </div>
              )}
              {hiddenInfraCount > 0 && (
                <p className="hidden-infra">
                  {hiddenInfraCount} infrastructure{" "}
                  {hiddenInfraCount === 1 ? "update" : "updates"} hidden.{" "}
                  <button onClick={() => setShowInfra(true)}>
                    Show infrastructure
                  </button>
                </p>
              )}
              {signal === "Resets" && (
                <p className="reset-explainer">
                  Tracker reports for Codex and Antigravity. Times refer to
                  public announcements, not your personal quota.
                </p>
              )}
              <div className="feed-list">
                {groups.length ? (
                  groups.map((group, index) => (
                    <Fragment key={group.key}>
                      {(index === 0 ||
                        groups[index - 1].date !== group.date) && (
                        <time
                          className="day-label"
                          dateTime={
                            group.date === "unknown" ? undefined : group.date
                          }
                          title={
                            group.date === "unknown"
                              ? "Detection time was not recorded"
                              : `Local day ${group.date}`
                          }
                        >
                          {dateLabel(group.date, monitorNow)}{" "}
                          <small>
                            {sectionCount(groups, index)}{" "}
                            {sectionCount(groups, index) === 1
                              ? "update"
                              : "updates"}
                          </small>
                        </time>
                      )}
                      {group.kind === "duplicate" ? (
                        <section className="duplicate-group">
                          <div className="duplicate-label">
                            Same update · {group.items.length} sources
                          </div>
                          {group.items.map((item) => (
                            <FeedCard
                              key={item.id}
                              item={item}
                              sample={sample}
                              now={monitorNow}
                              isNew={
                                priorVisit !== null && !priorVisit.has(item.id)
                              }
                              read={readIds.has(item.id)}
                              onToggleRead={() => toggleRead(item.id)}
                              bookmarked={bookmarks.has(item.id)}
                              onToggleBookmark={() => toggleBookmark(item.id)}
                            />
                          ))}
                        </section>
                      ) : group.items.length > 1 ? (
                        <ReleaseGroup
                          items={group.items}
                          sample={sample}
                          readIds={readIds}
                          onToggleRead={toggleRead}
                          bookmarks={bookmarks}
                          onToggleBookmark={toggleBookmark}
                          now={monitorNow}
                          priorVisit={priorVisit}
                        />
                      ) : (
                        <FeedCard
                          item={group.items[0]}
                          sample={sample}
                          now={monitorNow}
                          isNew={
                            priorVisit !== null &&
                            !priorVisit.has(group.items[0].id)
                          }
                          read={readIds.has(group.items[0].id)}
                          onToggleRead={() => toggleRead(group.items[0].id)}
                          bookmarked={bookmarks.has(group.items[0].id)}
                          onToggleBookmark={() =>
                            toggleBookmark(group.items[0].id)
                          }
                        />
                      )}
                    </Fragment>
                  ))
                ) : (
                  <div className="empty">
                    <Search size={22} />
                    <strong>
                      {unreadOnly
                        ? "No unread updates"
                        : signal === "Resets"
                          ? "No matching reset announcements"
                          : "Nothing here yet"}
                    </strong>
                    <span>
                      {unreadOnly
                        ? "Turn off Unread only or change your filters."
                        : signal === "Resets"
                          ? "Select Codex CLI or Antigravity to see tracked resets."
                          : "Try changing your filters or search."}
                    </span>
                  </div>
                )}
              </div>
            </div>
          </div>
        </TabsContent>
        <TabsContent value="resets">
          <ResetMonitor
            history={resetHistory}
            sources={sources}
            now={monitorNow}
          />
        </TabsContent>
        <TabsContent value="sources">
          <div className="intro">
            <div>
              <div className="eyebrow">TRANSPARENT SOURCES</div>
              <h1>Sources</h1>
              <p>Release notes, plan pages and independent reset trackers.</p>
            </div>
          </div>
          <div className="notice">
            <CircleHelp size={17} />
            <span>
              {sample
                ? "This page uses sample data. Live sync has not run yet."
                : "Sources are checked at these intervals when sync runs. Previous data is retained on failure."}
            </span>
          </div>
          <SummaryInfo report={summaryReport} />
          <PricingComparison sources={sources} now={monitorNow} />
          <div className="table-wrap">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>TOOL</TableHead>
                  <TableHead>SOURCE</TableHead>
                  <TableHead>CHECK INTERVAL</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {[...sources]
                  .sort(
                    (a, b) =>
                      orderedTools.indexOf(a.tool) -
                      orderedTools.indexOf(b.tool),
                  )
                  .map((s) => (
                    <TableRow key={s.id || s.url}>
                      <TableCell>
                        <div className="table-tool">
                          <Brand name={s.tool} small />
                          <strong>{s.tool}</strong>
                        </div>
                      </TableCell>
                      <TableCell>
                        <a href={s.url} target="_blank" rel="noreferrer">
                          {s.url.replace("https://", "")}{" "}
                          <ArrowUpRight size={13} />
                        </a>
                        {s.kind && <small>{s.kind}</small>}
                        {s.priceCoverage && <small>{s.priceCoverage}</small>}
                        {s.prices?.map((price) => (
                          <small key={price.plan}>
                            {price.plan}: {price.currency} {price.amount}{" "}
                            {price.basis}
                          </small>
                        ))}
                        {s.note && <small>{s.note}</small>}
                        {s.error && <small>{s.error}</small>}
                        {s.prices?.length ? (
                          <small>
                            Last successful observation:{" "}
                            {s.lastSuccess
                              ? new Date(s.lastSuccess).toLocaleString(
                                  "en-US",
                                  { dateStyle: "short", timeStyle: "short" },
                                )
                              : "Unknown"}
                          </small>
                        ) : s.id === "copilot-prices" ? (
                          <small>Awaiting first successful observation.</small>
                        ) : null}
                        {s.lastChecked && (
                          <small>
                            Last checked:{" "}
                            {new Date(s.lastChecked).toLocaleString("en-US", {
                              dateStyle: "short",
                              timeStyle: "short",
                            })}
                          </small>
                        )}
                      </TableCell>
                      <TableCell>
                        <span className="frequency">{s.frequency}</span>
                      </TableCell>
                    </TableRow>
                  ))}
              </TableBody>
            </Table>
          </div>
        </TabsContent>
        <TabsContent value="rss">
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
                <Rss size={19} />
              </div>
              <h2>{sample ? "Sample RSS feed" : "RSS feed"}</h2>
              <p>Follow updates in your RSS reader.</p>
              <a
                className="secondary link-button"
                href="/feed.xml"
                target="_blank"
              >
                {sample ? "Open sample RSS feed" : "Open RSS feed"}{" "}
                <ArrowUpRight size={15} />
              </a>
            </div>
            <div className="rss-card">
              <div className="feature-icon">
                <Bell size={19} />
              </div>
              <h2>Reset alerts</h2>
              <p>
                Get browser notifications for new public reset reports while
                this tab is open.
              </p>
              {resetTools.map((tool) => (
                <button
                  key={tool}
                  className="alert-switch"
                  disabled={asking}
                  role="switch"
                  aria-checked={!!alerts[tool]}
                  onClick={() => toggleAlert(tool)}
                >
                  <Brand name={tool} small />
                  {tool}
                  <span aria-hidden="true" />
                </button>
              ))}
              {alertMessage && <p role="status">{alertMessage}</p>}
              <div className="native-alert-info">
                <strong>Windows alerts</strong>
                <p>
                  For alerts with the browser closed, run the local watcher in a
                  terminal. Keep it running; no system task is installed.
                  Browser and Windows alerts can both notify for the same
                  report.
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
                  Send new Codex and Antigravity reset reports to your own
                  Telegram chat while a watcher runs. Add a bot token and
                  numeric chat ID to your local environment, then run:
                </p>
                <code>npm run sync -- --watch --telegram-alerts</code>
                <p>
                  First setup is silent. Delivery state is saved locally; use
                  the README for bot setup and an optional always-on Linux
                  service. Telegram and other alerts are independent.
                </p>
              </div>
            </div>
          </div>
        </TabsContent>
      </main>
    </Tabs>
  );
}
