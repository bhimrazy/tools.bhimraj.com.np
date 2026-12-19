import { getViewfinderCrop } from "@tools/image/guide";

export type Facing = "user" | "environment";

export type CameraErrorCode =
  /** Permission refused, or blocked by the page's Permissions-Policy. */
  | "denied"
  | "no_camera"
  /** Another app holds the camera. */
  | "in_use"
  /** No `mediaDevices`: an insecure (http) page or an old browser. */
  | "unsupported"
  | "failed";

export class CameraError extends Error {
  constructor(readonly code: CameraErrorCode) {
    super(code);
    this.name = "CameraError";
  }
}

function toCameraError(err: unknown): CameraError {
  const name = err instanceof DOMException ? err.name : "";
  switch (name) {
    case "NotAllowedError":
    case "SecurityError":
      return new CameraError("denied");
    case "NotFoundError":
    case "OverconstrainedError":
      return new CameraError("no_camera");
    case "NotReadableError":
      return new CameraError("in_use");
    default:
      return new CameraError("failed");
  }
}

/** True where `getUserMedia` can be called: a secure page in a browser that has it. */
export const hasCameraApi = () =>
  typeof navigator !== "undefined" &&
  typeof navigator.mediaDevices?.getUserMedia === "function";

export interface Camera {
  /** The camera actually opened, where the browser says; else the one asked for. */
  readonly facing: Facing;
  /** More than one camera, so switching can do something. */
  readonly canSwitch: boolean;
  /** The track offers a torch (mostly back cameras on Android). */
  readonly hasTorch: boolean;
  setTorch(on: boolean): Promise<void>;
  /** The centred part of the current frame in `aspect` (width / height), under the canvas pixel cap. */
  captureFrame(aspect: number): Promise<ImageBitmap>;
  /** Stops every track and releases the wake lock. Safe to call twice. */
  dispose(): void;
}

interface CameraOptions {
  facing: Facing;
  video: HTMLVideoElement;
  /** The camera stopped by itself: the page was hidden, or the track ended or stayed muted. */
  onStop: (reason: "hidden" | "ended") => void;
  /** Aborting stops the stream, even one that arrives after the abort, and rejects with AbortError. */
  signal: AbortSignal;
}

/** How long a muted track (another app took the camera, an iOS interruption) may stay muted. */
const MUTE_GRACE_MS = 800;

const isFacing = (v: unknown): v is Facing =>
  v === "user" || v === "environment";

async function countCameras(): Promise<number> {
  try {
    const devices = await navigator.mediaDevices.enumerateDevices();
    return devices.filter((d) => d.kind === "videoinput").length;
  } catch {
    return 1;
  }
}

/**
 * Opens the camera into `video`. Video only (no microphone), at up to 1080p, so a still is taken
 * from a frame rather than a full-sensor photo. Tracks stop on dispose, abort, page hide or tab switch.
 */
export async function createCamera({
  facing,
  video,
  onStop,
  signal,
}: CameraOptions): Promise<Camera> {
  if (!hasCameraApi()) throw new CameraError("unsupported");
  const aborted = () =>
    new DOMException("Camera start cancelled", "AbortError");
  if (signal.aborted) throw aborted();
  let stream: MediaStream;
  try {
    stream = await navigator.mediaDevices.getUserMedia({
      audio: false,
      video: {
        // Not `exact`, so a laptop with one camera still opens it.
        facingMode: facing,
        width: { ideal: 1920 },
        height: { ideal: 1080 },
      },
    });
  } catch (err) {
    if (signal.aborted) throw aborted();
    throw toCameraError(err);
  }
  const [track] = stream.getVideoTracks();
  let disposed = false;
  let wakeLock: WakeLockSentinel | null = null;
  let muteTimer: ReturnType<typeof setTimeout> | undefined;

  // Declarations, so dispose() can remove them before they are added.
  function stopBy(reason: "hidden" | "ended") {
    if (disposed) return;
    dispose();
    onStop(reason);
  }
  function onVisibility() {
    if (document.visibilityState === "hidden") stopBy("hidden");
  }
  function onPageHide() {
    stopBy("hidden");
  }
  const dispose = () => {
    if (disposed) return;
    disposed = true;
    clearTimeout(muteTimer);
    for (const t of stream.getTracks()) t.stop();
    // A newer start may already own the element.
    if (video.srcObject === stream) video.srcObject = null;
    void wakeLock?.release().catch(() => {});
    wakeLock = null;
    document.removeEventListener("visibilitychange", onVisibility);
    removeEventListener("pagehide", onPageHide);
    signal.removeEventListener("abort", dispose);
  };
  // Closed or restarted while the permission prompt was up: this stream is not wanted.
  if (signal.aborted) {
    dispose();
    throw aborted();
  }
  signal.addEventListener("abort", dispose);

  document.addEventListener("visibilitychange", onVisibility);
  addEventListener("pagehide", onPageHide);
  track?.addEventListener("ended", () => stopBy("ended"));
  track?.addEventListener("mute", () => {
    clearTimeout(muteTimer);
    muteTimer = setTimeout(() => {
      if (track.muted) stopBy("ended");
    }, MUTE_GRACE_MS);
  });
  track?.addEventListener("unmute", () => clearTimeout(muteTimer));

  video.muted = true;
  video.playsInline = true;
  video.srcObject = stream;
  try {
    await video.play();
  } catch {
    dispose();
    if (signal.aborted) throw aborted();
    // Permission is already granted here, so this is not "denied": the player itself failed.
    throw new CameraError("failed");
  }
  const cameras = await countCameras();
  if (signal.aborted || disposed) throw aborted();
  // Keeps the screen on while the camera is open, for the self-timer; decoration where missing.
  void navigator.wakeLock
    ?.request("screen")
    .then((lock) => {
      if (disposed) void lock.release();
      else wakeLock = lock;
    })
    .catch(() => {});

  const caps = (track?.getCapabilities?.() ?? {}) as { torch?: boolean };
  const reported = track?.getSettings?.().facingMode;
  return {
    facing: isFacing(reported) ? reported : facing,
    canSwitch: cameras > 1,
    hasTorch: caps.torch === true,
    async setTorch(on) {
      await track?.applyConstraints({
        advanced: [{ torch: on } as MediaTrackConstraintSet],
      });
    },
    async captureFrame(aspect) {
      const c = getViewfinderCrop(
        { width: video.videoWidth, height: video.videoHeight },
        aspect,
      );
      // Drawn from the video element, so the still is never mirrored like the front preview.
      return c.outW === c.sw && c.outH === c.sh
        ? createImageBitmap(video, c.sx, c.sy, c.sw, c.sh)
        : createImageBitmap(video, c.sx, c.sy, c.sw, c.sh, {
            resizeWidth: c.outW,
            resizeHeight: c.outH,
            resizeQuality: "high",
          });
    },
    dispose,
  };
}

/** Encodes a captured still as a JPEG file for the slot's usual job, then frees the bitmap. */
export async function toPhotoFile(bitmap: ImageBitmap): Promise<File> {
  const canvas = document.createElement("canvas");
  canvas.width = bitmap.width;
  canvas.height = bitmap.height;
  canvas.getContext("2d")?.drawImage(bitmap, 0, 0);
  bitmap.close();
  const blob = await new Promise<Blob | null>((resolve) =>
    canvas.toBlob(resolve, "image/jpeg", 0.92),
  );
  // Release the canvas's backing store now rather than at garbage collection.
  canvas.width = canvas.height = 0;
  if (!blob) throw new CameraError("failed");
  return new File([blob], "camera-photo.jpg", {
    type: "image/jpeg",
    lastModified: Date.now(),
  });
}
