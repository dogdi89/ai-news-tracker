import { configs } from "../lib/radar-sync-types";
import { extract, fetchSource, baseline } from "../lib/radar-sync";
async function main() {
  const v0 = configs.find((c) => c.id === "v0")!;
  const v0Items = extract(v0, await fetchSource(v0));
  if (
    !v0Items.some(
      (i) =>
        i.title === "v0 Spend Caps for enterprise teams" &&
        i.date === "2026-11-20",
    )
  )
    throw new Error("Expected v0 dated entry missing; inspect source markup.");
  const claude = configs.find((c) => c.id === "claude-plans")!;
  const pricing = baseline(await fetchSource(claude));
  if (!/\$17/.test(pricing))
    throw new Error(
      "Expected Claude numeric price not found; inspect source markup.",
    );
  const desktop = configs.find((c) => c.id === "windsurf")!;
  const desktopItems = extract(desktop, await fetchSource(desktop));
  if (
    !desktopItems.some(
      (i) => i.version === "Devin Desktop v3.17.21" && i.date === "2026-12-15",
    )
  )
    throw new Error("Expected dated Devin Desktop release not found.");
  console.log(
    JSON.stringify({
      v0First: v0Items[0]?.title,
      v0FirstDate: v0Items[0]?.date,
      v0Count: v0Items.length,
      claudeNumericPlan: pricing.includes("$17"),
      desktopFirst: desktopItems[0]?.version,
      desktopFirstDate: desktopItems[0]?.date,
    }),
  );
}
main().catch((e) => {
  console.error(e.message);
  process.exitCode = 1;
});
