import { expect, test } from "bun:test";
import { buildManifest } from "./build-manifest";

test("the manifest has no share target or file handler", () => {
  const manifest = buildManifest();
  expect(manifest).not.toHaveProperty("share_target");
  expect(manifest).not.toHaveProperty("file_handlers");
});

test("every URL in the manifest is relative, so it follows whichever host serves it", () => {
  expect(JSON.stringify(buildManifest())).not.toMatch(/https?:\/\//);
});
