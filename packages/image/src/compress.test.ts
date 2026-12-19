import { afterEach, beforeEach, expect, test } from "bun:test";
import { compressImage, readPreview } from "./compress";

const ascii = (s: string) => [...s].map((c) => c.charCodeAt(0));
const opts = { maxBytes: 1000 };

let decoded = 0;
const real = globalThis.createImageBitmap;
beforeEach(() => {
  decoded = 0;
  globalThis.createImageBitmap = (() => {
    decoded++;
    return Promise.reject(new Error("stub"));
  }) as unknown as typeof createImageBitmap;
});
afterEach(() => {
  globalThis.createImageBitmap = real;
});

/** Headers claiming 20000 × 20000 px (4e8, over the 2^28 cap) in each container. */
const gif = new Uint8Array([...ascii("GIF89a"), 0x20, 0x4e, 0x20, 0x4e]);
const bmp = (() => {
  const b = new Uint8Array(26);
  b.set(ascii("BM"));
  const v = new DataView(b.buffer);
  v.setUint32(14, 40, true);
  v.setInt32(18, 20000, true);
  v.setInt32(22, 20000, true);
  return b;
})();
const avif = (() => {
  const b = new Uint8Array(64);
  b.set(ascii("ftypavif"), 4);
  b.set(ascii("ispe"), 30);
  const v = new DataView(b.buffer);
  v.setUint32(38, 20000);
  v.setUint32(42, 20000);
  return b;
})();
const webpExif = new Uint8Array([
  ...ascii("RIFF"),
  0,
  0,
  0,
  0,
  ...ascii("WEBPVP8X"),
  0,
  0,
  0,
  0,
  0x08,
  0,
  0,
  0,
  0x1f,
  0x4e,
  0,
  0x1f,
  0x4e,
  0,
]);
// SOI, EXIF claiming 65535 tags, then a 20000 × 20000 SOF.
const jpegBadExif = (() => {
  const exif = [
    ...ascii("Exif\0\0"),
    ...ascii("MM"),
    0,
    42,
    0,
    0,
    0,
    8,
    0xff,
    0xff,
  ];
  return new Uint8Array([
    0xff,
    0xd8,
    0xff,
    0xe1,
    0,
    exif.length + 2,
    ...exif,
    0xff,
    0xc0,
    0,
    17,
    8,
    0x4e,
    0x20,
    0x4e,
    0x20,
    3,
    ...new Array(9).fill(0),
    0xff,
    0xda,
    0,
    2,
  ]);
})();

for (const [name, bytes] of [
  ["GIF", gif],
  ["BMP", bmp],
  ["AVIF", avif],
  ["WebP with EXIF", webpExif],
  ["JPEG with a damaged EXIF block", jpegBadExif],
] as const) {
  test(`${name} over the pixel cap is refused before decoding`, async () => {
    const err = await compressImage(new Blob([bytes]), opts).catch(
      (e: unknown) => e,
    );
    expect(err).toMatchObject({ code: "too_many_pixels" });
    expect(decoded).toBe(0);
  });
}

test("a file whose size can't be read is refused before decoding", async () => {
  const err = await compressImage(
    new Blob([new Uint8Array(ascii("not an image"))]),
    opts,
  ).catch((e: unknown) => e);
  expect(err).toMatchObject({ code: "decode_failed" });
  expect(decoded).toBe(0);
});

test("a readable, small size reaches the decoder", async () => {
  const small = new Uint8Array([...ascii("GIF89a"), 10, 0, 10, 0]);
  await compressImage(new Blob([small]), opts).catch(() => {});
  expect(decoded).toBe(1);
});

test("readPreview decodes a large image straight to 1600 px on its longest side", async () => {
  const seen: ImageBitmapOptions[] = [];
  globalThis.createImageBitmap = ((_: Blob, o: ImageBitmapOptions) => {
    seen.push(o);
    return Promise.reject(new Error("stub"));
  }) as unknown as typeof createImageBitmap;
  // GIF header: 4000 × 3000 px.
  const big = new Uint8Array([...ascii("GIF89a"), 0xa0, 0x0f, 0xb8, 0x0b]);
  const err = await readPreview(new Blob([big])).catch((e: unknown) => e);
  expect(err).toMatchObject({ code: "decode_failed" });
  expect(seen).toEqual([
    { resizeWidth: 1600, resizeHeight: 1200, resizeQuality: "high" },
  ]);
});

test("readPreview leaves a small image at its own size", async () => {
  const seen: ImageBitmapOptions[] = [];
  globalThis.createImageBitmap = ((_: Blob, o: ImageBitmapOptions) => {
    seen.push(o);
    return Promise.reject(new Error("stub"));
  }) as unknown as typeof createImageBitmap;
  const small = new Uint8Array([...ascii("GIF89a"), 0x20, 0x03, 0x58, 0x02]);
  await readPreview(new Blob([small])).catch(() => {});
  expect(seen).toEqual([{}]);
});
