import type { FrameHint } from "@tools/image/frame-stats";
import {
  computeGuide,
  getViewfinderCrop,
  type GuideRanges,
} from "@tools/image/guide";
import CircleHelp from "lucide-react/icons/circle-help";
import Flashlight from "lucide-react/icons/flashlight";
import Info from "lucide-react/icons/info";
import SwitchCamera from "lucide-react/icons/switch-camera";
import Timer from "lucide-react/icons/timer";
import Volume2 from "lucide-react/icons/volume-2";
import VolumeOff from "lucide-react/icons/volume-off";
import X from "lucide-react/icons/x";
import { type ReactNode, useEffect, useReducer, useRef, useState } from "react";
import { cn } from "cn";
import { Button } from "@/components/ui/button";
import { type Beeper, createBeeper } from "../lib/beep";
import {
  type Camera,
  CameraError,
  type CameraErrorCode,
  createCamera,
  type Facing,
  hasCameraApi,
  toPhotoFile,
} from "../lib/camera";
import {
  isBeepSecond,
  nextTimerChoice,
  stepTimer,
  TIMER_IDLE,
  type TimerSeconds,
  toTimerAnnouncement,
} from "../lib/capture-timer";
import {
  createFrameSampler,
  type FrameSampler,
  HINT_TEXT,
} from "../lib/frame-sampler";
import { formatFramingCheck, formatGuideCaption } from "../lib/guide-caption";
import { CaptureGuide } from "./CaptureGuide";
import { CaptureIntro, isIntroSeen, markIntroSeen } from "./CaptureIntro";

export interface CameraSheetProps {
  /** "DV Lottery photo" */
  title: string;
  /** The saved photo's size in pixels; the viewfinder has its shape. */
  width: number;
  height: number;
  /** Official framing for this form; without it a generic outline is drawn. */
  guide?: GuideRanges | undefined;
  /** The captured photo, as a JPEG file for the slot's usual job. */
  onUse: (file: File) => void;
  onClose: () => void;
}

type View =
  | { kind: "intro" }
  | { kind: "starting" }
  | { kind: "live" }
  | { kind: "review"; file: File; url: string; hint: FrameHint | null }
  | { kind: "stopped" }
  | { kind: "error"; code: CameraErrorCode };

/** Live hints are read at most twice a second, only while the camera shows. */
const SAMPLE_MS = 500;
const onImage =
  "border border-on-image/45 bg-transparent text-on-image hover:bg-on-image/10 focus-visible:outline-on-image";

/**
 * Guided capture: tips, then the camera with the form's framing guide and a self-timer, then a
 * review. Loaded only when "Take photo" is tapped. Falls back to the camera app (a file input with
 * `capture`) when the camera can't open.
 */
export default function CameraSheet({
  title,
  width,
  height,
  guide: ranges,
  onUse,
  onClose,
}: CameraSheetProps) {
  const guide = computeGuide({ width, height }, ranges);
  const aspect = width / height;
  const [view, setView] = useState<View>(() =>
    !hasCameraApi()
      ? { kind: "error", code: "unsupported" }
      : isIntroSeen()
        ? { kind: "starting" }
        : { kind: "intro" },
  );
  const [facing, setFacing] = useState<Facing>("user");
  const [canSwitch, setCanSwitch] = useState(false);
  const [hasTorch, setHasTorch] = useState(false);
  const [torchOn, setTorchOn] = useState(false);
  const [seconds, setSeconds] = useState<TimerSeconds>(0);
  const [beepOn, setBeepOn] = useState(false);
  const [timer, dispatch] = useReducer(stepTimer, TIMER_IDLE);
  const [said, setSaid] = useState("");
  const [hint, setHint] = useState<FrameHint | null>(null);

  const dialog = useRef<HTMLDialogElement>(null);
  const video = useRef<HTMLVideoElement>(null);
  const camera = useRef<Camera | null>(null);
  const starting = useRef<AbortController | null>(null);
  /** Bumped whenever the camera is stopped or restarted: async work from an older start is dropped. */
  const attempt = useRef(0);
  const shutter = useRef<HTMLButtonElement>(null);
  const cancelButton = useRef<HTMLButtonElement>(null);
  const cameraHeading = useRef<HTMLHeadingElement>(null);
  const beeper = useRef<Beeper | null>(null);
  const sampler = useRef<FrameSampler | null>(null);
  const getSampler = () => (sampler.current ??= createFrameSampler());

  const releaseCamera = () => {
    camera.current?.dispose();
    camera.current = null;
  };
  const stopCamera = () => {
    attempt.current++;
    starting.current?.abort();
    starting.current = null;
    releaseCamera();
  };

  async function start(f: Facing) {
    stopCamera();
    const mine = attempt.current;
    const ctrl = new AbortController();
    starting.current = ctrl;
    setFacing(f);
    setTorchOn(false);
    setHasTorch(false);
    setHint(null);
    setSaid("Starting the camera…");
    setView({ kind: "starting" });
    try {
      const cam = await createCamera({
        facing: f,
        video: video.current!,
        signal: ctrl.signal,
        onStop: () => {
          camera.current = null;
          dispatch({ type: "cancel" });
          setView({ kind: "stopped" });
        },
      });
      if (mine !== attempt.current) return cam.dispose();
      starting.current = null;
      camera.current = cam;
      setFacing(cam.facing);
      setCanSwitch(cam.canSwitch);
      setHasTorch(cam.hasTorch);
      setSaid("Camera on.");
      setView({ kind: "live" });
    } catch (err) {
      if (
        mine !== attempt.current ||
        (err instanceof DOMException && err.name === "AbortError")
      )
        return;
      setView({
        kind: "error",
        code: err instanceof CameraError ? err.code : "failed",
      });
    }
  }

  // Open as a modal (focus stays inside, Escape is ours), and start the camera unless the tips show.
  useEffect(() => {
    const node = dialog.current;
    node?.showModal();
    if (view.kind === "starting") void start(facing);
    return () => {
      stopCamera();
      beeper.current?.dispose();
      sampler.current?.dispose();
      node?.close();
    };
    // Mount-only: opening the dialog and the first camera start happen once.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // The review's object URL lives as long as the review.
  useEffect(() => {
    if (view.kind !== "review") return;
    const { url } = view;
    return () => URL.revokeObjectURL(url);
  }, [view]);

  // Live hints from a small copy of the frame, never every frame.
  useEffect(() => {
    if (view.kind !== "live") return;
    let last: FrameHint | null = null;
    const id = setInterval(() => {
      const v = video.current;
      if (!v || document.hidden || !v.videoWidth) return;
      const c = getViewfinderCrop(
        { width: v.videoWidth, height: v.videoHeight },
        aspect,
      );
      const next = getSampler().read(v, c.sx, c.sy, c.sw, c.sh)[0] ?? null;
      // Shown only once two reads agree, so it doesn't flicker.
      if (next === last) setHint(next);
      last = next;
    }, SAMPLE_MS);
    return () => clearInterval(id);
    // Restart sampling only when the camera view starts or stops; the frame shape is fixed per sheet.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [view.kind]);

  // The countdown: one tick a second, words for screen readers, beeps at 3, 2, 1.
  useEffect(() => {
    const words = toTimerAnnouncement(timer);
    if (words) setSaid(words);
    if (beepOn && isBeepSecond(timer)) beeper.current?.beep("tick");
    if (timer.phase === "counting") {
      const id = setTimeout(() => dispatch({ type: "tick" }), 1000);
      return () => clearTimeout(id);
    }
    if (timer.phase === "fire") void capture();
    return undefined;
    // Runs once per timer step; the beep setting is read as it is at that step.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [timer]);

  // Focus follows the view: the heading while the camera starts, the shutter once it is on,
  // Cancel during the countdown.
  useEffect(() => {
    if (view.kind === "starting") cameraHeading.current?.focus();
    else if (view.kind === "live")
      (timer.phase === "counting" ? cancelButton : shutter).current?.focus();
    // Only on a change of view or countdown, never on each tick.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [view.kind, timer.phase === "counting"]);

  async function capture() {
    const cam = camera.current;
    const mine = attempt.current;
    if (!cam) return dispatch({ type: "fired" });
    try {
      const bitmap = await cam.captureFrame(aspect);
      // Closed or restarted while the frame was read: drop it.
      if (mine !== attempt.current) return bitmap.close();
      // The photo is taken: the camera light goes off now, not when the sheet closes.
      releaseCamera();
      if (beepOn) beeper.current?.beep("shutter");
      if ("vibrate" in navigator) navigator.vibrate(30);
      const shot =
        getSampler().read(bitmap, 0, 0, bitmap.width, bitmap.height)[0] ?? null;
      const file = await toPhotoFile(bitmap);
      // Closed while encoding: no object URL is made, so none can leak.
      if (mine !== attempt.current) return;
      setSaid("Photo taken.");
      setView({
        kind: "review",
        file,
        url: URL.createObjectURL(file),
        hint: shot,
      });
    } catch {
      if (mine !== attempt.current) return;
      stopCamera();
      setView({ kind: "error", code: "failed" });
    } finally {
      dispatch({ type: "fired" });
    }
  }

  const shoot = () => {
    if (seconds && beepOn && !beeper.current) beeper.current = createBeeper();
    dispatch({ type: "start", seconds });
  };
  const counting = timer.phase === "counting";
  const timerBusy = timer.phase !== "idle";
  const cancelCount = () => {
    dispatch({ type: "cancel" });
    setSaid("Timer cancelled.");
  };
  const close = () => {
    stopCamera();
    onClose();
  };
  const showTips = () => {
    stopCamera();
    dispatch({ type: "cancel" });
    setView({ kind: "intro" });
  };
  const toggleTorch = () => {
    const on = !torchOn;
    void camera.current
      ?.setTorch(on)
      .then(() => setTorchOn(on))
      .catch(() => setHasTorch(false));
  };
  const takeFile = (file: File) => {
    onUse(file);
    close();
  };

  const inCamera = view.kind === "starting" || view.kind === "live";
  const other: Facing = facing === "user" ? "environment" : "user";

  return (
    <dialog
      ref={dialog}
      aria-label={`Take your ${title}`}
      className="m-0 h-dvh max-h-none w-screen max-w-none overflow-hidden bg-paper p-0 text-ink backdrop:bg-scrim sm:m-auto sm:h-[min(880px,calc(100dvh-32px))] sm:w-[440px] sm:rounded-xl sm:shadow-e2"
      onCancel={(e) => {
        e.preventDefault();
        if (counting) cancelCount();
        else close();
      }}
      onKeyDown={(e) => {
        // Enter or Space cancels the countdown from anywhere (Escape arrives as `cancel` above).
        if (counting && !e.repeat && (e.key === "Enter" || e.key === " ")) {
          e.preventDefault();
          cancelCount();
        }
      }}
    >
      <p className="sr-only" role="status" aria-live="polite">
        {said}
      </p>

      {view.kind === "intro" && (
        <CaptureIntro
          onDone={() => {
            markIntroSeen();
            void start(facing);
          }}
        />
      )}

      {/* Kept mounted so the camera always has an element to play into. */}
      <div
        className={cn(
          // The ink focus outline would vanish on the dark view.
          "flex h-full flex-col bg-viewfinder text-on-image [&_:focus-visible]:outline-on-image",
          !inCamera && "hidden",
        )}
      >
        <div className="flex min-h-14 items-center gap-1 px-2">
          <IconButton label="Close camera" onClick={close}>
            <X aria-hidden="true" />
          </IconButton>
          <h2
            ref={cameraHeading}
            tabIndex={-1}
            className="min-w-0 flex-1 truncate px-1 text-base font-[650]"
          >
            {title}
          </h2>
          {hasTorch && (
            <IconButton label="Torch" pressed={torchOn} onClick={toggleTorch}>
              <Flashlight aria-hidden="true" />
            </IconButton>
          )}
          <IconButton
            label="How to take a good photo"
            onClick={showTips}
            disabled={timerBusy}
          >
            <CircleHelp aria-hidden="true" />
          </IconButton>
        </div>

        <div className="relative min-h-0 flex-1 [container-type:size]">
          <div
            className="absolute top-1/2 left-1/2 -translate-1/2 overflow-hidden"
            style={{
              width: `min(100cqw, calc(100cqh * ${aspect}))`,
              aspectRatio: `${width} / ${height}`,
            }}
          >
            <video
              ref={video}
              muted
              playsInline
              aria-hidden="true"
              className={cn(
                "absolute inset-0 size-full object-cover",
                // Mirror only the front camera's preview, like a mirror; the saved photo never is.
                facing === "user" && "-scale-x-100",
              )}
            />
            <CaptureGuide guide={guide} width={width} height={height} />
            {view.kind === "starting" && (
              <p className="absolute inset-0 grid place-items-center text-sm">
                Starting the camera…
              </p>
            )}
            {view.kind === "live" && (hint || counting) && (
              <p
                aria-live="polite"
                className="absolute inset-x-3 top-3 mx-auto w-fit rounded-full bg-image-scrim px-3 py-1.5 text-center text-[13px] font-[550]"
              >
                {counting ? "Hold still" : HINT_TEXT[hint!]}
              </p>
            )}
            {counting && (
              <button
                ref={cancelButton}
                type="button"
                onClick={cancelCount}
                className="absolute inset-0 grid cursor-pointer place-content-center justify-items-center gap-4 bg-image-scrim/30"
                aria-label="Cancel the timer"
              >
                <span
                  aria-hidden="true"
                  className="num text-[112px] leading-none font-bold [text-shadow:0_2px_16px_var(--color-image-scrim)]"
                >
                  {timer.left}
                </span>
                <span
                  aria-hidden="true"
                  className="rounded-lg border border-on-image/60 bg-image-scrim px-4 py-2 text-[15px] font-semibold"
                >
                  Cancel
                </span>
              </button>
            )}
          </div>
        </div>

        <p className="px-4 pt-2 text-center text-[13px] text-on-image/85">
          {formatGuideCaption(guide)}
        </p>
        <div className="grid grid-cols-[1fr_auto_1fr] items-center gap-2 px-4 pt-3 pb-[max(16px,env(safe-area-inset-bottom))]">
          <div className="flex items-center gap-1.5 justify-self-start">
            <Button
              variant="ghost"
              className={cn(onImage, "h-11 gap-1.5 px-3")}
              onClick={() => setSeconds(nextTimerChoice(seconds))}
              disabled={timerBusy}
              aria-label={`Self-timer: ${seconds ? `${seconds} seconds` : "off"}`}
            >
              <Timer aria-hidden="true" />
              <span className="num">{seconds ? `${seconds} s` : "Off"}</span>
            </Button>
            {seconds > 0 && (
              <IconButton
                label="Beep"
                pressed={beepOn}
                onClick={() => setBeepOn(!beepOn)}
              >
                {beepOn ? (
                  <Volume2 aria-hidden="true" />
                ) : (
                  <VolumeOff aria-hidden="true" />
                )}
              </IconButton>
            )}
          </div>
          <button
            ref={shutter}
            type="button"
            onClick={shoot}
            disabled={view.kind !== "live" || timerBusy}
            aria-label={
              seconds ? `Take photo in ${seconds} seconds` : "Take photo"
            }
            className="grid size-[72px] cursor-pointer place-items-center rounded-full border-4 border-on-image transition-transform active:scale-95 disabled:cursor-default disabled:opacity-50"
          >
            <span className="size-[54px] rounded-full bg-on-image" />
          </button>
          {canSwitch ? (
            <IconButton
              className="justify-self-end"
              label={
                other === "user"
                  ? "Switch to front camera"
                  : "Switch to back camera"
              }
              onClick={() => void start(other)}
              disabled={view.kind !== "live" || timerBusy}
            >
              <SwitchCamera aria-hidden="true" />
            </IconButton>
          ) : (
            <span />
          )}
        </div>
      </div>

      {view.kind === "review" && (
        <Review
          title={title}
          url={view.url}
          hint={view.hint}
          mirrorNote={facing === "user"}
          guide={guide}
          width={width}
          height={height}
          onRetake={() => void start(facing)}
          onUse={() => takeFile(view.file)}
          onClose={close}
        />
      )}

      {view.kind === "stopped" && (
        <Notice
          title="The camera turned off"
          text="It stops when you leave this page, so it is never left on."
          onClose={close}
        >
          <Button onClick={() => void start(facing)}>Turn the camera on</Button>
        </Notice>
      )}

      {view.kind === "error" && (
        <Notice {...ERROR_TEXT[view.code]()} onClose={close}>
          {view.code !== "unsupported" && (
            <Button variant="outline" onClick={() => void start(facing)}>
              Try again
            </Button>
          )}
          <CameraAppButton facing={facing} onFile={takeFile} />
        </Notice>
      )}
    </dialog>
  );
}

const ERROR_TEXT: Record<
  CameraErrorCode,
  () => { title: string; text: string }
> = {
  denied: () => ({
    title: "Camera access is off",
    text: "To turn it on, tap the camera or lock icon in the address bar and allow the camera, then try again. On iPhone: Settings › Safari › Camera.",
  }),
  no_camera: () => ({
    title: "No camera found",
    text: "We couldn't find a camera on this device. Use your camera app, or choose a photo you already have.",
  }),
  in_use: () => ({
    title: "The camera is busy",
    text: "Another app is using the camera. Close it, then try again.",
  }),
  unsupported: () => ({
    title: "The camera can't open here",
    text:
      typeof isSecureContext === "boolean" && !isSecureContext
        ? "The camera only works on a secure (https) page. Use your camera app instead."
        : "This browser can't open the camera from a web page. Use your camera app instead.",
  }),
  failed: () => ({
    title: "The camera stopped",
    text: "Something went wrong with the camera. Try again, or use your camera app.",
  }),
};

function IconButton({
  label,
  pressed,
  className,
  children,
  ...rest
}: {
  label: string;
  pressed?: boolean;
  className?: string;
  children: ReactNode;
  onClick: () => void;
  disabled?: boolean;
}) {
  return (
    <Button
      variant="ghost"
      size="icon"
      aria-label={label}
      aria-pressed={pressed}
      className={cn(
        "text-on-image hover:bg-on-image/10 hover:text-on-image focus-visible:outline-on-image aria-pressed:bg-on-image aria-pressed:text-viewfinder",
        className,
      )}
      {...rest}
    >
      {children}
    </Button>
  );
}

/** "Use your camera app": the OS camera through a file input, for when ours can't open. */
function CameraAppButton({
  facing,
  onFile,
}: {
  facing: Facing;
  onFile: (f: File) => void;
}) {
  return (
    <label className="group/app relative inline-flex">
      <input
        type="file"
        accept="image/*"
        capture={facing}
        className="peer sr-only"
        onChange={(e) => {
          const f = e.currentTarget.files?.[0];
          e.currentTarget.value = "";
          if (f) onFile(f);
        }}
      />
      <span
        className={cn(
          "inline-flex h-12 cursor-pointer items-center justify-center rounded-lg bg-primary px-[18px] text-[15px] font-semibold text-primary-foreground hover:bg-primary/88",
          "peer-focus-visible:outline-2 peer-focus-visible:outline-offset-2 peer-focus-visible:outline-ring",
        )}
      >
        Use your camera app
      </span>
    </label>
  );
}

function Notice({
  title,
  text,
  onClose,
  children,
}: {
  title: string;
  text: string;
  onClose: () => void;
  children: ReactNode;
}) {
  const heading = useRef<HTMLHeadingElement>(null);
  useEffect(() => heading.current?.focus(), []);
  return (
    <div className="flex h-full flex-col bg-paper text-ink">
      <div className="flex min-h-14 items-center justify-end px-2">
        <Button
          variant="ghost"
          size="icon"
          aria-label="Close camera"
          onClick={onClose}
        >
          <X aria-hidden="true" />
        </Button>
      </div>
      <div
        role="alert"
        className="grid content-start gap-2 px-4 pt-4 pb-6 md:px-6"
      >
        <h2 ref={heading} tabIndex={-1} className="t-h2">
          {title}
        </h2>
        <p className="text-[15px] text-ink-2">{text}</p>
      </div>
      <div className="flex flex-wrap gap-2 px-4 md:px-6">{children}</div>
    </div>
  );
}

function Review({
  title,
  url,
  hint,
  mirrorNote,
  guide,
  width,
  height,
  onRetake,
  onUse,
  onClose,
}: {
  title: string;
  url: string;
  hint: FrameHint | null;
  mirrorNote: boolean;
  guide: ReturnType<typeof computeGuide>;
  width: number;
  height: number;
  onRetake: () => void;
  onUse: () => void;
  onClose: () => void;
}) {
  const heading = useRef<HTMLHeadingElement>(null);
  useEffect(() => heading.current?.focus(), []);
  const checks = guide.official
    ? [
        formatFramingCheck(guide),
        "No glasses; both eyes open, neutral face",
        "Plain white or off-white background",
      ]
    : [
        formatFramingCheck(guide),
        "Both eyes open, neutral face",
        "Plain, light background",
      ];
  return (
    <div className="flex h-full flex-col bg-paper text-ink">
      <div className="flex min-h-14 items-center gap-2 px-4 pr-2">
        <h2 ref={heading} tabIndex={-1} className="t-h3 flex-1">
          Check your photo
        </h2>
        <Button
          variant="ghost"
          size="icon"
          aria-label="Close camera"
          onClick={onClose}
        >
          <X aria-hidden="true" />
        </Button>
      </div>
      <div className="flex min-h-0 flex-1 flex-col gap-3 overflow-y-auto px-4 pb-4">
        <div className="relative min-h-[200px] flex-1 [container-type:size]">
          <div
            className="absolute top-1/2 left-1/2 -translate-1/2 overflow-hidden rounded-lg border border-line motion-safe:animate-in motion-safe:fade-in-0 motion-safe:duration-300"
            style={{
              width: `min(100cqw, calc(100cqh * ${width / height}))`,
              aspectRatio: `${width} / ${height}`,
            }}
          >
            <img
              src={url}
              alt={`Your ${title}, as taken`}
              className="size-full object-cover"
            />
            <CaptureGuide guide={guide} width={width} height={height} />
          </div>
        </div>
        {mirrorNote && (
          <p className="text-center text-[13px] text-muted-foreground">
            This is how others see you.
          </p>
        )}
        {hint && (
          <p className="flex items-start gap-2 rounded-lg bg-sunk px-3 py-2.5 text-sm">
            <Info
              aria-hidden="true"
              className="mt-0.5 size-4 shrink-0"
              strokeWidth={2}
            />
            {HINT_TEXT[hint]} You can retake it.
          </p>
        )}
        <div className="grid gap-1.5 text-sm">
          <h3 className="font-semibold">Check it yourself</h3>
          <ul className="grid list-disc gap-1 pl-5 text-ink-2">
            {checks.map((c) => (
              <li key={c}>{c}</li>
            ))}
          </ul>
          <p className="text-[13px] text-muted-foreground">
            We only crop and resize your photo. We never edit it.
          </p>
        </div>
      </div>
      <div className="flex gap-2 border-t border-line px-4 pt-3 pb-[max(12px,env(safe-area-inset-bottom))]">
        <Button variant="outline" className="flex-1" onClick={onRetake}>
          Retake
        </Button>
        <Button className="flex-1" onClick={onUse}>
          Use photo
        </Button>
      </div>
    </div>
  );
}
