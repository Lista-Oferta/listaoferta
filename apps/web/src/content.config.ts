import { defineCollection } from "astro:content";
import { glob } from "astro/loaders";
import { z } from "astro/zod";

/** Posts do blog: src/content/blog/{slug}.mdx (ver docs/blog.md) */
const blog = defineCollection({
  loader: glob({ pattern: "**/*.{md,mdx}", base: "./src/content/blog" }),
  schema: z.object({
    title: z.string().max(110),
    description: z.string().max(170),
    date: z.coerce.date(),
    updated: z.coerce.date().optional(),
    category: z.enum(["guias", "comparativos", "cupons", "datas"]),
    cover: z.string().optional(),
    coverAlt: z.string().optional(),
    author: z.string().default("Equipe ListaOferta"),
    tags: z.array(z.string()).default([]),
    /** Categoria do site relacionada (path, ex.: "celulares/smartphones") */
    relatedCategory: z.string().optional(),
    draft: z.boolean().default(false),
  }),
});

export const collections = { blog };
