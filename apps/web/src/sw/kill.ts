// The kill switch: deploy this as /sw.js (`SW_KILL=1 bun run build`, docs/deployment.md) and every
// browser that picks it up deletes the app's caches, removes the worker and reloads its pages.
// It has no fetch handler, so until it activates and after it, requests go straight to the network.
import { getScope } from "./types";

const sw = getScope();

sw.addEventListener("install", () => void sw.skipWaiting());

sw.addEventListener("activate", (event) =>
  event.waitUntil(
    (async () => {
      for (const name of await caches.keys()) await caches.delete(name);
      await sw.registration.unregister();
      for (const client of await sw.clients.matchAll({ type: "window" }))
        void client.navigate(client.url).catch(() => {});
    })(),
  ),
);
