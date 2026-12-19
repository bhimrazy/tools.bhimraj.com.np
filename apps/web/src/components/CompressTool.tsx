import type { OutputFormat } from "@tools/image";
import { kbToMaxBytes, maxBytesToKb, type SizeRule } from "@tools/presets";
import Check from "lucide-react/icons/check";
import ChevronRight from "lucide-react/icons/chevron-right";
import Download from "lucide-react/icons/download";
import ImageUp from "lucide-react/icons/image-up";
import Smartphone from "lucide-react/icons/smartphone";
import {
  lazy,
  type MouseEvent,
  type SubmitEvent,
  Suspense,
  useEffect,
  useRef,
  useState,
  useSyncExternalStore,
} from "react";
import { cn } from "cn";
import { Button, buttonVariants } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { openWithHandoff } from "../lib/handoff";
import { formatKbLabel, KB_STOPS, toStopIndex } from "../lib/kb-scale";
import { formatFigureKb, formatFileSize } from "../lib/units";
import { useCompressJob } from "../lib/use-compress-job";
import { formatVerdict } from "../lib/verdict";
import { ActionBar } from "./ActionBar";
import type { CommitReason } from "./KbSlider";
import { FitsGauge } from "./brand/FitsGauge";
import { StatusGlyph } from "./brand/StatusGlyph";
import { ResultBand } from "./ResultBand";
import { FORMAT_NAME, ResultChecks } from "./ResultChecks";

/** One form upload the result can be taken to. */
export interface FormLink {
  /** "Lok Sewa photo" */
  title: string;
  /** The upload's section on its form page. */
  href: string;
  /** "300 × 350 px · 10–200 KB · JPG" */
  detail: string;
}

export interface CompressToolProps {
  /** Prefix for element ids. */
  id?: string;
  /** Uploads offered under "Use it for a form". */
  forms?: FormLink[];
}

const DEFAULT_MAX_KB = 100;
const CHIPS_KB = [20, 50, 100, 200, 1000];
// Loaded after first paint: it pulls in Base UI's positioning code, and Select server-renders a style="".
const FormatSelect = lazy(() => import("./FormatSelect"));
// The crop frame and compare view load once a file is chosen.
const FilePreview = lazy(() => import("./FilePreview"));
// Base UI's slider code loads after the tool's own; until then an SVG copy holds its place.
const KbSlider = lazy(() => import("./KbSlider"));
/** A key held on the slider commits on every step; the file is made once the keys stop. */
const KEY_COMMIT_MS = 600;
const STAGE = "aspect-[4/3] rounded-lg bg-rail";

const positive = (v: string | null | undefined) => {
  const n = Number(v);
  return Number.isFinite(n) && n > 0 ? Math.round(n) : undefined;
};

function toCustomRule(
  kb: string,
  w: string,
  h: string,
  format: OutputFormat,
): SizeRule {
  const out: SizeRule = {
    format,
    fit: "cover",
    // Same headroom as presets, so the stated limit reads back as typed.
    maxBytes: kbToMaxBytes(Number(kb) > 0 ? Number(kb) : DEFAULT_MAX_KB),
  };
  const width = positive(w);
  const height = positive(h);
  if (width) out.width = width;
  if (height) out.height = height;
  return out;
}

/**
 * The same slider drawn in SVG, for the server HTML and until the island loads: same height, track
 * and thumb, so nothing moves when the real one replaces it. Not a control, so hidden from readers.
 */
function KbSliderStatic({ kb }: { kb: number }) {
  const p = `${(toStopIndex(kb) / (KB_STOPS.length - 1)) * 100}%`;
  return (
    <svg className="block h-11 w-full overflow-visible" aria-hidden="true">
      <rect className="fill-sunk" x="0" y="19" width="100%" height="6" rx="3" />
      <rect className="fill-primary" x="0" y="19" width={p} height="6" rx="3" />
      <circle
        className="fill-surface stroke-ink"
        cx={p}
        cy="22"
        r="9"
        strokeWidth="2"
      />
    </svg>
  );
}

/** False during the server render and hydration, true after: gates parts that SSR with style="". */
const subscribe = () => () => {};
const useHydrated = () =>
  useSyncExternalStore(
    subscribe,
    () => true,
    () => false,
  );

/** Compress to KB: the task as one sentence, and one work slot that changes state in place. */
export function CompressTool({
  id = "compress",
  forms = [],
}: CompressToolProps) {
  const inputId = `${id}-file`;
  const chooseId = `${id}-choose`;
  const resultId = `${id}-result-heading`;
  const [kb, setKb] = useState(String(DEFAULT_MAX_KB));
  const [w, setW] = useState("");
  const [h, setH] = useState("");
  const [customOpen, setCustomOpen] = useState(false);
  const [format, setFormat] = useState<OutputFormat>("image/jpeg");
  const hydrated = useHydrated();
  const kbInput = useRef<HTMLInputElement>(null);
  const wInput = useRef<HTMLInputElement>(null);
  const hInput = useRef<HTMLInputElement>(null);

  const target = toCustomRule(kb, w, h, format);
  const job = useCompressJob({
    inputId,
    target,
    acceptsHandoff: () => true,
    // Values typed into the server HTML before hydration live only in the DOM; a size rule
    // from search arrives in the URL (?kb=50&w=300&h=350).
    readMountTarget: () => {
      const q = new URLSearchParams(location.search);
      const typedKb = String(
        positive(q.get("kb")) ?? (kbInput.current?.value || kb),
      );
      const typedW = q.get("w") ?? wInput.current?.value ?? w;
      const typedH = q.get("h") ?? hInput.current?.value ?? h;
      setKb(typedKb);
      setW(positive(typedW) ? typedW : "");
      setH(positive(typedH) ? typedH : "");
      if (positive(typedW) || positive(typedH) || location.hash === "#custom")
        setCustomOpen(true);
      return toCustomRule(typedKb, typedW, typedH, format);
    },
  });
  const { phase, original, result, failure, file, cropChanged } = job;

  const maxKb = maxBytesToKb(target.maxBytes);
  const limitText = `under ${maxKb} KB`;
  // The result, its band and the bar all read the rule the file was made with, never the live
  // settings, so they can't disagree. Settings changed since then make the result stale.
  const ranRule = job.ranWith ?? target;
  const ranMaxKb = maxBytesToKb(ranRule.maxBytes);
  const ranLimitText = `under ${ranMaxKb} KB`;
  const ruleWords = `Your limit is ${ranLimitText}.`;
  const stale =
    phase === "done" &&
    Boolean(result) &&
    JSON.stringify(ranRule) !== JSON.stringify(target);
  // Said out loud when the tool also made the image fewer pixels wide to reach the limit.
  const shrunk =
    result && original && !ranRule.width && result.width < original.width
      ? `To reach ${ranMaxKb} KB we also made it ${result.width} px wide.`
      : null;
  const reading = phase === "working" && !original;
  const pass = result?.fitsBytes ?? false;
  const fig = result ? formatFigureKb(result.bytes, pass) : "";
  const halfWidth = result ? Math.max(1, Math.round(result.width / 2)) : 0;
  const announcement = reading
    ? "Reading your image…"
    : phase === "working"
      ? "Making it smaller on this device…"
      : stale
        ? "Settings changed. Make it again to use them."
        : result
          ? formatVerdict(result.bytes, ranRule)
          : cropChanged
            ? "The frame moved. Use this crop to make the file again."
            : "";
  const alt = result
    ? `Saved image, ${result.width} by ${result.height} pixels`
    : "Your image before compressing";
  const tag = (
    <span className="num absolute top-2.5 left-2.5 rounded-xs bg-image-scrim px-2 py-1 text-xs font-semibold text-on-image">
      {!result
        ? `Original · ${formatFileSize(original?.bytes ?? 0)}`
        : pass
          ? `After · ${fig} KB`
          : `Best try · ${fig} KB`}
    </span>
  );

  // Enter in a field makes the file again; focus stays in the field.
  const onSettings = (e: SubmitEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (file && phase !== "error") void job.run(file, target, undefined, true);
  };

  /** "Make it again": the file with the settings as they are now. */
  const again = () => {
    if (file) void job.run(file, target);
  };

  /** A chip, the slider or the format changed: make the file again at once, without moving focus. */
  const rerun = (rule: SizeRule) => {
    if (file && (phase === "done" || phase === "working") && original)
      void job.run(file, rule, undefined, true);
  };
  const keyTimer = useRef<ReturnType<typeof setTimeout>>(undefined);
  useEffect(() => () => clearTimeout(keyTimer.current), []);
  const onSliderCommit = (next: number, reason: CommitReason) => {
    clearTimeout(keyTimer.current);
    const rule = toCustomRule(String(next), w, h, format);
    if (reason === "keyboard")
      keyTimer.current = setTimeout(() => rerun(rule), KEY_COMMIT_MS);
    else rerun(rule);
  };
  const pickKb = (next: number) => {
    setKb(String(next));
    rerun(toCustomRule(String(next), w, h, format));
  };
  const pickFormat = (next: OutputFormat) => {
    setFormat(next);
    rerun(toCustomRule(kb, w, h, next));
  };

  /** Takes the original file to a form's page, where it is made to that upload's size rule. */
  const openInForm = (e: MouseEvent<HTMLAnchorElement>, href: string) => {
    if (!file) return;
    e.preventDefault();
    void openWithHandoff(file, href);
  };

  const smaller = () => {
    if (!file || !result) return;
    const nh = positive(h)
      ? String(Math.max(1, Math.round(result.height / 2)))
      : "";
    setW(String(halfWidth));
    setH(nh);
    setCustomOpen(true);
    void job.run(file, toCustomRule(kb, String(halfWidth), nh, format));
  };

  const chooseLabel = (
    text: string,
    variant: "default" | "outline" = "default",
    className = "",
    bar = false,
  ) => (
    <label
      htmlFor={inputId}
      id={bar ? undefined : chooseId}
      data-bar-action={bar ? "" : undefined}
      className={cn(
        buttonVariants({ variant }),
        // The input is visually hidden, so its keyboard focus is drawn on every label for it.
        "cursor-pointer group-has-[input[type=file]:focus-visible]/tool:outline-2 group-has-[input[type=file]:focus-visible]/tool:outline-offset-2 group-has-[input[type=file]:focus-visible]/tool:outline-ring",
        className,
      )}
    >
      {text}
    </label>
  );

  const formatStatic = (
    <span className="inline-flex h-11 items-center rounded-sm border border-input bg-paper px-3 text-[19px] font-[650] text-ink md:h-12 md:text-2xl">
      {FORMAT_NAME[format]}
    </span>
  );

  return (
    <div className="group/tool" ref={job.root} data-tool-slot>
      <input
        ref={job.fileInput}
        id={inputId}
        name="file"
        className="sr-only"
        type="file"
        accept="image/*"
        // One name, from the label in the work slot; the phone bar's label would be read too.
        aria-labelledby={chooseId}
        data-bar-target={
          phase === "empty" || phase === "error" ? "" : undefined
        }
        onChange={job.onInput}
      />
      {/* One live region, always mounted, so each change is announced. */}
      <p className="sr-only" role="status" aria-live="polite">
        {announcement}
      </p>

      <div className="overflow-hidden rounded-xl border border-line bg-card">
        {/* The task, said as one sentence. */}
        <form
          className="grid gap-3.5 p-4 md:px-6 md:py-5"
          onSubmit={onSettings}
        >
          <p
            className="flex flex-wrap items-center gap-x-2.5 gap-y-2 text-[19px] leading-snug font-medium text-ink-2 md:text-[26px]"
            role="group"
            aria-label="Compress settings"
          >
            <span>Make your image smaller than</span>
            <label className="inline-flex items-center">
              <span className="sr-only">Size limit (KB)</span>
              <Input
                className="num h-11 w-[5.5rem] rounded-sm bg-paper px-2 text-center text-[19px] font-[650] text-ink md:h-12 md:w-24 md:text-2xl"
                ref={kbInput}
                name="kb"
                type="number"
                inputMode="decimal"
                min={1}
                max={20000}
                step="any"
                required
                value={kb}
                onChange={(e) => setKb(e.currentTarget.value)}
              />
            </label>
            <span translate="no">KB, as</span>
            {hydrated ? (
              <Suspense fallback={formatStatic}>
                <FormatSelect
                  value={format}
                  onChange={pickFormat}
                  className="h-11 rounded-sm bg-paper text-[19px] font-[650] text-ink md:h-12 md:text-2xl"
                />
              </Suspense>
            ) : (
              formatStatic
            )}
          </p>
          <div className="-mt-1.5">
            {hydrated ? (
              <Suspense fallback={<KbSliderStatic kb={Number(kb)} />}>
                <KbSlider
                  kb={Number(kb)}
                  onChange={(next) => setKb(String(next))}
                  onCommit={onSliderCommit}
                />
              </Suspense>
            ) : (
              <KbSliderStatic kb={Number(kb)} />
            )}
            <p
              className="num flex justify-between text-xs text-muted-foreground"
              aria-hidden="true"
            >
              <span>10 KB</span>
              <span>1 MB</span>
            </p>
          </div>
          <div
            className="flex flex-wrap gap-1.5"
            role="group"
            aria-label="Common size limits"
          >
            {CHIPS_KB.map((c) => (
              <Button
                key={c}
                type="button"
                variant="outline"
                size="sm"
                className="num rounded-full px-3.5 font-[520]"
                aria-pressed={Number(kb) === c}
                onClick={() => pickKb(c)}
              >
                {Number(kb) === c && (
                  <Check
                    aria-hidden="true"
                    className="-ml-0.5"
                    strokeWidth={2.5}
                  />
                )}
                {formatKbLabel(c)}
              </Button>
            ))}
          </div>
          <details
            id="custom"
            className="group/custom scroll-mt-20"
            open={customOpen}
            onToggle={(e) => setCustomOpen(e.currentTarget.open)}
          >
            <summary className="inline-flex min-h-11 cursor-pointer items-center gap-1.5 text-sm font-semibold text-ink">
              <ChevronRight
                aria-hidden="true"
                className="size-4 transition-transform group-open/custom:rotate-90"
                strokeWidth={2}
              />
              Width and height{" "}
              <span className="font-normal text-muted-foreground">
                (optional)
              </span>
            </summary>
            <fieldset className="flex flex-wrap items-end gap-3 pt-1 pb-1">
              <legend className="sr-only">Width and height</legend>
              <label className="grid gap-1 text-sm text-muted-foreground">
                Width (px)
                <Input
                  className="num w-28"
                  ref={wInput}
                  name="width"
                  type="number"
                  inputMode="numeric"
                  min={1}
                  max={10000}
                  placeholder="Keep"
                  value={w}
                  onChange={(e) => setW(e.currentTarget.value)}
                />
              </label>
              <label className="grid gap-1 text-sm text-muted-foreground">
                Height (px)
                <Input
                  className="num w-28"
                  ref={hInput}
                  name="height"
                  type="number"
                  inputMode="numeric"
                  min={1}
                  max={10000}
                  placeholder="Keep"
                  value={h}
                  onChange={(e) => setH(e.currentTarget.value)}
                />
              </label>
              <p className="basis-full text-[13px] text-muted-foreground">
                Set both to crop to that exact size. You can then move the crop
                frame.
              </p>
            </fieldset>
          </details>
        </form>

        {/* The work slot: limits first, then the file, then the result, all in this one place. */}
        <div className="border-t border-line">
          {(phase === "empty" || phase === "error" || reading) && (
            <div className="grid gap-4 p-4 md:p-6">
              {phase === "error" && failure && (
                <div
                  role="alert"
                  data-reveal
                  className="flex gap-3 rounded-lg bg-status-bad-soft p-4"
                >
                  <StatusGlyph
                    status="err"
                    className="mt-0.5 size-6 shrink-0 text-status-bad"
                  />
                  <div className="grid gap-1">
                    <h2 ref={job.alertHeading} tabIndex={-1} className="t-h3">
                      {failure.title}
                    </h2>
                    <p className="text-[15px] text-ink-2">{failure.message}</p>
                  </div>
                </div>
              )}

              <div
                className={cn(
                  "drop grid justify-items-center gap-2.5 rounded-lg border-[1.5px] border-dashed px-4 py-8 text-center transition-colors md:py-10",
                  job.dragging
                    ? "border-ink bg-sunk"
                    : "border-line-strong bg-paper",
                )}
                {...job.dropHandlers}
              >
                <ImageUp
                  aria-hidden="true"
                  className="size-7 text-ink-2"
                  strokeWidth={1.75}
                />
                <h2 className="t-h3">
                  {reading
                    ? "Reading your image…"
                    : job.dragging
                      ? "Drop it to start"
                      : "Add an image"}
                </h2>
                <p className="text-[13px] text-muted-foreground">
                  JPG, PNG or WebP.{" "}
                  <span className="max-md:hidden">
                    Drop it here, paste it, or choose one.{" "}
                  </span>
                  It will be{" "}
                  <span className="num font-semibold whitespace-nowrap text-ink-2">
                    {limitText}
                  </span>
                  .
                </p>
                {chooseLabel(
                  phase === "error"
                    ? "Choose another image"
                    : "Choose an image",
                  "default",
                  "hidden md:inline-flex",
                )}
                <p className="text-center text-[13px] text-balance text-muted-foreground">
                  <Smartphone
                    aria-hidden="true"
                    className="mr-1.5 inline size-4 align-[-3px] text-accent-ink"
                    strokeWidth={2}
                  />
                  Your image stays on this device. Nothing is uploaded.
                </p>
              </div>
            </div>
          )}

          {(phase === "working" || phase === "done") && original && (
            <div className="grid items-start md:grid-cols-[minmax(0,1.2fr)_minmax(320px,1fr)]">
              <div className="grid content-start gap-2 p-4 md:p-6">
                <Suspense
                  fallback={
                    <div
                      className={cn(
                        "relative grid place-items-center p-3",
                        STAGE,
                      )}
                    >
                      <img
                        src={result?.url ?? original.previewUrl}
                        alt={alt}
                        className="max-h-full max-w-full object-contain"
                      />
                      {tag}
                    </div>
                  }
                >
                  <FilePreview
                    original={original}
                    result={result}
                    space={job.space}
                    frame={job.frame}
                    onFrame={job.setFrame}
                    cropChanged={cropChanged}
                    onApplyCrop={job.applyCrop}
                    applyIsMain
                    applyInBar
                    cropHint="Move the frame to choose what to keep."
                    background={ranRule.background ?? "#ffffff"}
                    stageClassName={STAGE}
                    controlsClassName="border-b-0 px-0 pb-0"
                    alt={alt}
                    overlay={
                      <>
                        {!job.space && tag}
                        {phase === "working" && (
                          <span className="absolute bottom-2.5 left-2.5 inline-flex items-center gap-1.5 rounded-xs bg-image-scrim px-2.5 py-1.5 text-[13px] font-[550] text-on-image">
                            <Smartphone
                              aria-hidden="true"
                              className="size-4"
                              strokeWidth={2}
                            />
                            Working on this device
                          </span>
                        )}
                      </>
                    }
                  />
                </Suspense>
                <p className="num flex flex-wrap gap-x-2.5 gap-y-1 text-[13px] text-muted-foreground">
                  <b
                    className="font-semibold [overflow-wrap:anywhere] text-ink"
                    translate="no"
                  >
                    {original.name}
                  </b>
                  <span>
                    {result
                      ? `${result.width} × ${result.height} px · ${fig} KB · was ${formatFileSize(original.bytes)}`
                      : `${original.width} × ${original.height} px · ${formatFileSize(original.bytes)}`}
                  </span>
                </p>
                {/* With a result, this sits under the result's main action instead. */}
                {!result && (
                  <div className="justify-self-start">
                    {chooseLabel("Use another image", "outline")}
                  </div>
                )}
              </div>

              {/* Phone: the result comes first, the preview after it, unless the preview holds a
                  crop frame: moving it then never shifts it under the finger. */}
              <div
                className={cn(
                  "border-line md:min-h-full md:border-l",
                  phase === "done" && !job.space
                    ? "order-first border-b md:order-none md:border-b-0"
                    : "border-t md:border-t-0",
                )}
              >
                {phase === "working" && (
                  <div className="grid gap-3 p-4 md:p-6">
                    <p className="st text-ink-2">
                      <StatusGlyph status="work" />
                      Making it smaller…
                    </p>
                    <p className="num">
                      <b>Now {formatFileSize(original.bytes)}.</b> {ruleWords}
                    </p>
                    <FitsGauge
                      hi={ranRule.maxBytes}
                      at={original.bytes}
                      atText={`Now ${formatFileSize(original.bytes)}`}
                      state="pending"
                      label={`Now ${formatFileSize(original.bytes)}. ${ruleWords}`}
                      hiText={`${ranMaxKb} KB limit`}
                    />
                    <div className="flex flex-wrap items-center justify-between gap-2.5">
                      <p className="flex items-center gap-1.5 text-[13px] text-muted-foreground">
                        <Smartphone
                          aria-hidden="true"
                          className="size-4 text-accent-ink"
                          strokeWidth={2}
                        />
                        Working on this device. No files uploaded.
                      </p>
                      <Button
                        variant="outline"
                        className="hidden md:inline-flex"
                        onClick={job.cancel}
                      >
                        Cancel
                      </Button>
                    </div>
                  </div>
                )}

                {phase === "done" && cropChanged && (
                  <div className="grid gap-2 p-4 md:p-6">
                    <h2 className="t-h3">The frame moved</h2>
                    <p className="text-[15px] text-ink-2">
                      Use this crop to make your file from the part inside the
                      frame.
                    </p>
                  </div>
                )}

                {phase === "done" && result && (
                  <>
                    {stale && (
                      <div className="grid gap-2 border-b border-line p-4 md:px-[18px]">
                        <p className="st text-[15px] text-ink">
                          <StatusGlyph status="idle" />
                          Settings changed
                        </p>
                        <p className="num text-[15px] text-ink-2">
                          This file was made for {ranLimitText}. Make it again
                          to use your new settings.
                        </p>
                        {/* On phones the bar holds this verb. */}
                        <Button
                          className="hidden justify-self-start md:inline-flex"
                          onClick={again}
                        >
                          Make it again
                        </Button>
                      </div>
                    )}
                    <ResultBand
                      id={resultId}
                      headingRef={job.resultHeading}
                      result={result}
                      rule={ranRule}
                      originalBytes={original.bytes}
                    />
                    {/* Verdict, then the main action, then replace, then the proof. */}
                    <div className="grid gap-3.5 px-4 pt-3.5 pb-4 md:px-[18px]">
                      {pass && !stale && (
                        // A real link: Base UI's Button would give it role="button". On phones
                        // the bar holds this verb.
                        <a
                          className={cn(
                            buttonVariants(),
                            "hidden h-14 w-full justify-start md:flex",
                          )}
                          href={result.url}
                          download={result.filename}
                        >
                          <Download aria-hidden="true" />
                          <span className="grid text-left leading-tight">
                            Download image
                            <small
                              className="text-xs font-medium opacity-85"
                              translate="no"
                            >
                              {result.filename}
                            </small>
                          </span>
                        </a>
                      )}
                      {!pass && (
                        <>
                          <p>
                            At{" "}
                            <span className="num">
                              {result.width} × {result.height} px
                            </span>
                            , this image can't get below {fig} KB.
                          </p>
                          {!stale && (
                            <div className="grid gap-2 rounded-lg border border-line bg-paper p-3.5">
                              <p className="text-[15px]">
                                <b>Fix:</b> make it fewer pixels wide, then try
                                again.
                              </p>
                              <Button
                                className="hidden w-full md:inline-flex"
                                onClick={smaller}
                              >
                                Make it {halfWidth} px wide and try again
                              </Button>
                            </div>
                          )}
                        </>
                      )}
                      <div className="justify-self-start">
                        {chooseLabel("Use another image", "outline")}
                      </div>
                      {(stale || !pass) && (
                        // A file that misses the size rule, or was made for other settings, is
                        // only ever a link, and always last among the actions.
                        <a
                          className="inline-flex min-h-11 items-center gap-2 justify-self-start text-sm font-[550] underline"
                          href={result.url}
                          download={result.filename}
                        >
                          <Download aria-hidden="true" className="size-4" />
                          {pass
                            ? `Download the file made for ${ranLimitText}`
                            : `Download the ${fig} KB file anyway (over your limit)`}
                        </a>
                      )}
                      {pass && <ResultChecks result={result} rule={ranRule} />}
                      {pass && shrunk && (
                        <p className="text-[13px] text-ink-2">{shrunk}</p>
                      )}
                      {pass && forms.length > 0 && (
                        <details className="group/forms border-y border-line">
                          <summary className="flex min-h-11 cursor-pointer items-center gap-1.5 text-[15px] font-[520] text-ink hover:bg-sunk">
                            <ChevronRight
                              aria-hidden="true"
                              className="size-4 transition-transform group-open/forms:rotate-90"
                              strokeWidth={2}
                            />
                            Use it for a form
                          </summary>
                          <p className="pb-2 text-[13px] text-muted-foreground">
                            Opens the form page with your original image, and
                            makes it to that form's size rule.
                          </p>
                          <ul>
                            {forms.map((f) => (
                              <li key={f.href}>
                                <a
                                  href={f.href}
                                  onClick={(e) => openInForm(e, f.href)}
                                  className="grid min-h-14 grid-cols-[minmax(0,1fr)_16px] items-center gap-3 border-t border-line py-2 text-ink no-underline hover:bg-sunk"
                                >
                                  <span className="grid">
                                    <span className="text-[15px] font-semibold">
                                      {f.title}
                                    </span>
                                    <span className="num text-[13px] text-muted-foreground">
                                      {f.detail}
                                    </span>
                                  </span>
                                  <ChevronRight
                                    aria-hidden="true"
                                    className="size-4 text-muted-foreground"
                                  />
                                </a>
                              </li>
                            ))}
                          </ul>
                        </details>
                      )}
                    </div>
                  </>
                )}
              </div>
            </div>
          )}
        </div>
      </div>

      {/* Phone: one figure and one verb, at the bottom of the screen while the tool is on it. It
          reads the same result and rule as the band above. */}
      <ActionBar
        glyph={
          stale
            ? "idle"
            : result
              ? pass
                ? "fits"
                : "no"
              : phase === "working"
                ? "work"
                : phase === "error"
                  ? "err"
                  : "idle"
        }
        figure={
          cropChanged
            ? "Crop changed"
            : stale
              ? "Settings changed"
              : result
                ? `${fig} KB`
                : phase === "working" && original
                  ? `Now ${formatFileSize(original.bytes)}`
                  : limitText.replace(/^under/, "Under")
        }
        caption={
          cropChanged
            ? "Make the file from the frame"
            : stale
              ? `Made for ${ranLimitText}`
              : result
                ? pass
                  ? `Under your ${ranMaxKb} KB limit`
                  : `Your limit is ${ranMaxKb} KB`
                : phase === "working"
                  ? "Making it smaller…"
                  : "Your limit"
        }
        bad={Boolean(result && !pass && !stale) || phase === "error"}
      >
        {phase === "done" && cropChanged ? (
          <Button onClick={job.applyCrop}>Use this crop</Button>
        ) : stale ? (
          <Button onClick={again}>Make it again</Button>
        ) : phase === "done" && result && pass ? (
          <a
            className={cn(buttonVariants())}
            href={result.url}
            download={result.filename}
          >
            <Download aria-hidden="true" />
            Download image
          </a>
        ) : phase === "done" && result ? (
          <Button onClick={smaller}>Make it {halfWidth} px wide</Button>
        ) : phase === "working" ? (
          <Button variant="outline" onClick={job.cancel}>
            Cancel
          </Button>
        ) : (
          chooseLabel(
            phase === "error" ? "Choose another image" : "Choose an image",
            "default",
            "",
            true,
          )
        )}
      </ActionBar>
    </div>
  );
}
