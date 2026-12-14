import { z } from "zod";

export const LandscapeImageSchema = z.object({
  src: z.object({
    landscape: z.string(),
  }),
  url: z.string(),
  photographer: z.string(),
});

export type LandscapeImage = z.infer<typeof LandscapeImageSchema>;
