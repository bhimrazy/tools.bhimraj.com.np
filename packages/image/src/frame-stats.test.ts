import { expect, test } from "bun:test";
import { computeFrameStats, type Pixels, toFrameHints } from "./frame-stats";

const W = 160;
const H = 160;

/** A synthetic frame: `at(x, y)` gives a grey level. */
function frame(at: (x: number, y: number) => number): Pixels {
  const data = new Uint8ClampedArray(W * H * 4);
  for (let y = 0; y < H; y++)
    for (let x = 0; x < W; x++) {
      const i = (y * W + x) * 4;
      data[i] = data[i + 1] = data[i + 2] = at(x, y);
      data[i + 3] = 255;
    }
  return { data, width: W, height: H };
}

const checker = (x: number, y: number, size: number, a: number, b: number) =>
  (Math.floor(x / size) + Math.floor(y / size)) % 2 ? a : b;
/** A detailed "face" in the middle of a plain light wall. */
const inFace = (x: number, y: number) =>
  (x - 80) ** 2 / 40 ** 2 + (y - 75) ** 2 / 55 ** 2 < 1;
const good = (x: number, y: number) =>
  inFace(x, y) ? checker(x, y, 3, 90, 170) : 200;

test("a plain light wall behind a detailed subject gives no hints", () => {
  const s = computeFrameStats(frame(good));
  expect(s.borderStdDev).toBeLessThan(1);
  expect(toFrameHints(s)).toEqual([]);
});

test("a dark frame asks for more light", () => {
  const s = computeFrameStats(frame((x, y) => good(x, y) / 5));
  expect(s.meanLuma).toBeLessThan(60);
  expect(toFrameHints(s)[0]).toBe("too_dark");
});

test("a washed-out frame says it is too bright", () => {
  const s = computeFrameStats(
    frame((x, y) => (inFace(x, y) ? checker(x, y, 3, 200, 250) : 252)),
  );
  expect(s.brightShare).toBeGreaterThan(0.25);
  expect(toFrameHints(s)[0]).toBe("too_bright");
});

test("a patterned background is busy", () => {
  const s = computeFrameStats(
    frame((x, y) => (inFace(x, y) ? good(x, y) : checker(x, y, 4, 60, 220))),
  );
  expect(toFrameHints(s)).toContain("busy_background");
  expect(toFrameHints(s)).not.toContain("blurry");
});

test("a soft frame with no detail looks blurry", () => {
  const s = computeFrameStats(frame((x, y) => 120 + (x + y) / 4));
  expect(s.sharpness).toBeLessThan(20);
  expect(toFrameHints(s)).toEqual(["blurry"]);
});

test("an empty frame is safe", () => {
  const s = computeFrameStats({
    data: new Uint8ClampedArray(0),
    width: 0,
    height: 0,
  });
  expect(s.meanLuma).toBe(0);
});
