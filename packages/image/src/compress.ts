import { ImageError } from "./errors";
import type {
  CompressOptions,
  CompressResult,
  ImagePreview,
  OutputFormat,
} from "./index";
import {
  capLayout,
  capSize,
  computeLayout,
  MAX_CANVAS_PIXELS,
  pixelBudget,
  scaleLayout,
  type Layout,
  type Rect,
} from "./layout";
import { padJpeg } from "./pad";
import { readImageArea, readImageSize, type Size } from "./image-size";
import { searchEncoding } from "./encode-search";

/** 1 GiB as RGBA: no phone browser decodes this, so fail fast instead of crashing the tab. */
const MAX_SOURCE_PIXELS = 2 ** 28;
/** Downscaling never shrinks the shorter side below this. */
const MIN_SIDE_PX = 64;
/** Reaches the JPEG SOF marker past typical EXIF and ICC segments. */
const HEADER_BYTES = 256 * 1024;

type Canvas = OffscreenCanvas | HTMLCanvasElement;
type Context = OffscreenCanvasRenderingContext2D | CanvasRenderingContext2D;

const unsupported = () =>
  new ImageError("unsupported_browser", "This browser can't process images");

function surface(width: number, height: number): [Canvas, Context] {
  if (typeof OffscreenCanvas !== "undefined") {
    const canvas = new OffscreenCanvas(width, height);
    const ctx = canvas.getContext("2d");
    if (ctx) return [canvas, ctx];
  }
  // iOS < 16.4 has no OffscreenCanvas; the image worker then runs this on the main thread.
  if (typeof document !== "undefined") {
    const canvas = document.createElement("canvas");
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext("2d");
    if (ctx) return [canvas, ctx];
  }
  throw unsupported();
}

function toBlob(canvas: Canvas, type: string, quality: number): Promise<Blob> {
  if ("convertToBlob" in canvas) return canvas.convertToBlob({ type, quality });
  return new Promise((resolve, reject) =>
    canvas.toBlob(
      (blob) =>
        blob
          ? resolve(blob)
          : reject(new ImageError("internal", "Could not encode the image")),
      type,
      quality,
    ),
  );
}

/** Frees the backing store now instead of waiting for GC. */
function release(canvas: Canvas | undefined) {
  if (canvas) canvas.width = canvas.height = 0;
}

const whole = (b: ImageBitmap): Rect => ({
  x: 0,
  y: 0,
  w: b.width,
  h: b.height,
});

/** Crops `r` out of `src` and scales it to w×h. */
async function crop(
  src: ImageBitmap,
  r: Rect,
  w: number,
  h: number,
): Promise<ImageBitmap> {
  const out = await createImageBitmap(src, r.x, r.y, r.w, r.h, {
    resizeWidth: w,
    resizeHeight: h,
    resizeQuality: "high",
  });
  if (out.width === w && out.height === h) return out;
  // Browsers that ignore resize options return the crop unscaled; scale it on a canvas.
  out.close();
  const [canvas, ctx] = surface(w, h);
  try {
    ctx.imageSmoothingQuality = "high";
    ctx.drawImage(src, r.x, r.y, r.w, r.h, 0, 0, w, h);
    return await createImageBitmap(canvas);
  } finally {
    release(canvas);
  }
}

/** Same aspect, longest side ≤ maxSide. */
function capSide(size: Size, maxSide: number): Size {
  const k = maxSide / Math.max(size.width, size.height);
  if (k >= 1) return size;
  return {
    width: Math.max(1, Math.floor(size.width * k)),
    height: Math.max(1, Math.floor(size.height * k)),
  };
}

interface Decoded {
  bitmap: ImageBitmap;
  /** The source's own size as displayed (EXIF orientation applied), before any capping. */
  size: Size;
}

/**
 * Decodes at most `budget` pixels, and at most `maxSide` on the longest side. The header gives the
 * size up front, so large images decode straight to the capped size instead of holding a full-size
 * copy (50 MP ≈ 200 MB) first. EXIF orientation is applied: `imageOrientation` is left at its
 * default, since browsers that only know the old enum reject "from-image".
 */
async function decode(
  file: Blob,
  budget: number,
  maxSide = Infinity,
): Promise<Decoded> {
  const head = new Uint8Array(await file.slice(0, HEADER_BYTES).arrayBuffer());
  const size = readImageSize(head);
  // Fail closed: a size we can't read could be any size, and decoding it could exhaust memory.
  const area = size ? size.width * size.height : readImageArea(head);
  if (area === undefined)
    throw new ImageError("decode_failed", "This image's size can't be read");
  if (area > MAX_SOURCE_PIXELS)
    throw new ImageError("too_many_pixels", "This image has too many pixels");
  const fitted = (s: Size) =>
    capSide(capSize(s.width, s.height, budget), maxSide);
  const capped =
    size &&
    (fitted(size).width !== size.width || fitted(size).height !== size.height)
      ? fitted(size)
      : undefined;
  let bitmap: ImageBitmap;
  try {
    bitmap = await createImageBitmap(
      file,
      capped
        ? {
            resizeWidth: capped.width,
            resizeHeight: capped.height,
            resizeQuality: "high",
          }
        : {},
    );
  } catch (err) {
    throw new ImageError("decode_failed", "This file couldn't be decoded", {
      cause: err,
    });
  }
  const own = size ?? { width: bitmap.width, height: bitmap.height };
  // Size known only as a pixel count, or a browser that ignored the resize options.
  const within = fitted(bitmap);
  if (within.width === bitmap.width && within.height === bitmap.height)
    return { bitmap, size: own };
  try {
    return {
      bitmap: await crop(bitmap, whole(bitmap), within.width, within.height),
      size: own,
    };
  } finally {
    bitmap.close();
  }
}

/** Longest side of the on-screen copy: sharp on a phone screen, about 7.7 MB as RGBA. */
export const PREVIEW_MAX_SIDE = 1600;

/**
 * A small JPEG of the image for the page to show, so the page never decodes the full-size original.
 * Transparency is shown on white, as the saved file will be.
 */
export async function readPreview(
  file: Blob,
  maxSide = PREVIEW_MAX_SIDE,
  signal?: AbortSignal,
): Promise<ImagePreview> {
  signal?.throwIfAborted();
  if (typeof createImageBitmap === "undefined") throw unsupported();
  const { bitmap, size } = await decode(
    file,
    pixelBudget(deviceMemory()),
    maxSide,
  );
  let canvas: Canvas | undefined;
  try {
    signal?.throwIfAborted();
    const { width, height } = bitmap;
    canvas = render(
      bitmap,
      { width, height, src: whole(bitmap), dst: whole(bitmap) },
      "#ffffff",
    );
    const blob = await toBlob(canvas, "image/jpeg", 0.85);
    return { blob, width: size.width, height: size.height };
  } finally {
    bitmap.close();
    release(canvas);
  }
}

function render(
  bitmap: ImageBitmap,
  layout: Layout,
  background: string,
): Canvas {
  const [canvas, ctx] = surface(layout.width, layout.height);
  // Invalid colours are ignored by fillStyle, so white stays as the fallback.
  ctx.fillStyle = "#ffffff";
  ctx.fillStyle = background;
  ctx.fillRect(0, 0, layout.width, layout.height);
  const { dst } = layout;
  ctx.drawImage(bitmap, dst.x, dst.y, dst.w, dst.h);
  return canvas;
}

interface Encoding {
  blob: Blob;
  bytes: number;
  width: number;
  height: number;
  format: OutputFormat;
}

const deviceMemory = () =>
  (globalThis.navigator as { deviceMemory?: number } | undefined)?.deviceMemory;

export async function compressImage(
  file: Blob,
  opts: CompressOptions,
  signal?: AbortSignal,
): Promise<CompressResult> {
  signal?.throwIfAborted();
  if (typeof createImageBitmap === "undefined") throw unsupported();
  for (const side of [opts.width, opts.height]) {
    if (side !== undefined && !(side >= 1 && Number.isFinite(side)))
      throw new RangeError("width/height must be ≥ 1");
  }
  const width = opts.width && Math.round(opts.width);
  const height = opts.height && Math.round(opts.height);
  const background = opts.background ?? "#ffffff";
  const minBytes = opts.minBytes ?? 0;
  let format: OutputFormat = opts.format ?? "image/jpeg";
  // Explicit dimensions are a requirement (e.g. a portal's photo size), so only free-size jobs shrink.
  const fixedSize = Boolean(width || height);

  const { bitmap: source } = await decode(file, pixelBudget(deviceMemory()));
  // Read now: a closed bitmap reports 0 × 0.
  const srcW = source.width;
  const srcH = source.height;
  let image = source;
  let canvas: Canvas | undefined;
  try {
    signal?.throwIfAborted();
    const base = capLayout(
      computeLayout(source.width, source.height, {
        ...(width && { width }),
        ...(height && { height }),
        ...(opts.fit && { fit: opts.fit }),
        ...(opts.crop && { crop: opts.crop }),
      }),
      MAX_CANVAS_PIXELS,
    );
    const { src, dst } = base;
    const identity =
      src.w === source.width &&
      src.h === source.height &&
      dst.w === src.w &&
      dst.h === src.h;
    if (!identity) {
      // Crop + resize once up front, so later attempts work on output-sized pixels and the source can go.
      image = await crop(source, src, dst.w, dst.h);
      source.close();
    }
    const fitted = image;

    let canvasScale = 0;
    const draw = async (scale: number) => {
      if (canvas && scale === canvasScale) return canvas;
      release(canvas);
      const layout = scaleLayout(base, scale);
      if (scale === 1) {
        canvas = render(fitted, layout, background);
        // Fixed-size jobs never redraw, so the canvas is the only copy needed.
        if (fixedSize) fitted.close();
      } else {
        const scaled = await crop(
          fitted,
          whole(fitted),
          layout.dst.w,
          layout.dst.h,
        );
        try {
          canvas = render(scaled, layout, background);
        } finally {
          scaled.close();
        }
      }
      canvasScale = scale;
      return canvas;
    };

    const encode = async (
      quality: number,
      scale: number,
    ): Promise<Encoding> => {
      const c = await draw(scale);
      let blob = await toBlob(c, format, quality);
      if (blob.type !== format) {
        // Safari can't encode WebP and silently returns PNG instead.
        if (format === "image/jpeg")
          throw new ImageError(
            "unsupported_browser",
            "This browser can't encode JPEG",
          );
        format = "image/jpeg";
        blob = await toBlob(c, format, quality);
      }
      return {
        blob,
        bytes: blob.size,
        width: c.width,
        height: c.height,
        format,
      };
    };

    const found = await searchEncoding(encode, {
      maxBytes: opts.maxBytes,
      minBytes,
      ...(signal && { signal }),
      policy: fixedSize ? "fixed" : "free",
      minScale: Math.min(1, MIN_SIDE_PX / Math.min(base.width, base.height)),
    });
    const { width: w, height: h, format: f } = found.result;
    let { blob } = found.result;
    // WebP isn't padded: byte minimums come from portals that take JPEG only, and a valid
    // padding chunk would mean rewriting a simple WebP into the extended (VP8X) layout.
    if (blob.size < minBytes && f === "image/jpeg") {
      const padded = padJpeg(
        new Uint8Array(await blob.arrayBuffer()),
        minBytes,
      );
      if (padded.length <= opts.maxBytes)
        blob = new Blob([padded], { type: f });
    }
    return {
      blob,
      bytes: blob.size,
      width: w,
      height: h,
      quality: found.quality,
      format: f,
      fitsBytes: blob.size >= minBytes && blob.size <= opts.maxBytes,
      region: {
        src: {
          x: src.x / srcW,
          y: src.y / srcH,
          w: src.w / srcW,
          h: src.h / srcH,
        },
        dst: {
          x: dst.x / base.width,
          y: dst.y / base.height,
          w: dst.w / base.width,
          h: dst.h / base.height,
        },
      },
    };
  } finally {
    source.close();
    image.close();
    release(canvas);
  }
}
