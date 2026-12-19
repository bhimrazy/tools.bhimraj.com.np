import { expect, test, type Page } from "@playwright/test";
import { makeImage, type TestImage } from "./images";

/** Writes an entry the way `saveHandoff` does, `ageMs` old. */
async function seed(page: Page, img: TestImage, ageMs = 0) {
  await page.evaluate(
    async ({ b64, name, type, ageMs }) => {
      const bytes = Uint8Array.from(atob(b64), (c) => c.charCodeAt(0));
      const file = new File([bytes], name, { type });
      const db = await new Promise<IDBDatabase>((resolve, reject) => {
        const req = indexedDB.open("tools-handoff", 1);
        req.onupgradeneeded = () => req.result.createObjectStore("files");
        req.onsuccess = () => resolve(req.result);
        req.onerror = () => reject(req.error);
      });
      await new Promise<void>((resolve, reject) => {
        const tx = db.transaction("files", "readwrite");
        tx.objectStore("files").put({ file, at: Date.now() - ageMs }, "next");
        tx.oncomplete = () => resolve();
        tx.onerror = () => reject(tx.error);
      });
      db.close();
    },
    {
      b64: img.buffer.toString("base64"),
      name: img.name,
      type: img.mimeType,
      ageMs,
    },
  );
}

async function stored(page: Page): Promise<number> {
  return page.evaluate(
    () =>
      new Promise<number>((resolve, reject) => {
        const req = indexedDB.open("tools-handoff", 1);
        req.onupgradeneeded = () => req.result.createObjectStore("files");
        req.onsuccess = () => {
          const db = req.result;
          const count = db
            .transaction("files", "readonly")
            .objectStore("files")
            .count();
          count.onsuccess = () => {
            db.close();
            resolve(count.result);
          };
        };
        req.onerror = () => reject(req.error);
      }),
  );
}

test("a page without the flag removes a waiting file, so a later load gets nothing", async ({
  page,
}) => {
  await page.goto("/compress-image");
  const img = await makeImage(page, {
    name: "id.jpg",
    width: 600,
    height: 400,
  });
  await seed(page, img);
  expect(await stored(page)).toBe(1);

  await page.goto("/forms/np/psc/lok-sewa-application");
  await expect.poll(() => stored(page)).toBe(0);

  await page.goto("/compress-image?file=1");
  await expect(page.getByRole("link", { name: /^Download/ })).toHaveCount(0);
  expect(await stored(page)).toBe(0);
});

test("a file older than the limit is dropped, not taken", async ({ page }) => {
  await page.goto("/compress-image");
  const img = await makeImage(page, {
    name: "id.jpg",
    width: 600,
    height: 400,
  });
  await seed(page, img, 10 * 60_000);
  await page.goto("/compress-image?file=1");
  await expect.poll(() => stored(page)).toBe(0);
  await expect(page.getByRole("link", { name: /^Download/ })).toHaveCount(0);
});

test("two tabs opened for one file: only one receives it", async ({
  context,
  page,
}) => {
  await page.goto("/compress-image");
  const img = await makeImage(page, {
    name: "id.jpg",
    width: 600,
    height: 400,
  });
  await seed(page, img);
  const other = await context.newPage();
  await Promise.all([
    page.goto("/compress-image?file=1"),
    other.goto("/compress-image?file=1"),
  ]);
  const link = (p: Page) => p.getByRole("link", { name: /^Download/ });
  await expect
    .poll(
      async () => (await link(page).count()) + (await link(other).count()),
      {
        timeout: 30_000,
      },
    )
    .toBe(1);
  // The loser has had time to finish its (empty) take by now.
  await page.waitForTimeout(1500);
  expect((await link(page).count()) + (await link(other).count())).toBe(1);
  expect(await stored(page)).toBe(0);
});
