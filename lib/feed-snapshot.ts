import type {
  FeedItem,
  ServiceStatus,
  Source,
  SummaryReport,
} from "../types/radar";
import { displayItem } from "./feed-quality";
import { migrateItem } from "./radar-tools";
import { migrateSampleItem } from "./sample-copy";
import { statusCatalog } from "./service-view";

export interface NormalizedSnapshot {
  sample: boolean;
  updatedAt: string;
  items: FeedItem[];
  rawIds: string[];
  rawLiveItems: FeedItem[];
  resetHistory: FeedItem[];
  sources: Source[];
  services: ServiceStatus[];
  summaryReport: SummaryReport | null;
}

const SUMMARY_MODES = ["extractive", "ollama", "gemini", "mock"] as const;

function isValidSummaryReport(value: unknown): value is SummaryReport {
  if (!value || typeof value !== "object") return false;
  const candidate = value as Record<string, unknown>;
  return (
    typeof candidate.requested === "string" &&
    (SUMMARY_MODES as readonly string[]).includes(candidate.requested) &&
    typeof candidate.checkedAt === "string" &&
    Number.isFinite(Date.parse(candidate.checkedAt))
  );
}

/** Validate and normalize a fetched feed payload alongside the static source catalog. */
export function normalizeSnapshot(
  data: unknown,
  sourceCatalog: Source[],
): NormalizedSnapshot {
  if (Array.isArray(data)) {
    const incoming = (data as FeedItem[]).map(migrateSampleItem);
    return {
      sample: true,
      updatedAt: "",
      items: incoming.map(displayItem),
      rawIds: incoming.map((item) => item.id),
      rawLiveItems: [],
      resetHistory: [],
      sources: sourceCatalog,
      services: statusCatalog,
      summaryReport: null,
    };
  }

  if (
    data &&
    typeof data === "object" &&
    (data as Record<string, unknown>).schema === 1 &&
    (data as Record<string, unknown>).mode === "live" &&
    Array.isArray((data as Record<string, unknown>).items) &&
    Array.isArray((data as Record<string, unknown>).sources)
  ) {
    const live = data as {
      updatedAt?: unknown;
      items: FeedItem[];
      sources: Source[];
      resetHistory?: FeedItem[];
      summary?: unknown;
    };
    const incoming = live.items.map(migrateItem);
    const statusMap = new Map<string, ServiceStatus>(
      live.sources
        .flatMap((source) => source.services || [])
        .map((service) => [service.key, service]),
    );
    const services = statusCatalog.map((item) => {
      const found = statusMap.get(item.key);
      if (found) return found;
      const id = item.key.startsWith("openai-") ? "status-openai" : item.key;
      const source = live.sources.find((s) => s.id === id);
      return {
        ...item,
        lastChecked: source?.lastChecked,
        lastSuccess: source?.lastSuccess,
        error: source?.error,
      };
    });

    const byId = new Map<string, Source>(
      live.sources.map((source) => [source.id ?? source.url, source]),
    );
    const catalog: Source[] = [
      ...sourceCatalog,
      ...live.sources.filter(
        (s) =>
          !sourceCatalog.some(
            (entry) => (s.id ?? s.url) === (entry.id ?? entry.url),
          ),
      ),
    ];
    const sources = catalog.map((source) => {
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
    });

    return {
      sample: false,
      updatedAt: typeof live.updatedAt === "string" ? live.updatedAt : "",
      items: incoming.map(displayItem),
      rawIds: incoming.map((item) => item.id),
      rawLiveItems: live.items,
      resetHistory: (Array.isArray(live.resetHistory)
        ? live.resetHistory
        : live.items
      ).map(migrateItem),
      sources,
      services,
      summaryReport: isValidSummaryReport(live.summary) ? live.summary : null,
    };
  }

  throw new Error("Invalid feed snapshot");
}

export const DEFAULT_STALE_THRESHOLD_MS = 2 * 3600000;

/** Return a human-readable age when a live snapshot is older than the staleness threshold. */
export function staleSyncWarning(
  updatedAt: string,
  now: number,
  thresholdMs = DEFAULT_STALE_THRESHOLD_MS,
): string | null {
  const checked = Date.parse(updatedAt);
  if (!Number.isFinite(checked)) return null;
  const age = now - checked;
  if (age <= thresholdMs) return null;
  const hours = Math.floor(age / 3600000);
  if (hours < 24) return `${hours}h ago`;
  const days = Math.floor(hours / 24);
  return `${days}d ago`;
}
