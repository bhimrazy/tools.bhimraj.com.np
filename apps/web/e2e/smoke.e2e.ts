import { expect, test } from "@playwright/test";
import { watchPage } from "./page";

const pages = [
  {
    path: "/",
    title: /^Photo and signature resizer for forms · Tools by Bhimraj$/,
    canonical: "/",
  },
  {
    path: "/compress-image",
    title: /^Compress image to KB/,
    canonical: "/compress-image",
  },
  {
    path: "/forms",
    title: /^Photo and signature sizes for online forms · Tools/,
    canonical: "/forms",
  },
  {
    path: "/forms/np/psc/lok-sewa-application",
    title: /^Lok Sewa photo and signature size · Tools/,
    canonical: "/forms/np/psc/lok-sewa-application",
  },
];

for (const p of pages) {
  test(`${p.path} renders with title and canonical`, async ({ page }) => {
    const { problems } = watchPage(page);
    const res = await page.goto(p.path);
    expect(res?.status()).toBe(200);
    await expect(page).toHaveTitle(p.title);
    await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
    const canonical = new URL(
      (await page.locator('link[rel="canonical"]').getAttribute("href")) ?? "",
    );
    expect(canonical.protocol).toBe("https:");
    expect(canonical.pathname).toBe(p.canonical);
    expect(problems).toEqual([]);
  });
}

test("tool pages show the upload control", async ({ page }) => {
  await page.goto("/compress-image");
  await expect(page.getByLabel(/^Choose/)).toBeAttached();
  await expect(page.getByLabel("Size limit (KB)")).toHaveValue("100");
});

test("unknown path serves the 404 page", async ({ page }) => {
  const { problems } = watchPage(page);
  const res = await page.goto("/no-such-page");
  expect(res?.status()).toBe(404);
  await expect(page).toHaveTitle(/^Page not found/);
  await expect(
    page.getByRole("heading", { name: "Page not found" }),
  ).toBeVisible();
  await expect(page.locator('link[rel="canonical"]')).toHaveCount(0);
  expect(problems.filter((p) => !p.includes("404"))).toEqual([]);
});

test("the forms page lists every form and each link resolves", async ({
  page,
  request,
}) => {
  await page.goto("/forms");
  const hrefs = await page
    .locator("main a[data-form-path]")
    .evaluateAll((els) => els.map((e) => e.getAttribute("href") ?? ""));
  expect(hrefs.length).toBeGreaterThanOrEqual(3);
  for (const href of hrefs)
    expect((await request.get(href)).status(), href).toBe(200);
  const nav = page.getByRole("banner").getByRole("link", { name: /^Forms/ });
  await expect(nav).toHaveAttribute("href", "/forms");
});

test("form pages and the tool link to each other", async ({ page }) => {
  await page.goto("/forms/bd/teletalk/job-application");
  await expect(page).toHaveTitle(/300×300 and 300×80 px/);
  await page
    .getByRole("link", { name: "Enter your own size rule" })
    .first()
    .click();
  await expect(page).toHaveURL(/\/compress-image#custom$/);
  await page.getByRole("link", { name: "Teletalk" }).first().click();
  await expect(page).toHaveURL(/\/forms\/bd\/teletalk\/job-application$/);
});

test("the header name reads Tools by Bhimraj", async ({ page }) => {
  await page.goto("/");
  await expect(
    page.getByRole("banner").getByRole("link", { name: /Tools by Bhimraj/ }),
  ).toBeVisible();
  const text = await page.locator("header .lockup").first().textContent();
  expect(text).toContain("Tools by Bhimraj");
});
