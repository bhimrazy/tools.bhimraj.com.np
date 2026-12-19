import { formPath, formsIndexPath, groupByForm } from "@tools/presets";
import { absoluteUrl } from "@tools/site";
import { guidePath, guidesIndexPath } from "./guides";

/** Every indexable page, as site paths. The 404 page is left out. */
export function listSitePaths(guideSlugs: readonly string[] = []): string[] {
  return [
    "/",
    "/compress-image",
    formsIndexPath,
    ...[...groupByForm().values()].map((u) => formPath(u[0]!)),
    ...(guideSlugs.length
      ? [guidesIndexPath, ...guideSlugs.map(guidePath)]
      : []),
  ];
}

const escapeXml = (s: string) =>
  s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");

export function formatSitemap(paths: readonly string[], origin?: URL): string {
  const urls = paths.map(
    (p) => `  <url><loc>${escapeXml(absoluteUrl(p, origin))}</loc></url>`,
  );
  return [
    '<?xml version="1.0" encoding="UTF-8"?>',
    '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">',
    ...urls,
    "</urlset>",
    "",
  ].join("\n");
}

export function formatRobots(origin?: URL): string {
  return `User-agent: *\nAllow: /\n\nSitemap: ${absoluteUrl("/sitemap.xml", origin)}\n`;
}
