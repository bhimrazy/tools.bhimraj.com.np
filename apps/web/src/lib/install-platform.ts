// Which browser can install the app and how. Chromium offers `beforeinstallprompt`; on iPhone and
// iPad only Safari can add the page to the Home Screen, and it has no prompt, so we show steps.

export type IosBrowser = "safari" | "chrome" | "other";

const isIpadUa = (ua: string, touchPoints: number) =>
  /iPad/.test(ua) || (/Macintosh/.test(ua) && touchPoints > 1);

/**
 * The browser on iPhone or iPad, or null elsewhere. iPadOS Safari reports a Mac user agent, so
 * touch support tells it from a Mac. Chrome, Firefox, Edge and in-app browsers are "chrome" or
 * "other": they are told to open the page in Safari.
 */
export function getIosBrowser(
  ua: string,
  touchPoints: number,
): IosBrowser | null {
  if (!/iPhone|iPod/.test(ua) && !isIpadUa(ua, touchPoints)) return null;
  if (/CriOS/.test(ua)) return "chrome";
  if (/FxiOS|EdgiOS|OPiOS|GSA\/|Instagram|FBAN|FBAV/.test(ua)) return "other";
  return /Safari\//.test(ua) ? "safari" : "other";
}

/** True when the page runs as the installed app rather than in a browser tab. */
export function isStandalone(): boolean {
  return (
    matchMedia("(display-mode: standalone)").matches ||
    (navigator as Navigator & { standalone?: boolean }).standalone === true
  );
}
