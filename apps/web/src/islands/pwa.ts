// Loaded by every page (layouts/Base.astro): the service worker, its update bar, and install.
import { bindInstall } from "../lib/bind-install";
import { bindUpdate } from "../lib/bind-update";
import { registerServiceWorker } from "../lib/register-service-worker";
import { takeLaunchedFile } from "../lib/take-launched-file";

bindInstall();
takeLaunchedFile();
// No worker in `astro dev`: /sw.js is only built by `bun run build`.
if (import.meta.env.PROD) registerServiceWorker(bindUpdate());
