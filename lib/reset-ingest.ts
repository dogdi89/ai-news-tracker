import { XMLParser } from "fast-xml-parser";
import type { FeedItem, ToolName, ResetReview } from "../types/radar";

const codexTracker = "https://codexresettracker.com/";
const antigravityTracker = "https://www.geminireset.net/antigravity-reset/";
const months: Record<string, number> = {
  Jan: 0,
  Feb: 1,
  Mar: 2,
  Apr: 3,
  May: 4,
  Jun: 5,
  Jul: 6,
  Aug: 7,
  Sep: 8,
  Oct: 9,
  Nov: 10,
  Dec: 11,
};
function postUrl(input: unknown, handle: string): string | null {
  if (typeof input !== "string") return null;
  try {
    const u = new URL(input);
    const match = u.pathname.match(/^\/([^/]+)\/status\/(\d{10,25})\/?$/);
    if (
      u.protocol !== "https:" ||
      u.hostname !== "x.com" ||
      u.port ||
      u.search ||
      u.hash ||
      !match ||
      match[1].toLowerCase() !== handle
    )
      return null;
    return `https://x.com/${handle}/status/${match[2]}`;
  } catch {
    return null;
  }
}
function timestamp(input: unknown): string | null {
  if (
    typeof input !== "string" ||
    !/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d(?:\.\d{1,3})?Z$/.test(input)
  )
    return null;
  const d = new Date(input);
  if (
    Number.isNaN(d.getTime()) ||
    d.toISOString().slice(0, 19) !== input.slice(0, 19)
  )
    return null;
  if (d.getTime() > Date.now() + 300000) return null;
  return d.toISOString();
}
function postedTime(s: string): string | null {
  const m = s.match(
    /^([A-Z][a-z]{2}) (\d{1,2}), (\d{4}), (\d\d):(\d\d):(\d\d) · UTC$/,
  );
  if (!m || months[m[1]] === undefined) return null;
  const d = new Date(Date.UTC(+m[3], months[m[1]], +m[2], +m[4], +m[5], +m[6]));
  if (
    d.getUTCFullYear() !== +m[3] ||
    d.getUTCMonth() !== months[m[1]] ||
    d.getUTCDate() !== +m[2] ||
    d.getUTCHours() !== +m[4] ||
    d.getUTCMinutes() !== +m[5] ||
    d.getUTCSeconds() !== +m[6]
  )
    return null;
  return d.toISOString();
}
function completedSentence(text: string, antigravity: boolean): string | null {
  const sentences = text
    .replace(/https?:\/\/\S+/g, "")
    .split(/[\r\n]+|\p{Extended_Pictographic}/u)
    .flatMap((part) =>
      part
        .replace(/[\uFE0E\uFE0F\u200D]/g, "")
        .replace(/\s+/g, " ")
        .trim()
        .split(/(?<=[.!?])\s+/),
    );
  for (const sentence of sentences) {
    if (
      /\?|\b(?:not|never|no|without|if|unless|whether|could|cannot|can.t|didn.t|doesn.t|don.t|isn.t|aren.t|wasn.t|weren.t|hasn.t|haven.t|won.t|will|would|tomorrow|upcoming|scheduled|planning|soon|going to|may|might|should|expect(?:ed)?)\b/i.test(
        sentence,
      )
    )
      continue;
    const done = antigravity
      ? /\b(?:resetting\b[^.!?]{0,100}\b(?:quota|quotas|limits?)|reset\s+(?:everyone[’']s|all\s+users[’']?s?|all|the|gemini|weekly|quota)|(?:have|has|we[’']ve|just)\s+(?:also\s+|gone\s+ahead\s+and\s+)?reset\b|rolled\s+out\s+(?:the\s+)?quota\s+resets?)\b/i.test(
          sentence,
        )
      : /\breset(?:s)?\s+(?:(?:has|have)\s+)?(?:landed|completed|finished|is\s+done|is\s+complete)\b/i.test(
          sentence,
        );
    if (!done) continue;
    if (
      antigravity &&
      !/\b(?:everyone|everybody|all\s+users|all\s+models|all\s+tiers|for\s+all)\b/i.test(
        sentence,
      )
    )
      continue;
    if (
      antigravity &&
      !/\b(?:quota|quotas|rate\s+limits?|usage\s+limits?)\b/i.test(sentence)
    )
      continue;
    const words = sentence.split(/\s+/);
    if (words.length <= 18 && sentence.length <= 150) return sentence;
    let excerpt = words
      .slice(0, 18)
      .join(" ")
      .slice(0, 150)
      .replace(/\s+\S*$/, "");
    excerpt = excerpt.replace(/\s+(?:and|or|for|to|the|with|on|a|an)$/i, "");
    return `${excerpt.trim()}…`;
  }
  return null;
}
function item(
  tool: ToolName,
  url: string,
  time: string,
  excerpt: string,
  tracker: string,
  license: string,
): FeedItem {
  const status = url.split("/").pop();
  return {
    id: `reset-${status}`,
    tool,
    date: time.slice(0, 10),
    announcedAt: time,
    publishedAt: time,
    resetStatus: tool === "Codex CLI" ? "completed" : "announced",
    resetSource: tracker,
    version: "Tracker report",
    title: `${tool === "Codex CLI" ? "Codex reset confirmed by tracker" : "Antigravity quota reset announced"}`,
    description: `“${excerpt}”`,
    note: `Independent tracker report: ${license}. Original post excerpt: “${excerpt}” The post timestamp does not establish when every account was updated.`,
    url,
    signal: "Quota & Reset",
  };
}
export function extractCodexResets(
  atom: string,
  verification: string,
): FeedItem[] {
  const parsed = new XMLParser({
    ignoreAttributes: false,
    attributeNamePrefix: "@_",
  }).parse(atom);
  const rawEntries = parsed?.feed?.entry;
  const entries = Array.isArray(rawEntries)
    ? rawEntries
    : rawEntries
      ? [rawEntries]
      : [];
  const evidence = JSON.parse(verification);
  if (!parsed?.feed || !Array.isArray(evidence?.events))
    throw Error("invalid reset tracker format");
  const confirmed = new Map<string, Map<string, boolean>>();
  for (const event of evidence.events) {
    if (
      event?.resetType !== "automatic_global" ||
      event.lifecycle !== "confirmed" ||
      event.verificationStatus !== "primary_verified" ||
      !Array.isArray(event.evidence)
    )
      continue;
    for (const e of event.evidence) {
      if (
        e?.role !== "confirmation" ||
        e.tier !== "primary" ||
        e.verificationStatus !== "primary_verified"
      )
        continue;
      const url = postUrl(e.sourceUrl, "thsottiaux"),
        time = timestamp(e.publishedAt),
        confirm = timestamp(event.confirmedAt);
      if (!url || !time || time !== confirm) continue;
      const hasContext = event.evidence.some(
        (prior: {
          role?: string;
          tier?: string;
          verificationStatus?: string;
          sourceUrl?: string;
          publishedAt?: string;
        }) => {
          const priorUrl = postUrl(prior.sourceUrl, "thsottiaux");
          const priorTime = timestamp(prior.publishedAt);
          return (
            prior.role === "announcement" &&
            prior.tier === "primary" &&
            prior.verificationStatus === "primary_verified" &&
            priorUrl &&
            priorUrl !== url &&
            priorTime &&
            priorTime === timestamp(event.announcementAt) &&
            Date.parse(priorTime) < Date.parse(time) &&
            Date.parse(time) - Date.parse(priorTime) < 7 * 86400000
          );
        },
      );
      const set = confirmed.get(url) || new Map<string, boolean>();
      set.set(time, !!hasContext);
      confirmed.set(url, set);
    }
  }
  const result: FeedItem[] = [];
  for (const entry of entries) {
    if (
      String(entry?.title?.["#text"] ?? entry?.title ?? "") !==
      "Global Codex reset confirmed."
    )
      continue;
    const content = String(entry?.content?.["#text"] ?? entry?.content ?? "");
    const m = content.match(
      /Posted:\s*(.+?)\s*\n[“"]([\s\S]*?)[”"]\s*\nOriginal post:\s*(https:\/\/x\.com\/[^\s]+)/,
    );
    if (!m) continue;
    const time = postedTime(m[1]),
      url = postUrl(m[3], "thsottiaux");
    let excerpt = completedSentence(m[2], false);
    if (!excerpt && time && url && confirmed.get(url)?.get(time)) {
      const contextual = m[2].match(
        /^\s*((?:Back (?:to|at) 100%|All done)[.!])(?:\s|$)/i,
      );
      if (contextual) excerpt = contextual[1];
    }
    if (
      !time ||
      !url ||
      !excerpt ||
      confirmed.get(url)?.size !== 1 ||
      !confirmed.get(url)?.has(time)
    )
      continue;
    result.push(
      item(
        "Codex CLI",
        url,
        time,
        excerpt,
        codexTracker,
        "Codex Reset Tracker; corroborated by NextReset",
      ),
    );
  }
  return [...new Map(result.map((x) => [x.id, x])).values()];
}

export function assessCodexReset(
  atom: string,
  verification: string,
  items: FeedItem[],
): ResetReview {
  const data = JSON.parse(verification);
  if (!Array.isArray(data?.events)) throw Error("invalid reset tracker format");
  const events = data.events.filter(
    (e: {
      resetType?: string;
      verificationStatus?: string;
      lifecycle?: string;
    }) =>
      e.resetType === "automatic_global" &&
      e.verificationStatus === "primary_verified" &&
      ["confirmed", "scheduled"].includes(e.lifecycle || ""),
  );
  events.sort(
    (
      a: { confirmedAt?: string; announcementAt?: string },
      b: { confirmedAt?: string; announcementAt?: string },
    ) =>
      (b.confirmedAt || b.announcementAt || "").localeCompare(
        a.confirmedAt || a.announcementAt || "",
      ),
  );
  const latest = events[0];
  if (!latest || !Array.isArray(latest.evidence)) return { status: "unknown" };
  const role =
    latest.lifecycle === "confirmed" ? "confirmation" : "announcement";
  const moment = timestamp(
    latest.lifecycle === "confirmed"
      ? latest.confirmedAt
      : latest.announcementAt,
  );
  const evidence = latest.evidence.find(
    (e: {
      role?: string;
      tier?: string;
      verificationStatus?: string;
      publishedAt?: string;
      sourceUrl?: string;
    }) =>
      e.role === role &&
      e.tier === "primary" &&
      e.verificationStatus === "primary_verified" &&
      timestamp(e.publishedAt) === moment &&
      postUrl(e.sourceUrl, "thsottiaux"),
  );
  const sourceUrl = evidence && postUrl(evidence.sourceUrl, "thsottiaux");
  if (!moment || !sourceUrl) return { status: "unknown" };
  const parsed = new XMLParser({
    ignoreAttributes: false,
    attributeNamePrefix: "@_",
  }).parse(atom);
  const raw = parsed?.feed?.entry;
  const entries = Array.isArray(raw) ? raw : raw ? [raw] : [];
  const newer = entries
    .map((entry: { title?: string; content?: { "#text"?: string } }) => {
      if (entry.title !== "Global Codex reset confirmed.") return null;
      const m = String(entry.content?.["#text"] || "").match(
        /Posted:\s*(.+?)\s*\n[“"][\s\S]*?[”"]\s*\nOriginal post:\s*(https:\/\/x\.com\/[^\s]+)/,
      );
      const observedAt = m && postedTime(m[1]);
      const url = m && postUrl(m[2], "thsottiaux");
      return observedAt && url ? { observedAt, url } : null;
    })
    .filter(
      (
        x: { observedAt: string; url: string } | null,
      ): x is { observedAt: string; url: string } => !!x,
    )
    .sort((a: { observedAt: string }, b: { observedAt: string }) =>
      b.observedAt.localeCompare(a.observedAt),
    )[0];
  if (
    newer &&
    newer.observedAt > moment &&
    !items.some(
      (i) => i.url === newer.url && i.announcedAt === newer.observedAt,
    )
  )
    return {
      status: "conflict",
      sourceUrl: newer.url,
      observedAt: newer.observedAt,
    };
  if (latest.lifecycle === "scheduled")
    return { status: "pending", sourceUrl, observedAt: moment };
  return {
    status: items.some((i) => i.url === sourceUrl && i.announcedAt === moment)
      ? "confirmed"
      : "conflict",
    sourceUrl,
    observedAt: moment,
  };
}
export function extractAntigravityResets(payload: string): FeedItem[] {
  const parsed = JSON.parse(payload);
  if (!Array.isArray(parsed?.resets))
    throw Error("invalid reset tracker format");
  const result: FeedItem[] = [];
  for (const row of parsed.resets) {
    if (row?.kind !== "reset" || row.author !== "@_mohansolo") continue;
    const url = postUrl(row.source, "_mohansolo"),
      time = timestamp(row.iso);
    if (
      !url ||
      !time ||
      row.date !== time.slice(0, 10) ||
      typeof row.quote !== "string"
    )
      continue;
    const excerpt = completedSentence(row.quote, true);
    if (!excerpt) continue;
    result.push(
      item(
        "Antigravity",
        url,
        time,
        excerpt,
        antigravityTracker,
        "GeminiReset.net, CC BY 4.0 (https://creativecommons.org/licenses/by/4.0/)",
      ),
    );
  }
  return [...new Map(result.map((x) => [x.id, x])).values()];
}
