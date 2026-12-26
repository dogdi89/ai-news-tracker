import type { FeedItem } from "@/types/radar";
import { normalizeSearch } from "./search";
import { companyByTool } from "./companies";
import { groupDate, sortByTime, type TimeSort } from "./feed-time";
import { importance } from "./feed-quality";

export interface FeedGroup {
  key: string;
  date: string;
  items: FeedItem[];
  kind?: "duplicate";
}
export function resetAuthor(item: FeedItem): string {
  if (!item.resetSource) return "";
  return (
    item.url.match(
      /^https:\/\/x\.com\/([A-Za-z0-9_]+)\/status\/\d+\/?$/,
    )?.[1] || ""
  );
}
export function matchesFeedSearch(
  item: FeedItem,
  query: string,
  company = "",
): boolean {
  const handle = resetAuthor(item);
  const names =
    handle.toLowerCase() === "thsottiaux"
      ? "Tibo Thibault Sottiaux"
      : handle.toLowerCase() === "_mohansolo"
        ? "Varun Mohan"
        : "";
  const haystack = normalizeSearch(
    [
      company,
      item.tool,
      item.version,
      item.signal,
      item.title,
      item.description,
      item.note,
      handle,
      handle ? `@${handle}` : "",
      names,
    ].join(" "),
  );
  return normalizeSearch(query.trim())
    .split(/\s+/)
    .filter(Boolean)
    .every((word) => haystack.includes(word));
}
function releaseKey(item: FeedItem, date: string): string | null {
  if (item.resetSource) return null;
  let u: URL;
  try {
    u = new URL(item.url);
  } catch {
    return null;
  }
  if (u.protocol !== "https:" || u.search || u.hash) return null;
  let release = false;
  if (u.hostname === "github.com" && /^v?\d+\.\d+\.\d+$/.test(item.version)) {
    const m = u.pathname.match(/^\/[^/]+\/[^/]+\/releases\/tag\/([^/]+)\/?$/);
    if (m) {
      let tag = "";
      try {
        tag = decodeURIComponent(m[1]);
      } catch {
        return null;
      }
      release = tag === item.version || tag === `rust-${item.version}`;
    }
  } else if (
    item.tool === "Windsurf" &&
    u.hostname === "docs.devin.ai" &&
    u.pathname.replace(/\/$/, "") === "/desktop/changelog" &&
    /^Devin Desktop v\d+\.\d+\.\d+$/.test(item.version)
  )
    release = true;
  return release
    ? JSON.stringify([
        item.tool,
        item.version,
        date,
        u.origin + u.pathname.replace(/\/$/, ""),
      ])
    : null;
}
export function groupFeed(
  items: FeedItem[],
  dateForItem: (item: FeedItem) => string = (item) => item.date,
): FeedGroup[] {
  const duplicateCandidates = new Map<string, FeedItem[]>();
  for (const item of items) {
    if (item.resetSource || item.title.trim().split(/\s+/).length < 8) continue;
    let url: URL;
    try {
      url = new URL(item.url);
    } catch {
      continue;
    }
    if (url.protocol !== "https:") continue;
    const key = JSON.stringify([
      companyByTool[item.tool],
      dateForItem(item),
      item.signal,
      item.title.trim().toLowerCase().replace(/\s+/g, " "),
    ]);
    duplicateCandidates.set(key, [
      ...(duplicateCandidates.get(key) || []),
      item,
    ]);
  }
  const duplicateById = new Map<string, FeedItem[]>();
  for (const entries of duplicateCandidates.values()) {
    if (new Set(entries.map((item) => item.url)).size < 2) continue;
    for (const item of entries) duplicateById.set(item.id, entries);
  }
  const groups: FeedGroup[] = [];
  const indexes = new Map<string, number>();
  const consumed = new Set<string>();
  for (const item of items) {
    if (consumed.has(item.id)) continue;
    const duplicate = duplicateById.get(item.id);
    if (duplicate) {
      duplicate.forEach((entry) => consumed.add(entry.id));
      groups.push({
        key: "duplicate:" + item.id,
        date: dateForItem(item),
        items: duplicate,
        kind: "duplicate",
      });
      continue;
    }
    const release = releaseKey(item, dateForItem(item));
    if (release && indexes.has(release)) {
      groups[indexes.get(release)!].items.push(item);
      continue;
    }
    const key = release || `item:${item.id}`;
    if (release) indexes.set(release, groups.length);
    groups.push({ key, date: dateForItem(item), items: [item] });
  }
  return groups;
}
/** Partition filtered updates into unread and read, respecting time and optional importance order. */
export function partitionReadingFeed(
  items: FeedItem[],
  readIds: ReadonlySet<string>,
  timeSort: TimeSort,
  byImportance = false,
) {
  return {
    unread: sortByTime(
      items.filter((item) => !readIds.has(item.id)),
      timeSort,
      byImportance,
    ),
    read: items.filter((item) => readIds.has(item.id)),
  };
}

/** Group updates by date, release, duplicate sources, and optional importance tier. */
export function buildFeedGroups(
  items: FeedItem[],
  timeSort: TimeSort,
  byImportance: boolean,
): FeedGroup[] {
  if (!byImportance) {
    return groupFeed(items, (item) => groupDate(item, timeSort));
  }
  return [3, 2, 1, 0].flatMap((rank) =>
    groupFeed(
      items.filter((item) => importance(item) === rank),
      (item) => groupDate(item, timeSort),
    ),
  );
}

/** Remove read IDs that are no longer present in a non-empty live feed. */
export function pruneKnownIds(
  current: ReadonlySet<string>,
  items: readonly Pick<FeedItem, "id">[],
): Set<string> {
  if (!items.length || !current.size) return new Set(current);
  const known = new Set(items.map((item) => item.id));
  const next = new Set<string>();
  for (const id of current) {
    if (known.has(id)) next.add(id);
  }
  return next;
}

export function parseReadIds(value: unknown): string[] {
  return Array.isArray(value)
    ? [
        ...new Set(
          value.filter(
            (v): v is string => typeof v === "string" && v.length > 0,
          ),
        ),
      ]
    : [];
}
export function toggleReadId(
  current: ReadonlySet<string>,
  id: string,
): Set<string> {
  const next = new Set(current);
  if (next.has(id)) next.delete(id);
  else next.add(id);
  return next;
}
export function markVisibleRead(
  current: ReadonlySet<string>,
  items: FeedItem[],
): Set<string> {
  return new Set([...current, ...items.map((item) => item.id)]);
}
