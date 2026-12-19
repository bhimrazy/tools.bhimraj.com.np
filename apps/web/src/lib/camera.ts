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
    case "AbortError":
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
  readonly facing: Facing;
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
  /** The camera stopped by itself: the page was hidden, or the track ended. */
  onStop: (reason: "hidden" | "ended") => void;
}

/**
 * Opens the camera into `video`. Video only (no microphone), at up to 1080p, so a still is taken
 * from a frame rather than a full-sensor photo. Tracks stop on dispose, page hide or tab switch.
 */
export async function createCamera({
  facing,
  video,
  onStop,
}: CameraOptions): Promise<Camera> {
  if (!hasCameraApi()) throw new CameraError("unsupported");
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
    throw toCameraError(err);
  }
  const [track] = stream.getVideoTracks();
  let disposed = false;
  let wakeLock: WakeLockSentinel | null = null;

  const dispose = () => {
    if (disposed) return;
    disposed = true;
    for (const t of stream.getTracks()) t.stop();
    video.srcObject = null;
    void wakeLock?.release().catch(() => {});
    wakeLock = null;
    document.removeEventListener("visibilitychange", onVisibility);
    removeEventListener("pagehide", onPageHide);
  };
  const stopBy = (reason: "hidden" | "ended") => {
    if (disposed) return;
    dispose();
    onStop(reason);
  };
  const onVisibility = () => {
    if (document.visibilityState === "hidden") stopBy("hidden");
  };
  const onPageHide = () => stopBy("hidden");
  document.addEventListener("visibilitychange", onVisibility);
  addEventListener("pagehide", onPageHide);
  track?.addEventListener("ended", () => stopBy("ended"));

  video.muted = true;
  video.playsInline = true;
  video.srcObject = stream;
  try {
    await video.play();
  } catch (err) {
    dispose();
    throw toCameraError(err);
  }
  // Keeps the screen on while the camera is open, for the self-timer; decoration where missing.
  void navigator.wakeLock
    ?.request("screen")
    .then((lock) => {
      if (disposed) void lock.release();
      else wakeLock = lock;
    })
    .catch(() => {});

  const caps = (track?.getCapabilities?.() ?? {}) as { torch?: boolean };
  return {
    facing,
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
