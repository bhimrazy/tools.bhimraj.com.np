import { expect, type Page, test } from "@playwright/test";
import { writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { decodeImage, makeImage } from "./images";
import { downloadResult } from "./page";

// Chrome's fake camera plays this clip: a red left half and a blue right half, so a mirrored
// capture would show blue on the left. Generated here (4:2:0 Y4M), so no binary fixture is committed.
const W = 640;
const H = 480;
// One file per worker process, so parallel workers never write the file another is reading.
const clip = join(tmpdir(), `tools-e2e-camera-halves-${process.pid}.y4m`);
{
  const y = Buffer.alloc(W * H);
  const u = Buffer.alloc((W / 2) * (H / 2));
  const v = Buffer.alloc((W / 2) * (H / 2));
  for (let r = 0; r < H; r++)
    for (let c = 0; c < W; c++) y[r * W + c] = c < W / 2 ? 76 : 29;
  for (let r = 0; r < H / 2; r++)
    for (let c = 0; c < W / 2; c++) {
      u[r * (W / 2) + c] = c < W / 4 ? 85 : 255;
      v[r * (W / 2) + c] = c < W / 4 ? 255 : 107;
    }
  const frame = Buffer.concat([Buffer.from("FRAME\n"), y, u, v]);
  writeFileSync(
    clip,
    Buffer.concat([
      Buffer.from(`YUV4MPEG2 W${W} H${H} F30:1 Ip A1:1 C420jpeg\n`),
      frame,
      frame,
    ]),
  );
}

const executablePath = process.env.BROWSER_PATH;
test.use({
  permissions: ["camera"],
  launchOptions: {
    ...(executablePath ? { executablePath } : {}),
    args: [
      "--use-fake-device-for-media-stream",
      "--use-fake-ui-for-media-stream",
      `--use-file-for-fake-video-capture=${clip}`,
    ],
  },
});

const DV = "/forms/us/state-dept/dv-lottery-entry";

declare global {
  interface Window {
    cameraLog: { calls: MediaStreamConstraints[]; tracks: MediaStreamTrack[] };
    /** With `held`: answers every getUserMedia call waiting so far. */
    releaseCamera: () => void;
  }
}

/**
 * Records every getUserMedia call and the tracks it returned. `held` keeps each call waiting, as a
 * permission prompt would, until `releaseCamera()`; `twoCameras` reports a second camera.
 */
const recordCamera = (
  page: Page,
  o: { held?: boolean; twoCameras?: boolean } = {},
) =>
  page.addInitScript(({ held, twoCameras }) => {
    window.cameraLog = { calls: [], tracks: [] };
    const md = navigator.mediaDevices;
    const open = md.getUserMedia.bind(md);
    const waiting: (() => void)[] = [];
    window.releaseCamera = () => waiting.splice(0).forEach((go) => go());
    md.getUserMedia = (c) => {
      window.cameraLog.calls.push(c ?? {});
      const run = async () => {
        const stream = await open(c);
        window.cameraLog.tracks.push(...stream.getTracks());
        return stream;
      };
      if (!held) return run();
      return new Promise((resolve, reject) =>
        waiting.push(() => void run().then(resolve, reject)),
      );
    };
    if (twoCameras) {
      const list = md.enumerateDevices.bind(md);
      md.enumerateDevices = async () => {
        const devices = await list();
        const cam = devices.find((d) => d.kind === "videoinput");
        return cam ? [...devices, cam] : devices;
      };
    }
  }, o);

const readLog = (page: Page) =>
  page.evaluate(() => ({
    calls: window.cameraLog.calls,
    live: window.cameraLog.tracks.filter((t) => t.readyState !== "ended")
      .length,
    tracks: window.cameraLog.tracks.length,
  }));

const skipIntro = (page: Page) =>
  page.addInitScript(() => localStorage.setItem("camera-intro-seen", "1"));

test("no camera before a tap; tips show once, Skip opens the camera, ? reopens them", async ({
  page,
}) => {
  await recordCamera(page);
  await page.goto(DV);
  await page.waitForLoadState("networkidle");
  expect((await readLog(page)).calls).toHaveLength(0);

  await page.getByRole("button", { name: "Take photo" }).click();
  const sheet = page.getByRole("dialog");
  await expect(
    sheet.getByRole("heading", {
      name: "Stand in front of a plain, light wall",
    }),
  ).toBeVisible();
  expect((await readLog(page)).calls).toHaveLength(0);
  await sheet.getByRole("button", { name: "Next" }).click();
  await expect(
    sheet.getByRole("heading", { name: "Face the light" }),
  ).toBeVisible();
  await sheet.getByRole("button", { name: "Skip" }).click();

  const shutter = sheet.getByRole("button", {
    name: "Take photo",
    exact: true,
  });
  await expect(shutter).toBeEnabled();
  const { calls } = await readLog(page);
  expect(calls).toHaveLength(1);
  expect(calls[0]?.audio).toBe(false);
  // The DV eye band is not checked against its source yet, so it is labelled as a guide.
  await expect(
    sheet.getByText("Eye band: guide, not checked yet"),
  ).toBeVisible();
  await expect(
    sheet.getByText(
      "Top of hair to chin between the two outlines. Eyes around the band.",
    ),
  ).toBeVisible();

  await sheet.getByRole("button", { name: "How to take a good photo" }).click();
  await expect(
    sheet.getByRole("heading", {
      name: "Stand in front of a plain, light wall",
    }),
  ).toBeVisible();
  expect((await readLog(page)).live).toBe(0);
  await page.keyboard.press("Escape");
  await expect(sheet).toBeHidden();
  await expect(page.getByRole("button", { name: "Take photo" })).toBeFocused();

  // Seen once: the next time the camera opens straight away.
  await page.reload();
  await page.getByRole("button", { name: "Take photo" }).click();
  await expect(shutter).toBeEnabled();
  await expect(
    sheet.getByRole("heading", { name: /plain, light wall/ }),
  ).toHaveCount(0);
  // Leaving the page turns the camera off; it comes back only when asked.
  await page.evaluate(() => {
    Object.defineProperty(document, "visibilityState", {
      value: "hidden",
      configurable: true,
    });
    document.dispatchEvent(new Event("visibilitychange"));
  });
  await expect(sheet.getByText("The camera turned off")).toBeVisible();
  expect((await readLog(page)).live).toBe(0);
  await page.evaluate(() => {
    Object.defineProperty(document, "visibilityState", {
      value: "visible",
      configurable: true,
    });
  });
  await sheet.getByRole("button", { name: "Turn the camera on" }).click();
  await expect(shutter).toBeEnabled();
  await sheet.getByRole("button", { name: "Close camera" }).click();
  await expect(sheet).toBeHidden();
  expect((await readLog(page)).live).toBe(0);
});

test("the 3 s timer counts down and captures; cancel and Retake work; Use photo makes the DV file, not mirrored", async ({
  page,
  baseURL,
}, testInfo) => {
  test.setTimeout(90_000);
  const origin = new URL(baseURL!).origin;
  const offSite: string[] = [];
  page.context().on("request", (r) => {
    const u = new URL(r.url());
    if (
      !["blob:", "data:", "about:"].includes(u.protocol) &&
      u.origin !== origin
    )
      offSite.push(r.url());
  });
  await recordCamera(page);
  await skipIntro(page);
  await page.goto(DV);
  await page.getByRole("button", { name: "Take photo" }).click();
  const sheet = page.getByRole("dialog");
  await expect(
    sheet.getByRole("button", { name: "Take photo", exact: true }),
  ).toBeEnabled();

  // The front camera's preview is mirrored like a mirror.
  expect(
    await sheet.locator("video").evaluate((v) => getComputedStyle(v).scale),
  ).toBe("-1 1");

  await sheet.getByRole("button", { name: "Self-timer: off" }).click();
  await sheet.getByRole("button", { name: "Take photo in 3 seconds" }).click();
  await expect(sheet.getByRole("status").first()).toHaveText(
    "Photo in 3 seconds",
  );
  await expect(
    sheet.getByRole("button", { name: "Cancel the timer" }),
  ).toHaveText(/^3/);
  await sheet.getByRole("button", { name: "Cancel the timer" }).click();
  await expect(sheet.getByRole("status").first()).toHaveText(
    "Timer cancelled.",
  );
  await expect(
    sheet.getByRole("button", { name: "Cancel the timer" }),
  ).toBeHidden();

  await sheet.getByRole("button", { name: "Take photo in 3 seconds" }).click();
  await expect(sheet.getByRole("status").first()).toHaveText("2");
  await expect(
    sheet.getByRole("heading", { name: "Check your photo" }),
  ).toBeVisible({
    timeout: 8000,
  });
  // The camera stops as soon as the photo is taken.
  expect((await readLog(page)).live).toBe(0);
  await expect(sheet.getByText("This is how others see you.")).toBeVisible();

  await sheet.getByRole("button", { name: "Retake" }).click();
  await sheet.getByRole("button", { name: "Self-timer: 3 seconds" }).click();
  await sheet.getByRole("button", { name: "Self-timer: 10 seconds" }).click();
  await sheet.getByRole("button", { name: "Take photo", exact: true }).click();
  await sheet.getByRole("button", { name: "Use photo" }).click();
  await expect(sheet).toBeHidden();
  const log = await readLog(page);
  expect(log.calls).toHaveLength(2);
  expect(log.live).toBe(0);

  // A one-upload form: on phones the download is in the action bar, not the slot.
  const { buffer } = await downloadResult(page, testInfo);
  expect(buffer.length).toBeLessThanOrEqual(240_000);
  const img = await decodeImage(page, buffer, [
    [150, 300],
    [450, 300],
  ]);
  expect([img.width, img.height]).toEqual([600, 600]);
  const [left, right] = img.pixels;
  expect(left![0]).toBeGreaterThan(150);
  expect(left![2]).toBeLessThan(100);
  expect(right![2]).toBeGreaterThan(150);
  expect(right![0]).toBeLessThan(100);
  expect(offSite).toEqual([]);
});

test("denied camera access offers the camera app, and its photo fills the slot", async ({
  page,
}) => {
  test.setTimeout(60_000);
  await page.addInitScript(() => {
    navigator.mediaDevices.getUserMedia = () =>
      Promise.reject(new DOMException("denied", "NotAllowedError"));
  });
  await skipIntro(page);
  await page.goto("/forms/np/psc/lok-sewa-application");
  // Signatures keep file choice only.
  await expect(
    page
      .locator("section#signature")
      .getByRole("button", { name: "Take photo" }),
  ).toHaveCount(0);
  await page
    .locator("section#photo")
    .getByRole("button", { name: "Take photo" })
    .click();
  const sheet = page.getByRole("dialog");
  await expect(sheet.getByRole("alert")).toContainText("Camera access is off");
  const input = sheet.locator('input[type="file"][capture]');
  await expect(input).toHaveAttribute("capture", "user");
  await input.setInputFiles(
    await makeImage(page, { name: "app.jpg", width: 1200, height: 1600 }),
  );
  await expect(sheet).toBeHidden();
  await expect(
    page
      .locator("section#photo")
      .getByRole("link", { name: /^Download/ })
      .first(),
  ).toBeAttached({ timeout: 60_000 });
});

test("Teletalk gets the generic guide, labelled as not official", async ({
  page,
}) => {
  await skipIntro(page);
  await page.goto("/forms/bd/teletalk/job-application");
  await page
    .locator("section#photo")
    .getByRole("button", { name: "Take photo" })
    .click();
  const sheet = page.getByRole("dialog");
  await expect(
    sheet.getByText("Guide, not an official size", { exact: false }),
  ).toBeVisible();
  await expect(sheet.getByText(/eye band/i)).toHaveCount(0);
});

test("after one visit the camera opens with no network (its chunk is in the app cache)", async ({
  page,
  context,
}) => {
  await skipIntro(page);
  await page.goto(DV);
  await expect
    .poll(
      () =>
        page.evaluate(async () => {
          const name = (await caches.keys()).find((k) =>
            k.startsWith("tools-shell-"),
          );
          if (!navigator.serviceWorker.controller || !name) return false;
          const stored = await (await caches.open(name)).keys();
          return stored.some((r) => r.url.includes("/_astro/CameraSheet."));
        }),
      { timeout: 20_000 },
    )
    .toBe(true);

  await context.setOffline(true);
  await page.goto(DV);
  await page.getByRole("button", { name: "Take photo" }).click();
  await expect(
    page
      .getByRole("dialog")
      .getByRole("button", { name: "Take photo", exact: true }),
  ).toBeEnabled();
});

test("closing while the camera starts stops the stream that arrives late", async ({
  page,
}) => {
  await recordCamera(page, { held: true });
  await skipIntro(page);
  await page.goto(DV);
  await page.getByRole("button", { name: "Take photo" }).click();
  const sheet = page.getByRole("dialog");
  await expect(sheet.getByText("Starting the camera…").first()).toBeVisible();
  await sheet.getByRole("button", { name: "Close camera" }).click();
  await expect(sheet).toBeHidden();
  await page.evaluate(() => window.releaseCamera());
  await expect.poll(async () => (await readLog(page)).tracks).toBe(1);
  await expect.poll(async () => (await readLog(page)).live).toBe(0);
});

test("two overlapping starts leave exactly one camera on", async ({ page }) => {
  await recordCamera(page, { held: true });
  await skipIntro(page);
  await page.goto(DV);
  await page.getByRole("button", { name: "Take photo" }).click();
  const sheet = page.getByRole("dialog");
  // The first start is still waiting when the tips are opened and skipped, which starts again.
  await sheet.getByRole("button", { name: "How to take a good photo" }).click();
  await sheet.getByRole("button", { name: "Skip" }).click();
  await page.evaluate(() => window.releaseCamera());
  await expect(
    sheet.getByRole("button", { name: "Take photo", exact: true }),
  ).toBeEnabled();
  await expect.poll(async () => (await readLog(page)).tracks).toBe(2);
  expect((await readLog(page)).live).toBe(1);
});

test("switching cameras asks for the back camera and stops mirroring", async ({
  page,
}) => {
  await recordCamera(page, { twoCameras: true });
  await skipIntro(page);
  await page.goto(DV);
  await page.getByRole("button", { name: "Take photo" }).click();
  const sheet = page.getByRole("dialog");
  const video = sheet.locator("video");
  await sheet.getByRole("button", { name: "Switch to back camera" }).click();
  await expect(
    sheet.getByRole("button", { name: "Switch to front camera" }),
  ).toBeEnabled();
  const { calls, live } = await readLog(page);
  expect(
    calls.map((c) => (c.video as MediaTrackConstraints).facingMode),
  ).toEqual(["user", "environment"]);
  expect(live).toBe(1);
  expect(await video.evaluate((v) => getComputedStyle(v).scale)).toBe("none");
});

test("one camera: no switch button", async ({ page }) => {
  await recordCamera(page);
  await skipIntro(page);
  await page.goto(DV);
  await page.getByRole("button", { name: "Take photo" }).click();
  const sheet = page.getByRole("dialog");
  await expect(
    sheet.getByRole("button", { name: "Take photo", exact: true }),
  ).toBeFocused();
  await expect(sheet.getByRole("button", { name: /^Switch to/ })).toHaveCount(
    0,
  );
});

test("Escape during the countdown cancels it and keeps the camera; Escape again closes", async ({
  page,
}) => {
  await recordCamera(page);
  await skipIntro(page);
  await page.goto(DV);
  await page.getByRole("button", { name: "Take photo" }).click();
  const sheet = page.getByRole("dialog");
  await sheet.getByRole("button", { name: "Self-timer: off" }).click();
  await sheet.getByRole("button", { name: "Self-timer: 3 seconds" }).click();
  await sheet.getByRole("button", { name: "Take photo in 10 seconds" }).click();
  const cancel = sheet.getByRole("button", { name: "Cancel the timer" });
  await expect(cancel).toBeFocused();
  // While counting, the tips can't be opened and the camera can't switch.
  await expect(
    sheet.getByRole("button", { name: "How to take a good photo" }),
  ).toBeDisabled();
  await page.keyboard.press("Escape");
  await expect(cancel).toBeHidden();
  await expect(sheet.getByRole("status").first()).toHaveText(
    "Timer cancelled.",
  );
  expect((await readLog(page)).live).toBe(1);
  await page.keyboard.press("Escape");
  await expect(sheet).toBeHidden();
  expect((await readLog(page)).live).toBe(0);
});

test("pagehide turns the camera off", async ({ page }) => {
  await recordCamera(page);
  await skipIntro(page);
  await page.goto(DV);
  await page.getByRole("button", { name: "Take photo" }).click();
  const sheet = page.getByRole("dialog");
  await expect(
    sheet.getByRole("button", { name: "Take photo", exact: true }),
  ).toBeEnabled();
  await page.evaluate(() =>
    dispatchEvent(new PageTransitionEvent("pagehide", { persisted: true })),
  );
  await expect(
    sheet.getByRole("heading", { name: "The camera turned off" }),
  ).toBeFocused();
  expect((await readLog(page)).live).toBe(0);
});
