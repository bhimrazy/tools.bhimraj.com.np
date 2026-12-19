import { describe, expect, test } from "bun:test";
import {
  CENTRE_FRAME,
  clampFrame,
  getMaxZoom,
  isSameFrame,
  MAX_ZOOM,
  moveFrame,
  toCropRect,
  zoomFrame,
} from "./crop-frame";
import { computeLayout, toSourceRect } from "./layout";

// A 4:3 photo for a 300 × 350 photo rule (taller than wide).
const space = { srcW: 4000, srcH: 3000, outW: 300, outH: 350 };

describe("toCropRect", () => {
  test("the centre frame is the centre crop computeLayout makes", () => {
    const rect = toCropRect(CENTRE_FRAME, space);
    const centre = computeLayout(4000, 3000, { width: 300, height: 350 }).src;
    const px = toSourceRect(rect, 4000, 3000);
    expect(Math.abs(px.x - centre.x)).toBeLessThanOrEqual(1);
    expect(px.y).toBe(centre.y);
    expect(Math.abs(px.w - centre.w)).toBeLessThanOrEqual(1);
    expect(px.h).toBe(centre.h);
  });

  test("keeps the output's shape at every zoom", () => {
    for (const zoom of [1, 1.5, 2, 3.7]) {
      const r = toCropRect({ cx: 0.4, cy: 0.6, zoom }, space);
      expect((r.w * 4000) / (r.h * 3000)).toBeCloseTo(300 / 350, 6);
    }
  });

  test("a zoom of 2 halves the frame", () => {
    const one = toCropRect(CENTRE_FRAME, space);
    const two = toCropRect({ ...CENTRE_FRAME, zoom: 2 }, space);
    expect(two.w).toBeCloseTo(one.w / 2, 9);
    expect(two.h).toBeCloseTo(one.h / 2, 9);
    expect(two.x + two.w / 2).toBeCloseTo(0.5, 9);
  });

  test("stays inside the source", () => {
    const r = toCropRect({ cx: -3, cy: 9, zoom: 2 }, space);
    expect(r.x).toBeCloseTo(0, 9);
    expect(r.y + r.h).toBeCloseTo(1, 9);
  });
});

describe("moveFrame", () => {
  test("moves by fractions of the source and stops at the edge", () => {
    const left = moveFrame(CENTRE_FRAME, -0.05, 0, space);
    expect(left.cx).toBeCloseTo(0.45, 9);
    const far = moveFrame(CENTRE_FRAME, -1, 0, space);
    expect(toCropRect(far, space).x).toBeCloseTo(0, 9);
  });

  test("a full-height frame can't move up or down", () => {
    expect(moveFrame(CENTRE_FRAME, 0, 0.1, space).cy).toBe(0.5);
  });

  test("a zoomed frame can move up and down", () => {
    const zoomed = zoomFrame(CENTRE_FRAME, 2, space);
    expect(moveFrame(zoomed, 0, 0.1, space).cy).toBeCloseTo(0.6, 9);
  });
});

describe("zoom", () => {
  test("is capped at MAX_ZOOM for a large photo", () => {
    expect(getMaxZoom(space)).toBe(MAX_ZOOM);
    expect(zoomFrame(CENTRE_FRAME, 99, space).zoom).toBe(MAX_ZOOM);
  });

  test("never makes the frame hold fewer pixels than the output", () => {
    const small = { srcW: 600, srcH: 450, outW: 300, outH: 350 };
    expect(getMaxZoom(small)).toBeCloseTo(450 / 350, 9);
    const r = toCropRect(zoomFrame(CENTRE_FRAME, 9, small), small);
    expect(r.h * 450).toBeCloseTo(350, 6);
  });

  test("is 1 when the source is smaller than the output", () => {
    expect(getMaxZoom({ srcW: 200, srcH: 200, outW: 300, outH: 350 })).toBe(1);
  });

  test("zooming out near an edge pulls the frame back inside", () => {
    const zoomed = moveFrame(zoomFrame(CENTRE_FRAME, 4, space), -1, 0, space);
    const out = zoomFrame(zoomed, 1, space);
    expect(toCropRect(out, space).x).toBeCloseTo(0, 9);
  });
});

test("clampFrame leaves a valid frame alone, and isSameFrame ignores float noise", () => {
  const f = { cx: 0.4, cy: 0.5, zoom: 1 };
  expect(clampFrame(f, space)).toEqual(f);
  expect(isSameFrame(f, { cx: 0.4 + 1e-9, cy: 0.5, zoom: 1 })).toBe(true);
  expect(isSameFrame(f, CENTRE_FRAME)).toBe(false);
});
