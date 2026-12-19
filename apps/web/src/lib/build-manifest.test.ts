import { expect, test } from "bun:test";
import { buildManifest } from "./build-manifest";

test("the manifest takes shares and opens images only while the worker can handle them", () => {
  const normal = buildManifest({ kill: false });
  expect(normal.share_target).toMatchObject({
    method: "POST",
    action: "/share-target",
  });
  expect(normal.file_handlers?.length).toBeGreaterThan(0);

  const kill = buildManifest({ kill: true });
  expect(kill).not.toHaveProperty("share_target");
  expect(kill).not.toHaveProperty("file_handlers");
  expect(kill.shortcuts.length).toBe(normal.shortcuts.length);
});

test("every URL in the manifest is relative, so it follows whichever host serves it", () => {
  expect(JSON.stringify(buildManifest({ kill: false }))).not.toMatch(
    /https?:\/\//,
  );
});
