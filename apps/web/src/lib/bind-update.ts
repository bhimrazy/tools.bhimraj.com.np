// The "Update ready" bar. It appears only when a new worker is waiting and no tool holds a file,
// so a reload never costs anyone their work. The reload is always the visitor's choice.

const BUSY = "[data-busy]";

export function bindUpdate(): (waiting: ServiceWorker) => void {
  const bar = document.querySelector<HTMLElement>("[data-pwa-update]");
  const reload = bar?.querySelector<HTMLButtonElement>("[data-pwa-reload]");
  const later = bar?.querySelector<HTMLButtonElement>("[data-pwa-later]");
  if (!bar || !reload || !later) return () => {};

  return (waiting) => {
    let dismissed = false;
    const sync = () => {
      bar.hidden = dismissed || document.querySelector(BUSY) !== null;
    };
    // A tool marks itself `data-busy` while it holds a file or a result.
    new MutationObserver(sync).observe(document.body, {
      subtree: true,
      attributes: true,
      attributeFilter: ["data-busy"],
    });
    later.addEventListener("click", () => {
      dismissed = true;
      sync();
    });
    reload.addEventListener("click", () => {
      reload.disabled = true;
      navigator.serviceWorker.addEventListener(
        "controllerchange",
        () => location.reload(),
        { once: true },
      );
      waiting.postMessage("skip-waiting");
    });
    sync();
  };
}
