import { expect, test } from "bun:test";
import { existsSync } from "node:fs";
import {
  getSplashFile,
  splashDevices,
  splashThemes,
  startupImages,
} from "./ios-splash";

test("one link per device and theme, each with its own media query and a file on disk", () => {
  expect(startupImages).toHaveLength(
    splashDevices.length * splashThemes.length,
  );
  expect(new Set(startupImages.map((i) => i.media)).size).toBe(
    startupImages.length,
  );
  for (const { href } of startupImages)
    expect(existsSync(new URL(`../../public${href}`, import.meta.url))).toBe(
      true,
    );
});

test("iPhones are portrait only, iPads both ways, per colour scheme", () => {
  expect(startupImages).toHaveLength((11 + 7 * 2) * 2);
  for (const image of startupImages) {
    const theme = image.href.includes("/light-") ? "light" : "dark";
    expect(image.media).toContain(`(prefers-color-scheme: ${theme})`);
    if (image.media.includes("-webkit-device-pixel-ratio: 3"))
      expect(image.media).toContain("(orientation: portrait)");
  }
});

test("file names are pixel sizes, wider than tall in landscape", () => {
  expect(getSplashFile("dark", splashDevices[0]!)).toBe("dark-1320x2868.png");
  const pro13 = splashDevices.filter((d) => d.w === 1032 && d.h === 1376);
  expect(pro13.map((d) => getSplashFile("light", d))).toEqual([
    "light-2064x2752.png",
    "light-2752x2064.png",
  ]);
  const air = splashDevices.find((d) => d.w === 420 && d.dpr === 3)!;
  expect(getSplashFile("light", air)).toBe("light-1260x2736.png");
});
