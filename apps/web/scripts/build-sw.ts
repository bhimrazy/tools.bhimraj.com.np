/// <reference types="bun" />
// Post-build step: writes dist/sw.js, the service worker with this build's precache list and
// version filled in, and dist/sw-kill.js. With SW_KILL=1, sw.js is the kill switch instead
// (docs/deployment.md). Run by `bun run build`, after `astro build` and before the CSP check.
import { join } from "node:path";
import vercelConfig from "../vercel.json";
import { computeVersion, listPrecachePaths } from "./sw-version";

const dir = new URL("../", import.meta.url).pathname;
const dist = join(dir, "dist");

async function bundle(entry: string, define: Record<string, string> = {}) {
  const result = await Bun.build({
    entrypoints: [join(dir, entry)],
    target: "browser",
    format: "iife",
    minify: true,
    define,
  });
  if (!result.success) {
    console.error(result.logs.join("\n"));
    process.exit(1);
  }
  return result.outputs[0]!.text();
}

// Only "1" turns it on, so SW_KILL=0 or an empty value can't ship it by mistake.
const kill = process.env["SW_KILL"] === "1";

const files: string[] = [];
for await (const f of new Bun.Glob("**/*").scan({ cwd: dist, onlyFiles: true }))
  files.push(f);
const entries = await Promise.all(
  files.flatMap((file) =>
    listPrecachePaths([file]).map(async (path) => ({
      path,
      bytes: new Uint8Array(await Bun.file(join(dist, file)).arrayBuffer()),
    })),
  ),
);
const paths = entries.map((e) => e.path).sort();
if (!paths.includes("/") || !paths.includes("/offline"))
  throw new Error("build-sw: the build has no home page or offline page");
const version = await computeVersion(entries, JSON.stringify(vercelConfig));

const killWorker = await bundle("src/sw/kill.ts");
const worker = kill
  ? killWorker
  : await bundle("src/sw/sw.ts", {
      __VERSION__: JSON.stringify(version),
      __PRECACHE__: JSON.stringify(paths),
    });
await Bun.write(join(dist, "sw.js"), worker);
await Bun.write(join(dist, "sw-kill.js"), killWorker);

const precacheBytes = entries.reduce((sum, e) => sum + e.bytes.length, 0);
console.log(
  `build-sw: ${kill ? "KILL SWITCH" : `version ${version}`}; sw.js ${worker.length} B; precache ${paths.length} files, ${precacheBytes} B`,
);
