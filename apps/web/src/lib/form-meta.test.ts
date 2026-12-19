import { expect, test } from "bun:test";
import { groupByForm } from "@tools/presets";
import { getFormMeta, MAX_DESCRIPTION } from "./form-meta";

const forms = [...groupByForm().values()];

test("every form description is within the snippet length", () => {
  for (const uploads of forms)
    expect(getFormMeta(uploads).description.length).toBeLessThanOrEqual(
      MAX_DESCRIPTION,
    );
});

test("a checked form carries its figures and date; an unchecked one carries none", () => {
  for (const uploads of forms) {
    const { title, description } = getFormMeta(uploads);
    const checked = uploads.every((p) => p.verifiedAt);
    expect(/\d×\d/.test(title)).toBe(checked);
    if (!checked) expect(/×/.test(description)).toBe(false);
  }
});

test("Teletalk title and description match the reviewed text", () => {
  const uploads = forms.find((u) => u[0]!.org === "teletalk")!;
  expect(getFormMeta(uploads)).toEqual({
    title: "Teletalk photo and signature size: 300×300 and 300×80 px",
    description:
      "Teletalk photo 300×300 px (100 KB), signature 300×80 px (60 KB), JPG. Checked 19 Dec 2026 against the official instructions. Files stay on your device.",
  });
});
