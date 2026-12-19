// The "Install app" control in the footer, and the one-time Add to Home Screen hint on iOS.
// Chromium hands us an install prompt to open when asked; iOS has none, so we show the steps.
import { getIosBrowser, isStandalone } from "./install-platform";
import {
  loadInstallState,
  saveInstallState,
  shouldShowHint,
} from "./install-state";

type InstallPromptEvent = Event & {
  prompt(): Promise<void>;
  userChoice: Promise<{ outcome: "accepted" | "dismissed" }>;
};

const find = <T extends HTMLElement>(selector: string) =>
  document.querySelector<T>(selector);

export function bindInstall(): void {
  const button = find<HTMLButtonElement>("[data-pwa-install]");
  const hint = find("[data-pwa-hint]");
  if (!button || !hint || isStandalone()) return;
  if (loadInstallState().installed) return;

  const ios = getIosBrowser(navigator.userAgent, navigator.maxTouchPoints);
  let prompt: InstallPromptEvent | null = null;
  const closeHint = (remember: boolean) => {
    hint.hidden = true;
    if (remember)
      saveInstallState({ ...loadInstallState(), hintDismissed: true });
  };

  find("[data-pwa-hint-other]")?.toggleAttribute("hidden", ios === "safari");
  find("[data-pwa-hint-steps]")?.toggleAttribute("hidden", ios !== "safari");
  hint
    .querySelector("[data-pwa-hint-close]")
    ?.addEventListener("click", () => closeHint(true));

  // Install only once the worker controls the page: an installed app's "Share to Tools" is a
  // plain upload to the host unless the worker is there to keep the file on the device.
  const controlled = () => Boolean(navigator.serviceWorker?.controller);
  const sync = () => {
    const offer = ios !== null || prompt !== null;
    button.hidden = !(offer && controlled());
    if (
      ios &&
      controlled() &&
      shouldShowHint(loadInstallState(), ios === "safari")
    )
      hint.hidden = false;
  };
  navigator.serviceWorker?.addEventListener("controllerchange", sync);

  // Taken so the browser's own mini-bar doesn't pop up over the tool; ours opens it on request.
  addEventListener("beforeinstallprompt", (event) => {
    event.preventDefault();
    prompt = event as InstallPromptEvent;
    sync();
  });
  addEventListener("appinstalled", () => {
    prompt = null;
    button.hidden = true;
    closeHint(false);
    saveInstallState({ ...loadInstallState(), installed: true });
  });
  sync();

  button.addEventListener("click", async () => {
    if (!prompt) {
      hint.hidden = !hint.hidden;
      return;
    }
    // Chrome allows one prompt per event; a new event re-shows the button.
    const open = prompt;
    prompt = null;
    button.hidden = true;
    await open.prompt();
    await open.userChoice;
  });
}
