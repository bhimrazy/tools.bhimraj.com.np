import { defineCollection } from "astro:content";
import { glob } from "astro/loaders";
import { guideSchema } from "./lib/guides";

export const collections = {
  guides: defineCollection({
    loader: glob({ pattern: "*.md", base: "./src/content/guides" }),
    schema: guideSchema,
  }),
};
