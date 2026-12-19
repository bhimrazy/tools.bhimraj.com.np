/// <reference types="bun" />
// One-off: makes the sample pair for the home page's compare card (components/CompareCard.astro)
// in src/assets/sample/. A drawn 4000 × 3000 stand-in for a phone photo goes through the site's own
// compressImage with the Lok Sewa photo rule; the "Original" side is the same region of that
// original, so the card shows real figures and never a softened original.
// Run: BROWSER_PATH="/Applications/Google Chrome.app/Contents/MacOS/Google Chrome" bun scripts/make-sample.ts
import { chromium } from "@playwright/test";
import { mkdir } from "node:fs/promises";
import { join } from "node:path";

const dir = new URL("../", import.meta.url).pathname;
const out = join(dir, "src/assets/sample");

const built = await Bun.build({
  entrypoints: [join(dir, "scripts/sample-page.ts")],
  target: "browser",
  format: "iife",
});
if (!built.success) {
  console.error(built.logs.join("\n"));
  process.exit(1);
}
const code = await built.outputs[0]!.text();

interface Sample {
  presetId: string;
  original: { bytes: number; width: number; height: number };
  preview: { base64: string; width: number; height: number };
  ours: {
    base64: string;
    bytes: number;
    width: number;
    height: number;
    fitsBytes: boolean;
  };
}

const executablePath = process.env.BROWSER_PATH;
const browser = await chromium.launch(executablePath ? { executablePath } : {});
try {
  const page = await browser.newPage();
  await page.goto("about:blank");
  await page.addScriptTag({ content: code });
  const s = await page.evaluate(() =>
    (
      globalThis as unknown as { makeSample: () => Promise<Sample> }
    ).makeSample(),
  );
  if (!s.ours.fitsBytes)
    throw new Error("sample: the output misses its size rule");
  await mkdir(out, { recursive: true });
  await Bun.write(
    join(out, "original.jpg"),
    Buffer.from(s.preview.base64, "base64"),
  );
  await Bun.write(join(out, "ours.jpg"), Buffer.from(s.ours.base64, "base64"));
  const facts = {
    presetId: s.presetId,
    original: s.original,
    preview: { width: s.preview.width, height: s.preview.height },
    ours: { bytes: s.ours.bytes, width: s.ours.width, height: s.ours.height },
  };
  await Bun.write(
    join(out, "sample.json"),
    `${JSON.stringify(facts, null, 2)}\n`,
  );
  console.log(facts);
} finally {
  await browser.close();
}
