import type { APIRoute } from "astro";
import { formatRobots } from "../lib/crawl";

export const GET: APIRoute = () =>
  new Response(formatRobots(), {
    headers: { "Content-Type": "text/plain; charset=utf-8" },
  });
