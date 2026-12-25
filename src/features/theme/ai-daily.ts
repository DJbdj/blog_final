import type { ComponentType } from "react";
import { AI_DAILY_CATEGORY_NAME } from "@/features/posts/posts.constants";
import type { PostItem } from "@/features/posts/schema/posts.schema";
import { isThemeId, type ThemeId } from "./theme-ids";

/**
 * Built-in presentation forms for the shared `AiDailySection` component:
 * - `"cards"`: 2-column responsive briefing cards inside a scrollable digest panel.
 * - `"list"`: compact chronological rows led by a monospace date badge.
 * - `"strip"`: horizontal scroll-snap strip of compact briefing cards.
 */
export type AiDailyVariant = "cards" | "list" | "strip";

/**
 * Where `HomePage` mounts the AI Daily card:
 * - `"above-featured"`: at the top of the homepage feed, above Featured Posts.
 * - `"below-featured"`: below Featured Posts, above the main post list / archive.
 * - `"custom"`: `HomePage` leaves rendering to the Theme's own `ThemeShell`
 *   (for example via `<ConnectedAiDailySection />` in a sidebar or banner).
 */
export type AiDailyPlacement = "above-featured" | "below-featured" | "custom";

/** Which pagination pages of the homepage show the AI Daily card. */
export type AiDailyPageScope = "first" | "all";

/**
 * Props passed to either the shared `AiDailySection` view or a Theme's custom
 * `Component` override (`Theme.aiDaily.Component`), so any Theme can provide a
 * bespoke layout while reusing the `"AI日报"` Category query and daily
 * first-visit auto-expand / subsequent-visit auto-collapse state machine.
 */
export interface AiDailySectionRenderProps {
  posts: Array<PostItem>;
  /** Category name used to match Published Posts (defaults to `"AI日报"`). */
  categoryName: string;
  /** True on the visitor's first open of each local calendar day, false on later visits, and toggleable manually. */
  expanded: boolean;
  /** True once the client has evaluated today's visit record in `localStorage`. */
  hydrated: boolean;
  onToggle: () => void;
  setExpanded: (open: boolean) => void;
  hasMore: boolean;
  isLoadingMore: boolean;
  onLoadMore?: () => void;
  /** When true, renders an empty-state card instead of `null` when `posts` is empty. */
  showEmpty: boolean;
  variant: AiDailyVariant;
}

/**
 * Per-Theme adaptation contract for the "AI日报" digest card (`Theme.aiDaily`).
 * Other Themes can opt in with one object on `Theme` in `themes.ts` (picking a
 * built-in `variant` / `placement` or supplying a custom `Component`).
 */
export interface ThemeAiDailyConfig {
  enabled: boolean;
  variant?: AiDailyVariant;
  placement?: AiDailyPlacement;
  pages?: AiDailyPageScope;
  showEmpty?: boolean;
  categoryName?: string;
  Component?: ComponentType<AiDailySectionRenderProps>;
}

export interface ResolvedThemeAiDailyConfig {
  enabled: boolean;
  variant: AiDailyVariant;
  placement: AiDailyPlacement;
  pages: AiDailyPageScope;
  showEmpty: boolean;
  categoryName: string;
  Component?: ComponentType<AiDailySectionRenderProps>;
}

export const DEFAULT_AI_DAILY_CONFIG: ResolvedThemeAiDailyConfig = {
  enabled: false,
  variant: "cards",
  placement: "above-featured",
  pages: "first",
  showEmpty: false,
  categoryName: AI_DAILY_CATEGORY_NAME,
};

/**
 * Built-in Theme defaults kept in a plain module so tests rendering
 * `ThemeRecipeProvider` with `themeId` alone resolve the same defaults as
 * `PublicShell` without importing every shell module.
 */
export const BUILT_IN_THEME_AI_DAILY: Partial<
  Record<ThemeId, ThemeAiDailyConfig>
> = {
  zlu: {
    enabled: true,
    variant: "cards",
    placement: "above-featured",
    pages: "all",
    showEmpty: true,
  },
};

export function resolveThemeAiDailyConfig(
  config?: ThemeAiDailyConfig,
  themeId?: string | null,
): ResolvedThemeAiDailyConfig {
  const fallback =
    !config && themeId && isThemeId(themeId)
      ? BUILT_IN_THEME_AI_DAILY[themeId]
      : undefined;
  const source = config ?? fallback;
  if (!source) return DEFAULT_AI_DAILY_CONFIG;
  return {
    enabled: source.enabled,
    variant: source.variant ?? DEFAULT_AI_DAILY_CONFIG.variant,
    placement: source.placement ?? DEFAULT_AI_DAILY_CONFIG.placement,
    pages: source.pages ?? DEFAULT_AI_DAILY_CONFIG.pages,
    showEmpty: source.showEmpty ?? DEFAULT_AI_DAILY_CONFIG.showEmpty,
    categoryName: source.categoryName ?? DEFAULT_AI_DAILY_CONFIG.categoryName,
    Component: source.Component,
  };
}
