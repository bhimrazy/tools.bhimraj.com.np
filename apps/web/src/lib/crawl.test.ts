import { expect, test } from "bun:test";
import { formPath, presets } from "@tools/presets";
import { formatRobots, formatSitemap, listSitePaths } from "./crawl";

const origin = new URL("https://example.test");

test("the sitemap lists home, the tool and every form page, once", () => {
  const xml = formatSitemap(listSitePaths(), origin);
  const locs = [...xml.matchAll(/<loc>([^<]+)<\/loc>/g)].map((m) => m[1]);
  expect(locs).toContain("https://example.test/");
  expect(locs).toContain("https://example.test/compress-image");
  expect(locs).toContain("https://example.test/forms");
  for (const p of presets)
    expect(locs).toContain(`https://example.test${formPath(p)}`);
  expect(new Set(locs).size).toBe(locs.length);
  expect(xml).not.toContain("lastmod");
});

test("sitemap escapes XML characters in URLs", () => {
  expect(formatSitemap(["/a?x=1&y=2"], origin)).toContain("/a?x=1&amp;y=2");
});

test("robots allows crawling and points at the sitemap", () => {
  const txt = formatRobots(origin);
  expect(txt).toContain("Allow: /");
  expect(txt).toContain("Sitemap: https://example.test/sitemap.xml\n");
});
