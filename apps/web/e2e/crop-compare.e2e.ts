import {
  expect,
  type Locator,
  type Page,
  type TestInfo,
  test,
} from "@playwright/test";
import { decodeImage, makeImage } from "./images";
import { downloadResult, pickFile, watchPage } from "./page";

/** Red left half, blue right half: which colour lands at a point tells where the crop came from. */
const isRed = ([r, , b]: number[]) => r! > 150 && b! < 100;
const isBlue = ([r, , b]: number[]) => b! > 150 && r! < 100;
// 3000 × 2000 to 300 × 350: the centre crop shows the red/blue edge at x = 150; a frame at the
// left edge moves it to x = 262. So x = 225 is blue from the centre and red from the left.
const PROBE: [number, number] = [225, 175];

async function openPhoto(page: Page) {
  await page.goto("/forms/np/psc/lok-sewa-application#photo");
  const photo = page.locator("section#photo");
  await pickFile(
    photo,
    await makeImage(page, {
      name: "halves.jpg",
      width: 3000,
      height: 2000,
      kind: "halves",
    }),
  );
  return photo;
}

/** Applies the moved frame, downloads the new file and checks it was cut from the left. */
async function expectLeftCrop(page: Page, photo: Locator, testInfo: TestInfo) {
  await expect(photo.getByText("Crop changed")).toBeVisible();
  // The file made from the centre is gone until the new crop is used.
  await expect(photo.getByRole("link", { name: /^Download/ })).toHaveCount(0);
  await page
    .getByRole("button", { name: "Use this crop" })
    .filter({ visible: true })
    .first()
    .click();
  const moved = await downloadResult(page, testInfo, photo);
  const out = await decodeImage(page, moved.buffer, [PROBE]);
  expect([out.width, out.height]).toEqual([300, 350]);
  expect(isRed(out.pixels[0]!)).toBe(true);
  expect(moved.filename).toMatch(/-300x350-[\d.]+kb\.jpg$/);
  // Preset: floor 10 KB x 1024, cap 200 KB x 1000.
  expect(moved.buffer.length).toBeGreaterThanOrEqual(10 * 1024);
  expect(moved.buffer.length).toBeLessThanOrEqual(200_000);
}

test("moving the photo frame by keyboard crops further left, at the exact size", async ({
  page,
}, testInfo) => {
  test.setTimeout(120_000);
  const watch = watchPage(page);
  const photo = await openPhoto(page);
  const centre = await downloadResult(page, testInfo, photo);
  const before = await decodeImage(page, centre.buffer, [PROBE]);
  expect(isBlue(before.pixels[0]!)).toBe(true);

  const frame = photo.getByRole("application", { name: "Crop frame" });
  await frame.focus();
  for (let i = 0; i < 4; i++) await frame.press("Shift+ArrowLeft");
  await expect(photo.getByRole("status").last()).toHaveText(
    "The frame is at the left edge.",
  );
  await expectLeftCrop(page, photo, testInfo);

  // Reset returns to the centre; the frame then differs from the one the file was made with.
  await photo.getByRole("button", { name: "Reset" }).click();
  await expect(photo.getByText("Crop changed")).toBeVisible();

  // A new photo starts from the centre frame, never the one moved on the last photo.
  await photo
    .getByLabel("Use another photo")
    .setInputFiles(
      await makeImage(page, { name: "next.jpg", width: 2000, height: 3000 }),
    );
  await expect(photo.getByRole("link", { name: /^Download/ })).toBeVisible({
    timeout: 60_000,
  });
  await expect(photo.getByText("Crop changed")).toHaveCount(0);
  await expect(photo.getByRole("button", { name: "Reset" })).toBeDisabled();
  expect(watch.problems).toEqual([]);
});

test("dragging the frame with a pointer moves the crop", async ({
  page,
}, testInfo) => {
  test.setTimeout(120_000);
  const photo = await openPhoto(page);
  await expect(photo.getByRole("link", { name: /^Download/ })).toBeVisible({
    timeout: 60_000,
  });
  // On a phone the result scrolls into view under the frame; bring the frame back first.
  await expect(photo.locator("#photo-result-heading")).toBeFocused();
  const frame = photo.getByRole("application", { name: "Crop frame" });
  await frame.scrollIntoViewIfNeeded();
  await expect
    .poll(async () => {
      const a = (await frame.boundingBox())!.y;
      await page.waitForTimeout(100);
      return a === (await frame.boundingBox())!.y;
    })
    .toBe(true);
  const box = (await frame.boundingBox())!;
  const y = box.y + box.height / 2;
  await page.mouse.move(box.x + box.width / 2, y);
  await page.mouse.down();
  await page.mouse.move(box.x + box.width * 0.3, y, { steps: 8 });
  await page.mouse.move(box.x, y, { steps: 8 });
  await page.mouse.up();
  await expectLeftCrop(page, photo, testInfo);

  // The page holds a smaller copy of this 3000 px photo, and the compare view says so.
  await photo.getByRole("button", { name: "Compare" }).click();
  await expect(photo.getByText("Original (preview)")).toBeVisible();
});

test("a tap beside the frame moves it there", async ({ page }, testInfo) => {
  test.setTimeout(120_000);
  const photo = await openPhoto(page);
  await expect(photo.getByRole("link", { name: /^Download/ })).toBeVisible({
    timeout: 60_000,
  });
  const frame = photo.getByRole("application", { name: "Crop frame" });
  const box = (await frame.boundingBox())!;
  await frame.click({ position: { x: box.width * 0.04, y: box.height / 2 } });
  await expectLeftCrop(page, photo, testInfo);
});

test("Compare shows original and ours behind a toggle, and its slider answers keys", async ({
  page,
}) => {
  test.setTimeout(120_000);
  const watch = watchPage(page);
  await page.goto("/compress-image");
  await pickFile(
    page,
    await makeImage(page, { name: "shot.jpg", width: 1600, height: 1200 }),
  );
  const compare = page.getByRole("button", { name: "Compare" });
  await expect(compare).toBeVisible({ timeout: 60_000 });
  const slider = page.getByRole("slider", {
    name: "Compare original and ours",
  });
  await expect(slider).toHaveCount(0);

  await compare.click();
  await expect(compare).toHaveAttribute("aria-pressed", "true");
  await expect(slider).toHaveAttribute(
    "aria-valuetext",
    "Showing 50% original",
  );
  // Real figures under each side: the original's size and pixels, then ours.
  await expect(page.getByText(/^[\d.]+ [KM]B · 1600 × 1200$/)).toBeVisible();
  await expect(
    page
      .getByText(/^[\d.]+ KB · \d+ × \d+$/)
      .filter({ hasNotText: "1600 × 1200" }),
  ).toBeVisible();

  await slider.focus();
  await slider.press("ArrowRight");
  await expect(slider).toHaveAttribute(
    "aria-valuetext",
    "Showing 51% original",
  );
  await slider.press("Home");
  await expect(slider).toHaveAttribute("aria-valuetext", "Showing 0% original");

  const zoom = page.getByRole("button", { name: "Zoom 2×" });
  await zoom.click();
  await expect(zoom).toHaveAttribute("aria-pressed", "true");

  await compare.click();
  await expect(slider).toHaveCount(0);
  expect(watch.problems).toEqual([]);
});

test("Compare appears without motion when reduced motion is asked for", async ({
  page,
}) => {
  test.setTimeout(120_000);
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.goto("/forms/np/psc/lok-sewa-application#signature");
  const signature = page.locator("section#signature");
  await pickFile(
    signature,
    await makeImage(page, { name: "sign.jpg", width: 1200, height: 320 }),
  );
  await signature.getByRole("button", { name: "Compare" }).click({
    timeout: 60_000,
  });
  const slider = signature.getByRole("slider", {
    name: "Compare original and ours",
  });
  await expect(slider).toBeAttached();
  const durations = await slider.evaluate((el) => {
    const times: string[] = [];
    for (let n: Element | null = el; n; n = n.parentElement) {
      const s = getComputedStyle(n);
      times.push(s.animationDuration, s.transitionDuration);
    }
    return times;
  });
  expect(
    durations.every((t) => t.split(",").every((v) => parseFloat(v) === 0)),
  ).toBe(true);
});
