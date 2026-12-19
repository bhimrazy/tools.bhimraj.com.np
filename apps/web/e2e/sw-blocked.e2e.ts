import { expect, test } from "@playwright/test";

// Without a worker the install prompt must not be offered: an installed app's share would then
// upload the photo to the host instead of keeping it on the device.
test.use({ serviceWorkers: "block" });

test("with no worker controlling the page, Install stays hidden", async ({
  page,
}) => {
  await page.goto("/compress-image");
  await page.evaluate(() => {
    const event = new Event("beforeinstallprompt", { cancelable: true });
    window.dispatchEvent(event);
  });
  await page.waitForTimeout(500);
  await expect(page.getByRole("button", { name: "Install app" })).toBeHidden();
});
