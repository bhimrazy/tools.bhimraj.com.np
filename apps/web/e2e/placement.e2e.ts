import { expect, type Locator, type Page, test } from "@playwright/test";
import { makeImage } from "./images";
import { pickFile } from "./page";

const PHONE = { width: 360, height: 780 };

/** True when the element sits inside the sticky phone action bar. */
const isInStickyBar = (link: Locator) =>
  link.evaluate((el) => {
    for (let n: Element | null = el; n; n = n.parentElement)
      if (getComputedStyle(n).position === "sticky") return true;
    return false;
  });

/** True when nothing (such as the sticky bar) covers the element's centre. */
const isUncovered = (el: Locator) =>
  el.evaluate((node) => {
    const r = node.getBoundingClientRect();
    const hit = document.elementFromPoint(
      r.left + r.width / 2,
      r.top + r.height / 2,
    );
    return Boolean(hit && (node === hit || node.contains(hit)));
  });

/** Counts compress jobs sent to the image worker (a preview is not one). */
async function countJobs(page: Page) {
  await page.addInitScript(() => {
    const w = window as unknown as { jobs: number };
    w.jobs = 0;
    const post = Worker.prototype.postMessage;
    Worker.prototype.postMessage = function (this: Worker, ...args: unknown[]) {
      const [msg] = args;
      if (msg && typeof msg === "object" && "options" in msg) w.jobs++;
      return Reflect.apply(post, this, args) as void;
    } as Worker["postMessage"];
  });
  return () =>
    page.evaluate(() => (window as unknown as { jobs: number }).jobs);
}

const visible = (l: Locator) => l.filter({ visible: true });

test("after a setting changes, the result never says two things at once", async ({
  page,
}) => {
  test.setTimeout(120_000);
  await page.goto("/compress-image");
  await pickFile(
    page,
    await makeImage(page, { name: "photo.jpg", width: 1600, height: 1200 }),
  );
  const verdict = page.getByRole("heading", {
    name: /^Done: .+ under your 100 KB limit$/,
  });
  await expect(verdict).toBeVisible({ timeout: 60_000 });

  // A typed limit doesn't re-run: the result stays tied to the 100 KB it was made for.
  await page.getByLabel("Size limit (KB)").fill("20");
  await expect(verdict).toBeVisible();
  await expect(
    visible(page.getByText("Settings changed")).first(),
  ).toBeVisible();
  await expect(visible(page.getByText(/Too big/))).toHaveCount(0);
  await expect(visible(page.getByText(/your 20 KB limit/))).toHaveCount(0);
  // Re-run is the main action; the old file is only a link.
  await expect(
    visible(page.getByRole("button", { name: "Make it again" })),
  ).toHaveCount(1);
  await expect(
    visible(page.getByRole("link", { name: "Download image" })),
  ).toHaveCount(0);
  await expect(
    page.getByRole("link", {
      name: "Download the file made for under 100 KB",
    }),
  ).toBeVisible();

  await visible(page.getByRole("button", { name: "Make it again" })).click();
  await expect(
    page.getByRole("heading", { name: /(Your limit is|your) 20 KB/ }),
  ).toBeVisible({ timeout: 60_000 });
  await expect(page.getByText("Settings changed")).toHaveCount(0);
  await expect(verdict).toHaveCount(0);
});

test("a size chip tapped after a result makes the file again at once", async ({
  page,
}) => {
  test.setTimeout(120_000);
  await page.goto("/compress-image");
  await pickFile(
    page,
    await makeImage(page, { name: "photo.jpg", width: 1600, height: 1200 }),
  );
  await expect(page.getByRole("heading", { name: /^Done:/ })).toBeVisible({
    timeout: 60_000,
  });
  const chip = page.getByRole("button", { name: "200 KB" });
  await chip.click();
  await expect(
    page.getByRole("heading", { name: /under your 200 KB limit$/ }),
  ).toBeVisible({ timeout: 60_000 });
  // Focus stays on the control that changed.
  await expect(chip).toBeFocused();
  await expect(page.getByText("Settings changed")).toHaveCount(0);
});

test("the size limit slider moves by keyboard and makes the file once, on release", async ({
  page,
}) => {
  test.setTimeout(120_000);
  const jobs = await countJobs(page);
  await page.goto("/compress-image");
  await pickFile(
    page,
    await makeImage(page, { name: "photo.jpg", width: 1600, height: 1200 }),
  );
  await expect(page.getByRole("heading", { name: /^Done:/ })).toBeVisible({
    timeout: 60_000,
  });
  expect(await jobs()).toBe(1);

  const slider = page.getByRole("slider", { name: "Size limit" });
  await expect(slider).toHaveAttribute("aria-valuetext", "100 KB");
  await slider.focus();
  for (let i = 0; i < 3; i++) await page.keyboard.press("ArrowRight");
  await expect(slider).toHaveAttribute("aria-valuetext", "200 KB");
  await expect(page.getByLabel("Size limit (KB)")).toHaveValue("200");

  await expect(
    page.getByRole("heading", { name: /under your 200 KB limit$/ }),
  ).toBeVisible({ timeout: 60_000 });
  // Three key presses, one new file.
  await page.waitForTimeout(1_000);
  expect(await jobs()).toBe(2);
  await expect(slider).toBeFocused();
});

test("the size meter is a reading, not a control", async ({ page }) => {
  test.setTimeout(120_000);
  await page.goto("/forms/np/psc/lok-sewa-application");
  const photo = page.locator("section#photo");
  await pickFile(
    photo,
    await makeImage(page, { name: "me.jpg", width: 1500, height: 2000 }),
  );
  await expect(photo.getByRole("heading", { name: /^Done:/ })).toBeVisible({
    timeout: 60_000,
  });
  const meter = photo.getByRole("img", {
    name: /^[\d.]+ KB\. Your limit is 10–200 KB\.$/,
  });
  await expect(meter).toBeVisible({ timeout: 60_000 });
  await expect(meter.getByRole("slider")).toHaveCount(0);
  // Not focusable: focusing it leaves focus where it was.
  const focusable = await meter.evaluate((el) => {
    (el as unknown as HTMLElement).focus?.();
    return document.activeElement === el;
  });
  expect(focusable).toBe(false);

  // The same meter on the home page, for a chosen file.
  await page.goto("/");
  await page
    .getByLabel("Choose a file")
    .setInputFiles(
      await makeImage(page, { name: "p.jpg", width: 1500, height: 2000 }),
    );
  const home = page.getByRole("img", { name: /This file is .+ now\.$/ });
  await expect(home).toBeVisible();
  await expect(home.getByRole("slider")).toHaveCount(0);
});

test("search announces one short line, not the whole list", async ({
  page,
}) => {
  await page.goto("/");
  await page
    .getByRole("searchbox", { name: "Search forms and tools" })
    .fill("lok sewa");
  const status = page.getByRole("search").getByRole("status");
  await expect(status).toHaveText("2 forms match.");
  await expect(page.locator("#search-results")).not.toHaveAttribute(
    "aria-live",
    /.*/,
  );
  await page
    .getByRole("searchbox", { name: "Search forms and tools" })
    .fill("zzqx");
  await expect(status).toHaveText("No match.");
});

test("removing the chosen file on home puts focus back on the picker", async ({
  page,
}) => {
  await page.goto("/");
  await page
    .getByLabel("Choose a file")
    .setInputFiles(
      await makeImage(page, { name: "p.jpg", width: 800, height: 1000 }),
    );
  await page.getByRole("button", { name: "Remove this file" }).click();
  await expect(page.getByLabel("Choose a file")).toBeFocused();
});

test("Use it for a form takes the image to the form and makes it there", async ({
  page,
}) => {
  test.setTimeout(120_000);
  await page.goto("/compress-image");
  await pickFile(
    page,
    await makeImage(page, { name: "me.jpg", width: 1500, height: 2000 }),
  );
  await expect(page.getByRole("heading", { name: /^Done:/ })).toBeVisible({
    timeout: 60_000,
  });
  await page.getByText("Use it for a form").click();
  await page.getByRole("link", { name: /^Lok Sewa photo/ }).click();
  await expect(page).toHaveURL(/\/forms\/np\/psc\/lok-sewa-application#photo$/);
  await expect(
    page.locator("section#photo").getByRole("heading", { name: /^Done:/ }),
  ).toBeVisible({ timeout: 60_000 });
});

test.describe("on a phone", () => {
  test.use({ viewport: PHONE });

  test("the verdict is scrolled into view and focused after a result", async ({
    page,
  }) => {
    test.setTimeout(120_000);
    await page.goto("/compress-image");
    await pickFile(
      page,
      await makeImage(page, { name: "photo.jpg", width: 3000, height: 4000 }),
    );
    const verdict = page.getByRole("heading", { name: /^Done:/ });
    await expect(verdict).toBeFocused({ timeout: 60_000 });
    await expect(verdict).toBeInViewport();
    await expect.poll(() => isUncovered(verdict)).toBe(true);

    // In a kit, the second upload's verdict too.
    await page.goto("/forms/np/psc/lok-sewa-application");
    await pickFile(
      page.locator("section#signature"),
      await makeImage(page, { name: "sign.jpg", width: 1200, height: 320 }),
    );
    const sig = page.locator("#signature-result-heading");
    await expect(sig).toBeFocused({ timeout: 60_000 });
    await expect(sig).toBeInViewport();
    await expect.poll(() => isUncovered(sig)).toBe(true);
  });

  test("a two-file form saves one file per tap from the bar", async ({
    page,
  }) => {
    test.setTimeout(120_000);
    await page.goto("/forms/np/psc/lok-sewa-application");
    await pickFile(
      page.locator("section#photo"),
      await makeImage(page, { name: "me.jpg", width: 1500, height: 2000 }),
    );
    await pickFile(
      page.locator("section#signature"),
      await makeImage(page, { name: "sign.jpg", width: 1200, height: 320 }),
    );
    await expect(page.getByText("2 of 2 files ready")).toBeVisible({
      timeout: 60_000,
    });

    const photo = visible(
      page.getByRole("link", { name: "Download photo" }),
    ).last();
    expect(await isInStickyBar(photo)).toBe(true);
    const [first] = await Promise.all([
      page.waitForEvent("download"),
      photo.click(),
    ]);
    expect(first.suggestedFilename()).toMatch(/-300x350-[\d.]+kb\.jpg$/);
    // The bar moves on to the next file once the first is saved.
    await expect(page.getByText("1 of 2 saved")).toBeVisible();

    const signature = visible(
      page.getByRole("link", { name: "Download signature" }),
    ).last();
    expect(await isInStickyBar(signature)).toBe(true);
    const [second] = await Promise.all([
      page.waitForEvent("download"),
      signature.click(),
    ]);
    expect(second.suggestedFilename()).toMatch(/-300x80-[\d.]+kb\.jpg$/);
    await expect(page.getByText("2 of 2 saved")).toBeVisible();

    // The .zip is still there, but never in the bar.
    const zip = page.getByRole("link", { name: "Download all as .zip" });
    await expect(zip).toBeVisible();
    expect(await isInStickyBar(zip)).toBe(false);
  });

  test("a slot that can't open its file says so under its header, and the bar offers the fix", async ({
    page,
  }) => {
    await page.goto("/forms/np/psc/lok-sewa-application");
    await page.locator("#signature-file").setInputFiles({
      name: "cv.pdf",
      mimeType: "application/pdf",
      buffer: Buffer.from("%PDF-1.4 not an image"),
    });
    const alert = page.locator("section#signature").getByRole("alert");
    await expect(alert).toContainText("Can't open cv.pdf");
    await expect(
      alert.getByRole("heading", { name: "Can't open this file" }),
    ).toBeFocused();
    const fix = visible(
      page.getByText("Choose another signature", { exact: true }),
    );
    await expect(fix).toHaveCount(1);
    expect(await isInStickyBar(fix)).toBe(true);
    await expect(
      visible(page.getByText("Add signature", { exact: true })),
    ).toHaveCount(0);
  });

  test("keyboard focus is never hidden under the action bar", async ({
    page,
  }) => {
    await page.goto("/forms/np/psc/lok-sewa-application");
    let reached = false;
    for (let i = 0; i < 40; i++) {
      await page.keyboard.press("Tab");
      const id = await page.evaluate(() => document.activeElement?.id ?? "");
      // A file input is drawn by the visible button it is named by.
      const shown = await page.evaluate(() => {
        const el = document.activeElement as HTMLElement | null;
        if (!el || el === document.body) return null;
        const target =
          el instanceof HTMLInputElement && el.type === "file"
            ? document.getElementById(el.getAttribute("aria-labelledby") ?? "")
            : el;
        if (!target || !target.checkVisibility()) return null;
        const r = target.getBoundingClientRect();
        if (r.width < 2 || r.height < 2) return null;
        const hit = document.elementFromPoint(
          r.left + r.width / 2,
          r.top + r.height / 2,
        );
        return {
          inView: r.top >= 0 && r.bottom <= innerHeight,
          uncovered: Boolean(hit && (target === hit || target.contains(hit))),
          name: target.textContent?.trim().slice(0, 40),
        };
      });
      if (shown)
        expect(shown, `focus ${i}: ${shown.name}`).toMatchObject({
          inView: true,
          uncovered: true,
        });
      if (id === "signature-file") {
        reached = true;
        break;
      }
    }
    expect(reached).toBe(true);
  });
});

test.describe("at 320 px", () => {
  test.use({ viewport: { width: 320, height: 640 } });

  for (const path of [
    "/",
    "/compress-image",
    "/forms",
    "/forms/np/psc/lok-sewa-application",
    "/forms/us/state-dept/dv-lottery-entry",
  ])
    test(`${path} never scrolls sideways`, async ({ page }) => {
      await page.goto(path);
      const wide = await page.evaluate(
        () =>
          document.documentElement.scrollWidth -
          document.documentElement.clientWidth,
      );
      expect(wide).toBeLessThanOrEqual(0);
    });

  test("a compress result never scrolls sideways", async ({ page }) => {
    test.setTimeout(120_000);
    await page.goto("/compress-image");
    await pickFile(
      page,
      await makeImage(page, { name: "photo.jpg", width: 1600, height: 1200 }),
    );
    await expect(page.getByRole("heading", { name: /^Done:/ })).toBeVisible({
      timeout: 60_000,
    });
    const wide = await page.evaluate(
      () =>
        document.documentElement.scrollWidth -
        document.documentElement.clientWidth,
    );
    expect(wide).toBeLessThanOrEqual(0);
  });
});
