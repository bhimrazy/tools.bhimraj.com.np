import {
  CENTRE_FRAME,
  type CropFrame,
  type FrameSpace,
  getMaxZoom,
  isSameFrame,
  moveFrame,
  toCropRect,
  zoomFrame,
} from "@tools/image/crop-frame";
import ChevronsLeftRight from "lucide-react/icons/chevrons-left-right";
import Minus from "lucide-react/icons/minus";
import Plus from "lucide-react/icons/plus";
import SquareSplitHorizontal from "lucide-react/icons/square-split-horizontal";
import ZoomIn from "lucide-react/icons/zoom-in";
import {
  type KeyboardEvent,
  type PointerEvent,
  type ReactNode,
  useId,
  useLayoutEffect,
  useRef,
  useState,
} from "react";
import { cn } from "cn";
import { canZoomCompare, getCompareMaxWidth } from "../lib/compare-view";
import { Button } from "@/components/ui/button";
import { Slider } from "@/components/ui/slider";
import { formatFigureKb, formatFileSize } from "../lib/units";
import type { JobResult, Original } from "../lib/use-compress-job";

export interface FilePreviewProps {
  original: Original;
  /** The current result; null while working or after the frame moved. */
  result: JobResult | null;
  /** Set when the rule crops a photo to an exact shape: the frame is shown and can move. */
  space: FrameSpace | null;
  frame: CropFrame;
  onFrame: (f: CropFrame) => void;
  /** The frame moved since the file was made. */
  cropChanged: boolean;
  onApplyCrop: () => void;
  /** "Use this crop" is filled; false when another control holds the view's main action. */
  applyIsMain: boolean;
  /** Hide "Use this crop" below 768px, where the phone bar holds it. */
  applyInBar: boolean;
  /** "Move the frame to fit your face." */
  cropHint: string;
  /** Background the saved file is flattened onto (the before side of the compare view uses it too). */
  background: string;
  /** The stage's size and fill, e.g. "h-[240px] bg-paper". */
  stageClassName: string;
  /** Alt text for the image shown when there is no frame and no comparison. */
  alt: string;
  /** Tags and badges drawn over the stage (not over the compare view). */
  overlay?: ReactNode;
  /** Classes for the controls row, to match the host's padding. */
  controlsClassName?: string;
}

/** Keys move the frame by this share of the source; Shift moves it ten times as far. */
const KEY_STEP = 0.01;

/**
 * Sizes `box` to the largest rect of `aspect` inside `area`, at most `maxWidth` wide, and reports the
 * width it chose. Set through the CSSOM: this renders only on the client, after a file is chosen, so
 * no style attribute reaches the server HTML (CSP).
 */
function useContainBox(aspect: number, maxWidth = Infinity) {
  const area = useRef<HTMLDivElement>(null);
  const box = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(0);
  useLayoutEffect(() => {
    const a = area.current;
    const b = box.current;
    if (!a || !b) return;
    const resize = () => {
      const w = Math.min(a.clientWidth, a.clientHeight * aspect, maxWidth);
      b.style.width = `${Math.floor(w)}px`;
      b.style.height = `${Math.floor(w / aspect)}px`;
      setWidth(Math.floor(w));
    };
    resize();
    const ro = new ResizeObserver(resize);
    ro.observe(a);
    return () => ro.disconnect();
  }, [aspect, maxWidth]);
  return { area, box, width };
}

/** The file in its slot: the movable crop frame for photos, the image otherwise, and Compare once a file is made. */
export default function FilePreview(props: FilePreviewProps) {
  const {
    original,
    result,
    space,
    cropChanged,
    stageClassName,
    alt,
    overlay,
    controlsClassName,
  } = props;
  const [comparing, setComparing] = useState(false);
  const [zoomed, setZoomed] = useState(false);
  const [canZoom, setCanZoom] = useState(true);
  const showCompare = comparing && result !== null;

  return (
    <div className="grid">
      <div className={cn("relative overflow-hidden", stageClassName)}>
        {showCompare ? (
          <CompareStage
            original={original}
            result={result}
            zoomed={zoomed && canZoom}
            onCanZoom={setCanZoom}
            background={props.background}
          />
        ) : space ? (
          <CropStage {...props} space={space} />
        ) : (
          <div className="absolute inset-3 grid place-items-center md:inset-4">
            <img
              src={result?.url ?? original.previewUrl}
              alt={alt}
              className="max-h-full max-w-full object-contain"
            />
          </div>
        )}
        {!showCompare && overlay}
      </div>

      {(space || result || cropChanged) && (
        <div
          className={cn(
            "grid gap-2.5 border-b border-line px-4 py-3",
            controlsClassName,
          )}
        >
          {space && !showCompare && <CropControls {...props} space={space} />}
          {showCompare && (
            <dl className="num grid grid-cols-2 gap-x-3 text-[13px] leading-snug">
              <div className="grid">
                <dt className="font-semibold text-ink">Original</dt>
                <dd className="text-muted-foreground">
                  {formatFileSize(original.bytes)} · {original.width} ×{" "}
                  {original.height}
                </dd>
              </div>
              <div className="grid text-right">
                <dt className="font-semibold text-ink">Ours</dt>
                <dd className="text-muted-foreground">
                  {formatFigureKb(result.bytes, result.fitsBytes)} KB ·{" "}
                  {result.width} × {result.height}
                </dd>
              </div>
            </dl>
          )}
          {(result || cropChanged) && (
            <div className="flex flex-wrap items-center gap-2">
              {result && (
                <Button
                  variant="outline"
                  size="sm"
                  aria-pressed={comparing}
                  onClick={() => setComparing((c) => !c)}
                >
                  <SquareSplitHorizontal aria-hidden="true" />
                  Compare
                </Button>
              )}
              {showCompare && canZoom && (
                <Button
                  variant="outline"
                  size="sm"
                  aria-pressed={zoomed}
                  onClick={() => setZoomed((z) => !z)}
                >
                  <ZoomIn aria-hidden="true" />
                  Zoom <span className="num">2×</span>
                </Button>
              )}
              {cropChanged && (
                <Button
                  variant={props.applyIsMain ? "default" : "outline"}
                  size="sm"
                  className={cn(props.applyInBar && "max-md:hidden")}
                  onClick={props.onApplyCrop}
                >
                  Use this crop
                </Button>
              )}
            </div>
          )}
        </div>
      )}
    </div>
  );
}

function CropStage({
  original,
  space,
  frame,
  onFrame,
  cropHint,
}: FilePreviewProps & { space: FrameSpace }) {
  const hintId = useId();
  const { area, box } = useContainBox(space.srcW / space.srcH);
  const drag = useRef<{
    x: number;
    y: number;
    from: CropFrame;
    moved: boolean;
  } | null>(null);
  const [said, setSaid] = useState("");
  const r = toCropRect(frame, space);
  const { srcW: W, srcH: H } = space;
  const x = r.x * W;
  const y = r.y * H;
  const w = r.w * W;
  const h = r.h * H;
  // A full-height frame only moves sideways, so up-and-down swipes still scroll the page.
  const movesY = r.h < 0.999;
  const corner = Math.min(w, h) * 0.14;

  const onPointerDown = (e: PointerEvent<HTMLDivElement>) => {
    if (e.button !== 0) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    drag.current = { x: e.clientX, y: e.clientY, from: frame, moved: false };
  };
  const onPointerMove = (e: PointerEvent<HTMLDivElement>) => {
    const d = drag.current;
    if (!d) return;
    if (!d.moved && Math.hypot(e.clientX - d.x, e.clientY - d.y) < 4) return;
    d.moved = true;
    const { clientWidth, clientHeight } = e.currentTarget;
    onFrame(
      moveFrame(
        d.from,
        (e.clientX - d.x) / clientWidth,
        (e.clientY - d.y) / clientHeight,
        space,
      ),
    );
  };
  // A tap outside the frame moves the frame there: the same move without dragging.
  const onPointerUp = (e: PointerEvent<HTMLDivElement>) => {
    const d = drag.current;
    drag.current = null;
    if (!d || d.moved) return;
    const box = e.currentTarget.getBoundingClientRect();
    const fx = (e.clientX - box.left) / box.width;
    const fy = (e.clientY - box.top) / box.height;
    const inside = fx >= r.x && fx <= r.x + r.w && fy >= r.y && fy <= r.y + r.h;
    if (!inside) onFrame(moveFrame(frame, fx - frame.cx, fy - frame.cy, space));
  };
  const endDrag = () => {
    drag.current = null;
  };

  const onKeyDown = (e: KeyboardEvent<HTMLDivElement>) => {
    const step = e.shiftKey ? KEY_STEP * 10 : KEY_STEP;
    const moves: Record<string, [number, number]> = {
      ArrowLeft: [-step, 0],
      ArrowRight: [step, 0],
      ArrowUp: [0, -step],
      ArrowDown: [0, step],
    };
    const move = moves[e.key];
    const zoomIn = e.key === "+" || e.key === "=";
    const zoomOut = e.key === "-";
    if (!move && !zoomIn && !zoomOut) return;
    e.preventDefault();
    const next = move
      ? moveFrame(frame, move[0], move[1], space)
      : zoomFrame(frame, frame.zoom + (zoomIn ? 0.25 : -0.25), space);
    const stuck = isSameFrame(next, frame);
    if (!stuck) onFrame(next);
    const n = toCropRect(next, space);
    const where = `${Math.round(n.x * 100)}% from the left, ${Math.round(n.y * 100)}% from the top`;
    // Say what changed, and say so when nothing could.
    setSaid(
      !move
        ? stuck
          ? zoomIn
            ? "Zoomed in as far as this photo allows."
            : "Zoomed out all the way."
          : `Zoom ${next.zoom.toFixed(1)} times. Frame ${where}.`
        : stuck
          ? (move[0] !== 0 ? n.w : n.h) > 0.999
            ? `The frame fills the photo's ${move[0] !== 0 ? "width" : "height"}, so it can't move that way. Zoom in first.`
            : `The frame is at the ${{ ArrowLeft: "left", ArrowRight: "right", ArrowUp: "top", ArrowDown: "bottom" }[e.key]} edge.`
          : `Frame ${where}.`,
    );
  };

  return (
    <div
      ref={area}
      className="absolute inset-3 grid place-items-center md:inset-4"
    >
      <div
        ref={box}
        // role="application": arrow keys must reach the frame even in a screen reader's browse mode.
        role="application"
        aria-label="Crop frame"
        aria-describedby={hintId}
        tabIndex={0}
        className={cn(
          "relative cursor-move rounded-xs select-none",
          movesY ? "touch-none" : "touch-pan-y",
        )}
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={onPointerUp}
        onPointerCancel={endDrag}
        onKeyDown={onKeyDown}
      >
        <svg
          viewBox={`0 0 ${W} ${H}`}
          preserveAspectRatio="none"
          className="absolute inset-0 size-full"
          aria-hidden="true"
        >
          <image
            href={original.previewUrl}
            width={W}
            height={H}
            preserveAspectRatio="none"
          />
          <path
            className="fill-image-scrim/80"
            fillRule="evenodd"
            d={`M0 0H${W}V${H}H0Z M${x} ${y}V${y + h}H${x + w}V${y}Z`}
          />
          <rect
            x={x}
            y={y}
            width={w}
            height={h}
            className="fill-none stroke-image-scrim"
            strokeWidth={4}
            vectorEffect="non-scaling-stroke"
          />
          <rect
            x={x}
            y={y}
            width={w}
            height={h}
            className="fill-none stroke-on-image"
            strokeWidth={2}
            vectorEffect="non-scaling-stroke"
          />
          <path
            className="fill-none stroke-on-image"
            strokeWidth={4}
            strokeLinecap="square"
            vectorEffect="non-scaling-stroke"
            d={[
              `M${x} ${y + corner}V${y}H${x + corner}`,
              `M${x + w - corner} ${y}H${x + w}V${y + corner}`,
              `M${x + w} ${y + h - corner}V${y + h}H${x + w - corner}`,
              `M${x + corner} ${y + h}H${x}V${y + h - corner}`,
            ].join(" ")}
          />
        </svg>
      </div>
      <span id={hintId} className="sr-only">
        {cropHint} Arrow keys move it; hold Shift to move it further. Plus and
        minus zoom.
      </span>
      <span className="sr-only" role="status" aria-live="polite">
        {said}
      </span>
    </div>
  );
}

function CropControls({
  space,
  frame,
  onFrame,
  cropHint,
}: FilePreviewProps & { space: FrameSpace }) {
  const maxZoom = getMaxZoom(space);
  const canZoom = maxZoom > 1.01;
  const centred = isSameFrame(frame, CENTRE_FRAME);
  const zoomBy = (d: number) =>
    onFrame(zoomFrame(frame, frame.zoom + d, space));
  return (
    <>
      <p className="text-[13px] text-ink-2">{cropHint}</p>
      <div className="flex items-center gap-1">
        {canZoom && (
          <>
            <Button
              variant="ghost"
              size="icon"
              aria-label="Zoom out"
              disabled={frame.zoom <= 1}
              onClick={() => zoomBy(-0.25)}
            >
              <Minus aria-hidden="true" />
            </Button>
            <Slider
              className="min-w-0 flex-1 px-1"
              min={1}
              max={maxZoom}
              step={0.01}
              value={frame.zoom}
              thumbLabel="Zoom"
              getAriaValueText={(_, v) => `Zoom ${v.toFixed(1)} times`}
              onValueChange={(v) =>
                onFrame(zoomFrame(frame, Array.isArray(v) ? v[0]! : v, space))
              }
            />
            <Button
              variant="ghost"
              size="icon"
              aria-label="Zoom in"
              disabled={frame.zoom >= maxZoom}
              onClick={() => zoomBy(0.25)}
            >
              <Plus aria-hidden="true" />
            </Button>
          </>
        )}
        <Button
          variant="ghost"
          size="sm"
          className={cn("text-ink-2", canZoom ? "ml-1" : "-ml-2")}
          disabled={centred}
          onClick={() => onFrame(CENTRE_FRAME)}
        >
          Reset
        </Button>
      </div>
    </>
  );
}

function CompareStage({
  original,
  result,
  zoomed,
  onCanZoom,
  background,
}: {
  original: Original;
  result: JobResult;
  zoomed: boolean;
  onCanZoom: (ok: boolean) => void;
  background: string;
}) {
  const clipId = useId();
  const W = result.width;
  const H = result.height;
  const { src, dst } = result.region;
  // The page has only a preview of the original. When it is smaller than the file, the view is kept
  // within the preview's own pixels, so the original never looks worse here than it is.
  const isPreview = original.previewSize.width < original.width;
  const limits = {
    previewPx: src.w * original.previewSize.width,
    share: dst.w,
    zoom: 1,
    dpr: typeof devicePixelRatio === "number" ? devicePixelRatio : 1,
  };
  const { area, box, width } = useContainBox(
    W / H,
    isPreview ? getCompareMaxWidth(limits) : Infinity,
  );
  const zoomOk = !isPreview || canZoomCompare(limits, width);
  // Report on change only; the callback identity may change every render.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  useLayoutEffect(() => onCanZoom(zoomOk), [zoomOk]);
  const [split, setSplit] = useState(50);
  const range = useRef<HTMLInputElement>(null);
  const divider = useRef<HTMLDivElement>(null);
  const dragging = useRef(false);

  useLayoutEffect(() => {
    if (divider.current) divider.current.style.left = `${split}%`;
  }, [split]);

  // Zoom 2× shows the middle half of both sides at twice the size.
  const vb = zoomed
    ? { x: W / 4, y: H / 4, w: W / 2, h: H / 2 }
    : { x: 0, y: 0, w: W, h: H };
  // The whole source, placed so that its `src` part lands on the output's `dst` part.
  const imgW = (dst.w * W) / src.w;
  const imgH = (dst.h * H) / src.h;
  const imgX = dst.x * W - src.x * imgW;
  const imgY = dst.y * H - src.y * imgH;
  const cut = vb.x + (split / 100) * vb.w;

  const setFromPointer = (e: PointerEvent<HTMLDivElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    const v = ((e.clientX - rect.left) / rect.width) * 100;
    setSplit(Math.round(Math.min(100, Math.max(0, v))));
  };

  return (
    <div
      ref={area}
      className="absolute inset-3 grid animate-in place-items-center duration-200 fade-in-0 md:inset-4"
      data-compare
    >
      <div
        ref={box}
        className="group/compare relative cursor-ew-resize touch-pan-y overflow-hidden rounded-xs select-none has-[input:focus-visible]:outline-2 has-[input:focus-visible]:outline-offset-2 has-[input:focus-visible]:outline-ring"
        onPointerDown={(e) => {
          if (e.button !== 0) return;
          e.currentTarget.setPointerCapture(e.pointerId);
          dragging.current = true;
          range.current?.focus({ preventScroll: true });
          setFromPointer(e);
        }}
        onPointerMove={(e) => dragging.current && setFromPointer(e)}
        onPointerUp={() => (dragging.current = false)}
        onPointerCancel={() => (dragging.current = false)}
      >
        <svg
          viewBox={`${vb.x} ${vb.y} ${vb.w} ${vb.h}`}
          preserveAspectRatio="none"
          className="absolute inset-0 size-full"
          aria-hidden="true"
        >
          <defs>
            <clipPath id={`${clipId}-dst`}>
              <rect
                x={dst.x * W}
                y={dst.y * H}
                width={dst.w * W}
                height={dst.h * H}
              />
            </clipPath>
            <clipPath id={`${clipId}-ours`}>
              <rect x={cut} y={0} width={W - cut} height={H} />
            </clipPath>
          </defs>
          {/* The saved file's own background, so both sides frame the image the same way. */}
          <rect width={W} height={H} fill={background} />
          <image
            href={original.previewUrl}
            x={imgX}
            y={imgY}
            width={imgW}
            height={imgH}
            preserveAspectRatio="none"
            clipPath={`url(#${clipId}-dst)`}
          />
          <image
            href={result.url}
            width={W}
            height={H}
            preserveAspectRatio="none"
            clipPath={`url(#${clipId}-ours)`}
          />
        </svg>
        <span className="absolute top-2 left-2 rounded-xs bg-image-scrim px-1.5 py-0.5 text-xs font-semibold text-on-image">
          {isPreview ? "Original (preview)" : "Original"}
        </span>
        <span className="absolute top-2 right-2 rounded-xs bg-image-scrim px-1.5 py-0.5 text-xs font-semibold text-on-image">
          Ours
        </span>
        <div
          ref={divider}
          aria-hidden="true"
          className="pointer-events-none absolute inset-y-0 w-0.5 -translate-x-1/2 bg-on-image shadow-[0_0_0_1px_var(--color-image-scrim)]"
        >
          <span className="absolute top-1/2 left-1/2 grid size-9 -translate-1/2 place-items-center rounded-full border border-line-strong bg-surface text-ink shadow-e1">
            <ChevronsLeftRight className="size-4" strokeWidth={2} />
          </span>
        </div>
        <input
          ref={range}
          type="range"
          min={0}
          max={100}
          step={1}
          value={split}
          onChange={(e) => setSplit(Number(e.currentTarget.value))}
          aria-label="Compare original and ours"
          aria-valuetext={`Showing ${split}% original`}
          className="pointer-events-none absolute inset-0 size-full opacity-0"
        />
      </div>
    </div>
  );
}
