import { displayItem } from "./feed-quality";
import { publicationInstant } from "./publication-times";
import type { FeedItem } from "../types/radar";
export function escapeXml(s: string) {
  return s
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&apos;");
}
export function rss(items: FeedItem[], origin: string, sample: boolean) {
  const esc = escapeXml;
  return `<?xml version="1.0" encoding="UTF-8"?><rss version="2.0"><channel><title>AI News Tracker${sample ? " — Sample Feed" : ""}</title><link>${esc(origin)}</link><description>${sample ? "Sample data" : "Updates from official sources"}</description>${items
    .map(displayItem)
    .map(
      (i) =>
        `<item><title>${esc(`${i.tool}: ${i.title}`)}</title><link>${esc(i.url)}</link><description>${esc(i.description || i.title)}</description>${publicationInstant(i.publishedAt || i.announcedAt) ? `<pubDate>${new Date(publicationInstant(i.publishedAt || i.announcedAt)!).toUTCString()}</pubDate>` : ""}<guid isPermaLink="false">${esc(i.id)}</guid></item>`,
    )
    .join("")}</channel></rss>`;
}
