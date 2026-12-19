import type { ImageWorker } from "@tools/image";

let shared: Promise<ImageWorker> | undefined;

/**
 * One image worker for the page, so a form's slots queue behind each other instead of decoding two
 * photos at once. It is never disposed here: it stops itself after 30 s idle and restarts on use.
 */
export function getImageWorker(): Promise<ImageWorker> {
  shared ??= import("@tools/image").then(
    ({ createImageWorker }) => createImageWorker(),
    (err: unknown) => {
      shared = undefined;
      throw err;
    },
  );
  return shared;
}
