import type { Rect } from "./layout";

/**
 * The movable crop frame for a cover job: its centre as fractions (0–1) of the source, and how far
 * it is zoomed in. Zoom 1 is the largest frame of the output's shape that fits the source.
 */
export interface CropFrame {
  cx: number;
  cy: number;
  zoom: number;
}

/** Source size and output size, both in pixels. */
export interface FrameSpace {
  srcW: number;
  srcH: number;
  outW: number;
  outH: number;
}

export const CENTRE_FRAME: CropFrame = { cx: 0.5, cy: 0.5, zoom: 1 };
export const MAX_ZOOM = 4;

const clamp = (n: number, lo: number, hi: number) =>
  Math.min(hi, Math.max(lo, n));

/** Frame width and height at zoom 1, as fractions of the source. */
function getFullFrame({ srcW, srcH, outW, outH }: FrameSpace) {
  const k = Math.min(srcW / outW, srcH / outH);
  return {
    w: Math.min(1, (outW * k) / srcW),
    h: Math.min(1, (outH * k) / srcH),
  };
}

/**
 * How far the frame may zoom in: up to MAX_ZOOM, and never past the point where the frame holds
 * fewer source pixels than the output, so zooming never makes the photo blurrier.
 */
export function getMaxZoom(space: FrameSpace): number {
  const { srcW, srcH, outW, outH } = space;
  return clamp(Math.min(srcW / outW, srcH / outH), 1, MAX_ZOOM);
}

/** Keeps the zoom in range and the whole frame inside the source. */
export function clampFrame(f: CropFrame, space: FrameSpace): CropFrame {
  const zoom = clamp(f.zoom, 1, getMaxZoom(space));
  const full = getFullFrame(space);
  const w = full.w / zoom;
  const h = full.h / zoom;
  return {
    cx: clamp(f.cx, w / 2, 1 - w / 2),
    cy: clamp(f.cy, h / 2, 1 - h / 2),
    zoom,
  };
}

/** The frame as a crop rect, in fractions of the source (the `crop` option of a job). */
export function toCropRect(f: CropFrame, space: FrameSpace): Rect {
  const { cx, cy, zoom } = clampFrame(f, space);
  const full = getFullFrame(space);
  const w = full.w / zoom;
  const h = full.h / zoom;
  return { x: cx - w / 2, y: cy - h / 2, w, h };
}

/** Moves the frame by fractions of the source, stopping at its edges. */
export function moveFrame(
  f: CropFrame,
  dx: number,
  dy: number,
  space: FrameSpace,
): CropFrame {
  return clampFrame({ ...f, cx: f.cx + dx, cy: f.cy + dy }, space);
}

/** Zooms around the frame's centre, then keeps it inside the source. */
export function zoomFrame(
  f: CropFrame,
  zoom: number,
  space: FrameSpace,
): CropFrame {
  return clampFrame({ ...f, zoom }, space);
}

const EPSILON = 1e-6;

export function isSameFrame(a: CropFrame, b: CropFrame): boolean {
  return (
    Math.abs(a.cx - b.cx) < EPSILON &&
    Math.abs(a.cy - b.cy) < EPSILON &&
    Math.abs(a.zoom - b.zoom) < EPSILON
  );
}
