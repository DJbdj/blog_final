import { z } from "zod/mini";

export const toolsSearchSchema = z.object({
  tool: z.catch(z.optional(z.string()), undefined),
});

export type ToolsSearch = z.infer<typeof toolsSearchSchema>;
