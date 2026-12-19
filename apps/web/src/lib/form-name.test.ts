import { expect, test } from "bun:test";
import { presets } from "@tools/presets";
import {
  findStaleFormNames,
  formatKindList,
  getFormName,
  getUploadName,
} from "./form-name";

test("every named form exists", () => {
  expect(findStaleFormNames()).toEqual([]);
});

test("every preset has a short name and an upload name", () => {
  for (const p of presets) {
    expect(getFormName(p).length).toBeLessThan(p.formTitle.length + 1);
    expect(getUploadName(p)).toBe(`${getFormName(p)} ${p.kind}`);
  }
});

test("formatKindList joins kinds in plain English", () => {
  expect(formatKindList(["photo"])).toBe("photo");
  expect(formatKindList(["photo", "signature"])).toBe("photo and signature");
  expect(formatKindList(["photo", "signature", "scan"])).toBe(
    "photo, signature and scan",
  );
  expect(formatKindList(["photo", "photo"])).toBe("photo");
});
