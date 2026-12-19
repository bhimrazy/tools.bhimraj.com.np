import {
  maxBytesToKb,
  minBytesToKb,
  type SizeRule,
  type UploadKind,
} from "@tools/presets";
import type { GuideRanges } from "@tools/image/guide";
import BadgeCheck from "lucide-react/icons/badge-check";
import Camera from "lucide-react/icons/camera";
import Check from "lucide-react/icons/check";
import ChevronDown from "lucide-react/icons/chevron-down";
import ChevronRight from "lucide-react/icons/chevron-right";
import Circle from "lucide-react/icons/circle";
import Download from "lucide-react/icons/download";
import ScanLine from "lucide-react/icons/scan-line";
import Signature from "lucide-react/icons/signature";
import SquareUser from "lucide-react/icons/square-user";
import { lazy, Suspense, useEffect, useRef, useState } from "react";
import { cn } from "cn";
import { Button, buttonVariants } from "@/components/ui/button";
import { recordRecentForm } from "../lib/recent-forms";
import { formatFigureKb, formatFileSize } from "../lib/units";
import { type JobResult, useCompressJob } from "../lib/use-compress-job";
import { formatVerdict } from "../lib/verdict";
import { toZip } from "../lib/zip";
import { ActionBar } from "./ActionBar";
import { FitsGauge } from "./brand/FitsGauge";
import { SilhouetteFrame } from "./brand/Silhouette";
import { StatusGlyph } from "./brand/StatusGlyph";
import { ResultBand } from "./ResultBand";
import { ResultChecks } from "./ResultChecks";

export interface KitUpload {
  /** Slug; the slot's section id. */
  upload: string;
  kind: UploadKind;
  /** "Photo", "Signature" */
  label: string;
  rule: SizeRule;
  /** e.g. "300 × 350 px · 10–200 KB · JPG · white background" */
  ruleText: string;
  source: { url: string; label: string } | null;
  /** "14 Oct 2026" when the rule was checked against `source`; null when it was not. */
  checkedOn: string | null;
  /** Where to report that this upload's rule is different. */
  reportUrl: string;
  /** Official framing for the camera guide; photos without one get a generic outline. */
  guide?: GuideRanges;
}

export interface FormKitProps {
  /** Form slug; makes the island's id prefix unique. */
  id: string;
  path: string;
  /** The form's one short name, e.g. "Lok Sewa". */
  formName: string;
  uploads: KitUpload[];
  reportUrl: string;
  /** The form's source, as its preset names it. */
  sourceLabel: string | null;
}

/** The preview area's size: tall enough on a phone to move the frame with a thumb. */
const STAGE = "h-[232px] border-b border-line bg-paper md:h-[252px]";
const KIND_ICON = { photo: SquareUser, signature: Signature, scan: ScanLine };
const lower = (s: string) => s.charAt(0).toLowerCase() + s.slice(1);
export const REPORT_HINT = "on GitHub, free account needed";
// The crop frame and compare view load once a file is chosen.
const FilePreview = lazy(() => import("./FilePreview"));
// The camera loads only when "Take photo" is tapped.
const loadCamera = () => import("./CameraSheet");
const CameraSheet = lazy(loadCamera);

/** A form's kit: one slot per upload, side by side on desktop, and one summary with Download all. */
export function FormKit({
  path,
  formName,
  uploads,
  reportUrl,
  sourceLabel,
}: FormKitProps) {
  const [results, setResults] = useState<Record<string, JobResult | null>>({});
  const [zipUrl, setZipUrl] = useState<string | null>(null);
  // Phone: ready slots fold to one row, except the one worked on last or one opened by hand.
  const [latest, setLatest] = useState<string | null>(null);
  const [opened, setOpened] = useState<Record<string, boolean>>({});
  // Slots whose frame moved since their file was made, and how to make it again from the bar.
  const [cropChanged, setCropChanged] = useState<Record<string, boolean>>({});
  // Slots whose file can't be opened: the bar's verb goes to the first of them.
  const [failed, setFailed] = useState<Record<string, boolean>>({});
  // The result URL last downloaded from each slot, so the phone bar moves on to the next file.
  const [saved, setSaved] = useState<Record<string, string>>({});
  const applyCrop = useRef<Record<string, () => void>>({});
  const many = uploads.length > 1;
  const ready = uploads.filter((u) => results[u.upload]?.fitsBytes);
  const next =
    uploads.find((u) => failed[u.upload]) ??
    uploads.find((u) => !results[u.upload]?.fitsBytes);
  const isSaved = (u: KitUpload) =>
    Boolean(saved[u.upload]) && saved[u.upload] === results[u.upload]?.url;
  // All ready: phones save one file per tap (a .zip is hard to open on a phone), so the bar's verb
  // is the first file not saved yet. On a wider screen that slot's own Download is the filled one.
  const toSave = next
    ? undefined
    : many
      ? ready.find((u) => !isSaved(u))
      : ready[0];
  const savedCount = ready.filter(isSaved).length;
  // After the click: React re-renders inside the click, and the bar's link would point at the
  // next file before the browser follows it.
  const markSaved = (u: KitUpload) => {
    const url = results[u.upload]?.url;
    if (url)
      setTimeout(() => setSaved((prev) => ({ ...prev, [u.upload]: url })));
  };
  const unverified = uploads.some((u) => !u.checkedOn);
  const zipName = `${path.split("/").pop()}.zip`;

  const onResult = (upload: string) => (r: JobResult | null) => {
    setResults((prev) => ({ ...prev, [upload]: r }));
    setLatest(upload);
    if (!r) setOpened((prev) => ({ ...prev, [upload]: false }));
    if (r?.fitsBytes) recordRecentForm(path, formName);
  };

  // Download all: one .zip once every file is ready, rebuilt whenever one changes.
  useEffect(() => {
    if (!many || ready.length < uploads.length) return setZipUrl(null);
    let url: string | null = null;
    let live = true;
    void Promise.all(
      ready.map(async (u) => {
        const r = results[u.upload]!;
        return {
          name: r.filename,
          bytes: new Uint8Array(await r.blob.arrayBuffer()),
        };
      }),
    ).then((entries) => {
      if (!live) return;
      url = URL.createObjectURL(toZip(entries));
      setZipUrl(url);
    });
    return () => {
      live = false;
      if (url) URL.revokeObjectURL(url);
    };
    // Rebuild the zip only when the results change.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [results]);

  // Secondary: each slot's own Download is the main way to save.
  const downloadAll = zipUrl && (
    <a
      className={cn(
        buttonVariants({ variant: "outline" }),
        "justify-start self-start",
      )}
      href={zipUrl}
      download={zipName}
    >
      <Download aria-hidden="true" />
      Download all as .zip
    </a>
  );

  const single = many ? undefined : results[uploads[0]!.upload];
  // Short enough for the phone bar; "our rule" until the rule is checked (copy deck).
  const rule = unverified ? "our rule" : "the size rule";
  const meets =
    ready.length === 1
      ? `Meets ${rule}`
      : `${ready.length === 2 ? "Both" : "All"} meet ${rule}`;

  return (
    <div className="grid gap-4 md:gap-5" data-kit>
      <div
        className={cn(
          "grid items-start gap-3 md:gap-4",
          uploads.length === 2 && "md:grid-cols-2",
          uploads.length >= 3 && "md:grid-cols-2 lg:grid-cols-3",
          !many && "md:grid-cols-[minmax(0,1.1fr)_minmax(0,1fr)]",
        )}
      >
        {uploads.map((u) => {
          const canFold = Boolean(
            results[u.upload]?.fitsBytes && latest !== u.upload,
          );
          return (
            <KitSlot
              key={u.upload}
              slot={u}
              formName={formName}
              single={!many}
              isNext={next?.upload === u.upload}
              canFold={canFold}
              folded={canFold && !opened[u.upload]}
              onToggle={() =>
                setOpened((prev) => ({ ...prev, [u.upload]: !prev[u.upload] }))
              }
              onResult={onResult(u.upload)}
              onCropChanged={(changed) =>
                setCropChanged((prev) =>
                  prev[u.upload] === changed
                    ? prev
                    : { ...prev, [u.upload]: changed },
                )
              }
              onFailed={(isFailed) =>
                setFailed((prev) =>
                  Boolean(prev[u.upload]) === isFailed
                    ? prev
                    : { ...prev, [u.upload]: isFailed },
                )
              }
              downloadIsMain={!many || toSave?.upload === u.upload}
              onSaved={() => markSaved(u)}
              applyCrop={applyCrop}
            />
          );
        })}
        {!many && (
          <KitSummary
            uploads={uploads}
            results={results}
            unverified={unverified}
            reportUrl={reportUrl}
            sourceLabel={sourceLabel}
          />
        )}
      </div>
      {many && (
        <KitSummary
          uploads={uploads}
          results={results}
          unverified={unverified}
          reportUrl={reportUrl}
          sourceLabel={sourceLabel}
          download={downloadAll}
        />
      )}

      <ActionBar
        glyph={next && failed[next.upload] ? "err" : next ? "idle" : "fits"}
        bad={Boolean(next && failed[next.upload])}
        figure={
          next && failed[next.upload]
            ? "Can't open"
            : many
              ? next || savedCount === 0
                ? `${ready.length} of ${uploads.length} ready`
                : `${savedCount} of ${uploads.length} saved`
              : single?.fitsBytes
                ? `${formatFigureKb(single.bytes, true)} KB`
                : next && cropChanged[next.upload]
                  ? "Crop changed"
                  : `No ${lower(uploads[0]!.label)} yet`
        }
        caption={
          next && failed[next.upload]
            ? next.label
            : next
              ? `Next: ${lower(next.label)}`
              : meets
        }
      >
        {next && cropChanged[next.upload] ? (
          <Button onClick={() => applyCrop.current[next.upload]?.()}>
            Use this crop
          </Button>
        ) : next ? (
          // A label, so it opens the picker before the island's code has loaded. Keyboard users
          // reach the file input itself; its focus ring is drawn here (global.css, data-bar-action).
          <label
            htmlFor={`${next.upload}-file`}
            data-bar-action
            className={cn(buttonVariants(), "cursor-pointer")}
          >
            {failed[next.upload]
              ? `Choose another ${lower(next.label)}`
              : results[next.upload]
                ? `Use another ${lower(next.label)}`
                : `Add ${lower(next.label)}`}
          </label>
        ) : toSave && results[toSave.upload] ? (
          <a
            className={cn(buttonVariants())}
            href={results[toSave.upload]!.url}
            download={results[toSave.upload]!.filename}
            onClick={() => markSaved(toSave)}
          >
            <Download aria-hidden="true" />
            Download {lower(toSave.label)}
          </a>
        ) : null}
      </ActionBar>
    </div>
  );
}

function KitSlot({
  slot,
  formName,
  single,
  isNext,
  canFold,
  folded,
  onToggle,
  onResult,
  onCropChanged,
  onFailed,
  downloadIsMain,
  onSaved,
  applyCrop,
}: {
  slot: KitUpload;
  formName: string;
  single: boolean;
  /** The phone action bar's button is for this slot. */
  isNext: boolean;
  /** Ready, and not the slot worked on last: may fold to one row on phones. */
  canFold: boolean;
  folded: boolean;
  onToggle: () => void;
  onResult: (r: JobResult | null) => void;
  onCropChanged: (changed: boolean) => void;
  onFailed: (failed: boolean) => void;
  /** This slot's Download is the view's main action (filled; in the bar on phones). */
  downloadIsMain: boolean;
  onSaved: () => void;
  applyCrop: React.RefObject<Record<string, () => void>>;
}) {
  const { upload, kind, label, rule, ruleText, source, checkedOn } = slot;
  const inputId = `${upload}-file`;
  const chooseId = `${upload}-choose`;
  const bodyId = `${upload}-body`;
  const canTakePhoto = Boolean(
    kind === "photo" && rule.fit === "cover" && rule.width && rule.height,
  );
  const [camera, setCamera] = useState<"closed" | "open" | "failed">("closed");
  const takeButton = useRef<HTMLButtonElement>(null);
  const openCamera = () =>
    void loadCamera().then(
      () => setCamera("open"),
      () => setCamera("failed"),
    );
  const job = useCompressJob({
    inputId,
    target: rule,
    acceptsHandoff: () => single || location.hash === `#${upload}`,
    onResult,
  });
  const { phase, original, result, failure, cropChanged } = job;
  applyCrop.current[upload] = job.applyCrop;
  // Report on change only; the callback identity may change every render.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  useEffect(() => onCropChanged(cropChanged), [cropChanged]);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  useEffect(() => onFailed(phase === "error"), [phase]);
  const Icon = KIND_ICON[kind];
  const noun = lower(label);
  const pass = result?.fitsBytes ?? false;
  const reading = phase === "working" && !original;
  const lo = rule.minBytes;
  const maxKb = maxBytesToKb(rule.maxBytes);
  const limitText = lo
    ? `${minBytesToKb(lo)}–${maxKb} KB`
    : `under ${maxKb} KB`;
  const fig = result ? formatFigureKb(result.bytes, pass) : "";
  const alt = result
    ? `Saved ${noun}, ${result.width} by ${result.height} pixels`
    : `Your ${noun} before it is made smaller`;
  const status = result
    ? pass
      ? { glyph: "fits" as const, word: checkedOn ? "Ready" : "Meets our rule" }
      : { glyph: "no" as const, word: "Doesn't fit" }
    : cropChanged && phase !== "working"
      ? { glyph: "idle" as const, word: "Crop changed" }
      : phase === "working"
        ? { glyph: "work" as const, word: "Working" }
        : phase === "error"
          ? { glyph: "err" as const, word: "Can't open" }
          : { glyph: "idle" as const, word: "Not added" };

  // The input is visually hidden, so its keyboard focus is drawn on the label that shows.
  const focusRing =
    "group-has-[input[type=file]:focus-visible]/slot:outline-2 group-has-[input[type=file]:focus-visible]/slot:outline-offset-2 group-has-[input[type=file]:focus-visible]/slot:outline-ring";

  return (
    <section
      id={upload}
      aria-labelledby={`${upload}-heading`}
      ref={job.root}
      data-tool-slot
      data-reveal
      className="group/slot relative flex scroll-mt-20 flex-col overflow-hidden rounded-xl border border-line bg-card"
    >
      <input
        ref={job.fileInput}
        id={inputId}
        name={`${upload}-file`}
        className="sr-only"
        type="file"
        accept="image/*"
        // One name, from the slot's own button; the bar's label would otherwise be read too.
        aria-labelledby={phase === "working" ? undefined : chooseId}
        data-bar-target={isNext ? "" : undefined}
        onChange={job.onInput}
        // The input sits at the slot's top; bring the button its focus ring is drawn on into view,
        // clear of the phone's action bar (html scroll-padding-bottom).
        onFocus={() =>
          document
            .getElementById(chooseId)
            ?.scrollIntoView({ block: "nearest" })
        }
      />
      <p className="sr-only" role="status" aria-live="polite">
        {reading
          ? `Reading your ${noun}…`
          : phase === "working"
            ? `Making your ${noun} on this device…`
            : result
              ? `${label}: ${formatVerdict(result.bytes, rule)}`
              : cropChanged
                ? `${label}: the frame moved. Use this crop to make the file again.`
                : ""}
      </p>
      <header
        className={cn(
          "flex min-h-14 items-center gap-2.5 px-4 py-2 transition-colors duration-150 ease-[var(--ease-state)]",
          pass ? "on-band" : "border-b border-line",
        )}
      >
        <Icon
          aria-hidden="true"
          className="size-5 shrink-0"
          strokeWidth={1.75}
        />
        <div className="grid min-w-0 flex-1">
          <h2
            id={`${upload}-heading`}
            className="text-base font-[650] tracking-[-0.01em]"
          >
            {formName} {noun}
          </h2>
          {folded && (
            <span className="st num font-medium text-on-band-muted md:hidden">
              {fig} KB · {status.word}
            </span>
          )}
        </div>
        <span
          className={cn(
            "st",
            !pass && !result && "text-muted-foreground",
            result && !pass && "text-status-bad",
            folded && "max-md:hidden",
          )}
        >
          <StatusGlyph status={status.glyph} />
          {status.word}
        </span>
        {folded && result && (
          <a
            className={cn(
              buttonVariants({ variant: "outline-band", size: "icon" }),
              "md:hidden",
            )}
            href={result.url}
            download={result.filename}
            onClick={onSaved}
            aria-label={`Download ${noun}`}
          >
            <Download aria-hidden="true" />
          </a>
        )}
        {canFold && (
          <button
            type="button"
            onClick={onToggle}
            aria-expanded={!folded}
            aria-controls={bodyId}
            aria-label={`${label} details`}
            className="-mr-2 grid size-11 cursor-pointer place-items-center rounded-lg text-on-band hover:bg-on-band/10 md:hidden"
          >
            <ChevronDown
              aria-hidden="true"
              className={cn(
                "size-5 transition-transform duration-200",
                !folded && "rotate-180",
              )}
              strokeWidth={2}
            />
          </button>
        )}
      </header>

      {/* An error sits right under the header, with its way out beside it. */}
      {phase === "error" && failure && (
        <div
          role="alert"
          className="flex gap-2.5 border-b border-line bg-status-bad-soft p-4"
        >
          <StatusGlyph
            status="err"
            className="mt-0.5 size-5 shrink-0 text-status-bad"
          />
          <div className="grid flex-1 justify-items-start gap-2">
            <div className="grid gap-0.5">
              <h3
                ref={job.alertHeading}
                tabIndex={-1}
                className="text-[15px] font-[650]"
              >
                {failure.title}
              </h3>
              <p className="text-sm text-ink-2">{failure.message}</p>
            </div>
            <label
              id={chooseId}
              htmlFor={inputId}
              className={cn(
                buttonVariants({ variant: "outline" }),
                "cursor-pointer bg-card",
                focusRing,
                // On phones the action bar holds this verb.
                isNext && "max-md:hidden",
              )}
            >
              Choose another {noun}
            </label>
            {canTakePhoto && (
              <Button
                ref={takeButton}
                variant="outline"
                className="bg-card"
                onClick={openCamera}
              >
                <Camera aria-hidden="true" />
                Take photo
              </Button>
            )}
          </div>
        </div>
      )}

      <div
        id={bodyId}
        className={cn("flex flex-1 flex-col", folded && "max-md:hidden")}
      >
        {original ? (
          <Suspense
            fallback={
              <div className={cn("grid place-items-center p-4", STAGE)}>
                <img
                  src={result?.url ?? original.previewUrl}
                  alt={alt}
                  className="max-h-full max-w-full object-contain"
                />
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
              applyIsMain={isNext}
              applyInBar={isNext}
              cropHint={
                kind === "photo"
                  ? "Move the frame to fit your face."
                  : "Move the frame to choose what to keep."
              }
              background={rule.background ?? "#ffffff"}
              stageClassName={STAGE}
              alt={alt}
              overlay={
                phase === "working" && (
                  <span className="absolute bottom-2.5 left-2.5 inline-flex items-center gap-1.5 rounded-xs bg-image-scrim px-2.5 py-1.5 text-[13px] font-[550] text-on-image">
                    Working on this device
                  </span>
                )
              }
            />
          </Suspense>
        ) : (
          // The shape is a target too: tap it to choose, or drop a file on it.
          <label
            htmlFor={inputId}
            className={cn(
              "grid h-[148px] cursor-pointer grid-cols-[minmax(0,1fr)] grid-rows-[minmax(0,1fr)] place-items-center border-b border-line p-4 transition-colors hover:bg-sunk/50 md:h-[252px]",
              job.dragging ? "bg-sunk" : "bg-paper",
            )}
            {...job.dropHandlers}
          >
            {rule.width && rule.height ? (
              <SilhouetteFrame
                width={rule.width}
                height={rule.height}
                className="h-full w-full"
              />
            ) : null}
          </label>
        )}

        {phase === "done" && result && original ? (
          <ResultBand
            id={`${upload}-result-heading`}
            headingRef={job.resultHeading}
            result={result}
            rule={rule}
            originalBytes={original.bytes}
            small
          />
        ) : null}

        <div className="grid flex-1 content-start gap-3 p-4">
          {phase === "working" && original && (
            <FitsGauge
              lo={lo}
              hi={rule.maxBytes}
              at={original.bytes}
              atText={`Now ${formatFileSize(original.bytes)}`}
              state="pending"
              label={`Now ${formatFileSize(original.bytes)}. Your limit is ${limitText}.`}
              loText={lo ? `${minBytesToKb(lo)} KB` : undefined}
              hiText={`${maxKb} KB`}
            />
          )}

          {/* Verdict (above), then the main action, then replace, then the proof and the rule. */}
          {camera === "failed" && (
            <p role="alert" className="text-sm text-ink-2">
              The camera couldn't load. Check your connection, then try again.
            </p>
          )}

          {result && !pass && (
            <p className="text-sm text-ink-2">
              Fix: crop your {noun} closer, or save it smaller, then add it
              again.
            </p>
          )}

          {phase === "working" ? (
            <Button
              variant="outline"
              className="justify-self-start"
              onClick={job.cancel}
            >
              Cancel
            </Button>
          ) : cropChanged ? (
            <label
              id={chooseId}
              htmlFor={inputId}
              className={cn(
                buttonVariants({ variant: "outline" }),
                "cursor-pointer justify-self-start",
                focusRing,
              )}
            >
              Use another {noun}
            </label>
          ) : result ? (
            <div className="flex flex-wrap items-center gap-2">
              {pass && (
                <a
                  className={cn(
                    buttonVariants({
                      variant: downloadIsMain ? "default" : "outline",
                    }),
                    // On phones the bar holds this verb.
                    downloadIsMain && "max-md:hidden",
                  )}
                  href={result.url}
                  download={result.filename}
                  onClick={onSaved}
                >
                  <Download aria-hidden="true" />
                  Download {noun}
                </a>
              )}
              <label
                id={chooseId}
                htmlFor={inputId}
                className={cn(
                  buttonVariants({ variant: "outline" }),
                  "cursor-pointer",
                  focusRing,
                  // A file that doesn't fit: on phones the action bar holds this verb.
                  isNext && !pass && "max-md:hidden",
                )}
              >
                Use another {noun}
              </label>
              {canTakePhoto && (
                <Button ref={takeButton} variant="outline" onClick={openCamera}>
                  <Camera aria-hidden="true" />
                  Take a new photo
                </Button>
              )}
              {!pass && (
                // A file that misses the rule is only ever a link, and always last.
                <a
                  className="inline-flex min-h-11 basis-full items-center gap-2 text-sm font-[550] underline"
                  href={result.url}
                  download={result.filename}
                >
                  <Download aria-hidden="true" className="size-4" />
                  Download the {fig} KB file anyway
                </a>
              )}
            </div>
          ) : phase === "error" ? null : (
            <div className="grid justify-items-start gap-2">
              <div className="flex flex-wrap gap-2">
                <label
                  id={chooseId}
                  htmlFor={inputId}
                  className={cn(
                    buttonVariants({ variant: isNext ? "default" : "outline" }),
                    "cursor-pointer",
                    focusRing,
                    // On phones the action bar holds this verb.
                    isNext && "max-md:hidden",
                  )}
                >
                  Add {noun}
                </label>
                {canTakePhoto && (
                  <Button
                    ref={takeButton}
                    variant="outline"
                    onClick={openCamera}
                  >
                    <Camera aria-hidden="true" />
                    Take photo
                  </Button>
                )}
              </div>
              <p className="text-[13px] text-muted-foreground">
                {rule.fit === "cover"
                  ? kind === "photo"
                    ? "Then move the frame to fit your face."
                    : "Then move the frame to choose what to keep."
                  : "We fit it on a white background, so nothing is cut off."}
                <span className="max-md:hidden">
                  {" "}
                  You can also drop or paste it.
                </span>
              </p>
            </div>
          )}

          {phase === "done" && result && (
            <ResultChecks result={result} rule={rule} />
          )}
          <p className="text-[13px] text-ink-2">
            <span className="text-muted-foreground">Size rule: </span>
            <span className="num" translate="no">
              {ruleText}
            </span>
          </p>
          {checkedOn ? (
            <p className="flex items-start gap-2 text-[13px] text-ink-2">
              <BadgeCheck
                aria-hidden="true"
                className="mt-px size-4 shrink-0 text-status-ok"
                strokeWidth={2}
              />
              Checked {checkedOn} against the official notice.
            </p>
          ) : (
            <p className="flex items-start gap-2 text-[13px] text-ink-2">
              <StatusGlyph
                status="unv"
                className="mt-px size-4 shrink-0 text-status-warn"
              />
              Rule not checked yet. Check your notice.
            </p>
          )}

          {camera === "open" && (
            <Suspense fallback={null}>
              <CameraSheet
                title={`${formName} ${noun}`}
                width={rule.width!}
                height={rule.height!}
                guide={slot.guide}
                onUse={(file) => void job.run(file)}
                onClose={() => {
                  setCamera("closed");
                  requestAnimationFrame(() => takeButton.current?.focus());
                }}
              />
            </Suspense>
          )}

          <details className="group/src -mx-4 mt-1 -mb-4 border-t border-line px-4">
            <summary className="flex min-h-11 cursor-pointer list-none items-center gap-1.5 text-[13px] font-semibold text-ink-2 hover:text-ink [&::-webkit-details-marker]:hidden">
              <ChevronRight
                aria-hidden="true"
                className="size-4 transition-transform group-open/src:rotate-90"
                strokeWidth={2}
              />
              Where this rule comes from
            </summary>
            <div className="grid gap-1 pb-2 pl-[22px] text-[13px] text-ink-2">
              <p>
                {source ? (
                  <>
                    Source:{" "}
                    <a href={source.url} rel="noopener noreferrer external">
                      {source.label}
                    </a>
                  </>
                ) : (
                  "We have not found an official source for this rule yet."
                )}
              </p>
              <p>
                <a
                  href={slot.reportUrl}
                  rel="noopener noreferrer external"
                  className="inline-flex min-h-11 items-center"
                >
                  Report a different rule
                </a>{" "}
                <span className="text-muted-foreground">({REPORT_HINT})</span>
              </p>
            </div>
          </details>
        </div>
      </div>
    </section>
  );
}

function KitSummary({
  uploads,
  results,
  unverified,
  reportUrl,
  sourceLabel,
  download,
}: {
  uploads: KitUpload[];
  results: Record<string, JobResult | null>;
  unverified: boolean;
  reportUrl: string;
  sourceLabel: string | null;
  download?: React.ReactNode;
}) {
  const readyCount = uploads.filter((u) => results[u.upload]?.fitsBytes).length;
  // One date and source for the summary, only when every upload shares them.
  const dates = new Set(uploads.map((u) => u.checkedOn));
  const checkedOn = dates.size === 1 ? uploads[0]?.checkedOn : null;
  const urls = new Set(uploads.map((u) => u.source?.url));
  const source = urls.size === 1 ? (uploads[0]?.source ?? null) : null;
  const withDownload = Boolean(download);
  return (
    <section
      aria-labelledby="kit-summary-heading"
      className={cn(
        "grid gap-4 rounded-xl border border-line bg-card p-4 md:p-5",
        download !== undefined &&
          (withDownload
            ? "md:grid-cols-[minmax(0,1fr)_minmax(0,1.3fr)_minmax(0,0.9fr)] md:gap-6"
            : "md:grid-cols-[minmax(0,1fr)_minmax(0,1.3fr)] md:gap-6"),
      )}
    >
      <div className="grid content-start gap-3">
        <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1">
          <h2 id="kit-summary-heading" className="t-h3">
            Before you submit the form
          </h2>
          <p className="num text-[13px] font-semibold text-muted-foreground">
            {readyCount} of {uploads.length}{" "}
            {uploads.length === 1 ? "file" : "files"} ready
          </p>
        </div>
        <ul className="grid gap-1.5 text-sm">
          {uploads.map((u) => {
            const r = results[u.upload];
            const ok = r?.fitsBytes;
            return (
              <li key={u.upload} className="flex items-start gap-2">
                {ok ? (
                  <Check
                    aria-hidden="true"
                    className="mt-0.5 size-4 shrink-0 text-status-ok"
                    strokeWidth={2.25}
                  />
                ) : (
                  <Circle
                    aria-hidden="true"
                    className="mt-0.5 size-4 shrink-0 text-muted-foreground"
                    strokeWidth={2}
                  />
                )}
                <span className={ok ? "" : "text-ink-2"}>
                  {u.label}{" "}
                  {ok
                    ? u.checkedOn
                      ? "meets the size rule"
                      : "meets the rule we have"
                    : r
                      ? "doesn't meet the rule yet"
                      : "is not added yet"}
                </span>
              </li>
            );
          })}
        </ul>
      </div>
      {unverified && (
        <div className="flex items-start gap-2.5 self-start rounded-lg bg-sunk px-3.5 py-3 text-sm">
          <StatusGlyph
            status="unv"
            className="mt-px size-5 shrink-0 text-status-warn"
          />
          <div className="grid gap-1.5">
            <p>
              <b className="font-semibold">Not checked yet.</b> We have not
              checked these size rules against an official notice. Check your
              notice before you submit.
            </p>
            <p className="text-ink-2">
              {sourceLabel
                ? `Source: ${sourceLabel}.`
                : "We have not found an official source for these figures yet."}
            </p>
            <p className="text-ink-2">
              <a href={reportUrl} rel="noopener noreferrer external">
                Report a different rule
              </a>{" "}
              <span className="text-muted-foreground">({REPORT_HINT})</span>
            </p>
          </div>
        </div>
      )}
      {!unverified && (
        <div className="flex items-start gap-2.5 self-start rounded-lg bg-sunk px-3.5 py-3 text-sm">
          <BadgeCheck
            aria-hidden="true"
            className="mt-px size-5 shrink-0 text-status-ok"
            strokeWidth={2}
          />
          <div className="grid gap-1.5">
            <p>
              <b className="font-semibold">
                {checkedOn ? `Checked ${checkedOn}.` : "Checked."}
              </b>{" "}
              We checked these size rules against the official notice. Rules can
              change, so read your notice too.
            </p>
            {source && (
              <p className="text-ink-2">
                Source:{" "}
                <a href={source.url} rel="noopener noreferrer external">
                  {source.label}
                </a>
              </p>
            )}
            <p className="text-ink-2">
              <a href={reportUrl} rel="noopener noreferrer external">
                Report a different rule
              </a>{" "}
              <span className="text-muted-foreground">({REPORT_HINT})</span>
            </p>
          </div>
        </div>
      )}
      {withDownload && (
        <div className="grid content-start gap-2">{download}</div>
      )}
    </section>
  );
}
