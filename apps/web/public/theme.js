// Legacy copy of the theme script, kept only for pages cached by a service worker from before it
// moved to a hashed /_astro/ file (src/scripts/theme.js). Remove after 2027-01-19.
// Loaded blocking in <head> (the CSP allows no inline script): applies the saved theme and colour
// palette before first paint, then wires the footer's System / Light / Dark switch and its palette
// picker. The defaults ("System", marigold) store nothing.
(function () {
  var root = document.documentElement;
  var dark = matchMedia("(prefers-color-scheme: dark)");
  var THEMES = ["system", "light", "dark"];
  var PALETTES = ["marigold", "pistachio", "sun-and-ink"];
  function read(key, allowed) {
    try {
      var v = localStorage.getItem(key);
      return allowed.indexOf(v) > 0 ? v : allowed[0];
    } catch {
      return allowed[0];
    }
  }
  function save(key, v, allowed) {
    try {
      if (v === allowed[0]) localStorage.removeItem(key);
      else localStorage.setItem(key, v);
    } catch {
      /* storage blocked: keep the in-memory choice */
    }
  }
  // The browser bar takes the page colour. It is read from the stylesheet, so colours stay in
  // global.css; before the stylesheet has loaded, the meta tags' own values stand.
  function syncBar() {
    var paper = getComputedStyle(root).getPropertyValue("--color-paper").trim();
    if (!paper) return;
    var metas = document.querySelectorAll('meta[name="theme-color"]');
    for (var i = 0; i < metas.length; i++)
      metas[i].setAttribute("content", paper);
  }
  function applyTheme(v) {
    if (v === "system") root.removeAttribute("data-theme");
    else root.setAttribute("data-theme", v);
    syncBar();
  }
  function applyPalette(v) {
    root.setAttribute("data-palette", v);
    syncBar();
  }
  applyTheme(read("theme", THEMES));
  applyPalette(read("palette", PALETTES));
  dark.addEventListener("change", function () {
    if (read("theme", THEMES) === "system") applyTheme("system");
  });
  addEventListener("load", syncBar);

  /** A radiogroup of buttons: one Tab stop, arrow keys and Home/End choose at once. */
  function wire(selector, key, allowed, apply) {
    var group = document.querySelector(selector);
    if (!group) return;
    var radios = Array.prototype.slice.call(
      group.querySelectorAll('[role="radio"]'),
    );
    function show(v) {
      radios.forEach(function (r) {
        var on = r.getAttribute("data-value") === v;
        r.setAttribute("aria-checked", on ? "true" : "false");
        r.tabIndex = on ? 0 : -1;
      });
    }
    function choose(v, focus) {
      save(key, v, allowed);
      apply(v);
      show(v);
      if (focus)
        radios
          .filter(function (r) {
            return r.tabIndex === 0;
          })[0]
          .focus();
    }
    group.addEventListener("click", function (e) {
      var r = e.target.closest('[role="radio"]');
      if (r) choose(r.getAttribute("data-value"), false);
    });
    group.addEventListener("keydown", function (e) {
      var i = radios.indexOf(document.activeElement);
      if (i < 0) return;
      var n = radios.length;
      var next =
        e.key === "ArrowRight" || e.key === "ArrowDown"
          ? (i + 1) % n
          : e.key === "ArrowLeft" || e.key === "ArrowUp"
            ? (i + n - 1) % n
            : e.key === "Home"
              ? 0
              : e.key === "End"
                ? n - 1
                : -1;
      if (next < 0) return;
      e.preventDefault();
      choose(radios[next].getAttribute("data-value"), true);
    });
    addEventListener("storage", function (e) {
      if (e.key === key) {
        apply(read(key, allowed));
        show(read(key, allowed));
      }
    });
    show(read(key, allowed));
    group.hidden = false;
  }

  document.addEventListener("DOMContentLoaded", function () {
    wire("[data-theme-switch]", "theme", THEMES, applyTheme);
    wire("[data-palette-switch]", "palette", PALETTES, applyPalette);
  });
})();
