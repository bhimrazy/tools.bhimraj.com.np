// Per-page JavaScript and CSS budgets, and the pure parts of reading them from a build.
// check-size.ts feeds it `dist`; size-budget.test.ts covers the rules.

/** Gzip KiB. "load" is what a page fetches before anyone touches it; "firstUse" is what the first tap or file adds. */
export interface Budget {
  jsLoad: number;
  jsFirstUse: number;
  css: number;
}

/** Today's sizes plus headroom (perf review 2026-12-19, section 5). */
export const BUDGETS = {
  none: { jsLoad: 3, jsFirstUse: 0, css: 17 },
  home: { jsLoad: 7, jsFirstUse: 105, css: 17 },
  compress: { jsLoad: 6, jsFirstUse: 180, css: 17 },
  form: { jsLoad: 6, jsFirstUse: 160, css: 17 },
} as const satisfies Record<string, Budget>;

export type PageKind = keyof typeof BUDGETS;

/** Which budget a page falls under, from the island it carries. */
export function getPageKind(html: string): PageKind {
  const island = html.match(/data-island="([a-z-]+)"/)?.[1];
  if (island === "launcher") return "home";
  if (island === "compress") return "compress";
  if (island === "kit") return "form";
  return "none";
}

/** `/_astro/x.js` files a page loads with a <script src> (classic or module). */
export function listPageScripts(html: string): string[] {
  return [...html.matchAll(/<script[^>]*\ssrc="\/(_astro\/[^"]+\.js)"/g)].map(
    (m) => m[1]!,
  );
}

/** `/_astro/x.css` files a page loads. */
export function listPageStyles(html: string): string[] {
  return [
    ...html.matchAll(
      /<link[^>]*rel="stylesheet"[^>]*href="\/(_astro\/[^"]+\.css)"/g,
    ),
  ].map((m) => m[1]!);
}

/** Files a script loads before it runs (`import … from "./x.js"`, `import "./x.js"`). */
export function listStaticImports(code: string): string[] {
  return [
    ...code.matchAll(/(?:\bfrom|\bimport)\s*["']\.\/([^"']+\.js)["']/g),
  ].map((m) => `_astro/${m[1]}`);
}

/** Every other file a script names: dynamic imports, Vite's preload list, a worker URL. */
export function listLaterFiles(code: string): string[] {
  const named = [
    ...code.matchAll(/["'](?:\.\/|_astro\/)([\w.\-]+\.js)["']/g),
  ].map((m) => `_astro/${m[1]}`);
  const now = new Set(listStaticImports(code));
  return named.filter((f) => !now.has(f));
}

/** Everything reachable from `roots` through `edges`, roots included. */
export function collectFiles(
  roots: readonly string[],
  edges: (file: string) => readonly string[],
): Set<string> {
  const seen = new Set<string>();
  const todo = [...roots];
  while (todo.length) {
    const file = todo.pop()!;
    if (seen.has(file)) continue;
    seen.add(file);
    todo.push(...edges(file));
  }
  return seen;
}

export interface PageSizes {
  jsLoadKiB: number;
  jsFirstUseKiB: number;
  cssKiB: number;
}

/** Every way `sizes` is over the budget for `kind`; empty when within. */
export function checkBudget(kind: PageKind, sizes: PageSizes): string[] {
  const b = BUDGETS[kind];
  const rows: [string, number, number][] = [
    ["JS at load", sizes.jsLoadKiB, b.jsLoad],
    ["JS on first use", sizes.jsFirstUseKiB, b.jsFirstUse],
    ["CSS", sizes.cssKiB, b.css],
  ];
  return rows
    .filter(([, size, limit]) => size > limit)
    .map(
      ([what, size, limit]) =>
        `${what} ${size.toFixed(1)} KiB gzip is over the ${limit} KiB budget`,
    );
}
