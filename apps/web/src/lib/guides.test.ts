import { expect, test } from "bun:test";
import { Glob } from "bun";
import { formsIndexPath, getPreset } from "@tools/presets";
import { listSitePaths } from "./crawl";
import {
  guidePath,
  guideSchema,
  guidesIndexPath,
  MAX_DESCRIPTION,
  toIsoDate,
} from "./guides";

const valid = {
  title: "A guide",
  description: "Short and plain.",
  publishedAt: "2026-12-19",
  updatedAt: "2026-12-20",
  sources: [{ url: "https://example.gov.np/", checkedAt: "2026-12-19" }],
};

test("guide routes are built in one place", () => {
  expect(guidesIndexPath).toBe("/guides");
  expect(guidePath("a-guide")).toBe("/guides/a-guide");
});

test("a valid guide parses, with dates read as dates", () => {
  const data = guideSchema.parse(valid);
  expect(toIsoDate(data.updatedAt)).toBe("2026-12-20");
  expect(data.forms).toEqual([]);
  expect(data.faq).toEqual([]);
});

test("a description over the snippet length is refused", () => {
  const ok = "x".repeat(MAX_DESCRIPTION);
  expect(guideSchema.safeParse({ ...valid, description: ok }).success).toBe(
    true,
  );
  expect(
    guideSchema.safeParse({ ...valid, description: `${ok}x` }).success,
  ).toBe(false);
});

test("a guide needs a source, and sources are https with a checked date", () => {
  expect(guideSchema.safeParse({ ...valid, sources: [] }).success).toBe(false);
  expect(
    guideSchema.safeParse({
      ...valid,
      sources: [{ url: "http://example.gov.np/", checkedAt: "2026-12-19" }],
    }).success,
  ).toBe(false);
  expect(
    guideSchema.safeParse({
      ...valid,
      sources: [{ url: "https://example.gov.np/" }],
    }).success,
  ).toBe(false);
});

test("the sitemap lists the guides index and each guide only when there are guides", () => {
  expect(listSitePaths()).not.toContain(guidesIndexPath);
  const paths = listSitePaths(["a-guide"]);
  expect(paths).toContain("/guides");
  expect(paths).toContain("/guides/a-guide");
});

// Front matter and internal links of the real guides, read from the files.
const dir = new URL("../content/guides/", import.meta.url).pathname;
const files = [...new Glob("*.md").scanSync(dir)];

test("there is at least one guide", () => {
  expect(files.length).toBeGreaterThan(0);
});

for (const file of files) {
  test(`${file}: front matter is public-only and every internal link resolves`, async () => {
    const text = await Bun.file(dir + file).text();
    const [, front = "", body = ""] = text.split(/^---$/m);
    const keys = [...front.matchAll(/^([a-zA-Z]+):/gm)].map((m) => m[1]);
    expect(
      keys.every((k) =>
        [
          "title",
          "description",
          "publishedAt",
          "updatedAt",
          "forms",
          "sources",
          "faq",
        ].includes(k!),
      ),
    ).toBe(true);
    for (const id of front.matchAll(/^ {2}- (np|us|bd)-\S+$/gm))
      expect(getPreset(id[0].replace(/^ +- /, ""))).toBeDefined();
    const slugs = files.map((f) => f.replace(/\.md$/, ""));
    const known = new Set([...listSitePaths(slugs), formsIndexPath]);
    const links = [...body.matchAll(/\]\((\/[^)\s]*)\)/g)].map(
      (m) => m[1]!.split("#")[0],
    );
    expect(links.length).toBeGreaterThan(0);
    for (const href of links) expect(known.has(href!)).toBe(true);
    expect(body).not.toContain("style=");
  });
}
