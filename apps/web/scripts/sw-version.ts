// What the service worker precaches and the version its cache is named after. Pure, so the rules
// are tested (sw-version.test.ts); build-sw.ts feeds it the real build.

/** Top-level files that are not part of the app shell. */
const SKIPPED_ROOT = new Set([
  "404.html",
  "og.png",
  "robots.txt",
  "sitemap.xml",
  "sw.js",
  "sw-kill.js",
]);

/**
 * The URL paths to precache, from file paths relative to `dist` (no leading slash), sorted.
 * Pages are stored under their clean URL (`forms.html` as `/forms`, `index.html` as `/`).
 * Only Onest's Latin font is installed. Other fonts stay out: a page that needs one fetches it
 * once, and the worker keeps it from then on, so a phone doesn't download faces it may never show.
 */
export function listPrecachePaths(files: readonly string[]): string[] {
  const paths: string[] = [];
  for (const file of files) {
    if (file.startsWith("_astro/")) {
      if (
        file.endsWith(".woff2") &&
        !/^_astro\/onest-latin-wght-normal\./.test(file)
      )
        continue;
      paths.push(`/${file}`);
    } else if (file.endsWith(".html")) {
      if (SKIPPED_ROOT.has(file)) continue;
      const clean = file.slice(0, -".html".length);
      paths.push(clean === "index" ? "/" : `/${clean}`);
    } else if (!file.includes("/") && !SKIPPED_ROOT.has(file)) {
      paths.push(`/${file}`);
    }
  }
  return paths.sort();
}

async function sha256Hex(data: BufferSource | string): Promise<string> {
  const bytes =
    typeof data === "string" ? new TextEncoder().encode(data) : data;
  const digest = await crypto.subtle.digest("SHA-256", bytes);
  return [...new Uint8Array(digest)]
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("");
}

/**
 * A short id for one build of the shell: changes when any precached file changes, and when
 * `headersJson` (vercel.json) does. A cached page keeps the CSP it was served with, so a
 * header-only change must still replace the cache.
 */
export async function computeVersion(
  entries: readonly { path: string; bytes: Uint8Array<ArrayBuffer> }[],
  headersJson: string,
): Promise<string> {
  const parts = await Promise.all(
    [...entries]
      .sort((a, b) => (a.path < b.path ? -1 : 1))
      .map(async (e) => `${e.path}\0${await sha256Hex(e.bytes)}`),
  );
  return (await sha256Hex([...parts, headersJson].join("\n"))).slice(0, 12);
}
