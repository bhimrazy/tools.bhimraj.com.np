/// <reference types="bun" />
// One-off: renders public/favicon.svg into public/favicon.ico (16, 32 and 48 px PNG entries).
// Search engines prefer a square icon whose size is a multiple of 48 px, and still probe /favicon.ico.
// Run: BROWSER_PATH="/Applications/Google Chrome.app/Contents/MacOS/Google Chrome" bun scripts/make-favicon.ts
import { chromium } from "@playwright/test";

const SIZES = [16, 32, 48];
const svg = await Bun.file(
  new URL("../public/favicon.svg", import.meta.url),
).text();

const executablePath = process.env.BROWSER_PATH;
const browser = await chromium.launch(executablePath ? { executablePath } : {});
const pngs: Uint8Array[] = [];
try {
  for (const size of SIZES) {
    const page = await browser.newPage({
      viewport: { width: size, height: size },
    });
    const sized = svg.replace(
      /width="\d+" height="\d+"/,
      `width="${size}" height="${size}"`,
    );
    await page.setContent(
      `<!doctype html><html><body style="margin:0;background:transparent">${sized}</body></html>`,
    );
    pngs.push(await page.screenshot({ omitBackground: true }));
    await page.close();
  }
} finally {
  await browser.close();
}

// ICO container: 6-byte header, one 16-byte entry per image, then the PNG data.
const headerBytes = 6 + 16 * pngs.length;
const ico = new Uint8Array(
  headerBytes + pngs.reduce((sum, png) => sum + png.length, 0),
);
const view = new DataView(ico.buffer);
view.setUint16(2, 1, true); // type: icon
view.setUint16(4, pngs.length, true);
let offset = headerBytes;
pngs.forEach((png, i) => {
  const entry = 6 + 16 * i;
  const size = SIZES[i] ?? 0;
  view.setUint8(entry, size); // width (0 would mean 256)
  view.setUint8(entry + 1, size); // height
  view.setUint16(entry + 4, 1, true); // colour planes
  view.setUint16(entry + 6, 32, true); // bits per pixel
  view.setUint32(entry + 8, png.length, true);
  view.setUint32(entry + 12, offset, true);
  ico.set(png, offset);
  offset += png.length;
});

const out = new URL("../public/favicon.ico", import.meta.url).pathname;
await Bun.write(out, ico);
console.log(`wrote ${out} (${ico.length} bytes)`);
