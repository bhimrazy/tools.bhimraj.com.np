import type { CaptureGuide } from "@tools/image/guide";

/** The one line under the viewfinder that says what the guide is. An unchecked band is only "around". */
export function formatGuideCaption(guide: CaptureGuide): string {
  if (!guide.official)
    return "Guide, not an official size. Fit your head inside the outline.";
  const head = guide.headChecked
    ? "Top of hair to chin between the two outlines."
    : "Top of hair to chin between the two outlines (guide, not checked yet).";
  return guide.eyeBand?.checked
    ? `Eyes inside the band. ${head}`
    : `${head} Eyes around the band.`;
}

/** The label on the eye band itself. */
export const formatEyeLabel = (guide: CaptureGuide): string =>
  guide.eyeBand?.checked ? "Eyes" : "Eye band: guide, not checked yet";

/** The review's "Check it yourself" line for the eyes and head. */
export function formatFramingCheck(guide: CaptureGuide): string {
  if (!guide.official)
    return "Head inside the outline, looking straight at the camera";
  return guide.eyeBand?.checked
    ? "Eyes inside the band, head between the two outlines"
    : "Head between the two outlines, eyes around the band";
}
