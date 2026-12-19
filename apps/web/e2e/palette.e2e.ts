import { expect, test, type Page } from "@playwright/test";

const PALETTES = ["marigold", "pistachio", "sun-and-ink"] as const;

// Text on its background needs 4.5:1; borders, icons and large figures need 3:1 (WCAG 1.4.3, 1.4.11).
const TEXT: [string, string][] = [
  ["ink", "paper"],
  ["ink-2", "paper"],
  ["ink", "surface"],
  ["ink-2", "surface"],
  ["ink", "sunk"],
  ["ink-2", "sunk"],
  ["ink", "tool"],
  ["ink-2", "tool"],
  ["on-hero", "hero"],
  ["on-accent", "accent"],
  ["on-band", "band"],
  ["on-band-muted", "band"],
  ["ink", "tint-np"],
  ["tint-np-ink", "tint-np"],
  ["ink", "tint-us"],
  ["tint-us-ink", "tint-us"],
  ["ink", "tint-bd"],
  ["tint-bd-ink", "tint-bd"],
  ["status-bad", "paper"],
  ["status-bad", "surface"],
  ["status-bad", "sunk"],
];
const UI: [string, string][] = [
  ["line-strong", "paper"],
  ["line-strong", "sunk"],
  ["line-strong", "tool"],
  ["focus", "paper"],
  ["focus", "sunk"],
  ["signal", "paper"],
];

/** Each token resolved to sRGB by the browser, through a probe element. */
function readColours(page: Page, names: string[]) {
  return page.evaluate((list) => {
    const probe = document.createElement("i");
    document.body.append(probe);
    const out: Record<string, number[]> = {};
    for (const n of list) {
      probe.style.color = `var(--color-${n})`;
      const m = getComputedStyle(probe).color.match(/[\d.]+/g)!;
      out[n] = m.slice(0, 3).map(Number);
    }
    probe.remove();
    return out;
  }, names);
}

function luminance([r, g, b]: number[]) {
  const c = [r, g, b].map((v) => {
    const s = v! / 255;
    return s <= 0.04045 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * c[0]! + 0.7152 * c[1]! + 0.0722 * c[2]!;
}

function contrast(a: number[], b: number[]) {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (hi! + 0.05) / (lo! + 0.05);
}

for (const palette of PALETTES)
  for (const mode of ["light", "dark"] as const)
    test(`${palette} ${mode}: every text and border pair has enough contrast`, async ({
      page,
    }) => {
      await page.emulateMedia({ colorScheme: mode });
      await page.addInitScript(
        (p) => localStorage.setItem("palette", p),
        palette,
      );
      await page.goto("/forms");
      expect(
        await page.evaluate(() =>
          document.documentElement.getAttribute("data-palette"),
        ),
      ).toBe(palette);
      const names = [...new Set([...TEXT, ...UI].flat())];
      const c = await readColours(page, names);
      const low: string[] = [];
      for (const [fg, bg] of TEXT) {
        const r = contrast(c[fg]!, c[bg]!);
        if (r < 4.5) low.push(`${fg} on ${bg}: ${r.toFixed(2)}`);
      }
      for (const [fg, bg] of UI) {
        const r = contrast(c[fg]!, c[bg]!);
        if (r < 3) low.push(`${fg} on ${bg}: ${r.toFixed(2)}`);
      }
      expect(low).toEqual([]);
    });

test("a chosen palette is applied before first paint and kept across reloads", async ({
  page,
}) => {
  await page.emulateMedia({ colorScheme: "light" });
  // What <html> carries when the document is parsed, before the footer island or anything paints.
  await page.addInitScript(() => {
    document.addEventListener("DOMContentLoaded", () => {
      const w = window as unknown as { atLoad: [string | null, string] };
      w.atLoad = [
        document.documentElement.getAttribute("data-palette"),
        getComputedStyle(document.documentElement)
          .getPropertyValue("--color-hero")
          .trim(),
      ];
    });
  });
  await page.goto("/");
  const atLoad = () =>
    page.evaluate(
      () => (window as unknown as { atLoad: [string | null, string] }).atLoad,
    );
  // With nothing saved, marigold applies and nothing is stored.
  expect(await atLoad()).toEqual(["marigold", "#f4b23e"]);

  const group = page.getByRole("radiogroup", { name: "Colours" });
  await expect(group.getByRole("radio", { name: "Marigold" })).toBeChecked();
  await group.getByRole("radio", { name: "Pistachio" }).click();
  await expect(group.getByRole("radio", { name: "Pistachio" })).toBeChecked();
  expect(await page.evaluate(() => localStorage.getItem("palette"))).toBe(
    "pistachio",
  );

  await page.reload();
  expect(await atLoad()).toEqual(["pistachio", "#b8d98f"]);
  await expect(group.getByRole("radio", { name: "Pistachio" })).toBeChecked();

  // Another page keeps it, and dark mode uses the palette's own dark colours.
  await page.emulateMedia({ colorScheme: "dark" });
  await page.goto("/compress-image");
  expect(await atLoad()).toEqual(["pistachio", "#b8d98f"]);
  expect(
    await page.evaluate(() => getComputedStyle(document.body).backgroundColor),
  ).toBe("rgb(18, 23, 18)");
  await expect(
    page.locator('meta[name="theme-color"]').first(),
  ).toHaveAttribute("content", "#121712");

  // Keyboard: one Tab stop, arrows choose; End reaches the last, Home goes back to the default.
  await group.getByRole("radio", { name: "Pistachio" }).focus();
  await page.keyboard.press("ArrowRight");
  await expect(group.getByRole("radio", { name: "Sun and ink" })).toBeChecked();
  await expect(group.getByRole("radio", { name: "Sun and ink" })).toBeFocused();
  expect(
    await page.evaluate(() =>
      document.documentElement.getAttribute("data-palette"),
    ),
  ).toBe("sun-and-ink");
  await page.keyboard.press("Home");
  await expect(group.getByRole("radio", { name: "Marigold" })).toBeChecked();
  expect(await page.evaluate(() => localStorage.getItem("palette"))).toBeNull();
});

test("a saved value that is not a palette falls back to marigold", async ({
  page,
}) => {
  await page.addInitScript(() => localStorage.setItem("palette", "neon"));
  await page.goto("/");
  expect(
    await page.evaluate(() =>
      document.documentElement.getAttribute("data-palette"),
    ),
  ).toBe("marigold");
});

test("without JavaScript the palette picker stays hidden and marigold applies", async ({
  browser,
}) => {
  const context = await browser.newContext({ javaScriptEnabled: false });
  const page = await context.newPage();
  await page.goto("/");
  await expect(page.getByRole("radiogroup", { name: "Colours" })).toBeHidden();
  expect(
    await page.evaluate(() =>
      getComputedStyle(document.documentElement)
        .getPropertyValue("--color-hero")
        .trim(),
    ),
  ).toBe("#f4b23e");
  await context.close();
});
