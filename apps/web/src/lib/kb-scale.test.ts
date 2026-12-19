import { expect, test } from "bun:test";
import { formatKbLabel, KB_STOPS, toStopIndex } from "./kb-scale";

test("a stop maps to itself", () => {
  for (const [i, kb] of KB_STOPS.entries()) expect(toStopIndex(kb)).toBe(i);
});

test("a typed value sits at the nearest stop on the log scale", () => {
  expect(KB_STOPS[toStopIndex(105)]).toBe(100);
  expect(KB_STOPS[toStopIndex(115)]).toBe(120);
  expect(KB_STOPS[toStopIndex(5)]).toBe(10);
  expect(KB_STOPS[toStopIndex(20_000)]).toBe(1000);
});

test("an empty or invalid value sits at the default 100 KB", () => {
  expect(KB_STOPS[toStopIndex(0)]).toBe(100);
  expect(KB_STOPS[toStopIndex(Number.NaN)]).toBe(100);
});

test("labels switch to MB at 1,000 KB", () => {
  expect(formatKbLabel(50)).toBe("50 KB");
  expect(formatKbLabel(1000)).toBe("1 MB");
});
