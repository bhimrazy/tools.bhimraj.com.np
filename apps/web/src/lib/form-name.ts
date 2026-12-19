import {
  formPath,
  groupByForm,
  type Preset,
  type UploadKind,
} from "@tools/presets";

// Each form's one short name, used for every label: title, H1, breadcrumb, search, footer, routes.
// Keyed by form page path; a form missing here falls back to its preset `formTitle`.
// TODO(presets): move to a `formName` field on the preset once the presets track adds it.
const FORM_NAME: Record<string, string> = {
  "/forms/np/psc/lok-sewa-application": "Lok Sewa",
  "/forms/us/state-dept/dv-lottery-entry": "DV Lottery",
  "/forms/bd/teletalk/job-application": "Teletalk",
};

/** "Lok Sewa" */
export const getFormName = (p: Preset): string =>
  FORM_NAME[formPath(p)] ?? p.formTitle;

/** "Lok Sewa photo" */
export const getUploadName = (p: Preset): string =>
  `${getFormName(p)} ${p.kind}`;

/** "photo", "photo and signature", "photo, signature and scan" */
export function formatKindList(kinds: readonly UploadKind[]): string {
  const list = [...new Set(kinds)];
  if (list.length < 2) return list.join("");
  return `${list.slice(0, -1).join(", ")} and ${list.at(-1)}`;
}

/** Paths named above that no preset uses; a test keeps this list honest. */
export const findStaleFormNames = (): string[] => {
  const live = new Set(groupByForm().keys());
  return Object.keys(FORM_NAME).filter((path) => !live.has(path));
};
