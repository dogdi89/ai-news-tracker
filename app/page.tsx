"use client";

import Link from "next/link";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Check, Mail, Radar, Search, X } from "lucide-react";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { FeedGroupList } from "@/components/feed-card";
import { FeedControls } from "@/components/feed-controls";
import { Matcher } from "@/components/mcp-matcher";
import { ResetMonitor } from "@/components/reset-monitor";
import { RssAlertsTab } from "@/components/rss-alerts-tab";
import { ServiceMonitor } from "@/components/service-monitor";
import { SourcesTab } from "@/components/sources-tab";
import { ToolSidebar } from "@/components/tool-sidebar";
import { companyByTool, toolsForCompany } from "@/lib/companies";
import { isInfrastructure } from "@/lib/feed-quality";
import { staleSyncWarning } from "@/lib/feed-snapshot";
import { fullLocal, relativeTime, sortByTime, type TimeSort } from "@/lib/feed-time";
import {
  buildFeedGroups,
  markVisibleRead,
  matchesFeedSearch,
  parseReadIds,
  partitionReadingFeed,
  pruneKnownIds,
  toggleReadId,
} from "@/lib/feed-view";
import { notifyReminders } from "@/lib/personal-reminders";
import { processRules, suppressLegacy } from "@/lib/personal-rules";
import { allTools, migrateSelected } from "@/lib/radar-tools";
import { notifyServices } from "@/lib/service-alerts";
import { useFeedData } from "@/lib/use-feed-data";
import {
  usePersistentBoolean,
  usePersistentIdSet,
  usePersistentState,
} from "@/lib/use-persistent-state";
import type { FeedItem, ToolName } from "@/types/radar";

const validTabs = ["feed", "resets", "sources", "rss"] as const;
type TabId = (typeof validTabs)[number];

export default function Home() {
  const [tab, setTab] = useState<TabId>("feed");
  const [expandedTools, setExpandedTools] = useState(false);
  const [savedTools, setSavedTools] = useState<ToolName[]>(allTools);
  const [company, setCompany] = useState("");
  const [companyTools, setCompanyTools] = useState<ToolName[]>([]);
  const [toolsReady, setToolsReady] = useState(false);

  const choices = toolsForCompany(company);
  const selected = company ? companyTools : savedTools;
  const setSelected = company ? setCompanyTools : setSavedTools;

  function chooseCompany(value: string) {
    setCompany(value);
    setCompanyTools(toolsForCompany(value));
  }

  const {
    feed,
    resetHistory,
    sources,
    services,
    summaryReport,
    loadError,
    feedLoaded,
    sample,
    updatedAt,
    priorVisit,
    monitorNow,
    setMonitorNow,
    alertMessage,
    refreshNow,
  } = useFeedData(selected);

  useEffect(() => {
    try {
      const saved = localStorage.getItem("ai-radar-tools");
      if (saved) {
        setSavedTools(
          migrateSelected(
            JSON.parse(saved),
            localStorage.getItem("ai-radar-tools-version"),
          ),
        );
      }
    } catch {}
    setToolsReady(true);
  }, []);

  useEffect(() => {
    if (toolsReady) {
      try {
        localStorage.setItem("ai-radar-tools", JSON.stringify(savedTools));
        localStorage.setItem("ai-radar-tools-version", "4");
      } catch {}
    }
  }, [savedTools, toolsReady]);

  useEffect(() => {
    if (toolsReady) {
      void notifyServices(services, selected, monitorNow, (tool) =>
        suppressLegacy(tool, "service"),
      ).catch(() => {});
    }
  }, [services, selected, toolsReady, monitorNow]);

  useEffect(() => {
    if (toolsReady && !sample && updatedAt) {
      void processRules([...feed, ...resetHistory], services, monitorNow).catch(
        () => {},
      );
    }
  }, [toolsReady, sample, updatedAt, feed, resetHistory, services, monitorNow]);

  useEffect(() => {
    const check = () => {
      setMonitorNow(Date.now());
      void notifyReminders().catch(() => {});
    };
    check();
    const timer = window.setInterval(check, 60000);
    return () => window.clearInterval(timer);
  }, [setMonitorNow]);

  const [signal, setSignal] = useState<string>("All");
  const [query, setQuery] = useState("");
  const [bookmarksOnly, setBookmarksOnly] = useState(false);
  const [sinceVisit, setSinceVisit] = useState(false);
  const [linkItem, setLinkItem] = useState("");
  const [searchOpen, setSearchOpen] = useState(false);
  const [lastReadChange, setLastReadChange] = useState<string[] | null>(null);
  const searchRef = useRef<HTMLInputElement>(null);

  const clearLastReadChange = useCallback(() => setLastReadChange(null), []);
  const [readIds, setReadIds, readReady] = usePersistentIdSet(
    "ai-radar-read-v1",
    parseReadIds,
    clearLastReadChange,
  );
  const [bookmarks, setBookmarks, bookmarksReady] = usePersistentIdSet(
    "ai-radar-bookmarks-v1",
    parseReadIds,
  );
  const [pinned, setPinned, pinnedReady] = usePersistentState<ToolName[]>(
    "ai-radar-pinned-v1",
    [],
    {
      serialize: (list) => JSON.stringify(list),
      deserialize: (raw) =>
        raw
          ? parseReadIds(JSON.parse(raw)).filter((t): t is ToolName =>
              allTools.includes(t as ToolName),
            )
          : [],
    },
  );
  const [showInfra, setShowInfra, infraReady] = usePersistentBoolean(
    "ai-radar-infra-v1",
  );
  const [sortImportant, setSortImportant, importanceReady] =
    usePersistentBoolean("ai-radar-importance-v1");
  const [timeSort, setTimeSort, timeSortReady] = usePersistentState<TimeSort>(
    "ai-radar-sort-time-v1",
    "published",
    {
      serialize: (val) => val,
      deserialize: (raw) => (raw === "detected" ? "detected" : "published"),
    },
  );
  const [focusMode, setFocusMode, focusReady] = usePersistentBoolean(
    "ai-radar-focus-v1",
  );
  const [compact, setCompact, compactReady] = usePersistentBoolean(
    "ai-radar-compact-v1",
  );
  const [unreadOnly, setUnreadOnly, unreadOnlyReady] = usePersistentBoolean(
    "ai-radar-unread-only-v1",
  );

  const readingReady =
    readReady &&
    bookmarksReady &&
    pinnedReady &&
    infraReady &&
    importanceReady &&
    timeSortReady &&
    focusReady &&
    compactReady &&
    unreadOnlyReady;

  const prunedForSnapshotRef = useRef<string>("");
  useEffect(() => {
    if (sample || !feedLoaded || !readingReady || !feed.length) return;
    const signature = `${updatedAt}:${feed.length}`;
    if (prunedForSnapshotRef.current === signature) return;
    prunedForSnapshotRef.current = signature;
    setReadIds((current) => {
      const pruned = pruneKnownIds(current, feed);
      return pruned.size === current.size ? current : pruned;
    });
  }, [sample, feedLoaded, readingReady, feed, updatedAt, setReadIds]);

  useEffect(() => {
    const params = new URL(window.location.href).searchParams;
    const itemParam = params.get("item") || "";
    setLinkItem(itemParam);
    const requestedTab = params.get("tab") as TabId | null;
    if (
      !itemParam &&
      requestedTab &&
      (validTabs as readonly string[]).includes(requestedTab)
    ) {
      setTab(requestedTab);
    }
  }, []);

  function handleTabChange(next: string) {
    if (!(validTabs as readonly string[]).includes(next)) return;
    const tabId = next as TabId;
    setTab(tabId);
    const url = new URL(window.location.href);
    if (tabId === "feed") url.searchParams.delete("tab");
    else url.searchParams.set("tab", tabId);
    window.history.replaceState(null, "", url);
  }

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
    function keyboard(e: KeyboardEvent) {
      if (
        e.ctrlKey ||
        e.metaKey ||
        e.altKey ||
        e.shiftKey ||
        e.defaultPrevented
      ) {
        return;
      }
      const target = e.target as HTMLElement;
      if (
        target.closest(
          "input,textarea,select,button,a,[contenteditable=true],[role=dialog],[role=menu]",
        )
      ) {
        return;
      }
      const cards = [
        ...document.querySelectorAll<HTMLElement>("[data-feed-item]"),
      ].filter((card) => card.getClientRects().length > 0);
      if (!["j", "k", "b"].includes(e.key.toLowerCase()) || !cards.length) {
        return;
      }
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
  }, [setBookmarks]);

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

  const applyImportance = sortImportant && !linkItem;

  const { unread, read } = useMemo(
    () => partitionReadingFeed(visible, readIds, timeSort, applyImportance),
    [visible, readIds, timeSort, applyImportance],
  );

  const unreadGroups = useMemo(
    () => buildFeedGroups(unread, timeSort, applyImportance),
    [unread, timeSort, applyImportance],
  );

  const readGroups = useMemo(
    () => buildFeedGroups(read, timeSort, applyImportance),
    [read, timeSort, applyImportance],
  );

  const toggleRead = useCallback(
    (id: string) => {
      setReadIds((current) => toggleReadId(current, id));
      setLastReadChange([id]);
    },
    [setReadIds],
  );

  const markItemsRead = useCallback(
    (items: FeedItem[]) => {
      const newlyRead = items
        .filter((item) => !readIds.has(item.id))
        .map((item) => item.id);
      if (!newlyRead.length) return;
      setLastReadChange(newlyRead);
      setReadIds((current) => markVisibleRead(current, items));
    },
    [readIds, setReadIds],
  );

  const toggleBookmark = useCallback(
    (id: string) => {
      setBookmarks((current) => toggleReadId(current, id));
    },
    [setBookmarks],
  );

  const toggleTool = useCallback(
    (tool: ToolName) => {
      setSelected((s) =>
        s.includes(tool) ? s.filter((x) => x !== tool) : [...s, tool],
      );
    },
    [setSelected],
  );

  const staleLabel = !sample ? staleSyncWarning(updatedAt, monitorNow) : null;

  return (
    <Tabs value={tab} onValueChange={handleTabChange}>
      <header className="header">
        <div className="header-inner">
          <Link className="logo" href="/">
            <span>
              <Radar size={19} aria-hidden="true" />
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
              type="button"
              className="search-toggle"
              aria-label="Open search"
              aria-expanded={searchOpen}
              onClick={() => {
                setSearchOpen(!searchOpen);
                if (!searchOpen) {
                  requestAnimationFrame(() => searchRef.current?.focus());
                }
              }}
            >
              <Search size={16} aria-hidden="true" />
            </button>
            <label className={`search ${searchOpen ? "search-open" : ""}`}>
              <Search size={16} aria-hidden="true" />
              <input
                ref={searchRef}
                aria-label="Search updates"
                placeholder="Search updates..."
                value={query}
                onChange={(e) => setQuery(e.target.value)}
              />
              {query ? (
                <button
                  type="button"
                  className="clear-search"
                  aria-label="Clear search"
                  onClick={() => {
                    setQuery("");
                    searchRef.current?.focus();
                  }}
                >
                  <X size={15} />
                </button>
              ) : (
                <kbd>Ctrl K</kbd>
              )}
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
          <div className="notice" role="alert">
            Could not load the feed.{" "}
            <button type="button" className="empty-action" onClick={refreshNow}>
              Retry
            </button>
          </div>
        )}
        <TabsContent value="feed">
          <div className="feed-layout" data-focus={focusMode}>
            <ToolSidebar
              expandedTools={expandedTools}
              onToggleExpanded={() => setExpandedTools((v) => !v)}
              company={company}
              onChooseCompany={chooseCompany}
              choices={choices}
              selected={selected}
              onToggleTool={toggleTool}
              onSelectAllOrClear={() =>
                setSelected(selected.length === choices.length ? [] : choices)
              }
              onSelectOnly={(tool) => setSelected([tool])}
              pinned={pinned}
              onTogglePin={(tool) =>
                setPinned((old) =>
                  old.includes(tool)
                    ? old.filter((x) => x !== tool)
                    : [...old, tool],
                )
              }
            />
            <div className="feed-main" data-compact={compact}>
              <div className="feed-heading">
                <div>
                  <h1>Latest updates</h1>
                  {feedLoaded && readingReady && (
                    <p className="feed-count" role="status">
                      {visible.length} updates · {unread.length} unread
                    </p>
                  )}
                </div>
                <span
                  className="sample-label"
                  title={
                    !sample && Number.isFinite(Date.parse(updatedAt))
                      ? `Last sync: ${fullLocal(Date.parse(updatedAt))}. Sources have different check intervals.`
                      : undefined
                  }
                >
                  {!feedLoaded
                    ? loadError
                      ? "Feed unavailable"
                      : "Loading updates…"
                    : sample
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

              <FeedControls
                sample={sample}
                staleLabel={staleLabel}
                signal={signal}
                onSelectSignal={setSignal}
                unreadOnly={unreadOnly}
                onToggleUnreadOnly={() => setUnreadOnly((v) => !v)}
                compact={compact}
                onToggleCompact={() => setCompact((v) => !v)}
                hasUnreadVisible={unread.length > 0}
                onMarkFilteredRead={() => markItemsRead(visible)}
                readCount={readIds.size}
                onResetReadHistory={() => {
                  if (window.confirm("Mark all updates as unread?")) {
                    setLastReadChange([...readIds]);
                    setReadIds(new Set());
                  }
                }}
                timeSort={timeSort}
                onChangeTimeSort={setTimeSort}
                sinceVisit={sinceVisit}
                onToggleSinceVisit={() => setSinceVisit((v) => !v)}
                bookmarksOnly={bookmarksOnly}
                onToggleBookmarksOnly={() => setBookmarksOnly((v) => !v)}
                showInfra={showInfra}
                onToggleShowInfra={() => setShowInfra((v) => !v)}
                sortImportant={sortImportant}
                onToggleSortImportant={() => setSortImportant((v) => !v)}
                focusMode={focusMode}
                onToggleFocusMode={() => setFocusMode((v) => !v)}
                priorVisit={priorVisit}
                lastReadChange={lastReadChange}
                onUndoReadChange={() => {
                  if (!lastReadChange) return;
                  setReadIds((current) =>
                    lastReadChange.reduce(
                      (next, id) => toggleReadId(next, id),
                      current,
                    ),
                  );
                  setLastReadChange(null);
                }}
                onDismissReadChange={clearLastReadChange}
                linkItem={linkItem}
                onClearLinkItem={() => {
                  setLinkItem("");
                  const url = new URL(window.location.href);
                  url.searchParams.delete("item");
                  window.history.replaceState(null, "", url);
                }}
                hiddenInfraCount={hiddenInfraCount}
              />

              <div className="feed-list">
                {feedLoaded && readingReady && unreadGroups.length > 0 && (
                  <section
                    className="unread-section"
                    aria-labelledby="unread-heading"
                  >
                    <div className="unread-heading-bar">
                      <h2 id="unread-heading" className="unread-heading">
                        <Mail size={18} aria-hidden="true" />
                        <span>Unread</span>
                        <span className="unread-count">{unread.length}</span>
                      </h2>
                      <div className="unread-heading-actions">
                        <button
                          type="button"
                          className="mark-all-unread-btn"
                          onClick={() => markItemsRead(unread)}
                        >
                          <Check size={13} aria-hidden="true" />
                          <span>Mark all read</span>
                        </button>
                        {readGroups.length > 0 && (
                          <a className="jump-read" href="#read-updates">
                            Jump to read
                          </a>
                        )}
                      </div>
                    </div>
                    <FeedGroupList
                      groups={unreadGroups}
                      sample={sample}
                      readIds={readIds}
                      onToggleRead={toggleRead}
                      onMarkGroupRead={markItemsRead}
                      bookmarks={bookmarks}
                      onToggleBookmark={toggleBookmark}
                      now={monitorNow}
                      priorVisit={priorVisit}
                    />
                  </section>
                )}

                {readGroups.length > 0 && unreadGroups.length > 0 && (
                  <h2 className="read-heading" id="read-updates">
                    Read <span className="read-count">{read.length}</span>
                  </h2>
                )}

                {!feedLoaded || !readingReady ? (
                  <div className="empty" role="status">
                    <strong>
                      {loadError
                        ? "Updates could not be loaded"
                        : "Loading updates…"}
                    </strong>
                    {loadError && (
                      <button
                        type="button"
                        className="empty-action"
                        onClick={refreshNow}
                      >
                        Retry
                      </button>
                    )}
                  </div>
                ) : readGroups.length > 0 ? (
                  <FeedGroupList
                    groups={readGroups}
                    sample={sample}
                    readIds={readIds}
                    onToggleRead={toggleRead}
                    bookmarks={bookmarks}
                    onToggleBookmark={toggleBookmark}
                    now={monitorNow}
                    priorVisit={priorVisit}
                  />
                ) : unreadGroups.length === 0 ? (
                  <div className="empty">
                    <Search size={22} aria-hidden="true" />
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
                    <button
                      type="button"
                      className="empty-action"
                      onClick={() => {
                        chooseCompany("");
                        setSavedTools(allTools);
                        setSignal("All");
                        setQuery("");
                        setUnreadOnly(false);
                        setBookmarksOnly(false);
                        setSinceVisit(false);
                        setFocusMode(false);
                        setLinkItem("");
                        const url = new URL(window.location.href);
                        url.searchParams.delete("item");
                        window.history.replaceState(null, "", url);
                      }}
                    >
                      Show all updates
                    </button>
                  </div>
                ) : null}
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
          <SourcesTab
            sample={sample}
            summaryReport={summaryReport}
            sources={sources}
            now={monitorNow}
          />
        </TabsContent>
        <TabsContent value="rss">
          <RssAlertsTab
            sample={sample}
            updatedAt={updatedAt}
            feed={feed}
            resetHistory={resetHistory}
            services={services}
            externalAlertMessage={alertMessage}
          />
        </TabsContent>
      </main>
    </Tabs>
  );
}
