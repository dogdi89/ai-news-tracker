import type { FeedItem } from "../types/radar";
import { importance } from "./feed-quality";
export type TimeSort = "published" | "detected";
function instant(value: unknown): number | null {
  if (
    typeof value !== "string" ||
    !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d+)?(?:Z|[+-]\d{2}:?\d{2})$/i.test(
      value,
    )
  )
    return null;
  const n = Date.parse(value);
  return Number.isFinite(n) ? n : null;
}
export function publishedTime(item: FeedItem): number | null {
  return instant(item.publishedAt) ?? instant(item.announcedAt);
}
export function detectedTime(item: FeedItem): number | null {
  return instant(item.detectedAt);
}
export function localDay(n: number) {
  const d = new Date(n);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}
export function groupDate(item: FeedItem, mode: TimeSort) {
  const n = mode === "detected" ? detectedTime(item) : publishedTime(item);
  return n !== null ? localDay(n) : mode === "detected" ? "unknown" : item.date;
}
export function sortByTime(
  items: FeedItem[],
  mode: TimeSort,
  byImportance: boolean,
) {
  return items
    .map((item, index) => ({ item, index }))
    .sort((a, b) => {
      const rank = byImportance ? importance(b.item) - importance(a.item) : 0;
      if (rank) return rank;
      const aTime =
          mode === "detected" ? detectedTime(a.item) : publishedTime(a.item),
        bTime =
          mode === "detected" ? detectedTime(b.item) : publishedTime(b.item);
      if (mode === "detected" && (aTime === null) !== (bTime === null))
        return aTime === null ? 1 : -1;
      const aDay = groupDate(a.item, mode),
        bDay = groupDate(b.item, mode);
      if (aDay !== bDay) return bDay.localeCompare(aDay);
      if ((aTime === null) !== (bTime === null)) return aTime === null ? 1 : -1;
      if (aTime !== null && bTime !== null && aTime !== bTime)
        return bTime - aTime;
      return a.index - b.index;
    })
    .map((x) => x.item);
}
function calendar(n: number, now: number, utc = false) {
  const date = new Date(n),
    current = new Date(now);
  const year = utc ? date.getUTCFullYear() : date.getFullYear(),
    currentYear = utc ? current.getUTCFullYear() : current.getFullYear();
  return date.toLocaleDateString("en-US", {
    month: "short",
    day: "numeric",
    ...(year !== currentYear ? { year: "numeric" } : {}),
    ...(utc ? { timeZone: "UTC" } : {}),
  });
}
export function relativeTime(n: number, now: number) {
  const age = now - n;
  if (age < 0) return calendar(n, now);
  if (age < 60000) return "Just now";
  if (age < 3600000) return `${Math.floor(age / 60000)}m ago`;
  if (age < 86400000) return `${Math.floor(age / 3600000)}h ago`;
  const yesterday = new Date(now);
  yesterday.setDate(yesterday.getDate() - 1);
  const d = new Date(n);
  if (
    d.getFullYear() === yesterday.getFullYear() &&
    d.getMonth() === yesterday.getMonth() &&
    d.getDate() === yesterday.getDate()
  )
    return "Yesterday";
  if (age < 7 * 86400000)
    return `${Math.max(1, Math.floor(age / 86400000))}d ago`;
  return calendar(n, now);
}
export function itemTime(item: FeedItem, now: number) {
  const published = publishedTime(item);
  if (published !== null)
    return { label: relativeTime(published, now), kind: "Published" as const };
  const date = /^\d{4}-\d{2}-\d{2}$/.test(item.date)
    ? Date.parse(item.date + "T00:00:00Z")
    : NaN;
  return {
    label: Number.isFinite(date)
      ? calendar(date, now, true)
      : "Date unavailable",
    kind: "Source date" as const,
  };
}
export function fullLocal(n: number) {
  return new Date(n).toLocaleString("en-US", {
    year: "numeric",
    month: "short",
    day: "numeric",
    hour: "numeric",
    minute: "2-digit",
    second: "2-digit",
    timeZoneName: "short",
  });
}
