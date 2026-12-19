import { expect, test, type Page } from "@playwright/test";
import { makeImage } from "./images";
import { pickFile } from "./page";

// Behaviour a phone feels: no layout shift, one worker that goes away, no leaked object URLs,
// only the font files a page's text needs, and feedback while the tool's code loads. The
// service worker is blocked so every request is the page's own and timings are the network's.
test.use({ serviceWorkers: "block" });

const PAGES = [
  "/",
  "/compress-image",
  "/forms",
  "/forms/np/psc/lok-sewa-application",
  "/forms/us/state-dept/dv-lottery-entry",
  "/forms/bd/teletalk/job-application",
  "/guides/provincial-lok-sewa-photo-size",
];

for (const path of PAGES) {
  test(`${path} loads without layout shift`, async ({ page }) => {
    await page.addInitScript(() => {
      const w = window as unknown as { shift: number };
      w.shift = 0;
      new PerformanceObserver((list) => {
        for (const e of list.getEntries() as unknown as {
          value: number;
          hadRecentInput: boolean;
        }[])
          if (!e.hadRecentInput) w.shift += e.value;
      }).observe({ type: "layout-shift", buffered: true });
    });
    await page.goto(path);
    await page.waitForLoadState("networkidle");
    await page.waitForTimeout(500);
    const shift = await page.evaluate(
      () => (window as unknown as { shift: number }).shift,
    );
    expect(shift).toBeLessThan(0.1);
  });
}

/** Font files a page asks for, as "<family>-<subset>" (hash and extension dropped). */
async function fontsRequestedBy(page: Page, path: string) {
  const fonts = new Set<string>();
  page.on("request", (r) => {
    const m = new URL(r.url()).pathname.match(
      /\/_astro\/(.+?)-wght-normal\.[\w-]+\.woff2$/,
    );
    if (m) fonts.add(m[1]!);
  });
  await page.goto(path);
  await page.waitForLoadState("networkidle");
  return [...fonts].sort();
}

test.describe("fonts", () => {
  test("a Latin-only page loads one font file", async ({ page }) => {
    expect(await fontsRequestedBy(page, "/compress-image")).toEqual([
      "onest-latin",
    ]);
    expect(
      await fontsRequestedBy(
        await page.context().newPage(),
        "/forms/us/state-dept/dv-lottery-entry",
      ),
    ).toEqual(["onest-latin"]);
  });

  test("Devanagari and Bengali files load only where those scripts are shown", async ({
    page,
  }) => {
    const lokSewa = await fontsRequestedBy(
      page,
      "/forms/np/psc/lok-sewa-application",
    );
    expect(lokSewa).toContain("noto-sans-devanagari-devanagari");
    expect(lokSewa.join()).not.toContain("bengali");
    expect(lokSewa).not.toContain("noto-sans-devanagari-latin");

    const teletalk = await fontsRequestedBy(
      await page.context().newPage(),
      "/forms/bd/teletalk/job-application",
    );
    expect(teletalk).toContain("noto-sans-bengali-bengali");
    expect(teletalk.join()).not.toContain("devanagari");
    expect(teletalk).not.toContain("noto-sans-bengali-latin");
  });

  test("the home page never fetches a script font's Latin subset", async ({
    page,
  }) => {
    const home = await fontsRequestedBy(page, "/");
    expect(home).toContain("onest-latin");
    expect(home.filter((f) => /^noto-.*-latin/.test(f))).toEqual([]);
  });
});

/** Dedicated workers alive now and the most that were alive together. */
function watchWorkers(page: Page) {
  const state = { peak: 0 };
  page.on("worker", (w) => {
    state.peak = Math.max(state.peak, page.workers().length);
    void w;
  });
  return state;
}

test("jobs share one worker that goes away after idle, and leak no object URLs", async ({
  page,
}) => {
  test.setTimeout(120_000);
  await page.addInitScript(() => {
    const live = new Set<string>();
    const make = URL.createObjectURL.bind(URL);
    const revoke = URL.revokeObjectURL.bind(URL);
    URL.createObjectURL = (o) => {
      const url = make(o);
      live.add(url);
      return url;
    };
    URL.revokeObjectURL = (url) => {
      live.delete(url);
      revoke(url);
    };
    (window as unknown as { liveUrls: () => number }).liveUrls = () =>
      live.size;
  });
  const workers = watchWorkers(page);
  await page.goto("/compress-image");
  const liveUrls = () =>
    page.evaluate(() =>
      (window as unknown as { liveUrls: () => number }).liveUrls(),
    );

  const counts: number[] = [];
  for (const stem of ["first", "second", "third", "fourth"]) {
    // The input stays the same while its label changes ("Choose…", then "Use another…").
    await page.locator('input[type="file"]').setInputFiles(
      await makeImage(page, {
        name: `${stem}.jpg`,
        width: 2400,
        height: 1800,
      }),
    );
    await expect(
      page.getByRole("link", { name: /^Download/ }).first(),
    ).toHaveAttribute("download", new RegExp(`^${stem}-`), {
      timeout: 60_000,
    });
    counts.push(await liveUrls());
  }
  expect(workers.peak).toBeLessThanOrEqual(1);
  expect(counts[3]!).toBeLessThanOrEqual(counts[0]!);

  // The worker is stopped about 5 s after the last job.
  await expect.poll(() => page.workers().length, { timeout: 20_000 }).toBe(0);
});

test("a photo picked before the tool's code arrives shows a status, then is processed", async ({
  page,
}) => {
  test.setTimeout(60_000);
  let release!: () => void;
  const held = new Promise<void>((r) => (release = r));
  await page.route(/\/_astro\/compress-tool-hydrate\./, async (route) => {
    await held;
    await route.continue();
  });
  await page.goto("/compress-image");
  await pickFile(
    page,
    await makeImage(page, { name: "early.jpg", width: 1600, height: 1200 }),
  );
  await expect(
    page.locator("[data-island-status]", { hasText: "Opening your photo" }),
  ).toBeVisible();

  release();
  await expect(
    page.getByRole("link", { name: /^Download/ }).first(),
  ).toHaveAttribute("download", /^early-/, { timeout: 30_000 });
  await expect(
    page.locator("[data-island-status]", { hasText: "Opening your photo" }),
  ).toBeHidden();
});
