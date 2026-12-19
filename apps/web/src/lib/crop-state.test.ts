import { describe, expect, test } from "bun:test";
import { CENTRE_FRAME, getMaxZoom, moveFrame } from "@tools/image/crop-frame";
import { LOW_MEMORY_PIXELS, capSize } from "@tools/image/layout";
import type { SizeRule } from "@tools/presets";
import { getFrameSpace, isCropChanged } from "./crop-state";

const photo: SizeRule = {
  format: "image/jpeg",
  fit: "cover",
  width: 300,
  height: 350,
  maxBytes: 200_000,
};

describe("getFrameSpace", () => {
  test("only photo rules with both sides get a frame", () => {
    const size = { width: 4000, height: 3000 };
    expect(getFrameSpace(photo, size)).toEqual({
      srcW: 4000,
      srcH: 3000,
      outW: 300,
      outH: 350,
    });
    expect(getFrameSpace({ ...photo, fit: "contain" }, size)).toBeNull();
    expect(
      getFrameSpace(
        { format: "image/jpeg", fit: "cover", width: 300, maxBytes: 1 },
        size,
      ),
    ).toBeNull();
    expect(getFrameSpace(photo, null)).toBeNull();
  });

  test("zoom stops at the decoded size on a low-memory phone, not the file's", () => {
    // 48 MP decodes to about 8.4 MP on a ≤ 4 GB phone.
    const decoded = capSize(8000, 6000, LOW_MEMORY_PIXELS);
    const full = getFrameSpace(
      { ...photo, width: 2000, height: 2400 },
      {
        width: 8000,
        height: 6000,
      },
    )!;
    const low = getFrameSpace(
      { ...photo, width: 2000, height: 2400 },
      decoded,
    )!;
    expect(getMaxZoom(full)).toBeCloseTo(6000 / 2400, 6);
    expect(getMaxZoom(low)).toBeCloseTo(decoded.height / 2400, 6);
    expect(getMaxZoom(low)).toBeLessThan(getMaxZoom(full));
  });
});

describe("isCropChanged", () => {
  const space = getFrameSpace(photo, { width: 4000, height: 3000 });

  test("a frame moved while the job ran makes its file out of date", () => {
    // The job started with the centre frame; the user moved the frame before it finished.
    const madeWith = CENTRE_FRAME;
    const shown = moveFrame(CENTRE_FRAME, -0.1, 0, space!);
    expect(isCropChanged(madeWith, shown, space)).toBe(true);
    expect(isCropChanged(madeWith, CENTRE_FRAME, space)).toBe(false);
  });

  test("files without a frame never go out of date", () => {
    expect(isCropChanged(null, CENTRE_FRAME, space)).toBe(false);
    expect(isCropChanged(CENTRE_FRAME, CENTRE_FRAME, null)).toBe(false);
  });
});
