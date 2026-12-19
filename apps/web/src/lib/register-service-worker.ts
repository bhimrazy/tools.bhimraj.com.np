// Registers /sw.js once the page has loaded and the browser is idle, so it never competes with the
// tool for the network or the main thread, and tells `onUpdate` when a newer worker is waiting.

const UPDATE_CHECK_MS = 60 * 60 * 1000;

const whenIdle = (work: () => void) =>
  "requestIdleCallback" in window
    ? requestIdleCallback(work, { timeout: 5000 })
    : setTimeout(work, 2000);

export function registerServiceWorker(
  onUpdate: (waiting: ServiceWorker) => void,
): void {
  if (!("serviceWorker" in navigator)) return;
  const start = () =>
    whenIdle(() => {
      navigator.serviceWorker
        .register("/sw.js", { scope: "/", updateViaCache: "none" })
        .then((registration) => {
          watchForUpdate(registration, onUpdate);
          checkOnReturn(registration);
        })
        .catch(() => {
          // No worker (private mode, blocked): the site works as it always did.
        });
    });
  if (document.readyState === "complete") start();
  else addEventListener("load", start, { once: true });
}

/** A worker that finished installing while another one controls the page is an update. */
function watchForUpdate(
  registration: ServiceWorkerRegistration,
  onUpdate: (waiting: ServiceWorker) => void,
) {
  const hasUpdate = (worker: ServiceWorker | null) =>
    worker && navigator.serviceWorker.controller && onUpdate(worker);
  hasUpdate(registration.waiting);
  registration.addEventListener("updatefound", () => {
    const worker = registration.installing;
    worker?.addEventListener("statechange", () => {
      if (worker.state === "installed") hasUpdate(worker);
    });
  });
}

/** An installed app can stay open for days; look for a new version when it comes back to the front. */
function checkOnReturn(registration: ServiceWorkerRegistration) {
  let last = Date.now();
  document.addEventListener("visibilitychange", () => {
    if (document.visibilityState !== "visible") return;
    if (Date.now() - last < UPDATE_CHECK_MS) return;
    last = Date.now();
    registration.update().catch(() => {});
  });
}
