import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { runSync } from "./sync-radar";
import { extractiveEnricher, getLive } from "../lib/radar-sync";

async function main() {
  const { CLOUDFLARE_ACCOUNT_ID: account, CLOUDFLARE_KV_NAMESPACE_ID: namespace, CLOUDFLARE_API_TOKEN: token } = process.env;
  if (!account || !namespace || !token || !/^[a-f0-9]{32}$/i.test(account) || !/^[a-f0-9]{32}$/i.test(namespace)) throw new Error("Missing or invalid Cloudflare configuration");
  const url = `https://api.cloudflare.com/client/v4/accounts/${account}/storage/kv/namespaces/${namespace}/values/snapshot-v1`;
  const headers = { Authorization: `Bearer ${token}` };
  const previous = await fetch(url, { headers });
  const seed = process.env.RADAR_SEED === "true";
  if (previous.status !== 404 && !previous.ok) throw new Error("Snapshot read failed");
  if (previous.status === 404 && !seed) throw new Error("Snapshot missing; explicit first seed is required");
  if (previous.ok && seed) throw new Error("Seed refused because snapshot exists");
  const dir = await mkdtemp(join(tmpdir(), "ai-radar-cloud-"));
  try {
    if (previous.ok) {
      const data = await previous.text();
      const parsed = JSON.parse(data);
      if (!getLive(parsed) || !parsed.seen || typeof parsed.seen !== "object" || Array.isArray(parsed.seen)) throw new Error("Invalid previous snapshot");
      await writeFile(join(dir, "feed.json"), data);
    }
    const result = await runSync({ dir, dryRun: false, force: false, enricher: extractiveEnricher });
    if (result.checked && !result.succeeded) throw new Error("All source checks failed");
    if (!result.published) { console.log("No due sources; snapshot unchanged."); return; }
    const body = await readFile(join(dir, "feed.json"));
    const response = await fetch(url, { method: "PUT", headers: { ...headers, "Content-Type": "application/json" }, body });
    if (!response.ok) throw new Error("Snapshot upload failed");
    console.log(`Snapshot updated; ${result.succeeded} source checks succeeded.`);
  } finally { await rm(dir, { recursive: true, force: true }); }
}
main().catch((error: unknown) => { console.error(error instanceof Error ? error.message : "Cloud sync failed"); process.exitCode = 1; });
