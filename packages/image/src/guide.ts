import type { Size } from "./image-size";
import { MAX_CANVAS_PIXELS } from "./layout";

/** One cited range, as fractions (0–1) of the photo's height, and whether it was read on its source. */
export interface GuideRange {
  range: readonly [number, number];
  checked: boolean;
}

/** A form's framing ranges (a preset's `guide`). */
export interface GuideRanges {
  /** Head height, bottom of the chin to the top of the hair. */
  head: GuideRange;
  /** Eye line, measured up from the bottom edge. */
  eyesFromBottom: GuideRange;
}

/** An ellipse in fractions of the frame: `cx`/`rx` of its width, `cy`/`ry` of its height. */
export interface Oval {
  cx: number;
  cy: number;
  rx: number;
  ry: number;
}

/** What the camera draws over the viewfinder, which has exactly the saved photo's shape. */
export interface CaptureGuide {
  /** True when the figures come from the form's sources rather than our generic outline. */
  official: boolean;
  /** The head outlines' figures were read on their source. */
  headChecked: boolean;
  /** Frame width / height. */
  aspect: number;
  /** The eye-line band, as fractions of the height from the top; null without official figures. */
  eyeBand: { top: number; bottom: number; checked: boolean } | null;
  /** Head outlines: the smallest and largest allowed head, or one generic outline. */
  heads: Oval[];
  /** The official bands in the saved photo's pixels, counted from the top. */
  px: {
    eyeTop: number;
    eyeBottom: number;
    headMin: number;
    headMax: number;
  } | null;
}

// Our drawing choices, not official figures: a head is about 0.74 as wide as it is tall, the eyes sit
// about halfway down it, and the generic outline is 60% of the frame's height, centred a little high.
export const HEAD_WIDTH_RATIO = 0.74;
export const GENERIC_HEAD = 0.6;
export const GENERIC_HEAD_CENTRE = 0.45;

const oval = (cy: number, height: number, aspect: number): Oval => ({
  cx: 0.5,
  cy,
  ry: height / 2,
  rx: (height * HEAD_WIDTH_RATIO) / aspect / 2,
});

/** The guide for a photo of `size` pixels: official bands from `ranges`, else a generic outline. */
export function computeGuide(size: Size, ranges?: GuideRanges): CaptureGuide {
  const aspect = size.width / size.height;
  if (!ranges)
    return {
      official: false,
      headChecked: false,
      aspect,
      eyeBand: null,
      heads: [oval(GENERIC_HEAD_CENTRE, GENERIC_HEAD, aspect)],
      px: null,
    };
  const [eyeLo, eyeHi] = ranges.eyesFromBottom.range;
  const [headLo, headHi] = ranges.head.range;
  const eyeBand = {
    top: 1 - eyeHi,
    bottom: 1 - eyeLo,
    checked: ranges.eyesFromBottom.checked,
  };
  const eyeLine = (eyeBand.top + eyeBand.bottom) / 2;
  return {
    official: true,
    headChecked: ranges.head.checked,
    aspect,
    eyeBand,
    heads: [oval(eyeLine, headLo, aspect), oval(eyeLine, headHi, aspect)],
    px: {
      eyeTop: Math.round(size.height * eyeBand.top),
      eyeBottom: Math.round(size.height * eyeBand.bottom),
      headMin: Math.round(size.height * headLo),
      headMax: Math.round(size.height * headHi),
    },
  };
}

/** The part of a video frame to save: the centred region of `aspect` (what `object-fit: cover` shows). */
export interface FrameCrop {
  sx: number;
  sy: number;
  sw: number;
  sh: number;
  /** The saved size: the crop itself, scaled down to stay under the canvas pixel cap. */
  outW: number;
  outH: number;
}

export function getViewfinderCrop(
  video: Size,
  aspect: number,
  maxPixels = MAX_CANVAS_PIXELS,
): FrameCrop {
  const { width, height } = video;
  const sw = Math.min(width, Math.round(height * aspect));
  const sh = Math.min(height, Math.round(width / aspect));
  const scale = Math.min(1, Math.sqrt(maxPixels / (sw * sh)));
  return {
    sx: Math.round((width - sw) / 2),
    sy: Math.round((height - sh) / 2),
    sw,
    sh,
    outW: Math.max(1, Math.floor(sw * scale)),
    outH: Math.max(1, Math.floor(sh * scale)),
  };
}
