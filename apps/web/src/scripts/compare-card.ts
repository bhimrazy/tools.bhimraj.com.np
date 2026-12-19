// Moves the home sample's compare line: drag anywhere on the picture, or use the arrow keys on the
// range input inside it (its value is what a screen reader hears). Styles are set through the
// CSSOM, which the CSP allows; the server HTML rests at 50%.
for (const stage of document.querySelectorAll<HTMLElement>(
  "[data-compare-stage]",
)) {
  const range = stage.querySelector<HTMLInputElement>("input[type=range]");
  const ours = stage.querySelector<HTMLElement>("[data-ours]");
  const divider = stage.querySelector<HTMLElement>("[data-divider]");
  const left = stage.querySelector<HTMLElement>('[data-tag="original"]');
  const right = stage.querySelector<HTMLElement>('[data-tag="ours"]');
  if (!range || !ours || !divider) continue;

  const show = (v: number) => {
    range.value = String(v);
    range.setAttribute("aria-valuetext", `Showing ${v}% original`);
    ours.style.clipPath = `inset(0 0 0 ${v}%)`;
    divider.style.left = `${v}%`;
    // A tag the line would cut through steps aside.
    left?.toggleAttribute("data-hide", v < 30);
    right?.toggleAttribute("data-hide", v > 70);
  };
  const fromPointer = (e: PointerEvent) => {
    const rect = stage.getBoundingClientRect();
    const v = ((e.clientX - rect.left) / rect.width) * 100;
    show(Math.round(Math.min(100, Math.max(0, v))));
  };

  let dragging = false;
  range.addEventListener("input", () => show(Number(range.value)));
  stage.addEventListener("pointerdown", (e) => {
    if (e.button !== 0) return;
    stage.setPointerCapture(e.pointerId);
    dragging = true;
    range.focus({ preventScroll: true });
    fromPointer(e);
  });
  stage.addEventListener("pointermove", (e) => dragging && fromPointer(e));
  stage.addEventListener("pointerup", () => (dragging = false));
  stage.addEventListener("pointercancel", () => (dragging = false));
}
