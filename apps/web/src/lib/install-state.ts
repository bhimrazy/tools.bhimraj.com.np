// What this browser remembers about installing the app: two flags in one localStorage key.
// Nothing here leaves the device.

export interface InstallState {
  /** Set on `appinstalled`; the install control stays hidden afterwards. */
  installed?: true;
  /** The one-time Add to Home Screen hint was dismissed, so it never shows by itself again. */
  hintDismissed?: true;
}

const KEY = "install";

/** Reads stored state; anything malformed is dropped field by field. */
export function parseInstallState(raw: string | null): InstallState {
  if (!raw) return {};
  let value: unknown;
  try {
    value = JSON.parse(raw);
  } catch {
    return {};
  }
  if (typeof value !== "object" || value === null) return {};
  const input = value as Record<string, unknown>;
  return {
    ...(input["installed"] === true && { installed: true as const }),
    ...(input["hintDismissed"] === true && { hintDismissed: true as const }),
  };
}

/** Storage can throw (private mode, site data blocked); then offers simply show again. */
export function loadInstallState(): InstallState {
  try {
    return parseInstallState(localStorage.getItem(KEY));
  } catch {
    return {};
  }
}

export function saveInstallState(state: InstallState): void {
  try {
    localStorage.setItem(KEY, JSON.stringify(state));
  } catch {
    // Not remembered; see above.
  }
}

/** Whether the hint opens by itself: iOS Safari only, once, and not once installed. */
export const shouldShowHint = (state: InstallState, safari: boolean): boolean =>
  safari && !state.installed && !state.hintDismissed;
