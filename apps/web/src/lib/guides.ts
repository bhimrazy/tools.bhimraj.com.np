import { z } from "astro/zod";

/** The page listing every guide. */
export const guidesIndexPath = "/guides";

/** One guide's page, e.g. "/guides/provincial-lok-sewa-photo-size". The only place guide URLs are built. */
export const guidePath = (slug: string): string => `${guidesIndexPath}/${slug}`;

/** Search snippet length. */
export const MAX_DESCRIPTION = 155;

/** Front matter of a guide. Public fields only. */
export const guideSchema = z.object({
  title: z.string().min(1),
  description: z.string().min(1).max(MAX_DESCRIPTION),
  publishedAt: z.coerce.date(),
  updatedAt: z.coerce.date(),
  /** Ids of the presets (one per form is enough) the guide helps with; they drive its link to the form page. */
  forms: z.array(z.string().min(1)).default([]),
  sources: z
    .array(
      z.object({
        url: z.url({ protocol: /^https$/ }),
        checkedAt: z.coerce.date(),
        note: z.string().min(1).optional(),
      }),
    )
    .min(1),
  faq: z
    .array(z.object({ q: z.string().min(1), a: z.string().min(1) }))
    .default([]),
});

export type GuideData = z.infer<typeof guideSchema>;

/** "2026-12-19", the form `formatDate` takes. */
export const toIsoDate = (d: Date): string => d.toISOString().slice(0, 10);
