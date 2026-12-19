import { maxBytesToKb, type Preset } from "@tools/presets";
import { formatKindList, getFormName } from "./form-name";
import { FORMAT_LABEL, formatDate } from "./format";

/** Search snippets cut off near this many characters. */
export const MAX_DESCRIPTION = 155;

// What the official page itself says, for forms whose figures are not checked yet.
// A form missing here gets the generic sentence. No third-party figure goes in this list.
const UNCHECKED_DESCRIPTION: Record<string, string> = {
  "Lok Sewa photo and signature":
    "Make your Lok Sewa photo and signature the right size. PSC's upload page asks for JPG or PNG under 500 KB; pixel sizes not yet confirmed.",
  "DV Lottery photo":
    "Make your DV Lottery photo the right size in your browser. Not yet checked against the State Department page, so open the source first.",
};

const dimsOf = (p: Preset) =>
  p.rule.width && p.rule.height ? `${p.rule.width}×${p.rule.height}` : null;

const joinAnd = (list: readonly string[]) =>
  list.length < 2
    ? list.join("")
    : `${list.slice(0, -1).join(", ")} and ${list.at(-1)}`;

/** Title and description for a form page. Figures appear only once every upload is checked. */
export function getFormMeta(uploads: readonly Preset[]): {
  title: string;
  description: string;
} {
  const name = getFormName(uploads[0]!);
  const kinds = formatKindList(uploads.map((p) => p.kind));
  const base = `${name} ${kinds}`;
  const checked = uploads.every((p) => p.verifiedAt !== null);

  if (!checked) {
    return {
      title: `${base} size`,
      description:
        UNCHECKED_DESCRIPTION[base] ??
        `Make your ${base} the right size, in your browser. Size rules not yet checked against the official notice. Your files stay on your device.`,
    };
  }

  const dims = uploads.map(dimsOf).filter((d): d is string => d !== null);
  const parts = uploads.map((p) => {
    const rule = [
      dimsOf(p) && `${dimsOf(p)} px`,
      `(${maxBytesToKb(p.rule.maxBytes)} KB)`,
    ]
      .filter(Boolean)
      .join(" ");
    return `${p.kind} ${rule}`;
  });
  const formats = [...new Set(uploads.map((p) => FORMAT_LABEL[p.rule.format]))];
  const latest = uploads
    .map((p) => p.verifiedAt!)
    .sort()
    .at(-1)!;
  return {
    title: dims.length ? `${base} size: ${joinAnd(dims)} px` : `${base} size`,
    description: `${name} ${parts.join(", ")}, ${formats.join(" or ")}. Checked ${formatDate(latest)} against the official instructions. Files stay on your device.`,
  };
}
