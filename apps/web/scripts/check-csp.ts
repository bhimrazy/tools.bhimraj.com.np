/// <reference types="bun" />
// Fails if vercel.json's headers or routing differ from the policy allowed in csp-policy.ts,
// or if built HTML has anything that policy blocks: inline <script>/<style>, style=""
// attributes, on* handlers or javascript: URLs.
import vercel from "../vercel.json";
import { checkVercelConfig } from "./csp-policy";

const rules: [string, RegExp][] = [
  ["inline <script>", /<script(?![^>]*\bsrc=)[^>]*>/gi],
  ["inline <style>", /<style[\s>]/gi],
  ["style attribute", /<[a-z][^>]*\sstyle=/gi],
  ["event handler attribute", /<[a-z][^>]*\son[a-z]+=/gi],
  ["javascript: URL", /javascript:/gi],
];

const dist = new URL("../dist/", import.meta.url).pathname;
const files: string[] = [];
for await (const f of new Bun.Glob("**/*.html").scan(dist)) files.push(f);
const problems: string[] = [];
problems.push(...checkVercelConfig(vercel));
for (const f of files) {
  const html = await Bun.file(dist + f).text();
  for (const [name, re] of rules) {
    const n = html.match(re)?.length ?? 0;
    if (n) problems.push(`${f}: ${n} × ${name}`);
  }
}
// The worker may only touch this origin: no absolute URL, no imported scripts.
for (const name of ["sw.js", "sw-kill.js"]) {
  const sw = Bun.file(dist + name);
  if (!(await sw.exists())) {
    problems.push(`${name}: missing from dist`);
    continue;
  }
  const code = await sw.text();
  if (/https?:\/\//i.test(code))
    problems.push(`${name}: contains an absolute URL`);
  if (/importScripts/.test(code)) problems.push(`${name}: uses importScripts`);
}
if (!files.length) problems.push("no HTML in dist; run the build first");
if (problems.length) {
  console.error(`CSP check failed:\n  ${problems.join("\n  ")}`);
  process.exit(1);
}
console.log(
  `CSP check: vercel.json policy intact; ${files.length} HTML files, no inline scripts/styles.`,
);
