import { expect, test, type Page } from "@playwright/test";
import { makeImage } from "./images";
import { downloadResult, pickFile } from "./page";

/** Polls `check` in the page until it is true (waitForFunction doesn't await a promise). */
const waitInPage = (page: Page, check: () => Promise<boolean>) =>
  expect.poll(() => page.evaluate(check), { timeout: 20_000 }).toBe(true);

/** Waits until the worker controls the page and has stored the whole app shell. */
const waitForWorker = (page: Page) =>
  waitInPage(page, async () => {
    const registration = await navigator.serviceWorker.getRegistration();
    const name = (await caches.keys()).find((k) =>
      k.startsWith("tools-shell-"),
    );
    if (!registration?.active || !navigator.serviceWorker.controller || !name)
      return false;
    const stored = await (await caches.open(name)).keys();
    return stored.length >= 40;
  });

test("after one visit the tool loads and a full compress runs with no network", async ({
  page,
  context,
}, testInfo) => {
  await page.goto("/compress-image");
  await waitForWorker(page);

  await context.setOffline(true);
  await page.goto("/compress-image");
  await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
  const photo = await makeImage(page, {
    name: "offline.jpg",
    width: 1600,
    height: 1200,
  });
  await pickFile(page, photo);
  const { buffer } = await downloadResult(page, testInfo);
  expect(buffer.length).toBeGreaterThan(0);

  await page.goto("/forms/np/psc/lok-sewa-application");
  await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
  await page.goto("/");
  await expect(page.getByRole("heading", { level: 1 })).toBeVisible();

  // A page that was never stored gets the small offline page, not the browser's error.
  await page.goto("/never-visited");
  await expect(
    page.getByRole("heading", { name: "You're offline" }),
  ).toBeVisible();
});

test("a new worker waiting shows Update ready; Reload switches to it", async ({
  page,
}) => {
  await page.goto("/");
  await waitForWorker(page);
  await expect(page.getByText("Update ready")).toBeHidden();

  // A different script URL under the same scope is an update, as a new deploy would be.
  await page.evaluate(() =>
    navigator.serviceWorker.register("/sw.js?next", { scope: "/" }),
  );
  await expect(page.getByText("Update ready")).toBeVisible({ timeout: 20_000 });

  await Promise.all([
    page.waitForEvent("load"),
    page.getByRole("button", { name: "Reload" }).click(),
  ]);
  await page.waitForFunction(
    async () =>
      (
        await navigator.serviceWorker.getRegistration()
      )?.active?.scriptURL.endsWith("/sw.js?next"),
    null,
    { timeout: 20_000 },
  );
});

test("the update bar waits while a tool holds a file", async ({
  page,
}, testInfo) => {
  await page.goto("/compress-image");
  await waitForWorker(page);
  const photo = await makeImage(page, {
    name: "busy.jpg",
    width: 800,
    height: 600,
  });
  await pickFile(page, photo);
  await downloadResult(page, testInfo);

  await page.evaluate(() =>
    navigator.serviceWorker.register("/sw.js?next", { scope: "/" }),
  );
  await page.waitForFunction(
    async () =>
      Boolean((await navigator.serviceWorker.getRegistration())?.waiting),
    null,
    { timeout: 20_000 },
  );
  await expect(page.getByText("Update ready")).toBeHidden();
});

/** Posts `file` to the share target the way the phone's share sheet does. */
async function share(
  page: Page,
  file: { b64: string; name: string; type: string },
) {
  await page.evaluate(({ b64, name, type }) => {
    const bytes = Uint8Array.from(atob(b64), (c) => c.charCodeAt(0));
    const transfer = new DataTransfer();
    transfer.items.add(new File([bytes], name, { type }));
    const form = document.createElement("form");
    form.method = "POST";
    form.enctype = "multipart/form-data";
    form.action = "/share-target";
    const input = document.createElement("input");
    input.type = "file";
    input.name = "file";
    input.files = transfer.files;
    form.append(input);
    document.body.append(form);
    form.submit();
  }, file);
}

test("a shared photo is kept on the device and used only after a tap", async ({
  page,
}, testInfo) => {
  await page.goto("/compress-image");
  await waitForWorker(page);
  const photo = await makeImage(page, {
    name: "shared.jpg",
    width: 1200,
    height: 900,
  });

  await Promise.all([
    page.waitForURL(/\/compress-image\?file=1/),
    share(page, {
      b64: photo.buffer.toString("base64"),
      name: photo.name,
      type: photo.mimeType,
    }),
  ]);
  // Offered, not run: no preview, no result, no download until the tap.
  await expect(page.getByText("shared.jpg")).toBeVisible();
  await page.waitForTimeout(1000);
  await expect(page.getByRole("link", { name: /^Download/ })).toHaveCount(0);

  await page.getByRole("button", { name: "Use this photo" }).click();
  const { filename } = await downloadResult(page, testInfo);
  expect(filename).toContain("shared");
});

test("a shared photo can be refused", async ({ page }) => {
  await page.goto("/compress-image");
  await waitForWorker(page);
  const photo = await makeImage(page, {
    name: "no.jpg",
    width: 800,
    height: 600,
  });
  await Promise.all([
    page.waitForURL(/\/compress-image\?file=1/),
    share(page, {
      b64: photo.buffer.toString("base64"),
      name: photo.name,
      type: photo.mimeType,
    }),
  ]);
  await page.getByRole("button", { name: "Not this one" }).click();
  await expect(
    page.getByRole("button", { name: "Use this photo" }),
  ).toHaveCount(0);
  await expect(page.getByRole("link", { name: /^Download/ })).toHaveCount(0);
});

test("something that is not an image opens the tool empty", async ({
  page,
}) => {
  await page.goto("/compress-image");
  await waitForWorker(page);
  await page.evaluate(() => {
    const transfer = new DataTransfer();
    transfer.items.add(new File(["hello"], "note.txt", { type: "text/plain" }));
    const form = document.createElement("form");
    form.method = "POST";
    form.enctype = "multipart/form-data";
    form.action = "/share-target";
    const input = document.createElement("input");
    input.type = "file";
    input.name = "file";
    input.files = transfer.files;
    form.append(input);
    document.body.append(form);
    form.submit();
  });
  await page.waitForURL((u) => u.pathname === "/compress-image" && !u.search);
  await expect(page.getByRole("link", { name: /^Download/ })).toHaveCount(0);
});

test("the kill switch removes the worker and every cache", async ({ page }) => {
  await page.goto("/compress-image");
  await waitForWorker(page);

  // A page with no script of ours, so nothing registers the worker again behind the test.
  await page.goto("/robots.txt");
  await page.evaluate(() =>
    navigator.serviceWorker.register("/sw-kill.js", { scope: "/" }),
  );
  await expect
    .poll(
      () =>
        page
          .evaluate(async () => ({
            registrations: (await navigator.serviceWorker.getRegistrations())
              .length,
            caches: (await caches.keys()).length,
          }))
          .catch(() => null),
      { timeout: 20_000 },
    )
    .toEqual({ registrations: 0, caches: 0 });
  // The worker reloads its pages as it goes; once that settles nothing controls this one.
  await expect
    .poll(
      () =>
        page
          .evaluate(() => navigator.serviceWorker.controller === null)
          .catch(() => false),
      { timeout: 20_000 },
    )
    .toBe(true);
});

test("the worker and its kill switch are served uncached, and the manifest takes shares", async ({
  request,
}) => {
  for (const path of ["/sw.js", "/sw-kill.js"]) {
    const res = await request.get(path);
    expect(res.status()).toBe(200);
    expect(res.headers()["cache-control"]).toBe("no-cache");
    expect(res.headers()["content-security-policy"]).toContain(
      "connect-src 'self'",
    );
  }
  const manifest = await (await request.get("/manifest.webmanifest")).json();
  expect(manifest.share_target).toMatchObject({
    method: "POST",
    action: "/share-target",
  });
  expect(manifest.shortcuts.map((s: { url: string }) => s.url)).toContain(
    "/forms/np/psc/lok-sewa-application",
  );
  for (const s of JSON.stringify(manifest).match(/https?:\/\/[^"]+/g) ?? [])
    throw new Error(`manifest has an absolute URL: ${s}`);
});

test("every iOS startup image is linked and resolves", async ({
  page,
  request,
}) => {
  await page.goto("/");
  const links = await page
    .locator('link[rel="apple-touch-startup-image"]')
    .evaluateAll((els) =>
      els.map((e) => ({
        href: e.getAttribute("href")!,
        media: e.getAttribute("media")!,
      })),
    );
  expect(links).toHaveLength(50);
  expect(new Set(links.map((l) => l.media)).size).toBe(links.length);
  for (const { href } of links) {
    const res = await request.get(href);
    expect(res.status(), href).toBe(200);
    expect(res.headers()["content-type"]).toContain("image/png");
  }
});

test("the footer credits the author with a safe link", async ({ page }) => {
  await page.goto("/");
  const link = page.getByRole("link", { name: "Bhimraj Yadav" });
  await expect(link).toHaveAttribute("href", /^https:\/\/[^/]+\/?$/);
});

/** What Chrome fires when the app can be installed. */
const offerInstall = (page: Page) =>
  page.evaluate(() => {
    const event = new Event("beforeinstallprompt", { cancelable: true });
    Object.assign(event, {
      prompt: async () => {},
      userChoice: new Promise(() => {}),
    });
    window.dispatchEvent(event);
  });

test("Install shows only once a worker controls the page", async ({ page }) => {
  const install = page.getByRole("button", { name: "Install app" });
  await page.goto("/compress-image");
  await offerInstall(page);
  await waitForWorker(page);
  await expect(install).toBeVisible();
});
