import {
  computeFrameStats,
  type FrameHint,
  toFrameHints,
} from "@tools/image/frame-stats";

/** Longest side of the copy the hints are computed on. */
export const SAMPLE_SIDE = 160;

export interface FrameSampler {
  /** Hints for the region (sx, sy, sw, sh) of `source`, read from a copy at most 160 px across. */
  read(
    source: CanvasImageSource,
    sx: number,
    sy: number,
    sw: number,
    sh: number,
  ): FrameHint[];
  dispose(): void;
}

export function createFrameSampler(): FrameSampler {
  const canvas = document.createElement("canvas");
  const ctx = canvas.getContext("2d", { willReadFrequently: true });
  return {
    read(source, sx, sy, sw, sh) {
      if (!ctx || sw < 1 || sh < 1) return [];
      const k = Math.min(1, SAMPLE_SIDE / Math.max(sw, sh));
      const w = Math.max(1, Math.round(sw * k));
      const h = Math.max(1, Math.round(sh * k));
      if (canvas.width !== w || canvas.height !== h) {
        canvas.width = w;
        canvas.height = h;
      }
      ctx.drawImage(source, sx, sy, sw, sh, 0, 0, w, h);
      return toFrameHints(computeFrameStats(ctx.getImageData(0, 0, w, h)));
    },
    dispose() {
      canvas.width = canvas.height = 0;
    },
  };
}

/** Plain words for each hint; never an error, the photo can still be taken. */
export const HINT_TEXT: Record<FrameHint, string> = {
  too_dark: "Too dark. Face a window or a lamp.",
  too_bright: "Too bright. Move out of direct sun.",
  blurry: "Looks blurry. Hold the phone still.",
  busy_background: "Busy background. Stand in front of a plain wall.",
};
