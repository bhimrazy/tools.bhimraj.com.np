/// <reference types="bun" />
// One-off: renders the iOS startup images in public/splash (src/lib/ios-splash.ts lists them).
// Run: BROWSER_PATH="/Applications/Google Chrome.app/Contents/MacOS/Google Chrome" bun scripts/make-splash.ts
// Colours are the tokens in src/styles/global.css; the mark is the geometry in components/brand/Mark.tsx.
import { chromium } from "@playwright/test";
import { mkdir } from "node:fs/promises";
import {
  getSplashFile,
  splashDevices,
  splashThemes,
  type SplashDevice,
  type SplashTheme,
} from "../src/lib/ios-splash";

const font = await Bun.file(
  new URL(
    "../node_modules/@fontsource-variable/onest/files/onest-latin-wght-normal.woff2",
    import.meta.url,
  ),
).arrayBuffer();
const fontData = Buffer.from(font).toString("base64");

const PALETTE: Record<
  SplashTheme,
  { bg: string; ring: string; dot: string; muted: string; name: string }
> = {
  // --neutral-900, white, --sky-400, --neutral-400, --neutral-100
  dark: {
    bg: "#171717",
    ring: "#ffffff",
    dot: "#00bcff",
    muted: "#a1a1a1",
    name: "#f5f5f5",
  },
  // --neutral-100, --neutral-900, --sky-600, --neutral-600, --neutral-900
  light: {
    bg: "#f5f5f5",
    ring: "#171717",
    dot: "#0084d1",
    muted: "#525252",
    name: "#171717",
  },
};

const html = (t: SplashTheme) => `<!doctype html><html><head><style>
@font-face{font-family:Onest;src:url(data:font/woff2;base64,${fontData}) format("woff2");font-weight:100 900}
html,body{margin:0;height:100%}
body{background:${PALETTE[t].bg};font-family:Onest,sans-serif;display:grid;place-items:center;position:relative}
svg{width:min(28vmin,128px);height:min(28vmin,128px);margin-top:-6vmin}
.by{position:absolute;left:0;right:0;bottom:max(6vmin,40px);text-align:center;color:${PALETTE[t].muted};font-size:13px;line-height:1.5;font-weight:500}
.by b{display:block;color:${PALETTE[t].name};font-size:15px;font-weight:600}
</style></head><body>
<svg viewBox="0 0 32 32"><path fill="${PALETTE[t].ring}" fill-rule="evenodd" d="M16 1a15 15 0 1 0 0 30a15 15 0 1 0 0-30ZM16 5a11 11 0 1 0 0 22a11 11 0 1 0 0-22Z"/><circle fill="${PALETTE[t].dot}" cx="20.5" cy="16" r="3.5"/></svg>
<div class="by">A product by<b>Bhimraj Yadav</b></div>
</body></html>`;

const size = (d: SplashDevice) =>
  d.orientation === "portrait"
    ? { width: d.w, height: d.h }
    : { width: d.h, height: d.w };

const out = new URL("../public/splash/", import.meta.url).pathname;
await mkdir(out, { recursive: true });
const executablePath = process.env.BROWSER_PATH;
const browser = await chromium.launch(executablePath ? { executablePath } : {});
let total = 0;
try {
  for (const dpr of [2, 3] as const) {
    const context = await browser.newContext({ deviceScaleFactor: dpr });
    const page = await context.newPage();
    for (const theme of splashThemes) {
      await page.setViewportSize({ width: 400, height: 800 });
      await page.setContent(html(theme));
      await page.evaluate(() => document.fonts.ready);
      for (const d of splashDevices.filter((x) => x.dpr === dpr)) {
        await page.setViewportSize(size(d));
        await page.evaluate(
          () => new Promise((r) => requestAnimationFrame(() => r(null))),
        );
        const path = out + getSplashFile(theme, d);
        await page.screenshot({ path });
        total += Bun.file(path).size;
      }
    }
    await context.close();
  }
} finally {
  await browser.close();
}
console.log(
  `wrote ${splashDevices.length * splashThemes.length} files to ${out} (${total} bytes)`,
);
