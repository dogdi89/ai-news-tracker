import { publicationInstant } from "./publication-times";
import { classify } from "./feed-quality";
export { classify } from "./feed-quality";
import { migrateItem } from "./radar-tools";
import { createHash } from "node:crypto";
import { load } from "cheerio";
import { XMLParser } from "fast-xml-parser";
import type { FeedItem, Signal, Source } from "../types/radar";
import {
  configs,
  type RawItem,
  type Snapshot,
  type SourceConfig,
} from "./radar-sync-types";
const hash = (s: string) => createHash("sha256").update(s).digest("hex");
const clean = (s: string) => s.replace(/\s+/g, " ").trim();
const arr = <T>(x: T | T[] | undefined): T[] =>
  x === undefined ? [] : Array.isArray(x) ? x : [x];
const validDate = (s: string) => {
  const value = s.trim();
  if (/^\d{4}-\d{2}-\d{2}$/.test(value)) {
    const d = new Date(`${value}T00:00:00Z`);
    return Number.isNaN(d.getTime()) || d.toISOString().slice(0, 10) !== value
      ? null
      : value;
  }
  const dateOnly = /^[A-Za-z]+ \d{1,2}, \d{4}$/.test(value);
  const d = new Date(dateOnly ? `${value} 00:00:00 GMT` : value);
  return Number.isNaN(d.getTime()) ? null : d.toISOString().slice(0, 10);
};
const hostOK = (url: string, cfg: SourceConfig) => {
  try {
    const u = new URL(url);
    return u.protocol === "https:" && cfg.allowedHosts.includes(u.hostname);
  } catch {
    return false;
  }
};
function make(
  cfg: SourceConfig,
  date: string,
  title: string,
  note: string,
  url: string,
  publishedAt?: string,
): RawItem | null {
  const day = validDate(date);
  title = clean(title).replace(/\s*\((?:#\d+(?:,\s*)?)+\)\s*$/g, "");
  const identityTitle = title.slice(0, 200);
  note = note
    .split("\n")
    .map(clean)
    .filter(Boolean)
    .join("\n")
    .replace(/\s*\((?:#\d+(?:,\s*)?)+\)\s*$/g, "")
    .slice(0, 4000);
  if (title.length > 80 && title === note) {
    const colon = title.indexOf(":", 12);
    if (colon >= 12 && colon <= 90) title = title.slice(0, colon);
    else {
      const match = title.match(/^(.{12,}?[.!?])\s+(?=[A-Z])/);
      if (match) title = match[1];
    }
  }
  if (!day || !title || note.length < 15 || !hostOK(url, cfg)) return null;
  return {
    id: hash(`${cfg.id}|${day}|${identityTitle.toLowerCase()}`).slice(0, 24),
    tool: cfg.tool,
    date: day,
    ...(publishedAt ? { publishedAt } : {}),
    title,
    note,
    url,
    version: "Release notes",
  };
}
export function extract(cfg: SourceConfig, text: string): RawItem[] {
  const result: RawItem[] = [];
  if (cfg.kind === "github-latest") {
    const $ = load(text);
    const href = $('meta[property="og:url"]').attr("content") || "";
    const url = new URL(href, cfg.page).toString();
    const match = new URL(url).pathname.match(
      /^\/openai\/codex\/releases\/tag\/rust-(v\d+\.\d+\.\d+)$/,
    );
    const date = $("relative-time[datetime]").first().attr("datetime") || "";
    if (!match) return [];
    $(".markdown-body li").each((_, el) => {
      const note = clean($(el).text()).replace(
        /\s*\(#\d+(?:,\s*#\d+)*\)\s*$/,
        "",
      );
      if (isNoise(note)) return;
      const item = make(cfg, date, note, note, url);
      if (item) {
        item.version = match[1];
        result.push(item);
      }
    });
  } else if (cfg.kind === "rss") {
    const xml = new XMLParser({
      ignoreAttributes: false,
      attributeNamePrefix: "@_",
      cdataPropName: "__cdata",
    }).parse(text);
    const rows = arr(xml?.rss?.channel?.item ?? xml?.feed?.entry);
    for (const row of rows.slice(0, 100)) {
      const link =
        typeof row.link === "string"
          ? row.link
          : arr(row.link).find((x: Record<string, string>) => x["@_href"])?.[
              "@_href"
            ];
      if (
        [
          "claude",
          "ollama",
          "gemini-cli",
          "copilot-cli",
          "opencode",
          "cline",
          "qwen-code",
          "openhands",
          "goose",
          "kilocode",
          "mistral-vibe",
          "comfyui",
          "zed",
        ].includes(cfg.id)
      ) {
        let tag = "";
        try {
          tag = decodeURIComponent(new URL(String(link)).pathname);
        } catch {
          continue;
        }
        if (/\/releases\/tag\/v?\d+\.\d+\.\d+-[0-9A-Za-z]/i.test(tag)) continue;
        const rawTitle = String(row.title?.["#text"] ?? row.title ?? "");
        if (
          /^v?\d+\.\d+\.\d+-[0-9A-Za-z]/i.test(rawTitle) ||
          /\b(?:pre[- ]release|nightly|canary)\b/i.test(rawTitle)
        )
          continue;
      }
      const html = String(
        row.description?.__cdata ??
          row.description ??
          row.content?.__cdata ??
          row.content?.["#text"] ??
          row.summary?.__cdata ??
          row.summary ??
          "",
      );
      const sourceTitle = String(row.title?.["#text"] ?? row.title ?? "");
      const doc = load(html);
      doc("br").replaceWith(" ");
      const title = sourceTitle;
      const note = doc.text();
      const newGitHub = [
        "gemini-cli",
        "copilot-cli",
        "opencode",
        "cline",
        "qwen-code",
        "openhands",
        "goose",
        "kilocode",
        "mistral-vibe",
        "comfyui",
        "zed",
      ].includes(cfg.id);
      const tag = newGitHub
        ? decodeURIComponent(
            new URL(String(link)).pathname.split("/").pop() || "",
          )
        : "";
      if (newGitHub && !/^v?\d+\.\d+\.\d+$/.test(tag)) continue;
      const releaseVersion = newGitHub
        ? tag
        : /^(?:v?\d+\.\d+\.\d+(?:[-.\w]*)?)$/i.test(clean(sourceTitle))
          ? clean(sourceTitle)
          : "";
      if (releaseVersion && /(?:^|[-.])rc(?:[.\d-]|$)/i.test(releaseVersion))
        continue;
      if (
        releaseVersion &&
        [
          "claude",
          "ollama",
          "gemini-cli",
          "copilot-cli",
          "opencode",
          "cline",
          "qwen-code",
          "openhands",
          "goose",
          "kilocode",
          "mistral-vibe",
          "comfyui",
          "zed",
        ].includes(cfg.id)
      ) {
        const bullets = doc("li")
          .map((_, el) => {
            let value = clean(doc(el).text())
              .replace(/\*\*/g, "")
              .replace(
                /\s+by\s+@[^\s]+\s+in\s+#\d+(?:\s+and\s+@[^\s]+\s+in\s+#\d+)*/gi,
                "",
              );
            if (cfg.id === "ollama") {
              value = value.replace(
                /^(?:mlxrunner|llama\.cpp|cmd|server|api|runner):\s*/i,
                "",
              );
              if (
                /\b(?:version bump|refactor|draft the next block|tokeniz|quantized trunk import|build system|ci pipeline|internal|headless|sign.?in)\b/i.test(
                  value,
                ) &&
                !/\b(?:add|support)\b.{0,60}\b(?:model|nemo|llama|qwen|mistral|gemma|glimmer)\b/i.test(
                  value,
                )
              )
                return "";
              value = value.replace(/\s+with quantized trunk import\b/i, "");
              if (
                !/^(?:add(?:ed)?|support(?:s|ed)?|enable(?:s|d)?|introduc(?:e|es|ed)|launch(?:es|ed)?|more reliable)\b/i.test(
                  value,
                ) ||
                value.length < 15
              )
                return "";
              return value;
            }
            if (isNoise(value)) return "";
            return value.replace(/^(?:feat|fix|perf)(?:\([^)]*\))?:\s*/i, "");
          })
          .get()
          .filter(Boolean);
        bullets.sort((a, b) => priority(b) - priority(a));
        for (const bullet of bullets) {
          const item = make(
            cfg,
            String(row.pubDate ?? row.published ?? row.updated ?? ""),
            bullet,
            bullet,
            String(link ?? cfg.page),
            publicationInstant(row.pubDate ?? row.published),
          );
          if (item) {
            item.version = releaseVersion;
            result.push(item);
          }
        }
        continue;
      }
      const item = make(
        cfg,
        String(row.pubDate ?? row.published ?? row.updated ?? ""),
        title,
        note,
        String(link ?? cfg.page),
        publicationInstant(row.pubDate ?? row.published),
      );
      if (item && releaseVersion) item.version = releaseVersion;
      if (
        item &&
        (cfg.id !== "gemini" ||
          /\bgemini\b/i.test(item.title + " " + item.note))
      )
        result.push(item);
    }
  } else if (cfg.kind === "desktop") {
    if (!text.includes("Devin Desktop (Windsurf) stable release")) return [];
    const regex =
      /^\*\*v(\d+\.\d+\.\d+)\*\*\s*\r?\n\s*([A-Z][a-z]+ \d{1,2}, \d{4})\s*\r?\n([\s\S]*?)(?=^\*\*v\d+\.\d+\.\d+\*\*|(?![\s\S]))/gm;
    for (const match of text.matchAll(regex)) {
      const bullets = match[3]
        .split("\n")
        .filter((line) => line.trim().startsWith("* "))
        .map((line) =>
          clean(
            line
              .replace(/^\s*\*\s*/, "")
              .replace(/\[([^\]]+)\]\([^)]+\)/g, "$1")
              .replace(/\*\*/g, ""),
          ),
        )
        .filter((x) => !isNoise(x));
      bullets.sort((a, b) => priority(b) - priority(a));
      for (const bullet of bullets) {
        const item = make(cfg, match[2], bullet, bullet, cfg.page);
        if (item) {
          item.version = "Devin Desktop v" + match[1];
          result.push(item);
        }
      }
    }
  } else if (cfg.kind === "html") {
    const $ = load(text);
    $("script,style,nav,footer").remove();
    if (cfg.id === "deepseek") {
      $("h2").each((_, el) => {
        const date = clean(
          $(el).clone().children("a").remove().end().text(),
        ).match(/^Date:\s*(\d{4}-\d{2}-\d{2})$/)?.[1];
        if (!date) return;
        let next = $(el).next();
        while (next.length && !next.is("h2")) {
          if (next.is("h3")) {
            const title = clean(
              next.clone().children("a").remove().end().text(),
            ).replace(/\u200b/g, "");
            const body = next.next("p").text();
            const id = next.attr("id");
            const item = make(
              cfg,
              date,
              title,
              body,
              id ? new URL("#" + id, cfg.page).toString() : cfg.page,
            );
            if (item) result.push(item);
          }
          next = next.next();
        }
      });
    } else if (cfg.id === "v0")
      $("time[datetime]").each((_, el) => {
        const time = $(el);
        const card = time.closest("article,section");
        const title = card.find("h2,h3").first().text();
        const body = card.find("p").first().text();
        const a = card.find("a[href]").first().attr("href");
        const item = make(
          cfg,
          time.attr("datetime") || "",
          title,
          body,
          a && hostOK(new URL(a, cfg.page).toString(), cfg)
            ? new URL(a, cfg.page).toString()
            : cfg.page,
        );
        if (item) result.push(item);
      });
    else if (cfg.id === "antigravity")
      $("time[datetime]").each((_, el) => {
        const card = $(el).parent().parent();
        const title = card.find("h2,h3").first().text();
        const note = card.find("p").first().text();
        const item = make(
          cfg,
          $(el).attr("datetime") || "",
          title,
          note,
          cfg.page,
        );
        if (item) result.push(item);
      });
    else if (cfg.id === "chatgpt") {
      let date = "";
      $("h1,h2").each((_, el) => {
        const h = $(el);
        const t = clean(h.text());
        if (el.tagName === "h1" && validDate(t)) {
          date = t;
          return;
        }
        if (el.tagName === "h2" && date) {
          const paragraphs: string[] = [];
          let next = h.next();
          while (next.length && !next.is("h1,h2")) {
            if (next.is("p,ul,ol")) {
              next.find("br").replaceWith(" ");
              paragraphs.push(next.text());
            }
            next = next.next();
          }
          const item = make(cfg, date, t, paragraphs.join(" "), cfg.page);
          if (item) result.push(item);
        }
      });
    }
  }
  return [...new Map(result.map((x) => [x.id, x])).values()].slice(0, 15);
}
// Only accept one unambiguous card for each supported plan.
export function copilotPrices(
  text: string,
): import("../types/radar").PlanPrice[] {
  const $ = load(text);
  $("script,style,nav,footer").remove();
  const result: import("../types/radar").PlanPrice[] = [];
  for (const plan of ["Pro", "Pro+"]) {
    const headings = $("h2,h3,h4").filter(
      (_, el) => clean($(el).text()) === plan,
    );
    if (headings.length !== 1) return [];
    let card = headings.first().parent();
    let found = "";
    for (
      let level = 0;
      level < 6 && card.length;
      level++, card = card.parent()
    ) {
      if (
        card
          .find("h2,h3,h4")
          .filter((_, el) =>
            /^(?:Free|Pro|Pro\+|Business|Enterprise)$/.test(
              clean($(el).text()),
            ),
          ).length !== 1
      )
        break;
      const matches = [
        ...clean(card.text()).matchAll(
          /\$\s*(\d+(?:\.\d{1,2})?)\s*USD\s*per user\s*\/\s*month/gi,
        ),
      ];
      if (matches.length === 1) {
        found = matches[0][1].replace(/\.0+$/, "").replace(/(\.\d)0$/, "$1");
        break;
      }
      if (matches.length > 1) return [];
    }
    if (!found) return [];
    result.push({
      plan,
      amount: found,
      currency: "USD",
      basis: "per user / month",
    });
  }
  return result;
}
export function baseline(text: string): string {
  const $ = load(text);
  $("script,style,nav,footer,header,svg,button").remove();
  const scope = $("main").length ? $("main").first() : $("body");
  const lines = scope
    .find("h1,h2,h3,h4,p,li,tr")
    .map((_, el) => clean($(el).text()))
    .get()
    .filter(
      (line) =>
        line.length >= 5 &&
        line.length <= 600 &&
        /(?:\$|€|£|\b(?:plan|price|pricing|quota|limit|usage|month|year|overage|free|credit|token)\b)/i.test(
          line,
        ),
    );
  const prices = scope
    .find("p,span")
    .filter(
      (_, el) =>
        /^[$€£]\d/.test(clean($(el).text())) && $(el).children().length === 0,
    )
    .map((_, el) => clean($(el).parent().parent().text()).slice(0, 800))
    .get()
    .filter((x) => x.length > 5);
  return [...new Set([...lines, ...prices])]
    .slice(0, 160)
    .join("\n")
    .slice(0, 20000);
}
export function pricingDiff(before: string, after: string) {
  const a = new Set(before.split("\n"));
  const b = new Set(after.split("\n"));
  return {
    removed: [...a].filter((x) => !b.has(x)).slice(0, 20),
    added: [...b].filter((x) => !a.has(x)).slice(0, 20),
  };
}
export function pricingRaw(
  cfg: SourceConfig,
  before: string,
  after: string,
  now: string,
): RawItem | null {
  const diff = pricingDiff(before, after);
  if (!diff.added.length && !diff.removed.length) return null;
  const beforeText = diff.removed.join(" | ").slice(0, 1500);
  const afterText = diff.added.join(" | ").slice(0, 1500);
  const note = clean("Before: " + beforeText + " After: " + afterText);
  if (note.length < 25) return null;
  return {
    id: hash(cfg.id + "|" + after).slice(0, 24),
    tool: cfg.tool,
    date: now.slice(0, 10),
    title: "Plan and limit information changed (observed date)",
    note: note.slice(0, 4000),
    url: cfg.page,
    version: "Observed change",
    before: beforeText,
    after: afterText,
  };
}
export function getLive(input: unknown): Snapshot | null {
  const x = input as Snapshot;
  return x?.schema === 1 &&
    x.mode === "live" &&
    Array.isArray(x.items) &&
    x.items.every(
      (i) =>
        typeof i.id === "string" &&
        typeof i.title === "string" &&
        typeof i.note === "string" &&
        typeof i.date === "string" &&
        typeof i.url === "string",
    ) &&
    Array.isArray(x.sources) &&
    x.state &&
    typeof x.state === "object"
    ? { ...x, items: x.items.map(migrateItem) }
    : null;
}
export function sourcesView(state: Snapshot["state"]): Source[] {
  return configs.map((c) => ({
    id: c.id,
    kind:
      c.id === "windsurf"
        ? "Windsurf → Devin Desktop"
        : c.kind === "reset-codex" || c.kind === "reset-antigravity"
          ? "Independent reset tracker"
          : c.kind === "service-status"
            ? "Public service status"
            : c.kind === "price-copilot"
              ? "Structured plan prices"
              : c.kind === "baseline"
                ? "Plans & limits"
                : "Releases",
    changedAt: state[c.id]?.changedAt,
    prices: state[c.id]?.prices,
    priceHistory: state[c.id]?.priceHistory,
    services: state[c.id]?.services?.map((service) => ({
      ...service,
      lastChecked: state[c.id]?.lastChecked,
      lastSuccess: state[c.id]?.lastSuccess,
      error: state[c.id]?.error,
    })),
    priceCoverage:
      c.kind === "price-copilot"
        ? "Observed USD per-user monthly prices for Pro and Pro+ only; other plans, currencies and usage limits are not covered."
        : undefined,
    tool: c.tool,
    url: c.page,
    frequency:
      c.intervalMinutes < 60
        ? `Every ${c.intervalMinutes} minutes`
        : `Every ${c.intervalMinutes / 60} hours`,
    lastChecked: state[c.id]?.lastChecked,
    lastSuccess: state[c.id]?.lastSuccess,
    resetReview: state[c.id]?.resetReview,
    error: state[c.id]?.error
      ? "Check failed; previous data was retained."
      : undefined,
    note:
      c.kind === "reset-antigravity"
        ? "GeminiReset.net, CC BY 4.0: https://creativecommons.org/licenses/by/4.0/"
        : c.kind === "reset-codex"
          ? "Codex Reset Tracker; confirmation cross-checked with NextReset."
          : undefined,
  }));
}
export type Enricher = (raw: RawItem) => Promise<{
  title: string;
  description: string;
  signal: Signal;
  evidence: string;
  evidenceBefore?: string;
  evidenceAfter?: string;
  material?: boolean;
}>;
export async function enrich(
  raw: RawItem,
  fn: Enricher,
): Promise<FeedItem | null> {
  const x = await fn(raw);
  if (x?.material === false) return null;
  if (
    !x ||
    (raw.version === "Observed change" && x.material !== true) ||
    typeof x.title !== "string" ||
    typeof x.description !== "string" ||
    typeof x.evidence !== "string" ||
    x.title.length < 4 ||
    x.title.length > 1000 ||
    (x.description.length < 15 &&
      !(
        x.description.length === 0 &&
        raw.note.toLowerCase().includes(x.title.toLowerCase())
      )) ||
    x.description.length > 700 ||
    x.evidence.length < 12 ||
    (raw.before &&
      (!x.evidenceBefore ||
        x.evidenceBefore.length < 6 ||
        !raw.before.includes(x.evidenceBefore))) ||
    (raw.after &&
      (!x.evidenceAfter ||
        x.evidenceAfter.length < 6 ||
        !raw.after.includes(x.evidenceAfter))) ||
    !raw.note.includes(x.evidence) ||
    !(
      ["Quota & Reset", "New Feature", "Critical", "General"] as string[]
    ).includes(x.signal)
  )
    throw new Error("invalid enrichment");
  const { before: _before, after: _after, ...item } = raw;
  void _before;
  void _after;
  return {
    ...item,
    title:
      raw.tool === "Windsurf" && !clean(x.title).startsWith("Devin Desktop")
        ? `Devin Desktop: ${clean(x.title)}`
        : clean(x.title),
    description: clean(x.description),
    signal: x.signal,
  };
}
const isNoise = (text: string) => {
  const t = clean(text).replace(/\s+by\s+@[^\s]+\s+in\s+#\d+.*/i, "");
  return (
    t.length < 25 ||
    /\bmade (?:their|his|her) first contribution\b/i.test(t) ||
    /^(?:tidied|tweaked|polished)\b/i.test(t) ||
    /^(?:chore|refactor|style|build|ci|docs|test)(?:\([^)]*\))?:/i.test(t) ||
    /^(?:(?:fix|chore|refactor|style|build|ci|docs|test)(?:\([^)]*\))?:\s*)?(?:cherry[ -]pick|backport|merge\b|version bump|update dependencies)/i.test(
      t,
    ) ||
    /\b(?:popup|tooltip|button)\s+(?:spacing|padding|alignment)\b/i.test(t) ||
    /^(?:what.s changed|full changelog|version bump|(?:[\w.-]+:\s*)?version bump|minor (?:fixes|improvements)|bug fixes(?: and (?:reliability )?improvements)?|various (?:fixes|improvements)|a release was made)[.! ]*$/i.test(
      t,
    ) ||
    /^(?:[\w.-]+:\s*)?version bump\b/i.test(t)
  );
};
function priority(text: string) {
  const signal = classify(text);
  return signal === "Critical"
    ? 3
    : signal === "Quota & Reset"
      ? 2
      : signal === "New Feature"
        ? 1
        : 0;
}
export function numberSignature(text: string): string {
  return [
    ...new Set(
      (
        text.match(
          /(?:[$€£]\s*)?\d[\d,.]*(?:\s*(?:%|usd|dollars?|credits?|tokens?|requests?|messages?|hours?|days?|months?|years?))?/gi,
        ) || []
      ).map((s) => s.toLowerCase().replace(/\s+/g, " ").trim()),
    ),
  ]
    .sort()
    .join("|");
}
export const extractiveEnricher: Enricher = async (raw) => {
  if (raw.version === "Observed change") {
    if (
      (!numberSignature(raw.before || "") &&
        !numberSignature(raw.after || "")) ||
      numberSignature(raw.before || "") === numberSignature(raw.after || "")
    )
      return {
        title: raw.title,
        description: "",
        signal: "General",
        evidence: "",
        material: false,
      };
    const before = raw.before?.slice(0, 260) || "";
    const after = raw.after?.slice(0, 260) || "";
    return {
      title: "Plan or usage information changed",
      description: [before && "Before: " + before, after && "After: " + after]
        .filter(Boolean)
        .join(". "),
      signal: /[$€£]|\b(?:usd|dollars?)\b/i.test(before + " " + after)
        ? "Critical"
        : /\b(?:quota|limits?|caps?|credits?|tokens?|requests?|messages?)\b/i.test(
              before + " " + after,
            )
          ? "Quota & Reset"
          : "General",
      evidence: raw.note.slice(0, 80),
      evidenceBefore: before.slice(0, 80) || undefined,
      evidenceAfter: after.slice(0, 80) || undefined,
      material: true,
    };
  }
  const segments = raw.note
    .split(/\n|(?<=[.!?])\s+(?=[A-Z])/)
    .map(clean)
    .filter(
      (x) =>
        !isNoise(x) ||
        (raw.tool === "Ollama" &&
          x.length >= 15 &&
          /^(?:add(?:ed)?|support(?:s|ed)?|enable(?:s|d)?|introduc(?:e|es|ed)|launch(?:es|ed)?|more reliable)\b/i.test(
            x,
          )),
    );
  if (
    !segments.length ||
    raw.title.trim().length < 5 ||
    /^(?:bug fixes(?: and improvements)?|minor (?:fixes|improvements)|a release was made|full changelog)[.! ]*$/i.test(
      raw.title,
    )
  )
    return {
      title: raw.title,
      description: "",
      signal: "General",
      evidence: "",
      material: false,
    };
  const title = raw.title;
  const details = segments
    .filter(
      (x) =>
        clean(x).toLowerCase() !== clean(title).toLowerCase() &&
        !(
          title.length >= 80 &&
          clean(x).toLowerCase().startsWith(clean(title).toLowerCase())
        ),
    )
    .slice(0, 3);
  if (!details.length) {
    if (title.length > 110) {
      const split = [
        title.indexOf(";"),
        title.indexOf(":"),
        title.indexOf(","),
      ].find(
        (i) =>
          i >= 35 &&
          i <= 110 &&
          title.length - i > 25 &&
          !/^(?:which|who|whose|that|where|and|but|or)\b/i.test(
            title.slice(i + 1).trim(),
          ),
      );
      if (split !== undefined)
        return {
          title: title.slice(0, split).trim(),
          description: title.slice(split + 1).trim(),
          signal: classify(title),
          evidence: raw.note.slice(0, 100),
        };
    }
    return {
      title,
      description: "",
      signal: classify(title),
      evidence: raw.note.slice(0, 100),
    };
  }
  let description = details.join(" ");
  if (clean(description).toLowerCase() === clean(title).toLowerCase())
    description = "";
  if (description.length > 650)
    description = description.slice(0, 650).replace(/\s+\S*$/, "") + "…";
  return {
    title,
    description,
    signal: classify(raw.title + " " + details.join(" ")),
    evidence: details[0].slice(0, 100),
  };
};

export function mockEnricher(raw: RawItem) {
  return Promise.resolve({
    title: raw.title,
    description: `Read the original release note for details.`,
    signal: "General" as Signal,
    evidence: raw.note.slice(0, Math.min(100, raw.note.length)),
    material: true,
    evidenceBefore: raw.before?.slice(0, 100),
    evidenceAfter: raw.after?.slice(0, 100),
  });
}
export async function fetchSource(
  cfg: SourceConfig,
  fetcher: typeof fetch = fetch,
): Promise<string> {
  let url = cfg.url;
  let r: Response | undefined;
  for (let redirects = 0; redirects <= 5; redirects++) {
    if (!hostOK(url, cfg)) throw new Error("unexpected redirect");
    r = await fetcher(url, {
      headers: {
        "User-Agent": "AI-Radar/1.0 (+local feed reader)",
        Accept: "text/html, application/rss+xml, application/atom+xml",
      },
      signal: AbortSignal.timeout(20000),
      redirect: "manual",
    });
    if (r.status >= 300 && r.status < 400) {
      const loc = r.headers.get("location");
      if (!loc) throw new Error("unexpected redirect");
      url = new URL(loc, url).toString();
      continue;
    }
    break;
  }
  if (!r || !r.ok) throw new Error("source unavailable");
  const length = Number(r.headers.get("content-length") || 0);
  if (length > 4_000_000) throw new Error("response too large");
  const body = await r.text();
  if (body.length > 4_000_000) throw new Error("response too large");
  return body;
}
export function sortItems(items: FeedItem[]) {
  return [...items]
    .sort((a, b) => b.date.localeCompare(a.date) || a.id.localeCompare(b.id))
    .slice(0, 250);
}
export { escapeXml, rss } from "./rss";
