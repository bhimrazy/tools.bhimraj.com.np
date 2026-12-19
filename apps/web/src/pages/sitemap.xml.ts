import type { APIRoute } from "astro";
import { getCollection } from "astro:content";
import { formatSitemap, listSitePaths } from "../lib/crawl";

export const GET: APIRoute = async () => {
  const guides = await getCollection("guides");
  return new Response(formatSitemap(listSitePaths(guides.map((g) => g.id))), {
    headers: { "Content-Type": "application/xml; charset=utf-8" },
  });
};
