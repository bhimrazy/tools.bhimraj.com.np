import { expect, test } from "bun:test";
import { getIosBrowser } from "./install-platform";
import { parseInstallState, shouldShowHint } from "./install-state";

test("parseInstallState keeps known flags and drops everything else", () => {
  expect(parseInstallState(null)).toEqual({});
  expect(parseInstallState("not json")).toEqual({});
  expect(parseInstallState("[]")).toEqual({});
  expect(parseInstallState('{"installed":"yes","hintDismissed":1}')).toEqual(
    {},
  );
  expect(
    parseInstallState('{"installed":true,"hintDismissed":true,"x":1}'),
  ).toEqual({ installed: true, hintDismissed: true });
});

test("the hint shows by itself once, on Safari, and not after install", () => {
  expect(shouldShowHint({}, true)).toBe(true);
  expect(shouldShowHint({ hintDismissed: true }, true)).toBe(false);
  expect(shouldShowHint({ installed: true }, true)).toBe(false);
  expect(shouldShowHint({}, false)).toBe(false);
});

const SAFARI_IPHONE =
  "Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1";
const MAC_SAFARI =
  "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Safari/605.1.15";

test("getIosBrowser tells Safari from other iOS browsers, iPadOS from a Mac, and non-iOS", () => {
  expect(getIosBrowser(SAFARI_IPHONE, 5)).toBe("safari");
  expect(
    getIosBrowser(SAFARI_IPHONE.replace("Version/18.0", "CriOS/130"), 5),
  ).toBe("chrome");
  expect(getIosBrowser(`${SAFARI_IPHONE} FBAN/FBIOS`, 5)).toBe("other");
  expect(getIosBrowser(MAC_SAFARI, 5)).toBe("safari");
  expect(getIosBrowser(MAC_SAFARI, 0)).toBeNull();
  expect(
    getIosBrowser("Mozilla/5.0 (Linux; Android 14) Chrome/130", 5),
  ).toBeNull();
});
