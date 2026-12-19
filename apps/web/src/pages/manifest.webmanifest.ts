import type { APIRoute } from "astro";
import { buildManifest } from "../lib/build-manifest";

export const GET: APIRoute = () =>
  new Response(
    JSON.stringify(
      buildManifest({ kill: import.meta.env["SW_KILL"] === "1" }),
      null,
      2,
    ),
    { headers: { "Content-Type": "application/manifest+json; charset=utf-8" } },
  );
