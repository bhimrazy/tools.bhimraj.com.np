import { purgeHandoff } from "./handoff";
import { setPendingFile } from "./pending-file";

/** The file input a drop or paste on `target` is meant for: its slot's, else the island's first. */
const findInputId = (island: HTMLElement, target: EventTarget | null) => {
  const slot =
    target instanceof Element ? target.closest("[data-tool-slot]") : null;
  return (slot ?? island).querySelector<HTMLInputElement>('input[type="file"]')
    ?.id;
};

const INTENT = [
  "pointerdown",
  "touchstart",
  "focusin",
  "keydown",
  "dragenter",
] as const;
const isReady = (el: Element) => el.hasAttribute("data-island-ready");

/** Runs `then` once the island has hydrated (its first effect sets data-island-ready). */
function whenReady(el: Element, then: () => void) {
  if (isReady(el)) return then();
  const watch = new MutationObserver(() => {
    if (!isReady(el)) return;
    watch.disconnect();
    then();
  });
  watch.observe(el, {
    attributes: true,
    attributeFilter: ["data-island-ready"],
  });
}

/**
 * Loads an island's code on first use rather than on page load, so a tool page ships only its
 * HTML and CSS until someone touches the tool (docs/product-standards.md: at most 50 KB gzip
 * before a file is chosen). The server HTML already works: a file picked, dropped or pasted
 * before the code arrives is kept with setPendingFile and taken by the island when it mounts.
 * A URL with a query (a size rule from search, or a file from the home page) loads it at once.
 */
export function loadIslandOnUse(
  name: string,
  load: () => Promise<{ hydrate(el: HTMLElement): void }>,
) {
  void purgeHandoff();
  const islands = [
    ...document.querySelectorAll<HTMLElement>(`[data-island="${name}"]`),
  ];
  if (!islands.length) return;
  let loading: Promise<unknown> | undefined;
  const start = () => {
    loading ??= load().then((mod) => {
      for (const el of islands) mod.hydrate(el);
    });
  };
  // The island's server-rendered status line (Island.astro): the only feedback a picked file gets
  // until the code arrives.
  const say = (el: HTMLElement, text: string) => {
    const status = el.nextElementSibling;
    if (
      !(status instanceof HTMLElement) ||
      !status.hasAttribute("data-island-status")
    )
      return;
    status.textContent = text;
    status.hidden = false;
    whenReady(el, () => {
      status.hidden = true;
    });
  };
  const keep = (
    el: HTMLElement,
    inputId: string | undefined,
    file: File | undefined,
  ) => {
    if (!file || !inputId) return;
    setPendingFile(el, inputId, file);
    say(el, "Opening your photo…");
    start();
    loading?.catch(() =>
      say(el, "Couldn't open the tool. Check your connection and try again."),
    );
  };
  if (location.search) start();

  for (const el of islands) {
    for (const type of INTENT)
      el.addEventListener(type, start, { once: true, passive: true });
    // A tap on a button before the code arrives only starts the load, so it would be lost (a size
    // chip stays unselected). Hold it and replay it on the same button once the island is ready.
    let held: { button: HTMLButtonElement; index: number } | undefined;
    el.addEventListener("click", (e) => {
      if (isReady(el) || !(e.target instanceof Element)) return;
      const button = e.target.closest("button");
      if (!button || !el.contains(button)) return;
      e.preventDefault();
      const first = !held;
      held = {
        button,
        index: [...el.querySelectorAll("button")].indexOf(button),
      };
      start();
      if (!first) return;
      whenReady(el, () => {
        const { button: b, index } = held!;
        held = undefined;
        (b.isConnected ? b : el.querySelectorAll("button")[index])?.click();
      });
    });
    el.addEventListener("dragover", (e) => {
      if (!isReady(el)) e.preventDefault();
    });
    el.addEventListener("drop", (e) => {
      if (isReady(el)) return;
      e.preventDefault();
      keep(el, findInputId(el, e.target), e.dataTransfer?.files[0]);
    });
    el.addEventListener("change", (e) => {
      const input = e.target;
      if (
        isReady(el) ||
        !(input instanceof HTMLInputElement) ||
        input.type !== "file"
      )
        return;
      keep(el, input.id, input.files?.[0]);
      input.value = "";
    });
  }

  document.addEventListener("paste", (e) => {
    const focused = islands.find((el) => el.contains(document.activeElement));
    const el = focused ?? (islands.length === 1 ? islands[0] : undefined);
    if (!el || isReady(el)) return;
    const file = [...(e.clipboardData?.files ?? [])].find((f) =>
      f.type.startsWith("image/"),
    );
    if (!file) return;
    e.preventDefault();
    keep(el, findInputId(el, document.activeElement), file);
  });
}
