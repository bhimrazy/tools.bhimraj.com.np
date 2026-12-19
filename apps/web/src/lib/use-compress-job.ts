import { type CompressResult, ImageError, type Size } from "@tools/image";
import {
  CENTRE_FRAME,
  type CropFrame,
  isSameFrame,
  toCropRect,
} from "@tools/image/crop-frame";
import type { SizeRule } from "@tools/presets";
import {
  type ChangeEvent,
  type DragEvent,
  useEffect,
  useRef,
  useState,
} from "react";
import { getFrameSpace, isCropChanged } from "./crop-state";
import { clearHandoffUrl, isHandoffUrl, takeHandoff } from "./handoff";
import { getImageWorker } from "./image-worker";
import { markIslandReady, takePendingFile } from "./pending-file";
import { formatFigureKb } from "./units";

export interface Original {
  name: string;
  bytes: number;
  /** The file's own pixel size (EXIF orientation applied). */
  width: number;
  height: number;
  /** A display-size copy made in the worker (longest side ≤ 1600 px), never the file itself. */
  previewUrl: string;
  /** The preview's own pixel size. */
  previewSize: Size;
  /** The size compress jobs decode the file to on this device. */
  decodedSize: Size;
}

export type JobResult = CompressResult & {
  url: string;
  filename: string;
  /** The crop frame it was made with; null when the rule doesn't crop to a frame. */
  frame: CropFrame | null;
};

export type Phase = "empty" | "working" | "done" | "error";
export interface Failure {
  title: string;
  message: string;
}

const isHeic = (f: File) =>
  /hei[cf]/i.test(f.type) || /\.hei[cf]$/i.test(f.name);
const HEIC_MSG =
  "HEIC photos can't be opened yet. On iPhone, choose Settings › Camera › Formats › Most Compatible, or take a screenshot of the photo and add that.";

/** Plain words for each way a job can fail (`ImageError.code`). */
function toFailure(err: unknown, file: File): Failure {
  const code = err instanceof ImageError ? err.code : "internal";
  switch (code) {
    case "decode_failed":
      return {
        title: "Can't open this file",
        message: isHeic(file)
          ? HEIC_MSG
          : `Can't open ${file.name}. Choose a JPG, PNG or WebP image.`,
      };
    case "too_many_pixels":
      return {
        title: "Too large to open on this device",
        message:
          "Choose a smaller copy of the image, or open this page on a computer.",
      };
    case "timeout":
      return {
        title: "This took too long",
        message:
          "It was stopped so the page stays usable. Try a smaller image.",
      };
    case "unsupported_browser":
      return {
        title: "This browser can't make images",
        message: "Update your browser, or open this page in another one.",
      };
    default:
      return {
        title: "Something went wrong",
        message: "Try again, or choose another image.",
      };
  }
}

function toStem(name: string): string {
  const base = name
    .replace(/\.[^.]+$/, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
  return base.slice(0, 40) || "image";
}

interface JobOptions {
  /** The file input's id; also the key for a file caught before the code loaded. */
  inputId: string;
  /** The size rule to meet now. */
  target: SizeRule;
  /** On mount: the rule from values typed before hydration or from the URL, if they differ. */
  readMountTarget?: () => SizeRule;
  /** Takes a file handed over from the home page when the URL asks for this slot. */
  acceptsHandoff: () => boolean;
  /** Called with each new result, and null when it is cleared. */
  onResult?: (result: JobResult | null) => void;
}

/** One image job: the file, its preview, the worker run and the result. Shared by every tool UI. */
export function useCompressJob({
  inputId,
  target,
  readMountTarget,
  acceptsHandoff,
  onResult,
}: JobOptions) {
  const [file, setFile] = useState<File | null>(null);
  const [original, setOriginal] = useState<Original | null>(null);
  const [made, setMade] = useState<JobResult | null>(null);
  const [frame, setFrame] = useState<CropFrame>(CENTRE_FRAME);
  const [phase, setPhase] = useState<Phase>("empty");
  const [failure, setFailure] = useState<Failure | null>(null);
  const [dragging, setDragging] = useState(false);
  /** The rule the current file was last run with, to tell whether settings changed since. */
  const [ranWith, setRanWith] = useState<SizeRule | null>(null);

  const job = useRef<AbortController | null>(null);
  const root = useRef<HTMLDivElement>(null);
  const fileInput = useRef<HTMLInputElement>(null);
  const resultHeading = useRef<HTMLHeadingElement>(null);
  const alertHeading = useRef<HTMLHeadingElement>(null);
  const report = useRef(onResult);
  report.current = onResult;
  /** What to bring into view once the next result or error has rendered. */
  const toReveal = useRef<"result" | "alert" | null>(null);

  const space = getFrameSpace(ranWith ?? target, original?.decodedSize);
  const cropChanged = isCropChanged(made?.frame, frame, space);
  const result = cropChanged ? null : made;

  const reported = useRef<JobResult | null>(null);
  useEffect(() => {
    if (result === reported.current) return;
    reported.current = result;
    report.current?.(result);
  }, [result]);

  useEffect(() => {
    if (!made) return;
    const { url } = made;
    return () => URL.revokeObjectURL(url);
  }, [made]);

  useEffect(() => {
    if (!original) return;
    const { previewUrl } = original;
    return () => URL.revokeObjectURL(previewUrl);
  }, [original]);

  // After the commit that shows it: a kit folds its other slots in the render after that, which
  // moves this one, hence the second frame.
  useEffect(() => {
    const which = toReveal.current;
    if (!which || (phase !== "done" && phase !== "error")) return;
    toReveal.current = null;
    const heading = which === "alert" ? alertHeading : resultHeading;
    let id = requestAnimationFrame(
      () => (id = requestAnimationFrame(() => reveal(heading.current))),
    );
    return () => cancelAnimationFrame(id);
  }, [phase, made]);

  // Tells the page's update bar (src/lib/bind-update.ts) to wait while this tool holds a file.
  useEffect(() => {
    const island = root.current?.closest("[data-island]");
    island?.toggleAttribute("data-busy", phase !== "empty");
    return () => island?.removeAttribute("data-busy");
  }, [phase]);

  // The worker is shared by the page, so unmounting only stops this tool's own job.
  useEffect(() => () => job.current?.abort(), []);

  // Mounted: take over from the page's loader (src/lib/load-island.ts), and take any file that
  // arrived before the code did, or one handed over from the home page.
  useEffect(() => {
    const island = root.current?.closest("[data-island]");
    markIslandReady(island);
    const opts = readMountTarget?.() ?? target;
    const waiting = takePendingFile(island, inputId);
    if (waiting) void run(waiting, opts);
    else if (isHandoffUrl() && acceptsHandoff()) {
      clearHandoffUrl();
      void takeHandoff().then((f) => f && run(f, opts));
    }
    // Mount-only: later changes to the target or handlers must not re-run the handoff.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    const onPaste = (e: ClipboardEvent) => {
      // With several tools on a page, the paste goes to the one holding focus.
      const tools = document.querySelectorAll("[data-tool-slot]").length;
      if (tools > 1 && !root.current?.contains(document.activeElement)) return;
      const pasted = [...(e.clipboardData?.files ?? [])].find((f) =>
        f.type.startsWith("image/"),
      );
      if (pasted) {
        e.preventDefault();
        void run(pasted);
      }
    };
    document.addEventListener("paste", onPaste);
    return () => document.removeEventListener("paste", onPaste);
  });

  /**
   * Makes the file. A new file starts from the centre frame; `at` re-runs the same file with a moved
   * one. `quiet` (a setting changed) leaves focus and scroll where they are.
   */
  async function run(
    next: File,
    opts: SizeRule = target,
    at?: CropFrame,
    quiet = false,
  ) {
    job.current?.abort();
    const ctrl = new AbortController();
    job.current = ctrl;
    const isNew = !original || file !== next;
    const useFrame = isNew ? CENTRE_FRAME : (at ?? frame);
    setFile(next);
    setRanWith(opts);
    setMade(null);
    if (isNew) {
      // Until the new preview arrives, nothing of the previous photo (image, name, frame) is shown,
      // so a drag meant for it can't land on this one.
      setOriginal(null);
      setFrame(CENTRE_FRAME);
    }
    setFailure(null);
    setPhase("working");

    try {
      const images = await getImageWorker();
      let source = original;
      if (isNew) {
        // The page shows a copy the worker made at display size; it never decodes the original.
        const preview = await images.preview(next, ctrl.signal);
        if (ctrl.signal.aborted) return;
        source = {
          name: next.name,
          bytes: next.size,
          width: preview.width,
          height: preview.height,
          previewUrl: URL.createObjectURL(preview.blob),
          previewSize: preview.previewSize,
          decodedSize: preview.decodedSize,
        };
        setOriginal(source);
      }

      const frameSpace = getFrameSpace(opts, source?.decodedSize);
      // The centre frame is today's centre crop, so it sends no crop at all.
      const crop =
        frameSpace && !isSameFrame(useFrame, CENTRE_FRAME)
          ? toCropRect(useFrame, frameSpace)
          : undefined;
      const out = await images.compress(
        next,
        crop ? { ...opts, crop } : opts,
        ctrl.signal,
      );
      if (ctrl.signal.aborted) return;

      const ext = out.format === "image/webp" ? "webp" : "jpg";
      const filename = `${toStem(next.name)}-${out.width}x${out.height}-${formatFigureKb(out.bytes, out.fitsBytes)}kb.${ext}`;
      setMade({
        ...out,
        url: URL.createObjectURL(out.blob),
        filename,
        frame: frameSpace ? useFrame : null,
      });
      toReveal.current = quiet ? null : "result";
      setPhase("done");
    } catch (err) {
      if (
        ctrl.signal.aborted ||
        (err instanceof DOMException && err.name === "AbortError")
      )
        return;
      setFailure(toFailure(err, next));
      setOriginal(null);
      toReveal.current = "alert";
      setPhase("error");
    }
  }

  /** "Use this crop": makes the file again from the frame as it is now. */
  const applyCrop = () => {
    if (file && ranWith) void run(file, ranWith, frame);
  };

  const focusPicker = () =>
    requestAnimationFrame(() => fileInput.current?.focus());

  const cancel = () => {
    job.current?.abort();
    setFrame(CENTRE_FRAME);
    setOriginal(null);
    setFile(null);
    setPhase("empty");
    focusPicker();
  };

  const reset = () => {
    setMade(null);
    setFrame(CENTRE_FRAME);
    setOriginal(null);
    setFile(null);
    setPhase("empty");
    focusPicker();
  };

  const onInput = (e: ChangeEvent<HTMLInputElement>) => {
    const picked = e.currentTarget.files?.[0];
    e.currentTarget.value = "";
    if (picked) void run(picked);
  };

  const dropHandlers = {
    onDragOver: (e: DragEvent) => {
      e.preventDefault();
      setDragging(true);
    },
    onDragLeave: () => setDragging(false),
    onDrop: (e: DragEvent) => {
      e.preventDefault();
      setDragging(false);
      const dropped = e.dataTransfer?.files[0];
      if (dropped) void run(dropped);
    },
  };

  return {
    root,
    fileInput,
    resultHeading,
    alertHeading,
    file,
    ranWith,
    original,
    result,
    phase,
    frame,
    setFrame,
    space,
    cropChanged,
    applyCrop,
    failure,
    dragging,
    run,
    cancel,
    reset,
    onInput,
    dropHandlers,
  };
}

/**
 * Moves focus to a heading that just appeared and scrolls its block (`[data-reveal]`) into view: to
 * the top on phones, where it would otherwise land under the action bar; only as far as needed on
 * wider screens.
 */
export function reveal(heading: HTMLElement | null) {
  if (!heading) return;
  const block = heading.closest<HTMLElement>("[data-reveal]") ?? heading;
  block.scrollIntoView({
    block: matchMedia("(width < 48rem)").matches ? "start" : "nearest",
    behavior: isMotionAllowed() ? "smooth" : "instant",
  });
  heading.focus({ preventScroll: true });
}

/** False under `prefers-reduced-motion: reduce`; read only after a result exists (client side). */
export const isMotionAllowed = () =>
  typeof matchMedia === "function" &&
  !matchMedia("(prefers-reduced-motion: reduce)").matches;
