import { describe, expect, test } from "bun:test";
import {
  capLayout,
  capSide,
  capSize,
  computeLayout,
  getDecodeSize,
  LOW_MEMORY_PIXELS,
  MAX_CANVAS_PIXELS,
  pixelBudget,
  scaleLayout,
  toRegion,
  toSourceRect,
} from "./layout";

test("no size keeps the source", () => {
  expect(computeLayout(400, 300, {})).toEqual({
    width: 400,
    height: 300,
    src: { x: 0, y: 0, w: 400, h: 300 },
    dst: { x: 0, y: 0, w: 400, h: 300 },
  });
});

test("one side keeps aspect", () => {
  expect(computeLayout(400, 300, { width: 200 })).toMatchObject({
    width: 200,
    height: 150,
  });
  expect(computeLayout(400, 300, { height: 150 })).toMatchObject({
    width: 200,
    height: 150,
  });
});

test("cover centre-crops to the exact size", () => {
  expect(computeLayout(400, 300, { width: 100, height: 100 })).toEqual({
    width: 100,
    height: 100,
    src: { x: 50, y: 0, w: 300, h: 300 },
    dst: { x: 0, y: 0, w: 100, h: 100 },
  });
});

test("contain letterboxes inside the exact size", () => {
  expect(
    computeLayout(400, 300, { width: 100, height: 100, fit: "contain" }),
  ).toEqual({
    width: 100,
    height: 100,
    src: { x: 0, y: 0, w: 400, h: 300 },
    dst: { x: 0, y: 12, w: 100, h: 75 },
  });
});

test("scaleLayout scales output and destination, never below 1px", () => {
  const l = computeLayout(400, 300, {
    width: 100,
    height: 100,
    fit: "contain",
  });
  expect(scaleLayout(l, 0.5)).toMatchObject({
    width: 50,
    height: 50,
    dst: { x: 0, y: 6, w: 50, h: 38 },
  });
  expect(scaleLayout(l, 0.001)).toMatchObject({ width: 1, height: 1 });
});

test("capLayout floors so rounding never exceeds the pixel cap", () => {
  // Rounding gave 4730 × 3547 = 16,777,310 px here.
  const l = capLayout(
    computeLayout(4000, 3000, { width: 5000 }),
    MAX_CANVAS_PIXELS,
  );
  expect(l.width * l.height).toBeLessThanOrEqual(MAX_CANVAS_PIXELS);
  expect(l).toMatchObject({ width: 4729, height: 3547 });
  for (const [w, h] of [
    [8191, 4097],
    [12000, 9000],
    [16383, 1025],
  ] as const) {
    const c = capLayout(computeLayout(w, h, {}), MAX_CANVAS_PIXELS);
    expect(c.width * c.height).toBeLessThanOrEqual(MAX_CANVAS_PIXELS);
    expect(c.dst.w * c.dst.h).toBeLessThanOrEqual(MAX_CANVAS_PIXELS);
  }
});

test("capSize keeps small sizes and floors large ones", () => {
  expect(capSize(400, 300, MAX_CANVAS_PIXELS)).toEqual({
    width: 400,
    height: 300,
  });
  const big = capSize(8660, 5773, MAX_CANVAS_PIXELS); // 50 MP
  expect(big.width * big.height).toBeLessThanOrEqual(MAX_CANVAS_PIXELS);
  expect(big.width / big.height).toBeCloseTo(8660 / 5773, 2);
});

test("pixelBudget halves the cap on phones reporting ≤ 4 GB", () => {
  expect(pixelBudget(undefined)).toBe(MAX_CANVAS_PIXELS);
  expect(pixelBudget(8)).toBe(MAX_CANVAS_PIXELS);
  expect(pixelBudget(4)).toBe(LOW_MEMORY_PIXELS);
  expect(pixelBudget(2)).toBe(LOW_MEMORY_PIXELS);
});

describe("crop", () => {
  test("cover reads the given crop instead of the centre", () => {
    const l = computeLayout(400, 300, {
      width: 100,
      height: 100,
      crop: { x: 0, y: 0, w: 0.75, h: 1 },
    });
    expect(l.src).toEqual({ x: 0, y: 0, w: 300, h: 300 });
    expect(l.dst).toEqual({ x: 0, y: 0, w: 100, h: 100 });
    expect(l.width).toBe(100);
    expect(l.height).toBe(100);
  });

  test("contain and free-size jobs ignore it", () => {
    const crop = { x: 0, y: 0, w: 0.5, h: 0.5 };
    expect(
      computeLayout(400, 300, { width: 100, height: 100, fit: "contain", crop })
        .src,
    ).toEqual({ x: 0, y: 0, w: 400, h: 300 });
    expect(computeLayout(400, 300, { width: 200, crop }).src).toEqual({
      x: 0,
      y: 0,
      w: 400,
      h: 300,
    });
  });

  test("a crop keeps its pixels through the canvas cap", () => {
    const l = capLayout(
      computeLayout(8000, 6000, {
        width: 5000,
        height: 5000,
        crop: { x: 0.1, y: 0, w: 0.75, h: 1 },
      }),
      MAX_CANVAS_PIXELS,
    );
    expect(l.src).toEqual({ x: 800, y: 0, w: 6000, h: 6000 });
    expect(l.width * l.height).toBeLessThanOrEqual(MAX_CANVAS_PIXELS);
  });
});

test("toSourceRect rounds to whole pixels and stays inside the source", () => {
  expect(toSourceRect({ x: 0.333, y: 0.5, w: 0.5, h: 0.5 }, 300, 200)).toEqual({
    x: 100,
    y: 100,
    w: 150,
    h: 100,
  });
  expect(toSourceRect({ x: 0.9, y: -0.2, w: 0.5, h: 2 }, 300, 200)).toEqual({
    x: 150,
    y: 0,
    w: 150,
    h: 200,
  });
});

describe("decode size", () => {
  test("capSide keeps the aspect and caps the longest side", () => {
    expect(capSide(4000, 3000, 1600)).toEqual({ width: 1600, height: 1200 });
    expect(capSide(3000, 4000, 1600)).toEqual({ width: 1200, height: 1600 });
    expect(capSide(800, 600, 1600)).toEqual({ width: 800, height: 600 });
  });

  test("getDecodeSize applies the pixel budget, then the side cap", () => {
    // 48 MP on a ≤ 4 GB phone: the budget alone gives 3344 × 2508.
    expect(getDecodeSize(8000, 6000, LOW_MEMORY_PIXELS)).toEqual({
      width: 3344,
      height: 2508,
    });
    expect(getDecodeSize(8000, 6000, LOW_MEMORY_PIXELS, 1600)).toEqual({
      width: 1600,
      height: 1200,
    });
  });
});

test("toRegion gives source and output parts as fractions", () => {
  const cover = computeLayout(400, 300, {
    width: 100,
    height: 100,
    crop: { x: 0, y: 0, w: 0.75, h: 1 },
  });
  expect(toRegion(cover, 400, 300)).toEqual({
    src: { x: 0, y: 0, w: 0.75, h: 1 },
    dst: { x: 0, y: 0, w: 1, h: 1 },
  });
  const contain = computeLayout(400, 300, {
    width: 100,
    height: 100,
    fit: "contain",
  });
  expect(toRegion(contain, 400, 300)).toEqual({
    src: { x: 0, y: 0, w: 1, h: 1 },
    dst: { x: 0, y: 0.12, w: 1, h: 0.75 },
  });
  // Scaled down to the canvas cap, the fractions stay the same.
  const capped = capLayout(
    computeLayout(8000, 6000, { width: 5000, height: 5000, fit: "contain" }),
    MAX_CANVAS_PIXELS,
  );
  const r = toRegion(capped, 8000, 6000);
  expect(r.dst.w).toBeCloseTo(1, 3);
  expect(r.dst.h).toBeCloseTo(0.75, 2);
});
