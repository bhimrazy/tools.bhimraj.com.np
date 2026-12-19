import { expect, test } from "@playwright/test";

const formPages = [
  "/forms/np/psc/lok-sewa-application",
  "/forms/us/state-dept/dv-lottery-entry",
  "/forms/bd/teletalk/job-application",
];

test("every page's footer says the site is independent", async ({ page }) => {
  for (const path of [
    "/",
    "/compress-image",
    "/forms",
    "/guides",
    ...formPages,
  ]) {
    await page.goto(path);
    await expect(page.locator("footer")).toContainText(
      "We are not part of, or endorsed by",
    );
  }
});

test("form pages and guides tell people to check the official notice", async ({
  page,
}) => {
  for (const path of [...formPages, "/guides/provincial-lok-sewa-photo-size"]) {
    await page.goto(path);
    const note = page.getByTestId("disclaimer");
    await expect(note).toBeVisible();
    await expect(note).toContainText("official notice");
    await expect(note).toContainText("independent");
  }
});
