import { expect, test } from "bun:test";
import { canZoomCompare, getCompareMaxWidth } from "./compare-view";

test("the view is never wider than the preview's own pixels", () => {
  // A 1600 px preview, frame 64% of its width, on a 2× screen: at most 512 CSS px.
  expect(
    getCompareMaxWidth({ previewPx: 1024, share: 1, zoom: 1, dpr: 2 }),
  ).toBe(512);
  // Fitted on a background, the source fills only part of the view, so the view may be wider.
  expect(
    getCompareMaxWidth({ previewPx: 1024, share: 0.5, zoom: 1, dpr: 2 }),
  ).toBe(1024);
});

test("Zoom 2× is hidden when the preview can't fill the view at twice the size", () => {
  const limits = { previewPx: 1024, share: 1, zoom: 1, dpr: 2 };
  expect(canZoomCompare(limits, 256)).toBe(true);
  expect(canZoomCompare(limits, 300)).toBe(false);
  // A large output from a small part of the photo: no zoom on a 3× phone.
  expect(canZoomCompare({ ...limits, previewPx: 400, dpr: 3 }, 200)).toBe(
    false,
  );
});
