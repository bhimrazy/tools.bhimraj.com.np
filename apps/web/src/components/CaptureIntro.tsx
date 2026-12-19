import SquareUser from "lucide-react/icons/square-user";
import ChevronLeft from "lucide-react/icons/chevron-left";
import Glasses from "lucide-react/icons/glasses";
import MoveHorizontal from "lucide-react/icons/move-horizontal";
import Sun from "lucide-react/icons/sun";
import { useEffect, useRef, useState } from "react";
import { cn } from "cn";
import { Button } from "@/components/ui/button";

const STEPS = [
  {
    Icon: SquareUser,
    title: "Stand in front of a plain, light wall",
    text: "No patterns, doors or shadows behind you.",
  },
  {
    Icon: Sun,
    title: "Face the light",
    text: "Face a window or a lamp so your face is evenly lit. Don't stand with the light behind you.",
  },
  {
    Icon: MoveHorizontal,
    title: "About 1 metre away, at eye level",
    text: "A helper holding the phone works best. Or prop the phone up at eye level and use the timer.",
  },
  {
    Icon: Glasses,
    title: "No glasses or hat, neutral face",
    text: "Take off glasses, hats and headphones. A head covering you wear every day for religious reasons is usually fine; check your form's rules. Look straight at the camera with both eyes open and your mouth closed.",
  },
] as const;

/** "How to take it": four short steps before the camera opens. Skip or finish both mark it seen. */
export function CaptureIntro({ onDone }: { onDone: () => void }) {
  const [at, setAt] = useState(0);
  const heading = useRef<HTMLHeadingElement>(null);
  const step = STEPS[at]!;
  const last = at === STEPS.length - 1;
  // Each step's title takes focus, so a screen reader reads the new step.
  const moved = useRef(false);
  useEffect(() => {
    if (moved.current) heading.current?.focus();
    moved.current = true;
  }, [at]);

  return (
    <div className="flex h-full flex-col bg-paper text-ink">
      <div className="flex min-h-14 items-center justify-between gap-3 px-4">
        <p className="num text-[13px] font-semibold text-muted-foreground">
          Before you take it · {at + 1} of {STEPS.length}
        </p>
        <Button variant="ghost" size="sm" onClick={onDone}>
          Skip
        </Button>
      </div>
      <div className="flex flex-1 flex-col gap-5 overflow-y-auto px-4 pt-2 pb-4">
        <div className="grid aspect-[4/3] max-h-[40dvh] w-full place-items-center rounded-xl bg-sunk">
          <step.Icon
            aria-hidden="true"
            className="size-20 text-ink-2"
            strokeWidth={1.25}
          />
        </div>
        <div className="grid gap-1.5">
          <h2
            id="capture-intro-heading"
            ref={heading}
            tabIndex={-1}
            className="t-h2"
          >
            {step.title}
          </h2>
          <p className="text-[15px] text-ink-2">{step.text}</p>
        </div>
        <div className="flex gap-1.5" aria-hidden="true">
          {STEPS.map((s, i) => (
            <span
              key={s.title}
              className={cn(
                "h-2 rounded-full transition-[width] duration-200",
                i === at ? "w-6 bg-ink" : "w-2 bg-line-strong",
              )}
            />
          ))}
        </div>
      </div>
      <div className="flex gap-2 border-t border-line px-4 pt-3 pb-[max(12px,env(safe-area-inset-bottom))]">
        {at > 0 && (
          <Button
            variant="outline"
            size="icon"
            className="size-12"
            onClick={() => setAt(at - 1)}
            aria-label="Previous tip"
          >
            <ChevronLeft aria-hidden="true" />
          </Button>
        )}
        <Button
          className="flex-1"
          onClick={() => (last ? onDone() : setAt(at + 1))}
        >
          {last ? "Open the camera" : "Next"}
        </Button>
      </div>
    </div>
  );
}

const SEEN_KEY = "camera-intro-seen";

/** One boolean in localStorage; no personal data. Storage may be blocked, so failures read as unseen. */
export function isIntroSeen(): boolean {
  try {
    return localStorage.getItem(SEEN_KEY) === "1";
  } catch {
    return false;
  }
}

export function markIntroSeen() {
  try {
    localStorage.setItem(SEEN_KEY, "1");
  } catch {
    // Private mode or blocked storage: the intro shows again next time.
  }
}
