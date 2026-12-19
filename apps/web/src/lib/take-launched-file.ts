// Desktop "Open with" on an image (manifest `file_handlers`): the browser launches the app on
// /compress-image with the file in `launchQueue`. Keep it the way a dropped file is kept
// (handoff.ts) and reload with the flag, so the tool takes it. Chromium only; elsewhere a no-op.
import { HANDOFF_PARAM, saveHandoff } from "./handoff";

interface LaunchParams {
  files: { getFile(): Promise<File> }[];
}
type LaunchQueueWindow = Window & {
  launchQueue?: { setConsumer(consumer: (p: LaunchParams) => void): void };
};

export function takeLaunchedFile(): void {
  const queue = (window as LaunchQueueWindow).launchQueue;
  queue?.setConsumer(async ({ files }) => {
    const handle = files[0];
    if (!handle) return;
    const file = await handle.getFile();
    if (!file.type.startsWith("image/") || !(await saveHandoff(file))) return;
    location.replace(`/compress-image?${HANDOFF_PARAM}=1`);
  });
}
