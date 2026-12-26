"use client";

import { Fragment, memo, useEffect, useRef, useState } from "react";
import {
  ArrowUpRight,
  Bookmark,
  Check,
  ChevronDown,
  Copy,
  Link2,
  MoreHorizontal,
  RotateCcw,
} from "lucide-react";
import {
  Collapsible,
  CollapsibleContent,
  CollapsibleTrigger,
} from "@/components/ui/collapsible";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Brand, SignalBadge } from "@/components/brand-icon";
import {
  detectedTime,
  fullLocal,
  itemTime,
  publishedTime,
} from "@/lib/feed-time";
import { resetAuthor, type FeedGroup } from "@/lib/feed-view";
import type { FeedItem } from "@/types/radar";

export function dateLabel(date: string, now: number) {
  if (date === "unknown") return "Detection date unknown";
  const today = new Date(now);
  const todayStr = `${today.getFullYear()}-${String(today.getMonth() + 1).padStart(2, "0")}-${String(today.getDate()).padStart(2, "0")}`;
  const yesterday = new Date(now);
  yesterday.setDate(yesterday.getDate() - 1);
  const yesterdayStr = `${yesterday.getFullYear()}-${String(yesterday.getMonth() + 1).padStart(2, "0")}-${String(yesterday.getDate()).padStart(2, "0")}`;
  return date === todayStr
    ? "Today"
    : date === yesterdayStr
      ? "Yesterday"
      : new Date(date + "T00:00:00Z").toLocaleDateString("en-US", {
          month: "short",
          day: "numeric",
          year: "numeric",
          timeZone: "UTC",
        });
}

export function sectionCount(groups: FeedGroup[], index: number) {
  let count = 0;
  for (
    let i = index;
    i < groups.length && groups[i].date === groups[index].date;
    i++
  ) {
    count += groups[i].items.length;
  }
  return count;
}

export interface FeedCardProps {
  item: FeedItem;
  sample: boolean;
  now: number;
  isNew: boolean;
  read: boolean;
  onToggleRead: (id: string) => void;
  bookmarked: boolean;
  onToggleBookmark: (id: string) => void;
  grouped?: boolean;
  showSignal?: boolean;
}

export const FeedCard = memo(function FeedCard({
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
}: FeedCardProps) {
  const [copied, setCopied] = useState(false);
  const [linkCopied, setLinkCopied] = useState(false);
  const [questionCopied, setQuestionCopied] = useState(false);
  const [textExpanded, setTextExpanded] = useState(false);
  const [notesOpen, setNotesOpen] = useState(false);
  const [isTruncated, setIsTruncated] = useState(false);
  const titleRef = useRef<HTMLHeadingElement>(null);
  const descRef = useRef<HTMLParagraphElement>(null);

  const author = resetAuthor(item);
  const time = itemTime(item, now);
  const published = publishedTime(item);
  const detected = detectedTime(item);
  const timeTooltip = [
    published !== null
      ? `Published: ${fullLocal(published)}`
      : `Source date: ${item.date} (time unknown)`,
    detected !== null
      ? `Detected: ${fullLocal(detected)}`
      : "Detection time not recorded",
  ].join("\n");

  const isUnclamped = textExpanded || notesOpen;

  useEffect(() => {
    if (isUnclamped) return;
    const check = () => {
      const t = titleRef.current;
      const d = descRef.current;
      const titleClamped = !!t && t.scrollHeight > t.clientHeight + 2;
      const descClamped = !!d && d.scrollHeight > d.clientHeight + 2;
      setIsTruncated(titleClamped || descClamped);
    };
    check();
    const ro =
      typeof ResizeObserver !== "undefined" ? new ResizeObserver(check) : null;
    if (ro) {
      if (titleRef.current) ro.observe(titleRef.current);
      if (descRef.current) ro.observe(descRef.current);
    }
    return () => ro?.disconnect();
  }, [item.title, item.description, isUnclamped]);

  async function copyCommand() {
    if (!item.command) return;
    try {
      await navigator.clipboard.writeText(item.command);
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch {}
  }

  function copyLink() {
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
  }

  function copyQuestion() {
    const question = `Explain the practical impact of this ${item.tool} update (${item.version}): ${item.title}. Use the official source: ${item.url}`;
    void navigator.clipboard
      .writeText(question)
      .then(() => {
        setQuestionCopied(true);
        setTimeout(() => setQuestionCopied(false), 1800);
      })
      .catch(() => {});
  }

  const readLabel = read ? "Mark unread" : "Mark read";

  const actions = (
    <div className="card-signals">
      {showSignal && <SignalBadge signal={item.signal} />}
      <button
        type="button"
        className="read-action"
        data-unread={!read}
        onClick={() => onToggleRead(item.id)}
        aria-label={`${readLabel}: ${item.title}`}
      >
        {read ? (
          <RotateCcw size={13} aria-hidden="true" />
        ) : (
          <Check size={13} aria-hidden="true" />
        )}
        <span>{readLabel}</span>
      </button>
      <a
        className="source-link"
        href={item.url}
        target="_blank"
        rel="noreferrer"
        aria-label={`Open ${item.tool} source`}
        title="Open official source"
      >
        <ArrowUpRight size={15} aria-hidden="true" />
      </a>
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <button
            type="button"
            className="more-actions-btn"
            aria-label={`More actions for ${item.tool}: ${item.title}`}
            title="More actions"
          >
            <MoreHorizontal size={15} aria-hidden="true" />
          </button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end">
          <DropdownMenuItem onSelect={() => onToggleBookmark(item.id)}>
            <Bookmark
              size={14}
              fill={bookmarked ? "currentColor" : "none"}
              aria-hidden="true"
            />
            <span>{bookmarked ? "Remove bookmark" : "Bookmark update"}</span>
            <kbd aria-hidden="true">B</kbd>
          </DropdownMenuItem>
          <DropdownMenuItem onSelect={copyLink}>
            <Link2 size={14} aria-hidden="true" />
            <span>{linkCopied ? "Link copied" : "Copy link to update"}</span>
          </DropdownMenuItem>
          <DropdownMenuSeparator />
          <DropdownMenuItem onSelect={copyQuestion}>
            <Copy size={14} aria-hidden="true" />
            <span>
              {questionCopied ? "Question copied" : "Copy AI research prompt"}
            </span>
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>
    </div>
  );

  return (
    <article
      className={`feed-card ${grouped ? "grouped-row" : ""}`}
      data-feed-item={item.id}
      tabIndex={-1}
      data-unread={!read}
      data-expanded={isUnclamped}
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
            <h3 ref={titleRef} className={isUnclamped ? "" : "clamped-title"}>
              {item.title}
            </h3>
            {actions}
          </div>
        ) : (
          <h3 ref={titleRef} className={isUnclamped ? "" : "clamped-title"}>
            {item.title}
          </h3>
        )}
        <div className="card-time-meta">
          {!read && (
            <span
              className="unread-dot"
              title="Unread"
              aria-label="Unread update"
            />
          )}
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
          {bookmarked && (
            <span className="bookmarked-pill">
              <Bookmark size={11} fill="currentColor" aria-hidden="true" />
              Saved
            </span>
          )}
          {isNew && (
            <span className="new-marker" aria-label="New since last visit">
              NEW
            </span>
          )}
          {linkCopied && (
            <span className="copy-feedback" role="status">
              Link copied
            </span>
          )}
          {questionCopied && (
            <span className="copy-feedback" role="status">
              Prompt copied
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
        {item.description && (
          <p ref={descRef} className={isUnclamped ? "" : "clamped-desc"}>
            {item.description}
          </p>
        )}
        {!notesOpen && (isTruncated || textExpanded) && (
          <button
            type="button"
            className="text-expand-btn"
            aria-expanded={textExpanded}
            onClick={() => setTextExpanded((open) => !open)}
          >
            {textExpanded ? "Show less" : "Show full text"}
          </button>
        )}
        {item.command && (
          <div className="command">
            <code>
              <span>$</span> {item.command}
            </code>
            <button
              type="button"
              onClick={copyCommand}
              aria-label="Copy command"
            >
              {copied ? <Check size={15} /> : <Copy size={15} />}
            </button>
          </div>
        )}
      </div>
      <Collapsible
        className="technical"
        open={notesOpen}
        onOpenChange={setNotesOpen}
      >
        <CollapsibleTrigger className="technical-trigger">
          <span>
            {item.resetSource ? "Announcement details" : "Source notes"}
          </span>
          <ChevronDown size={15} aria-hidden="true" />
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
            <button type="button" onClick={copyQuestion}>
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
});

export function ReleaseGroup({
  items,
  sample,
  readIds,
  onToggleRead,
  onMarkGroupRead,
  bookmarks,
  onToggleBookmark,
  now,
  priorVisit,
}: {
  items: FeedItem[];
  sample: boolean;
  readIds: Set<string>;
  onToggleRead: (id: string) => void;
  onMarkGroupRead?: (items: FeedItem[]) => void;
  bookmarks: Set<string>;
  onToggleBookmark: (id: string) => void;
  now: number;
  priorVisit: Set<string> | null;
}) {
  const first = items[0];
  const categories = [...new Set(items.map((item) => item.signal))];
  const unreadCount = items.filter((item) => !readIds.has(item.id)).length;
  return (
    <Collapsible
      className="release-group"
      data-has-unread={unreadCount > 0}
      defaultOpen
    >
      <div className="release-header">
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
            <ChevronDown size={15} aria-hidden="true" />
          </span>
        </CollapsibleTrigger>
        {unreadCount > 0 && onMarkGroupRead && (
          <button
            type="button"
            className="release-mark-read"
            onClick={() => onMarkGroupRead(items)}
            aria-label={`Mark all ${items.length} updates in ${first.tool} ${first.version} as read`}
          >
            <Check size={13} aria-hidden="true" />
            <span>Mark release read</span>
          </button>
        )}
      </div>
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
            onToggleRead={onToggleRead}
            bookmarked={bookmarks.has(item.id)}
            onToggleBookmark={onToggleBookmark}
          />
        ))}
      </CollapsibleContent>
    </Collapsible>
  );
}

export function FeedGroupList({
  groups,
  sample,
  readIds,
  onToggleRead,
  onMarkGroupRead,
  bookmarks,
  onToggleBookmark,
  now,
  priorVisit,
  showDates = true,
}: {
  groups: FeedGroup[];
  sample: boolean;
  readIds: Set<string>;
  onToggleRead: (id: string) => void;
  onMarkGroupRead?: (items: FeedItem[]) => void;
  bookmarks: Set<string>;
  onToggleBookmark: (id: string) => void;
  now: number;
  priorVisit: Set<string> | null;
  showDates?: boolean;
}) {
  return (
    <>
      {groups.map((group, index) => (
        <Fragment key={group.key}>
          {showDates &&
            (index === 0 || groups[index - 1].date !== group.date) && (
              <time
                className="day-label"
                dateTime={group.date === "unknown" ? undefined : group.date}
                title={
                  group.date === "unknown"
                    ? "Detection time was not recorded"
                    : `Local day ${group.date}`
                }
              >
                {dateLabel(group.date, now)}{" "}
                <small>
                  {sectionCount(groups, index)}{" "}
                  {sectionCount(groups, index) === 1 ? "update" : "updates"}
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
                  now={now}
                  isNew={priorVisit !== null && !priorVisit.has(item.id)}
                  read={readIds.has(item.id)}
                  onToggleRead={onToggleRead}
                  bookmarked={bookmarks.has(item.id)}
                  onToggleBookmark={onToggleBookmark}
                />
              ))}
            </section>
          ) : group.items.length > 1 ? (
            <ReleaseGroup
              items={group.items}
              sample={sample}
              readIds={readIds}
              onToggleRead={onToggleRead}
              onMarkGroupRead={onMarkGroupRead}
              bookmarks={bookmarks}
              onToggleBookmark={onToggleBookmark}
              now={now}
              priorVisit={priorVisit}
            />
          ) : (
            <FeedCard
              item={group.items[0]}
              sample={sample}
              now={now}
              isNew={priorVisit !== null && !priorVisit.has(group.items[0].id)}
              read={readIds.has(group.items[0].id)}
              onToggleRead={onToggleRead}
              bookmarked={bookmarks.has(group.items[0].id)}
              onToggleBookmark={onToggleBookmark}
            />
          )}
        </Fragment>
      ))}
    </>
  );
}
