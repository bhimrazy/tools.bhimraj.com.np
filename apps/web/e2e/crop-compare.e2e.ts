import { expect, test } from "@playwright/test";
import { decodeImage, makeImage } from "./images";
import { downloadResult, pickFile, watchPage } from "./page";

test("moving the photo frame by keyboard makes a different file of the exact size", async ({
  page,
}, testInfo) => {
  test.setTimeout(120_000);
  const watch = watchPage(page);
  await page.goto("/forms/np/psc/lok-sewa-application#photo");
  const photo = page.locator("section#photo");
  await pickFile(
    photo,
    await makeImage(page, { name: "me.jpg", width: 3000, height: 2000 }),
  );
  const centre = await downloadResult(page, testInfo, photo);

  const frame = photo.getByRole("application", { name: "Crop frame" });
  await frame.focus();
  for (let i = 0; i < 3; i++) await frame.press("Shift+ArrowLeft");
  await expect(photo.getByText("Crop changed")).toBeVisible();
  // The file made from the centre is gone until the new crop is used.
  await expect(photo.getByRole("link", { name: /^Download/ })).toHaveCount(0);

  await page
    .getByRole("button", { name: "Use this crop" })
    .filter({ visible: true })
    .first()
    .click();
  const moved = await downloadResult(page, testInfo, photo);

  expect(moved.buffer.equals(centre.buffer)).toBe(false);
  const { width, height } = await decodeImage(page, moved.buffer);
  expect([width, height]).toEqual([300, 350]);
  expect(moved.filename).toMatch(/-300x350-[\d.]+kb\.jpg$/);
  // Preset: floor 10 KB x 1024, cap 200 KB x 1000.
  expect(moved.buffer.length).toBeGreaterThanOrEqual(10 * 1024);
  expect(moved.buffer.length).toBeLessThanOrEqual(200_000);

  // Reset returns to the centre; the frame then differs from the one the file was made with.
  await photo.getByRole("button", { name: "Reset" }).click();
  await expect(photo.getByText("Crop changed")).toBeVisible();
  expect(watch.problems).toEqual([]);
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
