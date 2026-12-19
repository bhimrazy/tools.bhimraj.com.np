import type { Size } from "@tools/image";
import {
  type CropFrame,
  type FrameSpace,
  isSameFrame,
} from "@tools/image/crop-frame";
import type { SizeRule } from "@tools/presets";

/**
 * The frame's space when `rule` crops a photo to an exact shape, else null (fit on white, or free
 * size). The source side is the size compress jobs decode to on this device, so zoom never asks for
 * more pixels than the job will have.
 */
export function getFrameSpace(
  rule: SizeRule,
  decodedSize: Size | null | undefined,
): FrameSpace | null {
  const mode = rule.fit ?? "cover";
  if (mode !== "cover" || !rule.width || !rule.height || !decodedSize)
    return null;
  return {
    srcW: decodedSize.width,
    srcH: decodedSize.height,
    outW: rule.width,
    outH: rule.height,
  };
}

/**
 * True when the file was made from another frame than the one shown, including a frame moved while
 * the job was running: that file is not the one the user asked for.
 */
export function isCropChanged(
  madeWith: CropFrame | null | undefined,
  shown: CropFrame,
  space: FrameSpace | null,
): boolean {
  return Boolean(madeWith && space && !isSameFrame(madeWith, shown));
}
