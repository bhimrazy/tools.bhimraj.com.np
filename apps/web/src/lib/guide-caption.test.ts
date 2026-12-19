import { expect, test } from "bun:test";
import { computeGuide } from "@tools/image/guide";
import {
  formatEyeLabel,
  formatFramingCheck,
  formatGuideCaption,
} from "./guide-caption";

const size = { width: 600, height: 600 };
const head = { range: [0.5, 0.69], checked: true } as const;
const eyes = (checked: boolean) => ({ range: [0.56, 0.69], checked }) as const;

test("a checked eye band reads as the rule", () => {
  const g = computeGuide(size, { head, eyesFromBottom: eyes(true) });
  expect(formatGuideCaption(g)).toBe(
    "Eyes inside the band. Top of hair to chin between the two outlines.",
  );
  expect(formatEyeLabel(g)).toBe("Eyes");
  expect(formatFramingCheck(g)).toContain("Eyes inside the band");
});

test("an unchecked eye band is labelled as a guide and only 'around'", () => {
  const g = computeGuide(size, { head, eyesFromBottom: eyes(false) });
  expect(formatGuideCaption(g)).toBe(
    "Top of hair to chin between the two outlines. Eyes around the band.",
  );
  expect(formatEyeLabel(g)).toBe("Eye band: guide, not checked yet");
  expect(formatFramingCheck(g)).not.toContain("inside the band");
});

test("unchecked head outlines say so; no figures means the generic guide", () => {
  const g = computeGuide(size, {
    head: { ...head, checked: false },
    eyesFromBottom: eyes(true),
  });
  expect(formatGuideCaption(g)).toContain("(guide, not checked yet)");
  expect(formatGuideCaption(computeGuide({ width: 300, height: 350 }))).toBe(
    "Guide, not an official size. Fit your head inside the outline.",
  );
});
