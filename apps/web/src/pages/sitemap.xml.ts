import type { APIRoute } from "astro";
import { formatSitemap, listSitePaths } from "../lib/crawl";

export const GET: APIRoute = () =>
  new Response(formatSitemap(listSitePaths()), {
    headers: { "Content-Type": "application/xml; charset=utf-8" },
  });
