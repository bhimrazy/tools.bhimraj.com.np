import { loadIslandOnUse } from "../lib/load-island";

// A link to #custom ("Enter your own size rule") lands with the width and height fields open and
// Width focused, before the island's code has loaded; focusing it then loads the code.
function openCustomRule() {
  if (location.hash !== "#custom") return;
  const details = document.querySelector<HTMLDetailsElement>("details#custom");
  if (!details) return;
  details.open = true;
  // The browser clears focus when it scrolls to the fragment after parsing, so focus a frame later.
  requestAnimationFrame(() =>
    details.querySelector<HTMLInputElement>("input")?.focus(),
  );
}

openCustomRule();
addEventListener("hashchange", openCustomRule);
loadIslandOnUse("compress", () => import("./compress-tool-hydrate"));
