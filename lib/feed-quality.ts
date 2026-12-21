import type { FeedItem, Signal } from "../types/radar";

export function classify(text: string): Signal {
  const retirement =
    /\b(?:retir(?:e|es|ed|ement|ing)|sunset(?:s|ting)?|deprecat(?:e|ed|es|ing|ion)|no longer supported|shut(?:s|ting)? down)\b/i.test(
      text,
    );
  const affectedProduct =
    /\b(?:model|opus|sonnet|haiku|gpt[- ]?\d|gemini|api|support|service|product|connection|server|provider|endpoint|version)\b/i.test(
      text,
    );
  const internal =
    /\b(?:experimental|toggle|feature flag|workspace|session|storage|generation|thread|writer|poller|gpu resources?)\b/i.test(
      text,
    );
  if (
    /\bsupport for [^.]{1,100}\bends?\b/i.test(text) ||
    /\b(?:breaking changes?|end(?:s|ed|ing)? (?:of |official )?support)\b/i.test(
      text,
    ) ||
    (retirement && affectedProduct && (!internal || /\bdeprecat/i.test(text)))
  )
    return "Critical";
  const quota =
    /\b(?:usage limits?|rate limits?|quotas?|usage caps?|spend caps?|allowances?)\b/i.test(
      text.replace(/\bprovider\.quota\b/gi, ""),
    );
  const fix =
    /^(?:\[[^\]]+\]\s*)?(?:fix(?:ed|es|ing)?|resolv(?:e|ed|es)|improv(?:e|ed|es))\b/i.test(
      text.trim(),
    );
  if (quota && !fix) return "Quota & Reset";
  if (
    /\b(?:introduc(?:e|ed|es|ing)|launch(?:ed|es|ing)?|add(?:s|ed|ing)?|available|new|support(?:s|ed)?|enable(?:s|d)?|rolling out|rolls out|voice chat|multiplayer agents|build live apps|announc(?:e|ed|es|ing))\b/i.test(
      text,
    )
  )
    return "New Feature";
  return "General";
}
const cleanCopy = (text: string) =>
  text
    .replace(/^#\d+\s+[a-f0-9]{7,40}\s+(?:Thanks\s+@[\w-]+!\s*)?-\s*/i, "")
    .replace(
      /^\[Partner Nodes\]\s*feat(?:\([^)]*\))?:\s*([a-z])/i,
      (_, letter: string) => letter.toUpperCase(),
    )
    .replace(/\s+#\d+\s*$/, "")
    .replace(
      /^([a-z]) in (the subagents window or a subagent.s view) stops (.+?), and ([a-z]) stops (.+)$/i,
      "In $2, “$1” stops $3, and “$4” stops $5",
    )
    .replace(/\s*\(#\d+(?:,\s*#\d+)*\)\s*by\s+@[\w-]+\s*$/i, "")
    .replace(/\s+by\s+@[\w-]+\s+in\s+#\d+\s*$/i, "")
    .trim();
export function displayItem(item: FeedItem): FeedItem {
  let title = cleanCopy(item.title),
    description = cleanCopy(item.description);
  const fullText = item.title + " " + item.description;
  // Only reconsider historical retirement labels with clear internal implementation subjects.
  const internalRetirement =
    /\bretir(?:e|es|ed|ement|ing)\b/i.test(fullText) &&
    /\b(?:workspace|session|storage|generation|thread|writer|poller|gpu resources?)\b/i.test(
      fullText,
    ) &&
    !/\b(?:model|opus|sonnet|haiku|gpt[- ]?\d|gemini)\b/i.test(fullText) &&
    !/\bdeprecat/i.test(fullText);
  const signal =
    item.signal === "Critical" &&
    !item.resetSource &&
    item.version !== "Observed change" &&
    internalRetirement
      ? classify(fullText)
      : item.signal;
  const prefix = title.replace(/[.!?:]+$/, "");
  if (description.toLowerCase().startsWith(prefix.toLowerCase() + ":"))
    description = description.slice(prefix.length + 1).trim();
  if (
    description &&
    (description.toLowerCase() === title.toLowerCase() ||
      title.toLowerCase().endsWith(description.toLowerCase()))
  )
    description = "";
  if (title.length > 150 && !description) {
    const candidates = [
      ...title.matchAll(
        /[;:]\s+|\.\s+(?=[A-Z])|,\s+(?:which|and|while|with|so)\b|\s+so\s+|\s+(?=\()/g,
      ),
    ]
      .map((m) => m.index! + (/[;:.]/.test(m[0][0]) ? 1 : 0))
      .filter((i) => i >= 55 && i <= 150);
    const split = candidates[0];
    if (split !== undefined && split >= 55) {
      description = title
        .slice(split)
        .replace(/^[,;:]\s*/, "")
        .trim();
      title = title
        .slice(0, split)
        .replace(/[,;:]$/, "")
        .trim();
    }
  }
  const conciseMechanism = title.match(/^(.{35,100}?) (by releasing .{15,})$/i);
  if (description.length > 300 && signal !== "Critical" && conciseMechanism) {
    title = conciseMechanism[1];
    description = /^by releasing GPU resources when minimized or closed$/i.test(
      conciseMechanism[2],
    )
      ? "GPU resources are released when minimized or closed."
      : conciseMechanism[2].replace(/[.!?]?$/, ".");
  }
  if (description.length > 300 && signal !== "Critical") {
    const sentence = description.match(/^(.{60,260}?[.!?])(?:\s|$)/);
    if (sentence) description = sentence[1];
    else {
      const breaks = [...description.matchAll(/,\s+/g)]
        .map((m) => m.index!)
        .filter((i) => i >= 90 && i <= 240);
      const split = breaks.at(-1) ?? description.lastIndexOf(" ", 220);
      if (split >= 60)
        description = description.slice(0, split).replace(/[,;:]$/, "") + "…";
    }
  }
  if (/^[a-z]/.test(description))
    description = description[0].toUpperCase() + description.slice(1);
  return { ...item, title, description, signal };
}
export function isInfrastructure(item: FeedItem): boolean {
  if (
    item.resetSource ||
    item.signal === "Critical" ||
    item.signal === "Quota & Reset"
  )
    return false;
  return (
    (/\bdaemon\b/i.test(item.note) &&
      /\b(?:ownership|lifecycle|reconciliation)\b/i.test(item.note)) ||
    (/\b(?:workspace|storage)\b/i.test(item.note) &&
      /\b(?:storage holder|tool result acknowledgement)\b/i.test(item.note)) ||
    /^(?:\[[^\]]+\]\s*)?(?:(?:chore|ci|build|test|refactor)(?:\([^)]*\))?:|(?:bump|update) (?:dependencies|dependency|lockfile)|(?:internal|infrastructure):)/i.test(
      item.title,
    )
  );
}
export function importance(item: FeedItem): number {
  return item.signal === "Critical"
    ? 3
    : item.signal === "Quota & Reset"
      ? 2
      : item.signal === "New Feature"
        ? 1
        : 0;
}
