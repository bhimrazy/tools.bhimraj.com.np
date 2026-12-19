/// <reference types="bun" />
// One-off: renders public/og.png (1200x630 share card) with Playwright and a local Chrome.
// Run: BROWSER_PATH="/Applications/Google Chrome.app/Contents/MacOS/Google Chrome" bun scripts/make-og-image.ts
// Colours are the tokens in src/styles/global.css; the mark is the geometry in components/brand/Mark.tsx.
import { chromium } from "@playwright/test";

const font = await Bun.file(
  new URL(
    "../node_modules/@fontsource-variable/onest/files/onest-latin-wght-normal.woff2",
    import.meta.url,
  ),
).arrayBuffer();
const fontData = Buffer.from(font).toString("base64");

const GRAPHITE = "#171717"; // --neutral-900 (band)
const WHITE = "#ffffff"; // --on-band
const MUTED = "#d4d4d4"; // --neutral-300 (on-band-muted)
const SKY = "#00bcff"; // --sky-400 (signal-on-band)

const html = `<!doctype html><html><head><style>
@font-face{font-family:Onest;src:url(data:font/woff2;base64,${fontData}) format("woff2");font-weight:100 900}
html,body{margin:0}
body{width:1200px;height:630px;background:${GRAPHITE};font-family:Onest,sans-serif;color:${WHITE};
  display:flex;flex-direction:column;justify-content:center;padding:0 96px;box-sizing:border-box;gap:44px}
.lock{display:flex;align-items:center;gap:28px;line-height:1}
svg{width:132px;height:132px}
.t{display:flex;align-items:baseline;gap:18px;white-space:nowrap}
.w{font-size:112px;font-weight:680;letter-spacing:-0.03em}
.by{font-size:61px;font-weight:520;letter-spacing:-0.005em}
p{margin:0;font-size:44px;line-height:1.25;font-weight:500;color:${MUTED};max-width:900px}
</style></head><body>
<div class="lock"><svg viewBox="0 0 32 32"><path fill="${WHITE}" fill-rule="evenodd" d="M16 1a15 15 0 1 0 0 30a15 15 0 1 0 0-30ZM16 5a11 11 0 1 0 0 22a11 11 0 1 0 0-22Z"/><circle fill="${SKY}" cx="20.5" cy="16" r="3.5"/></svg>
<span class="t"><span class="w">Tools</span><span class="by">by Bhimraj</span></span></div>
<p>Photos and signatures at the exact size your form asks for.</p>
</body></html>`;

const executablePath = process.env.BROWSER_PATH;
const browser = await chromium.launch(executablePath ? { executablePath } : {});
try {
  const page = await browser.newPage({
    viewport: { width: 1200, height: 630 },
  });
  await page.setContent(html);
  await page.evaluate(() => document.fonts.ready);
  const out = new URL("../public/og.png", import.meta.url).pathname;
  await page.screenshot({ path: out });
  console.log(`wrote ${out} (${Bun.file(out).size} bytes)`);
} finally {
  await browser.close();
}
