import { expect, test } from "@playwright/test";
import { watchPage } from "./page";

const slug = "provincial-lok-sewa-photo-size";

test("/guides lists the guide and links to it", async ({ page }) => {
  const { problems } = watchPage(page);
  await page.goto("/guides");
  await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
  await page.locator(`a[data-guide-path][href="/guides/${slug}"]`).click();
  await expect(page).toHaveURL(new RegExp(`/guides/${slug}$`));
  expect(problems).toEqual([]);
});

test("a guide shows its date, sources and a working link to the form page", async ({
  page,
  request,
}) => {
  const { problems } = watchPage(page);
  await page.goto(`/guides/${slug}`);
  await expect(page).toHaveTitle(/^Pradesh Lok Sewa photo size/);
  const canonical = await page
    .locator('link[rel="canonical"]')
    .getAttribute("href");
  expect(new URL(canonical ?? "").pathname).toBe(`/guides/${slug}`);
  await expect(page.locator('meta[property="og:url"]')).toHaveAttribute(
    "content",
    canonical ?? "",
  );
  await expect(page.getByText(/Updated \d+ \w+ 2026/)).toBeVisible();

  const sources = page.getByRole("region", { name: "Sources" });
  await expect(sources.getByRole("link").first()).toBeVisible();
  await expect(sources.getByText(/Checked 19 Dec 2026/).first()).toBeVisible();

  for (const link of await page.locator("a[data-guide-tool]").all()) {
    const href = (await link.getAttribute("href")) ?? "";
    expect((await request.get(href)).status(), href).toBe(200);
  }
  await page
    .getByRole("link", { name: "Lok Sewa photo and signature size" })
    .first()
    .click();
  await expect(page).toHaveURL(/\/forms\/np\/psc\/lok-sewa-application$/);
  expect(problems).toEqual([]);
});

test("the guide has no horizontal page scroll at phone width", async ({
  page,
}) => {
  await page.setViewportSize({ width: 360, height: 800 });
  await page.goto(`/guides/${slug}`);
  const overflow = await page.evaluate(
    () =>
      document.documentElement.scrollWidth -
      document.documentElement.clientWidth,
  );
  expect(overflow).toBeLessThanOrEqual(0);
});

test("the sitemap lists the guides", async ({ request }) => {
  const xml = await (await request.get("/sitemap.xml")).text();
  expect(xml).toContain("/guides</loc>");
  expect(xml).toContain(`/guides/${slug}</loc>`);
});
