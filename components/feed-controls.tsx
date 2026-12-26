"use client";

import {
  AlertTriangle,
  ChevronDown,
  RotateCcw,
  SlidersHorizontal,
  Undo2,
  X,
} from "lucide-react";
import {
  DropdownMenu,
  DropdownMenuCheckboxItem,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import type { TimeSort } from "@/lib/feed-time";

const signalFilters = [
  { value: "New Feature", label: "New Feature", className: "filter-2", dot: true },
  { value: "Critical", label: "Critical", className: "filter-3", dot: true },
  { value: "Resets", label: "Reset reports", className: "reset-filter", dot: false },
  { value: "All", label: "All", className: "filter-0", dot: false },
] as const;

export function FeedControls({
  sample,
  staleLabel,
  signal,
  onSelectSignal,
  unreadOnly,
  onToggleUnreadOnly,
  compact,
  onToggleCompact,
  hasUnreadVisible,
  onMarkFilteredRead,
  readCount,
  onResetReadHistory,
  timeSort,
  onChangeTimeSort,
  sinceVisit,
  onToggleSinceVisit,
  bookmarksOnly,
  onToggleBookmarksOnly,
  showInfra,
  onToggleShowInfra,
  sortImportant,
  onToggleSortImportant,
  focusMode,
  onToggleFocusMode,
  priorVisit,
  lastReadChange,
  onUndoReadChange,
  onDismissReadChange,
  linkItem,
  onClearLinkItem,
  hiddenInfraCount,
}: {
  sample: boolean;
  staleLabel: string | null;
  signal: string;
  onSelectSignal: (signal: string) => void;
  unreadOnly: boolean;
  onToggleUnreadOnly: () => void;
  compact: boolean;
  onToggleCompact: () => void;
  hasUnreadVisible: boolean;
  onMarkFilteredRead: () => void;
  readCount: number;
  onResetReadHistory: () => void;
  timeSort: TimeSort;
  onChangeTimeSort: (mode: TimeSort) => void;
  sinceVisit: boolean;
  onToggleSinceVisit: () => void;
  bookmarksOnly: boolean;
  onToggleBookmarksOnly: () => void;
  showInfra: boolean;
  onToggleShowInfra: () => void;
  sortImportant: boolean;
  onToggleSortImportant: () => void;
  focusMode: boolean;
  onToggleFocusMode: () => void;
  priorVisit: Set<string> | null;
  lastReadChange: string[] | null;
  onUndoReadChange: () => void;
  onDismissReadChange: () => void;
  linkItem: string;
  onClearLinkItem: () => void;
  hiddenInfraCount: number;
}) {
  const activeViewCount =
    Number(sinceVisit) +
    Number(bookmarksOnly) +
    Number(showInfra) +
    Number(sortImportant) +
    Number(focusMode) +
    Number(timeSort === "detected");

  return (
    <>
      {!sample && staleLabel && (
        <div className="stale-banner" role="status">
          <AlertTriangle size={16} aria-hidden="true" />
          <span>
            Feed data was last synced {staleLabel}. Scheduled or local sync may
            not be running.
          </span>
        </div>
      )}

      <div className="filters sticky-filters" role="group" aria-label="Signal filters">
        {signalFilters.map((filter) => (
          <button
            type="button"
            key={filter.value}
            aria-pressed={signal === filter.value}
            className={`${signal === filter.value ? "active" : ""} ${filter.className}`}
            onClick={() => onSelectSignal(filter.value)}
          >
            {filter.value === "Resets" ? (
              <RotateCcw size={13} aria-hidden="true" />
            ) : (
              filter.dot && <i aria-hidden="true" />
            )}
            <span>{filter.label}</span>
          </button>
        ))}
      </div>

      <div className="reading-bar">
        <div
          className="reading-controls"
          role="group"
          aria-label="Reading controls"
        >
          <button
            type="button"
            aria-pressed={unreadOnly}
            onClick={onToggleUnreadOnly}
          >
            Unread only
          </button>
          <button
            type="button"
            aria-pressed={compact}
            onClick={onToggleCompact}
          >
            Compact
          </button>
          <button
            type="button"
            disabled={!hasUnreadVisible}
            onClick={onMarkFilteredRead}
          >
            Mark filtered read
          </button>
        </div>

        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <button
              type="button"
              className="view-menu-trigger"
              data-active={activeViewCount > 0}
            >
              <SlidersHorizontal size={13} aria-hidden="true" />
              <span>View</span>
              {activeViewCount > 0 && (
                <span className="view-badge">{activeViewCount}</span>
              )}
              <ChevronDown size={13} aria-hidden="true" />
            </button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="start" className="view-menu-popover">
            <DropdownMenuLabel>Sort order</DropdownMenuLabel>
            <DropdownMenuRadioGroup
              value={timeSort}
              onValueChange={(value) => onChangeTimeSort(value as TimeSort)}
            >
              <DropdownMenuRadioItem value="published">
                Published date
              </DropdownMenuRadioItem>
              <DropdownMenuRadioItem value="detected">
                Detected time
              </DropdownMenuRadioItem>
            </DropdownMenuRadioGroup>
            <DropdownMenuSeparator />
            <DropdownMenuCheckboxItem
              checked={sinceVisit}
              onCheckedChange={onToggleSinceVisit}
            >
              Since last visit
            </DropdownMenuCheckboxItem>
            <DropdownMenuCheckboxItem
              checked={bookmarksOnly}
              onCheckedChange={onToggleBookmarksOnly}
            >
              Bookmarks only
            </DropdownMenuCheckboxItem>
            <DropdownMenuCheckboxItem
              checked={showInfra}
              onCheckedChange={onToggleShowInfra}
            >
              Show infrastructure
            </DropdownMenuCheckboxItem>
            <DropdownMenuCheckboxItem
              checked={sortImportant}
              onCheckedChange={onToggleSortImportant}
            >
              Sort by importance
            </DropdownMenuCheckboxItem>
            <DropdownMenuCheckboxItem
              checked={focusMode}
              onCheckedChange={onToggleFocusMode}
            >
              Focus mode
            </DropdownMenuCheckboxItem>
            {readCount > 0 && (
              <>
                <DropdownMenuSeparator />
                <DropdownMenuItem onSelect={onResetReadHistory}>
                  <Undo2 size={14} aria-hidden="true" />
                  <span>Reset read history ({readCount})</span>
                </DropdownMenuItem>
              </>
            )}
            <DropdownMenuSeparator />
            <div className="menu-hint">
              Shortcuts: J / K move · B bookmark
              {sinceVisit && !priorVisit && (
                <div>First visit: the current feed is your baseline.</div>
              )}
            </div>
          </DropdownMenuContent>
        </DropdownMenu>
      </div>

      {lastReadChange && (
        <div className="reading-feedback" role="status">
          <span>Reading status updated.</span>
          <button type="button" onClick={onUndoReadChange}>
            Undo
          </button>
          <button
            type="button"
            className="dismiss-feedback"
            aria-label="Dismiss status"
            onClick={onDismissReadChange}
          >
            <X size={14} />
          </button>
        </div>
      )}

      {(sinceVisit ||
        bookmarksOnly ||
        showInfra ||
        sortImportant ||
        focusMode ||
        timeSort === "detected") && (
        <div className="active-views" aria-label="Active view options">
          {timeSort === "detected" && (
            <button type="button" onClick={() => onChangeTimeSort("published")}>
              Sorted by detected ×
            </button>
          )}
          {sinceVisit && (
            <button type="button" onClick={onToggleSinceVisit}>
              Since last visit ×
            </button>
          )}
          {bookmarksOnly && (
            <button type="button" onClick={onToggleBookmarksOnly}>
              Bookmarks only ×
            </button>
          )}
          {showInfra && (
            <button type="button" onClick={onToggleShowInfra}>
              Show infrastructure ×
            </button>
          )}
          {sortImportant && (
            <button type="button" onClick={onToggleSortImportant}>
              Sort by importance ×
            </button>
          )}
          {focusMode && (
            <button type="button" onClick={onToggleFocusMode}>
              Focus mode ×
            </button>
          )}
        </div>
      )}

      {linkItem && (
        <div className="notice">
          Showing a shared update, regardless of filters.{" "}
          <button type="button" onClick={onClearLinkItem}>
            Show all updates
          </button>
        </div>
      )}

      {hiddenInfraCount > 0 && (
        <p className="hidden-infra">
          {hiddenInfraCount} infrastructure{" "}
          {hiddenInfraCount === 1 ? "update" : "updates"} hidden.{" "}
          <button type="button" onClick={onToggleShowInfra}>
            Show infrastructure
          </button>
        </p>
      )}

      {signal === "Resets" && (
        <p className="reset-explainer">
          Tracker reports for Codex and Antigravity. Times refer to public
          announcements, not your personal quota.
        </p>
      )}
    </>
  );
}
