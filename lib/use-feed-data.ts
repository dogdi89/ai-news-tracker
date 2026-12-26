"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import type {
  FeedItem,
  ServiceStatus,
  Source,
  SummaryReport,
  ToolName,
} from "../types/radar";
import { normalizeSnapshot } from "./feed-snapshot";
import { parseReadIds } from "./feed-view";
import { hasActiveRules, suppressLegacy } from "./personal-rules";
import { readAlerts, notifyResets } from "./reset-alerts";
import { readServiceAlerts } from "./service-alerts";
import { statusCatalog } from "./service-view";

export interface FeedDataState {
  feed: FeedItem[];
  resetHistory: FeedItem[];
  sources: Source[];
  services: ServiceStatus[];
  summaryReport: SummaryReport | null;
  loadError: boolean;
  feedLoaded: boolean;
  sample: boolean;
  updatedAt: string;
  priorVisit: Set<string> | null;
  monitorNow: number;
  setMonitorNow: React.Dispatch<React.SetStateAction<number>>;
  alertMessage: string;
  setAlertMessage: React.Dispatch<React.SetStateAction<string>>;
  refreshNow: () => void;
}

export function useFeedData(selectedTools: ToolName[]): FeedDataState {
  const [feed, setFeed] = useState<FeedItem[]>([]);
  const [resetHistory, setResetHistory] = useState<FeedItem[]>([]);
  const [sources, setSources] = useState<Source[]>([]);
  const [services, setServices] = useState<ServiceStatus[]>(statusCatalog);
  const [summaryReport, setSummaryReport] = useState<SummaryReport | null>(null);
  const [loadError, setLoadError] = useState(false);
  const [feedLoaded, setFeedLoaded] = useState(false);
  const [sample, setSample] = useState(true);
  const [updatedAt, setUpdatedAt] = useState("");
  const [priorVisit, setPriorVisit] = useState<Set<string> | null>(null);
  const [monitorNow, setMonitorNow] = useState(() => Date.now());
  const [alertMessage, setAlertMessage] = useState("");

  const selectedRef = useRef(selectedTools);
  useEffect(() => {
    selectedRef.current = selectedTools;
  }, [selectedTools]);

  const visitInitialized = useRef(false);
  const feedEtagRef = useRef<string | null>(null);
  const sourcesEtagRef = useRef<string | null>(null);
  const rawFeedRef = useRef<unknown>(null);
  const sourceCatalogRef = useRef<Source[]>([]);
  const refreshFnRef = useRef<(force?: boolean) => Promise<void>>(async () => {});

  useEffect(() => {
    let disposed = false;
    let pending = false;
    let lastRead = 0;

    async function refresh(force = false) {
      const backgroundAlertsActive =
        hasActiveRules() ||
        Object.keys(readAlerts()).length > 0 ||
        (readServiceAlerts() &&
          selectedRef.current.some((tool) =>
            statusCatalog.some((service) => service.tools.includes(tool)),
          ));

      if (
        disposed ||
        pending ||
        (!force && lastRead && document.hidden && !backgroundAlertsActive) ||
        (!force && lastRead && Date.now() - lastRead < 30000)
      ) {
        return;
      }

      pending = true;
      lastRead = Date.now();
      try {
        const feedHeaders: HeadersInit | undefined =
          !force && feedEtagRef.current
            ? { "If-None-Match": feedEtagRef.current }
            : undefined;
        const sourceHeaders: HeadersInit | undefined =
          !force && sourcesEtagRef.current
            ? { "If-None-Match": sourcesEtagRef.current }
            : undefined;

        const [feedRes, sourcesRes] = await Promise.all([
          fetch("/data/feed.json", { cache: "no-store", headers: feedHeaders }),
          fetch("/data/sources.json", { cache: "no-store", headers: sourceHeaders }),
        ]);

        if (
          (feedRes.status !== 200 && feedRes.status !== 304) ||
          (sourcesRes.status !== 200 && sourcesRes.status !== 304)
        ) {
          throw new Error("Feed fetch failed");
        }

        const feedUnchanged =
          feedRes.status === 304 && rawFeedRef.current !== null;
        const sourcesUnchanged =
          sourcesRes.status === 304 && sourceCatalogRef.current.length > 0;

        if (feedUnchanged && sourcesUnchanged) {
          if (!disposed) {
            setLoadError(false);
            setMonitorNow(Date.now());
          }
          return;
        }

        const [nextRawFeed, nextSourceCatalog] = await Promise.all([
          feedUnchanged
            ? Promise.resolve(rawFeedRef.current)
            : feedRes.json(),
          sourcesUnchanged
            ? Promise.resolve(sourceCatalogRef.current)
            : (sourcesRes.json() as Promise<Source[]>),
        ]);

        if (disposed) return;

        const normalized = normalizeSnapshot(nextRawFeed, nextSourceCatalog);
        if (feedRes.status === 200) {
          feedEtagRef.current = feedRes.headers.get("etag");
          rawFeedRef.current = nextRawFeed;
        }
        if (sourcesRes.status === 200) {
          sourcesEtagRef.current = sourcesRes.headers.get("etag");
          sourceCatalogRef.current = nextSourceCatalog;
        }
        setLoadError(false);
        setMonitorNow(Date.now());

        const visitKey = normalized.sample
          ? "ai-radar-visit-sample-v1"
          : "ai-radar-visit-live-v1";
        try {
          if (!visitInitialized.current) {
            const previous = localStorage.getItem(visitKey);
            setPriorVisit(
              previous === null
                ? null
                : new Set(parseReadIds(JSON.parse(previous))),
            );
            visitInitialized.current = true;
          }
          localStorage.setItem(visitKey, JSON.stringify(normalized.rawIds));
        } catch {
          visitInitialized.current = true;
        }

        setFeed(normalized.items);
        setFeedLoaded(true);
        setServices(normalized.services);
        setSummaryReport(normalized.summaryReport);
        setSources(normalized.sources);
        setSample(normalized.sample);
        if (!normalized.sample) {
          setResetHistory(normalized.resetHistory);
          setUpdatedAt(normalized.updatedAt);
          void notifyResets(normalized.rawLiveItems, (tool) =>
            suppressLegacy(tool, "reset"),
          ).catch(() =>
            setAlertMessage(
              "Could not deliver an alert. Check notification permissions.",
            ),
          );
        }
      } catch {
        if (!disposed) setLoadError(true);
      } finally {
        pending = false;
      }
    }

    refreshFnRef.current = refresh;
    void refresh();
    const interval = window.setInterval(() => void refresh(), 60000);
    const onVisibility = () => void refresh();
    document.addEventListener("visibilitychange", onVisibility);
    return () => {
      disposed = true;
      window.clearInterval(interval);
      document.removeEventListener("visibilitychange", onVisibility);
    };
  }, []);

  const refreshNow = useCallback(() => {
    void refreshFnRef.current(true);
  }, []);

  return {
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
    setAlertMessage,
    refreshNow,
  };
}
