import {
  QueryClient,
  QueryClientContext,
  useQuery,
} from "@tanstack/react-query";
import { useContext } from "react";
import { orpc } from "@/lib/orpc";

export const DEFAULT_FALLBACK_COVER_URL =
  "https://images.pexels.com/photos/1181244/pexels-photo-1181244.jpeg?auto=compress&cs=tinysrgb&w=800";

const INERT_QUERY_CLIENT = new QueryClient();

export function useLandscapeImage(enabled = true) {
  return useQuery({
    ...orpc.background.landscape.queryOptions(),
    staleTime: 1000 * 60 * 30,
    gcTime: 1000 * 60 * 60,
    retry: false,
    enabled,
  });
}

export function useDailyCoverImage(enabled = true) {
  const queryClient = useContext(QueryClientContext);
  return useQuery(
    {
      ...orpc.background.cover.queryOptions(),
      staleTime: 1000 * 60 * 60 * 12,
      gcTime: 1000 * 60 * 60 * 24,
      retry: false,
      enabled: Boolean(queryClient) && enabled,
    },
    queryClient ?? INERT_QUERY_CLIENT,
  );
}

/**
 * Resolves a Pexels daily landscape cover URL when rendered inside a
 * QueryClientProvider, or falls back to a static curated landscape URL.
 */
export function useFallbackCoverUrl(enabled: boolean): string {
  const { data } = useDailyCoverImage(enabled);
  return data?.src.landscape ?? DEFAULT_FALLBACK_COVER_URL;
}
