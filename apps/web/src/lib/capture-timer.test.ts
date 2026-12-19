import { expect, test } from "bun:test";
import {
  isBeepSecond,
  nextTimerChoice,
  stepTimer,
  TIMER_IDLE,
  type TimerEvent,
  type TimerState,
  toTimerAnnouncement,
} from "./capture-timer";

const run = (events: TimerEvent[], from: TimerState = TIMER_IDLE) =>
  events.reduce(stepTimer, from);
const ticks = (n: number): TimerEvent[] =>
  Array.from({ length: n }, () => ({ type: "tick" }));

test("the timer button cycles off, 3 s, 10 s", () => {
  expect(nextTimerChoice(0)).toBe(3);
  expect(nextTimerChoice(3)).toBe(10);
  expect(nextTimerChoice(10)).toBe(0);
});

test("off fires at once", () => {
  expect(run([{ type: "start", seconds: 0 }])).toEqual({ phase: "fire" });
});

test("3 s counts 3, 2, 1, then fires on the third tick", () => {
  const start = run([{ type: "start", seconds: 3 }]);
  expect(start).toEqual({ phase: "counting", seconds: 3, left: 3 });
  expect(run(ticks(2), start)).toMatchObject({ left: 1 });
  expect(run(ticks(3), start)).toEqual({ phase: "fire" });
  expect(run([...ticks(3), { type: "fired" }], start)).toEqual(TIMER_IDLE);
});

test("10 s fires after ten ticks", () => {
  const start = run([{ type: "start", seconds: 10 }]);
  expect(run(ticks(9), start).phase).toBe("counting");
  expect(run(ticks(10), start).phase).toBe("fire");
});

test("cancel stops a countdown; a second start while counting is ignored", () => {
  const counting = run([{ type: "start", seconds: 10 }, ...ticks(4)]);
  expect(stepTimer(counting, { type: "cancel" })).toEqual(TIMER_IDLE);
  expect(stepTimer(counting, { type: "start", seconds: 3 })).toBe(counting);
  // Nothing to cancel once it fired: the photo is being taken.
  expect(stepTimer({ phase: "fire" }, { type: "cancel" })).toEqual({
    phase: "fire",
  });
  expect(stepTimer(TIMER_IDLE, { type: "tick" })).toBe(TIMER_IDLE);
});

test("announces once at the start, then only 3, 2, 1", () => {
  let s = run([{ type: "start", seconds: 10 }]);
  const said: (string | null)[] = [toTimerAnnouncement(s)];
  while (s.phase === "counting") {
    s = stepTimer(s, { type: "tick" });
    said.push(toTimerAnnouncement(s));
  }
  expect(said.filter(Boolean)).toEqual(["Photo in 10 seconds", "3", "2", "1"]);
  expect(
    toTimerAnnouncement(run([{ type: "start", seconds: 3 }, ...ticks(1)])),
  ).toBe("2");
});

test("beeps only in the last three seconds", () => {
  expect(isBeepSecond(run([{ type: "start", seconds: 10 }]))).toBe(false);
  expect(isBeepSecond(run([{ type: "start", seconds: 10 }, ...ticks(7)]))).toBe(
    true,
  );
  expect(isBeepSecond(TIMER_IDLE)).toBe(false);
});
