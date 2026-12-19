import { ImageError, toErrorCode } from "./errors";
import type { Size } from "./image-size";
import type { Rect } from "./layout";
import type {
  CancelRequest,
  CompressRequest,
  PreviewRequest,
  WorkerResponse,
} from "./protocol";

export { ImageError, type ImageErrorCode } from "./errors";
export type { Rect } from "./layout";
export type { Size } from "./image-size";

export type OutputFormat = "image/jpeg" | "image/webp";

export interface CompressOptions {
  maxBytes: number;
  /** JPEG output under this is padded with a comment segment to reach it. */
  minBytes?: number;
  width?: number;
  height?: number;
  fit?: "cover" | "contain";
  format?: OutputFormat;
  /** CSS colour to flatten transparency onto (JPEG has no alpha). Default white. */
  background?: string;
  /**
   * With `fit: "cover"` and both sides set: the part of the source to keep, as fractions (0–1) of
   * its width and height (see `crop-frame.ts`). Default: centred, as large as the source allows.
   */
  crop?: Rect;
}

export interface CompressResult {
  blob: Blob;
  bytes: number;
  width: number;
  height: number;
  /** encoder quality used, 0–1 */
  quality: number;
  format: OutputFormat;
  /** false when the output is outside [minBytes, maxBytes] even at the smallest size tried */
  fitsBytes: boolean;
  /** Where the output came from: `src` in fractions of the source, `dst` in fractions of the output. */
  region: { src: Rect; dst: Rect };
}

/** A small copy for the page to show, and the source's own size (EXIF orientation applied). */
export interface ImagePreview {
  /** JPEG, longest side at most `PREVIEW_MAX_SIDE` (1600 px). */
  blob: Blob;
  width: number;
  height: number;
  /** The blob's own pixel size. */
  previewSize: Size;
  /** The size compress jobs decode the source to on this device (the pixel budget applied). */
  decodedSize: Size;
}

export interface ImageWorker {
  /** Rejects with an `ImageError` (switch on `code`), or the signal's reason when aborted. */
  compress(
    file: Blob,
    opts: CompressOptions,
    signal?: AbortSignal,
  ): Promise<CompressResult>;
  /** A display-size copy, decoded in the worker; shares the one-job-at-a-time queue. */
  preview(file: Blob, signal?: AbortSignal): Promise<ImagePreview>;
  /** Terminates the worker; the next call starts a fresh one. */
  dispose(): void;
}

export interface ImageWorkerOptions {
  /** Worker factory (tests pass a fake). Default: the bundled worker, or the main thread without OffscreenCanvas. */
  spawnWorker?: () => Worker;
  /** A worker job running longer than this is presumed hung: the worker is killed and the job fails with "timeout". */
  timeoutMs?: number;
  /** How long a cancelled job's worker gets to stop before it's killed. */
  cancelGraceMs?: number;
  /** How long an idle worker lives after the last job. */
  idleMs?: number;
}

/**
 * WASM/canvas heap never shrinks, so an idle worker is terminated to give memory back: after this
 * long, and at once when the page is hidden or going away (a new job just starts a fresh worker).
 */
const IDLE_MS = 5_000;
const TIMEOUT_MS = 60_000;
const CANCEL_GRACE_MS = 5_000;

type Task = { kind: "compress"; opts: CompressOptions } | { kind: "preview" };

interface Job {
  id: number;
  file: Blob;
  task: Task;
  ctrl: AbortController;
  resolve(result: CompressResult | ImagePreview): void;
  reject(reason: unknown): void;
}

const bundledWorker = () =>
  new Worker(new URL("./worker.ts", import.meta.url), { type: "module" });

const toImageError = (err: unknown) =>
  err instanceof ImageError
    ? err
    : new ImageError(
        toErrorCode(err),
        err instanceof Error ? err.message : String(err),
        { cause: err },
      );

/**
 * Runs compression in a lazily started module worker, one job at a time to keep
 * peak memory low on 2–3 GB phones. Falls back to the main thread where workers
 * can't draw (iOS < 16.4).
 */
export function createImageWorker(
  options: ImageWorkerOptions = {},
): ImageWorker {
  const {
    timeoutMs = TIMEOUT_MS,
    cancelGraceMs = CANCEL_GRACE_MS,
    idleMs = IDLE_MS,
  } = options;
  const spawnWorker =
    options.spawnWorker ??
    (typeof Worker !== "undefined" && typeof OffscreenCanvas !== "undefined"
      ? bundledWorker
      : undefined);
  let mainThread = !spawnWorker;
  let worker: Worker | undefined;
  let idle: ReturnType<typeof setTimeout> | undefined;
  let watchdog: ReturnType<typeof setTimeout> | undefined;
  let running: Job | undefined;
  const queue: Job[] = [];
  let nextId = 1;

  const isHidden = () => globalThis.document?.visibilityState === "hidden";
  /** Page hidden or leaving: free the worker unless a job is using it. */
  const onLeave = () => {
    if (!running && worker) stop();
  };
  const onVisibility = () => {
    if (isHidden()) onLeave();
  };

  function stop() {
    clearTimeout(idle);
    clearTimeout(watchdog);
    worker?.terminate();
    worker = undefined;
    globalThis.removeEventListener?.("pagehide", onLeave);
    globalThis.document?.removeEventListener?.(
      "visibilitychange",
      onVisibility,
    );
  }

  /** Settles `job` if it still holds the slot, then starts the next one. */
  const finish = (job: Job, settle: (job: Job) => void) => {
    if (running !== job) return;
    clearTimeout(watchdog);
    running = undefined;
    settle(job);
    next();
  };

  const kill = (err: ImageError) => {
    const job = running;
    stop();
    if (job) finish(job, (j) => j.reject(err));
  };

  const arm = (ms: number, err: () => ImageError) => {
    clearTimeout(watchdog);
    watchdog = setTimeout(() => kill(err()), ms);
  };

  const spawn = () => {
    const w = spawnWorker!();
    globalThis.addEventListener?.("pagehide", onLeave);
    globalThis.document?.addEventListener?.("visibilitychange", onVisibility);
    w.onmessage = ({ data: msg }: MessageEvent<WorkerResponse>) => {
      const job = running;
      if (msg.id !== job?.id) return;
      if (msg.ok) return finish(job, (j) => j.resolve(msg.result));
      if (msg.code === "unsupported_browser" && !job.ctrl.signal.aborted) {
        // The worker can't draw (no 2D OffscreenCanvas): rerun this and later jobs on the main thread.
        mainThread = true;
        stop();
        running = undefined;
        queue.unshift(job);
        return next();
      }
      finish(job, (j) => j.reject(new ImageError(msg.code, msg.message)));
    };
    w.onerror = (e) => {
      e.preventDefault();
      kill(new ImageError("internal", e.message || "Image worker failed"));
    };
    w.onmessageerror = () =>
      kill(
        new ImageError("internal", "Image worker sent an unreadable message"),
      );
    return w;
  };

  const runOnMain = (job: Job) => {
    import("./compress")
      .then(
        ({
          compressImage,
          readPreview,
        }): Promise<CompressResult | ImagePreview> =>
          job.task.kind === "compress"
            ? compressImage(job.file, job.task.opts, job.ctrl.signal)
            : readPreview(job.file, undefined, job.ctrl.signal),
      )
      .then(
        (result) => finish(job, (j) => j.resolve(result)),
        (err) => finish(job, (j) => j.reject(toImageError(err))),
      );
  };

  function next() {
    if (running) return;
    clearTimeout(idle);
    const job = queue.shift();
    if (!job) {
      if (worker) {
        if (isHidden()) stop();
        else idle = setTimeout(stop, idleMs);
      }
      return;
    }
    running = job;
    if (mainThread) return runOnMain(job);
    worker ??= spawn();
    arm(
      timeoutMs,
      () => new ImageError("timeout", "Image processing took too long"),
    );
    worker.postMessage(
      job.task.kind === "compress"
        ? ({
            id: job.id,
            file: job.file,
            options: job.task.opts,
          } satisfies CompressRequest)
        : ({
            id: job.id,
            file: job.file,
            preview: true,
          } satisfies PreviewRequest),
    );
  }

  function enqueue<T extends CompressResult | ImagePreview>(
    file: Blob,
    task: Task,
    signal?: AbortSignal,
  ): Promise<T> {
    return new Promise<T>((resolve, reject) => {
      if (signal?.aborted) return reject(signal.reason);
      const onAbort = () => {
        job.ctrl.abort(signal?.reason);
        const i = queue.indexOf(job);
        if (i >= 0) queue.splice(i, 1);
        // The slot stays busy until the job stops, so the next one never overlaps it.
        else if (running === job && worker) {
          worker.postMessage({
            id: job.id,
            cancel: true,
          } satisfies CancelRequest);
          arm(
            cancelGraceMs,
            () => new ImageError("timeout", "Image worker didn't stop"),
          );
        }
        reject(signal?.reason);
      };
      const job: Job = {
        id: nextId++,
        file,
        task,
        ctrl: new AbortController(),
        resolve: (result) => {
          signal?.removeEventListener("abort", onAbort);
          resolve(result as T);
        },
        reject: (reason) => {
          signal?.removeEventListener("abort", onAbort);
          reject(reason);
        },
      };
      signal?.addEventListener("abort", onAbort, { once: true });
      queue.push(job);
      next();
    });
  }

  return {
    compress: (file, opts, signal) =>
      enqueue<CompressResult>(file, { kind: "compress", opts }, signal),
    preview: (file, signal) =>
      enqueue<ImagePreview>(file, { kind: "preview" }, signal),
    dispose() {
      stop();
      const err = new ImageError("aborted", "Image worker disposed");
      const jobs = running ? [running, ...queue.splice(0)] : queue.splice(0);
      running = undefined;
      for (const job of jobs) {
        job.ctrl.abort(err);
        job.reject(err);
      }
    },
  };
}
