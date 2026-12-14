import { useQuery } from "@tanstack/react-query";
import { orpc } from "@/lib/orpc";

export function useLandscapeImage(enabled = true) {
  return useQuery({
    ...orpc.background.landscape.queryOptions(),
    staleTime: 1000 * 60 * 30,
    gcTime: 1000 * 60 * 60,
    retry: false,
    enabled,
  });
}
