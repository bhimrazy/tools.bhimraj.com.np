import { expect, test } from "bun:test";
import { computeGuide, getViewfinderCrop, HEAD_WIDTH_RATIO } from "./guide";
import { MAX_CANVAS_PIXELS } from "./layout";

// The DV figures as the preset states them (packages/presets/src/data/us.ts).
const DV = {
  head: { range: [0.5, 0.69], checked: true },
  eyesFromBottom: { range: [0.56, 0.69], checked: true },
} as const;

test("DV on 600 × 600: eye band 186–264 px from the top, head 300–414 px", () => {
  const g = computeGuide({ width: 600, height: 600 }, DV);
  expect(g.official).toBe(true);
  expect(g.px).toEqual({
    eyeTop: 186,
    eyeBottom: 264,
    headMin: 300,
    headMax: 414,
  });
  expect(g.eyeBand?.top).toBeCloseTo(0.31);
  expect(g.eyeBand?.bottom).toBeCloseTo(0.44);
});

test("an unchecked band keeps its place but says it is not checked", () => {
  const g = computeGuide(
    { width: 600, height: 600 },
    { ...DV, eyesFromBottom: { range: [0.56, 0.69], checked: false } },
  );
  expect(g.official).toBe(true);
  expect(g.headChecked).toBe(true);
  expect(g.eyeBand).toMatchObject({ checked: false });
  expect(g.px?.eyeTop).toBe(186);
  expect(computeGuide({ width: 600, height: 600 }, DV).eyeBand?.checked).toBe(
    true,
  );
});

test("DV head outlines are the smallest and largest head, centred on the eye line", () => {
  const [small, large] = computeGuide({ width: 600, height: 600 }, DV).heads;
  expect(small?.ry).toBeCloseTo(0.25);
  expect(large?.ry).toBeCloseTo(0.345);
  for (const o of [small!, large!]) {
    expect(o.cx).toBe(0.5);
    expect(o.cy).toBeCloseTo(0.375);
    // Both stay inside the frame.
    expect(o.cy - o.ry).toBeGreaterThan(0);
    expect(o.cy + o.ry).toBeLessThan(1);
  }
});

test("without official figures the guide is one generic outline, in the photo's own shape", () => {
  const lokSewa = computeGuide({ width: 300, height: 350 });
  expect(lokSewa.official).toBe(false);
  expect(lokSewa.eyeBand).toBeNull();
  expect(lokSewa.px).toBeNull();
  expect(lokSewa.aspect).toBeCloseTo(300 / 350);
  expect(lokSewa.heads).toHaveLength(1);
  // The outline keeps a head's proportions in pixels whatever the frame's shape.
  const [o] = lokSewa.heads;
  expect((o!.rx * 300) / (o!.ry * 350)).toBeCloseTo(HEAD_WIDTH_RATIO);
  expect(computeGuide({ width: 300, height: 300 }).aspect).toBe(1);
});

test("viewfinder crop: the centred square of a landscape or portrait frame", () => {
  expect(getViewfinderCrop({ width: 1920, height: 1080 }, 1)).toEqual({
    sx: 420,
    sy: 0,
    sw: 1080,
    sh: 1080,
    outW: 1080,
    outH: 1080,
  });
  // Phones in portrait deliver frames taller than wide.
  expect(getViewfinderCrop({ width: 1080, height: 1920 }, 1)).toMatchObject({
    sx: 0,
    sy: 420,
    sw: 1080,
    sh: 1080,
  });
});

test("viewfinder crop keeps a portrait aspect like 300 × 350", () => {
  const c = getViewfinderCrop({ width: 1280, height: 720 }, 300 / 350);
  expect(c.sh).toBe(720);
  expect(c.sw).toBe(617);
  expect(c.sx).toBe(Math.round((1280 - 617) / 2));
});

test("viewfinder crop stays under the canvas pixel cap", () => {
  const c = getViewfinderCrop({ width: 8000, height: 6000 }, 1);
  expect(c.sw).toBe(6000);
  expect(c.outW * c.outH).toBeLessThanOrEqual(MAX_CANVAS_PIXELS);
  expect(c.outW).toBe(4096);
});
