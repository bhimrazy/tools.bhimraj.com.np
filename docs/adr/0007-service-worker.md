# 0007: One hand-written service worker for the whole origin

Status: accepted (2026-12-19).

- **Why.** The site is meant to feel like an app on a phone: it opens from the Home Screen, works
  after one visit with no signal, takes a photo shared from the gallery, and shows an update prompt
  instead of silently serving old code. All of that needs a worker. The manifest already said
  `display: standalone` with nothing behind it.
- **One worker, hand-written.** `src/sw/sw.ts`, about 6 KB built, no Workbox. Scope is `/`. A second
  worker for one section would fight this one. `scripts/build-sw.ts` runs after `astro build`,
  bundles it with the build's version and precache list, and writes `dist/sw.js`.
- **Served uncached.** `/sw.js` (and `/sw-kill.js`) carry `Cache-Control: no-cache` in `vercel.json`,
  outside the immutable `/_astro/*` rule, and it is registered with `updateViaCache: "none"`.
  `scripts/csp-policy.ts` fails the build if that rule is missing or any other rule sets caching or a
  wider `Service-Worker-Allowed`.
- **Cache strategy.**
  - Installed at build time: every page, every `/_astro/*` script and stylesheet, Latin fonts, icons
    and the manifest, generated from `dist`. Fonts for Devanagari, Bengali and the rest are fetched
    when a page first needs them and kept from then on.
  - Hashed assets: cache first. Pages: network first (with navigation preload) so a corrected size
    rule normally shows at once, falling back to the stored page when offline or when the network
    takes over 3 seconds (then the page is the one this device last installed, which can lag a size rule
    corrected since until the new worker is applied), and to a small `/offline` page for anything never stored. Pages are matched
    ignoring the query, so `?file=1` works offline.
  - Never touched: other origins, non-GET requests (except the share target below), anything else.
    Nothing a visitor makes is stored in Cache Storage.
- **Versioning.** The cache is named `tools-shell-<hash>`, where the hash covers the content of every
  precached file and `vercel.json`. A header-only change (a CSP fix) changes no file, but a stored page
  keeps the CSP it was served with, so the headers are part of the hash. The new worker installs next
  to the old one and old caches are deleted on activate.
- **Updates.** A new worker waits. The page shows "Update ready" with Reload and Later, only when no
  tool holds a file or result (`data-busy`), and reloads only when the visitor presses Reload. The page
  also looks for a new version when an installed app returns to the front, at most hourly.
- **Share target and file handler.** The manifest's `share_target` posts to `/share-target`, which the
  worker answers on the device: it keeps the first image through `src/lib/handoff.ts` (same database,
  same 60 second limit, same purge), tagged `share`, then redirects to `/compress-image?file=1`. A
  non-image or an oversized file opens the tool empty. Any site can post to that URL and the worker
  can't tell a share sheet from a form, so a shared file is not read, previewed or compressed until the
  visitor taps "Use this photo". `file_handlers` uses the page's `launchQueue` the same way.
- **A share with no worker reaches the host.** Without a controlling worker the browser's share is a
  plain multipart POST to the static host, which answers 404 after receiving the body. Nothing in a
  static site can prevent that, so three things narrow it: the Install control appears only once a worker
  controls the page; precache retries each file and fails only if a page is missing; and the kill-switch
  build drops `share_target` and `file_handlers` from the manifest.
- **Kill switch.** `SW_KILL=1 bun run build` writes a worker that deletes every cache, unregisters
  itself and reloads open pages, as `sw.js`. It has no fetch handler. `dist/sw-kill.js` always holds
  the same code, so e2e tests it. Steps are in [deployment.md](../deployment.md).
- **Privacy.** The worker has no code that fetches another origin, `check-csp` fails the build if
  `sw.js` holds an absolute URL or `importScripts`, and `privacy.e2e.ts` records the worker's own
  requests as well as the page's. The CSP is unchanged: `worker-src 'self'` already covers it.
- **Install.** A footer control opens the browser's install prompt where there is one. On iOS, which
  has no prompt, a hint with the steps shows once on Safari, and the same control reopens it. What
  was dismissed or installed is two flags in localStorage.
