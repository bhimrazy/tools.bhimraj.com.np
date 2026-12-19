/**
 * Widest the compare view may be drawn, in CSS px, so the original's preview is never shown larger
 * than its own pixels. Both sides are drawn at the same size, so at or under this width the saved
 * file can't look sharper than the original only because the page shows a smaller copy of it.
 */
export function getCompareMaxWidth({
  previewPx,
  share,
  zoom,
  dpr,
}: {
  /** Preview pixels across the part of the source the output shows. */
  previewPx: number;
  /** Share of the view's width that part fills (1 for a crop, less when fitted on a background). */
  share: number;
  /** 1, or 2 for Zoom 2×. */
  zoom: number;
  dpr: number;
}): number {
  return previewPx / (share * zoom * Math.max(1, dpr));
}

/** Zoom 2× is offered only when it can magnify without drawing the preview past its own pixels. */
export function canZoomCompare(
  limits: Parameters<typeof getCompareMaxWidth>[0],
  viewWidth: number,
): boolean {
  return getCompareMaxWidth({ ...limits, zoom: 2 }) >= viewWidth;
}
