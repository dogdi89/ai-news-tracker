import { cp, mkdir, mkdtemp, symlink, writeFile } from "node:fs/promises";
import { resolve, join } from "node:path";
import { spawnSync } from "node:child_process";

const root = process.cwd();
await mkdir(resolve(root, ".deploy-build"), { recursive: true });
const stage = await mkdtemp(resolve(root, ".deploy-build/project-"));
for (const name of ["app", "components", "lib", "types"]) {
  const source = join(root, name);
  await cp(source, join(stage, name), { recursive: true, filter: (path) => path !== join(root, "app/feed.xml") && path !== join(root, "public/data/feed.json") });
}
await mkdir(join(stage, "public/data"), { recursive: true });
await cp(join(root, "public/brands"), join(stage, "public/brands"), { recursive: true });
for (const name of ["reset-alerts.js", "data/sources.json"]) await cp(join(root, "public", name), join(stage, "public", name));
for (const name of ["package.json", "tsconfig.json", "postcss.config.mjs"]) await cp(join(root, name), join(stage, name));
await writeFile(join(stage, "next.config.mjs"), 'export default { output: "export", images: { unoptimized: true } };\n');
await symlink(join(root, "node_modules"), join(stage, "node_modules"), "junction");
const result = spawnSync(process.execPath, [join(root, "node_modules/next/dist/bin/next"), "build"], { cwd: stage, stdio: "inherit", env: { ...process.env, NEXT_TELEMETRY_DISABLED: "1" } });
if (result.status !== 0) process.exit(result.status || 1);
console.log(`Static assets: ${join(stage, "out")}`);
