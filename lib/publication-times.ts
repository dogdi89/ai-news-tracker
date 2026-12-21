import type { FeedItem } from "../types/radar";
import { configs } from "./radar-sync-types";
// Require a timezone and an actual clock time; date-only values are not instants.
export function publicationInstant(value: unknown): string | undefined {
  if (typeof value !== "string") return undefined;
  const x = value.trim();
  const iso = x.match(
    /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2}):(\d{2})(?:\.\d{1,9})?(?:Z|[+-]\d{2}:?\d{2})$/i,
  );
  const rfc =
    /^(?:[A-Za-z]{3},\s*)?\d{1,2}\s+[A-Za-z]{3}\s+\d{4}\s+\d{2}:\d{2}(?::\d{2})?\s+(?:GMT|UTC|[+-]\d{4})$/i.test(
      x,
    );
  if (!iso && !rfc) return undefined;
  if (iso) {
    const d = new Date(Date.UTC(+iso[1], +iso[2] - 1, +iso[3]));
    if (
      d.getUTCFullYear() !== +iso[1] ||
      d.getUTCMonth() !== +iso[2] - 1 ||
      d.getUTCDate() !== +iso[3] ||
      +iso[4] > 23 ||
      +iso[5] > 59 ||
      +iso[6] > 59
    )
      return undefined;
  }
  const t = Date.parse(x);
  return Number.isFinite(t) ? new Date(t).toISOString() : undefined;
}
type Target = { key: string; owner: string; repo: string; tag: string };
export function githubReleaseTarget(item: FeedItem): Target | null {
  let url: URL;
  try {
    url = new URL(item.url);
  } catch {
    return null;
  }
  if (
    url.protocol !== "https:" ||
    url.hostname !== "github.com" ||
    url.port ||
    url.username ||
    url.password ||
    url.search ||
    url.hash
  )
    return null;
  const match = url.pathname.match(
    /^\/([^/]+)\/([^/]+)\/releases\/tag\/([^/]+)\/?$/,
  );
  if (!match) return null;
  let tag: string;
  try {
    tag = decodeURIComponent(match[3]);
  } catch {
    return null;
  }
  if (
    !/^(?:rust-)?v?\d+\.\d+\.\d+$/.test(tag) ||
    !(tag === item.version || tag === `rust-${item.version}`)
  )
    return null;
  const repo = `/${match[1]}/${match[2]}/releases`.toLowerCase();
  if (
    !configs.some(
      (c) =>
        c.tool === item.tool &&
        c.page.startsWith("https://github.com/") &&
        new URL(c.page).pathname.replace(/\/$/, "").toLowerCase() === repo,
    )
  )
    return null;
  return {
    key: `${match[1].toLowerCase()}/${match[2].toLowerCase()}/${tag}`,
    owner: match[1],
    repo: match[2],
    tag,
  };
}
export async function backfillGithubPublished(
  items: FeedItem[],
  fetcher: typeof fetch,
  cursor: string | undefined,
  limit: number,
  now: number,
) {
  const targets = new Map<string, Target>();
  for (const item of items) {
    if (item.publishedAt) continue;
    const target = githubReleaseTarget(item);
    if (target) targets.set(target.key, target);
  }
  const keys = [...targets.keys()].sort();
  if (!keys.length || limit <= 0) return { items, cursor };
  const after = cursor ? keys.findIndex((key) => key > cursor) : -1;
  const start = after < 0 ? 0 : after;
  let last = cursor;
  const found = new Map<string, string>();
  for (let i = 0; i < Math.min(limit, keys.length); i++) {
    const key = keys[(start + i) % keys.length],
      target = targets.get(key)!;
    last = key;
    try {
      const url = `https://api.github.com/repos/${encodeURIComponent(target.owner)}/${encodeURIComponent(target.repo)}/releases/tags/${encodeURIComponent(target.tag)}`;
      const response = await fetcher(url, {
        headers: {
          "User-Agent": "AI-Radar/1.0 (+local feed reader)",
          Accept: "application/vnd.github+json",
        },
        redirect: "manual",
        signal: AbortSignal.timeout(3000),
      });
      if (response.status === 403 || response.status === 429) break;
      if (
        !response.ok ||
        Number(response.headers.get("content-length") || 0) > 1000000
      )
        continue;
      const text = await response.text();
      if (text.length > 1000000) continue;
      const data = JSON.parse(text);
      if (
        data.tag_name !== target.tag ||
        data.draft !== false ||
        data.prerelease !== false ||
        typeof data.html_url !== "string"
      )
        continue;
      const returned = githubReleaseTarget({
        ...items.find((item) => githubReleaseTarget(item)?.key === key)!,
        url: data.html_url,
      });
      const published = publicationInstant(data.published_at);
      if (
        !returned ||
        returned.key !== key ||
        !published ||
        Date.parse(published) > now + 300000
      )
        continue;
      found.set(key, published);
    } catch {
      /* Retain existing data and retry on a later pass. */
    }
  }
  return {
    items: items.map((item) => {
      const target = githubReleaseTarget(item);
      const value = target && found.get(target.key);
      return !item.publishedAt && value
        ? { ...item, publishedAt: value }
        : item;
    }),
    cursor: last,
  };
}
