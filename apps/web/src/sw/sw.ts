// The one service worker for the whole origin (docs/adr/0007-service-worker.md). Built to /sw.js
// by scripts/build-sw.ts, which fills in the version and the precache list.
//
// It stores the app itself (pages, scripts, styles, fonts, icons) and nothing a visitor makes:
// no photos, no results, no form data. It only handles same-origin requests and has no code that
// can fetch anything else.
import { HANDOFF_PARAM, saveHandoff } from "../lib/handoff";
import {
  getScope,
  type ExtendableMessageEvent,
  type FetchEvent,
} from "./types";

declare const __VERSION__: string;
declare const __PRECACHE__: string[];

const CACHE_PREFIX = "tools-shell-";
const CACHE = CACHE_PREFIX + __VERSION__;
const OFFLINE_PATH = "/offline";
const SHARE_PATH = "/share-target";
const SHARE_FIELD = "file";
/** A shared photo larger than this is not taken; the tool opens empty instead. */
const MAX_SHARE_BYTES = 64 * 1024 * 1024;
/** Online but slow: show the cached page after this long rather than keep someone waiting. */
const NETWORK_WAIT_MS = 3000;

const sw = getScope();
const precached = new Set(__PRECACHE__);

sw.addEventListener("install", (event) => event.waitUntil(precache()));

// The page asks for the switch once the visitor agrees to reload (see bind-update.ts).
sw.addEventListener("message", (event: ExtendableMessageEvent) => {
  if (event.data === "skip-waiting") void sw.skipWaiting();
});

sw.addEventListener("activate", (event) =>
  event.waitUntil(
    (async () => {
      for (const name of await caches.keys()) {
        if (name.startsWith(CACHE_PREFIX) && name !== CACHE)
          await caches.delete(name);
      }
      // Starts the page request while the worker boots, so network-first costs no time.
      await sw.registration.navigationPreload?.enable();
      await sw.clients.claim();
    })(),
  ),
);

sw.addEventListener("fetch", (event: FetchEvent) => {
  const { request } = event;
  const url = new URL(request.url);
  if (url.origin !== location.origin) return;
  if (request.method === "POST" && url.pathname === SHARE_PATH) {
    event.respondWith(receiveShare(request));
  } else if (request.method !== "GET") {
    return;
  } else if (request.mode === "navigate") {
    event.respondWith(openPage(event, url));
  } else if (
    url.pathname.startsWith("/_astro/") ||
    precached.has(url.pathname)
  ) {
    event.respondWith(readAsset(request, url));
  }
});

/** One fresh fetch (bypassing the HTTP cache), tried again twice on a weak connection. */
async function fetchFresh(path: string): Promise<Response> {
  let failure: unknown;
  for (let attempt = 0; attempt < 3; attempt++) {
    if (attempt) await new Promise((r) => setTimeout(r, 500 * attempt));
    try {
      const response = await fetch(new Request(path, { cache: "reload" }));
      if (response.ok && response.type === "basic" && !response.redirected)
        return response;
      failure = new Error(`precache: ${path} answered ${response.status}`);
    } catch (error) {
      failure = error;
    }
  }
  throw failure;
}

/**
 * Stores every page and, as far as the network allows, every other listed file. Without its pages
 * the worker can't serve anything offline, so a missing page fails the install and the next visit
 * tries again; a missing script or font is stored on first use instead (readAsset).
 */
async function precache(): Promise<void> {
  const cache = await caches.open(CACHE);
  await Promise.all(
    __PRECACHE__.map(async (path) => {
      const isPage = !/\.[a-z0-9]+$/i.test(path);
      try {
        await cache.put(path, await fetchFresh(path));
      } catch (error) {
        if (isPage) throw error;
      }
    }),
  );
}

/** Network first, so a corrected size rule is never served stale; the stored page when offline. */
async function openPage(event: FetchEvent, url: URL): Promise<Response> {
  const stored = await caches.match(url.pathname, { cacheName: CACHE });
  const network = (async () =>
    (await event.preloadResponse) ?? fetch(event.request))();
  // Without this the loser of the race below would be an unhandled rejection.
  network.catch(() => {});
  try {
    if (!stored) return await network;
    const slow = new Promise<Response>((resolve) =>
      setTimeout(() => resolve(stored), NETWORK_WAIT_MS),
    );
    const response = await Promise.race([network, slow]);
    return response.status >= 500 ? stored : response;
  } catch {
    return (
      stored ??
      (await caches.match(OFFLINE_PATH, { cacheName: CACHE })) ??
      Response.error()
    );
  }
}

/** Stored copy first. Hashed files never change under one name, so a miss is stored for next time. */
async function readAsset(request: Request, url: URL): Promise<Response> {
  const cache = await caches.open(CACHE);
  const hit = await cache.match(url.pathname);
  if (hit) return hit;
  const response = await fetch(request);
  if (
    response.ok &&
    response.type === "basic" &&
    url.pathname.startsWith("/_astro/")
  )
    await cache.put(url.pathname, response.clone());
  return response;
}

/**
 * "Share to Tools" from a phone gallery: keeps the first image the way a file dropped on the home
 * page is kept (src/lib/handoff.ts), tagged "share", then opens the compress tool, which asks
 * before using it. Any site can post here, so nothing is read before that tap. No network.
 */
async function receiveShare(request: Request): Promise<Response> {
  const open = (path: string) =>
    Response.redirect(new URL(path, location.origin).href, 303);
  if (Number(request.headers.get("content-length")) > MAX_SHARE_BYTES)
    return open("/compress-image");
  try {
    const form = await request.formData();
    const file = form
      .getAll(SHARE_FIELD)
      .find(
        (v): v is File =>
          typeof v !== "string" &&
          v.type.startsWith("image/") &&
          v.size <= MAX_SHARE_BYTES,
      );
    if (file && (await saveHandoff(file, "share")))
      return open(`/compress-image?${HANDOFF_PARAM}=1`);
  } catch {
    // A malformed body: the tool opens empty.
  }
  return open("/compress-image");
}
