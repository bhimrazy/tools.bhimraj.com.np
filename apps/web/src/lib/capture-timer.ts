/** Self-timer choices in seconds; 0 is off. */
export const TIMER_CHOICES = [0, 3, 10] as const;
export type TimerSeconds = (typeof TIMER_CHOICES)[number];

/** The next choice when the timer button is tapped: off, 3 s, 10 s, off. */
export const nextTimerChoice = (s: TimerSeconds): TimerSeconds =>
  TIMER_CHOICES[(TIMER_CHOICES.indexOf(s) + 1) % TIMER_CHOICES.length]!;

export type TimerState =
  | { phase: "idle" }
  | { phase: "counting"; seconds: number; left: number }
  /** Time is up: take the photo, then send "fired". */
  | { phase: "fire" };

export type TimerEvent =
  | { type: "start"; seconds: number }
  /** One second passed. */
  | { type: "tick" }
  | { type: "cancel" }
  | { type: "fired" };

export const TIMER_IDLE: TimerState = { phase: "idle" };

/** The shutter's self-timer. Starting with 0 seconds fires at once. */
export function stepTimer(state: TimerState, event: TimerEvent): TimerState {
  switch (event.type) {
    case "start":
      if (state.phase !== "idle") return state;
      return event.seconds > 0
        ? { phase: "counting", seconds: event.seconds, left: event.seconds }
        : { phase: "fire" };
    case "tick":
      if (state.phase !== "counting") return state;
      return state.left > 1
        ? { ...state, left: state.left - 1 }
        : { phase: "fire" };
    case "cancel":
      return state.phase === "counting" ? TIMER_IDLE : state;
    case "fired":
      return TIMER_IDLE;
  }
}

/**
 * What the polite live region says: once at the start, then only 3, 2, 1, so a 10 s timer is not read
 * out every second. Null keeps the previous words.
 */
export function toTimerAnnouncement(state: TimerState): string | null {
  if (state.phase !== "counting") return null;
  if (state.left === state.seconds) return `Photo in ${state.seconds} seconds`;
  return state.left <= 3 ? String(state.left) : null;
}

/** The last seconds beep (if the beep is on). */
export const isBeepSecond = (state: TimerState) =>
  state.phase === "counting" && state.left <= 3;
