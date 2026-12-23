import { z } from "zod";

export const LandscapeImageSchema = z.object({
  src: z.object({
    landscape: z.string(),
  }),
  url: z.string(),
  photographer: z.string(),
});

export type LandscapeImage = z.infer<typeof LandscapeImageSchema>;

export const DailyCoverImageSchema = z.object({
  src: z.object({
    large: z.string(),
    landscape: z.string(),
  }),
  url: z.string(),
  photographer: z.string(),
});

export type DailyCoverImage = z.infer<typeof DailyCoverImageSchema>;
