import { describe, expect, test } from "bun:test";
import {
  checkBudget,
  collectFiles,
  getPageKind,
  listLaterFiles,
  listPageScripts,
  listPageStyles,
  listStaticImports,
} from "./size-budget";

describe("reading a page", () => {
  const html = `<link rel="stylesheet" href="/_astro/Base.abc.css"><script src="/_astro/theme.abc.js"></script>
    <script type="module" src="/_astro/Island.abc.js"></script><script src="https://x.test/a.js"></script>`;
  test("lists its local scripts and stylesheets", () => {
    expect(listPageScripts(html)).toEqual([
      "_astro/theme.abc.js",
      "_astro/Island.abc.js",
    ]);
    expect(listPageStyles(html)).toEqual(["_astro/Base.abc.css"]);
  });
  test("tells the page kind from its island", () => {
    expect(getPageKind('<div data-island="launcher">')).toBe("home");
    expect(getPageKind('<div data-island="compress">')).toBe("compress");
    expect(getPageKind('<div data-island="kit">')).toBe("form");
    expect(getPageKind("<main>")).toBe("none");
  });
});

describe("reading a script", () => {
  const code = `import{r as e}from"./react.js";import"./runtime.js";const m=()=>import("./Tool.js");new Worker(new URL("./worker-1.js",import.meta.url));["_astro/Select.js"]`;
  test("static imports run before the script, the rest come later", () => {
    expect(listStaticImports(code)).toEqual([
      "_astro/react.js",
      "_astro/runtime.js",
    ]);
    expect(listLaterFiles(code)).toEqual([
      "_astro/Tool.js",
      "_astro/worker-1.js",
      "_astro/Select.js",
    ]);
  });
  test("follows edges once, even through a cycle", () => {
    const edges: Record<string, string[]> = { a: ["b"], b: ["a", "c"], c: [] };
    expect([...collectFiles(["a"], (f) => edges[f] ?? [])].sort()).toEqual([
      "a",
      "b",
      "c",
    ]);
  });
});

describe("budget", () => {
  const ok = { jsLoadKiB: 1, jsFirstUseKiB: 0, cssKiB: 10 };
  test("passes within it", () => {
    expect(checkBudget("none", ok)).toEqual([]);
  });
  test("names every figure over", () => {
    const problems = checkBudget("compress", {
      jsLoadKiB: 9,
      jsFirstUseKiB: 200,
      cssKiB: 10,
    });
    expect(problems).toHaveLength(2);
    expect(problems[0]).toContain("JS at load");
    expect(problems[1]).toContain("JS on first use");
  });
  test("a page without a tool may not load tool code later", () => {
    expect(checkBudget("none", { ...ok, jsFirstUseKiB: 1 })).toHaveLength(1);
  });
});
