import { expect, test } from "bun:test";
import { computeVersion, listPrecachePaths } from "./sw-version";

test("listPrecachePaths stores pages under clean URLs and keeps the shell only", () => {
  expect(
    listPrecachePaths([
      "index.html",
      "forms.html",
      "forms/np/psc/lok-sewa-application.html",
      "404.html",
      "offline.html",
      "compress-image.html",
      "_astro/client.abc.js",
      "_astro/Base.abc.css",
      "_astro/onest-latin-wght-normal.abc.woff2",
      "_astro/onest-latin-ext-wght-normal.abc.woff2",
      "_astro/noto-sans-bengali-bengali-wght-normal.abc.woff2",
      "_astro/noto-sans-bengali-latin-wght-normal.abc.woff2",
      "icon-192.png",
      "manifest.webmanifest",
      "og.png",
      "robots.txt",
      "sitemap.xml",
      "sw.js",
      "sw-kill.js",
    ]),
  ).toEqual([
    "/",
    "/_astro/Base.abc.css",
    "/_astro/client.abc.js",
    "/_astro/onest-latin-wght-normal.abc.woff2",
    "/compress-image",
    "/forms",
    "/forms/np/psc/lok-sewa-application",
    "/icon-192.png",
    "/manifest.webmanifest",
    "/offline",
  ]);
});

const bytes = (s: string) => new TextEncoder().encode(s);
const shell = [
  { path: "/a.js", bytes: bytes("one") },
  { path: "/", bytes: bytes("<html>") },
];

test("the version follows file contents, the file list and the headers, not their order", async () => {
  const base = await computeVersion(shell, '{"csp":"a"}');
  expect(base).toMatch(/^[0-9a-f]{12}$/);
  expect(await computeVersion([...shell].reverse(), '{"csp":"a"}')).toBe(base);
  expect(await computeVersion(shell, '{"csp":"b"}')).not.toBe(base);
  expect(
    await computeVersion(
      [{ path: "/a.js", bytes: bytes("two") }, shell[1]!],
      '{"csp":"a"}',
    ),
  ).not.toBe(base);
  expect(await computeVersion(shell.slice(0, 1), '{"csp":"a"}')).not.toBe(base);
});
