/** RGBA pixels, as `ImageData` holds them. */
export interface Pixels {
  data: Uint8ClampedArray;
  width: number;
  height: number;
}

export interface FrameStats {
  /** Mean luma, 0–255. */
  meanLuma: number;
  /** Share of pixels that are nearly black or nearly white (0–1). */
  darkShare: number;
  brightShare: number;
  /** Luma spread and edge strength in the strips that should be plain wall: the top, and the sides above the shoulders. */
  borderStdDev: number;
  borderEdges: number;
  /** Variance of the Laplacian over the whole frame; low means soft or blurred. */
  sharpness: number;
}

export type FrameHint =
  "too_dark" | "too_bright" | "blurry" | "busy_background";

// Our heuristics for a frame about 160 px across, not figures from any form. They only choose a
// hint to show; they never block a photo.
export const DARK_LUMA = 16;
export const BRIGHT_LUMA = 245;
export const TOO_DARK_MEAN = 60;
export const TOO_BRIGHT_MEAN = 215;
export const TOO_BRIGHT_SHARE = 0.25;
export const BLURRY_BELOW = 20;
export const BUSY_STD_DEV = 45;
export const BUSY_EDGES = 14;
/** Strips treated as background: the top rows, and the side columns down to this far. */
export const BORDER_TOP = 0.12;
export const BORDER_SIDE = 0.18;
export const BORDER_DEPTH = 0.55;

const toLuma = (d: Uint8ClampedArray, i: number) =>
  0.299 * d[i]! + 0.587 * d[i + 1]! + 0.114 * d[i + 2]!;

/** Cheap pixel statistics for live hints; runs in well under a millisecond at 160 × 160. */
export function computeFrameStats({ data, width, height }: Pixels): FrameStats {
  const n = width * height;
  const luma = new Float32Array(n);
  let sum = 0;
  let dark = 0;
  let bright = 0;
  for (let p = 0; p < n; p++) {
    const y = toLuma(data, p * 4);
    luma[p] = y;
    sum += y;
    if (y < DARK_LUMA) dark++;
    else if (y > BRIGHT_LUMA) bright++;
  }

  const top = Math.ceil(height * BORDER_TOP);
  const side = Math.ceil(width * BORDER_SIDE);
  const depth = Math.ceil(height * BORDER_DEPTH);
  const inBorder = (x: number, y: number) =>
    y < top || (y < depth && (x < side || x >= width - side));

  let lapSum = 0;
  let lapSq = 0;
  let lapCount = 0;
  let bSum = 0;
  let bSq = 0;
  let bEdges = 0;
  let bCount = 0;
  for (let y = 0; y < height; y++)
    for (let x = 0; x < width; x++) {
      const v = luma[y * width + x]!;
      const border = inBorder(x, y);
      if (border) {
        bSum += v;
        bSq += v * v;
        bCount++;
      }
      if (x === 0 || y === 0 || x === width - 1 || y === height - 1) continue;
      const lap =
        luma[(y - 1) * width + x]! +
        luma[(y + 1) * width + x]! +
        luma[y * width + x - 1]! +
        luma[y * width + x + 1]! -
        4 * v;
      lapSum += lap;
      lapSq += lap * lap;
      lapCount++;
      if (border) bEdges += Math.abs(lap);
    }

  const variance = (s: number, sq: number, c: number) =>
    c ? Math.max(0, sq / c - (s / c) ** 2) : 0;
  return {
    meanLuma: n ? sum / n : 0,
    darkShare: n ? dark / n : 0,
    brightShare: n ? bright / n : 0,
    borderStdDev: Math.sqrt(variance(bSum, bSq, bCount)),
    borderEdges: bCount ? bEdges / bCount : 0,
    sharpness: variance(lapSum, lapSq, lapCount),
  };
}

/** Hints worth showing for these stats, most useful first. */
export function toFrameHints(s: FrameStats): FrameHint[] {
  const hints: FrameHint[] = [];
  if (s.meanLuma < TOO_DARK_MEAN) hints.push("too_dark");
  else if (s.meanLuma > TOO_BRIGHT_MEAN || s.brightShare > TOO_BRIGHT_SHARE)
    hints.push("too_bright");
  if (s.sharpness < BLURRY_BELOW) hints.push("blurry");
  if (s.borderStdDev > BUSY_STD_DEV || s.borderEdges > BUSY_EDGES)
    hints.push("busy_background");
  return hints;
}
