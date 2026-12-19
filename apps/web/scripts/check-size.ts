/// <reference types="bun" />
// Fails the build when a page ships more JavaScript or CSS than its budget (size-budget.ts).
// Gzip sizes, read from dist: "at load" is the page's scripts and their static imports; "first
// use" is everything those load later (the island, its dependencies, the worker).
import { join } from "node:path";
import {
  checkBudget,
  collectFiles,
  getPageKind,
  listLaterFiles,
  listPageScripts,
  listPageStyles,
  listStaticImports,
} from "./size-budget";

const dist = new URL("../dist/", import.meta.url).pathname;
const codeCache = new Map<string, string>();
const read = async (file: string) => {
  let code = codeCache.get(file);
  if (code === undefined) {
    const f = Bun.file(join(dist, file));
    code = (await f.exists()) ? await f.text() : "";
    codeCache.set(file, code);
  }
  return code;
};
const gzipKiB = async (files: Iterable<string>) => {
  let bytes = 0;
  for (const f of files) bytes += Bun.gzipSync(await read(f)).length;
  return bytes / 1024;
};

const pages: string[] = [];
for await (const f of new Bun.Glob("**/*.html").scan(dist)) pages.push(f);
// Preload the whole _astro folder so the graph walk below is synchronous.
for await (const f of new Bun.Glob("_astro/*.js").scan(dist)) await read(f);
const staticEdges = (f: string) => listStaticImports(codeCache.get(f) ?? "");
const allEdges = (f: string) => {
  const code = codeCache.get(f) ?? "";
  return [...listStaticImports(code), ...listLaterFiles(code)];
};

const problems: string[] = [];
const lines: string[] = [];
for (const page of pages.sort()) {
  const html = await Bun.file(join(dist, page)).text();
  const kind = getPageKind(html);
  const load = collectFiles(listPageScripts(html), staticEdges);
  const everything = collectFiles([...load], allEdges);
  const later = [...everything].filter((f) => !load.has(f));
  const sizes = {
    jsLoadKiB: await gzipKiB(load),
    jsFirstUseKiB: await gzipKiB(later),
    cssKiB: await gzipKiB(listPageStyles(html)),
  };
  lines.push(
    `${page.padEnd(48)} ${kind.padEnd(8)} load ${sizes.jsLoadKiB.toFixed(1)}  first use ${sizes.jsFirstUseKiB.toFixed(1)}  css ${sizes.cssKiB.toFixed(1)}`,
  );
  for (const p of checkBudget(kind, sizes)) problems.push(`${page}: ${p}`);
}
if (!pages.length) problems.push("no HTML in dist; run the build first");
console.log(`Size check (gzip KiB):\n  ${lines.join("\n  ")}`);
if (problems.length) {
  console.error(`Size check failed:\n  ${problems.join("\n  ")}`);
  process.exit(1);
}
console.log(`Size check: ${pages.length} pages within budget.`);
