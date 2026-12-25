import { createContext, useContext, useMemo, type ReactNode } from "react";
import {
  DEFAULT_AI_DAILY_CONFIG,
  resolveThemeAiDailyConfig,
  type ResolvedThemeAiDailyConfig,
  type ThemeAiDailyConfig,
} from "../ai-daily";
import { DEFAULT_THEME_RECIPE, type ThemeRecipe } from "../theme-recipe";

const ThemeRecipeContext = createContext<ThemeRecipe>(DEFAULT_THEME_RECIPE);
const ThemeIdContext = createContext<string | null>(null);
const ThemeAiDailyContext = createContext<ResolvedThemeAiDailyConfig>(
  DEFAULT_AI_DAILY_CONFIG,
);

/**
 * The host provides the current Theme's recipe around the public pages. The
 * page skeletons render inside it too, so a navigation never shows the other
 * form for a moment.
 */
export function ThemeRecipeProvider({
  recipe,
  themeId = null,
  aiDaily,
  children,
}: {
  recipe: ThemeRecipe;
  themeId?: string | null;
  aiDaily?: ThemeAiDailyConfig;
  children: ReactNode;
}) {
  const resolvedAiDaily = useMemo(
    () => resolveThemeAiDailyConfig(aiDaily, themeId),
    [aiDaily, themeId],
  );

  return (
    <ThemeIdContext.Provider value={themeId}>
      <ThemeRecipeContext.Provider value={recipe}>
        <ThemeAiDailyContext.Provider value={resolvedAiDaily}>
          {children}
        </ThemeAiDailyContext.Provider>
      </ThemeRecipeContext.Provider>
    </ThemeIdContext.Provider>
  );
}

/** The current Theme's recipe; today's look outside the public pages. */
export function useThemeRecipe(): ThemeRecipe {
  return useContext(ThemeRecipeContext);
}

/** The active Theme id inside `PublicShell`, or `null` outside a shell. */
export function useThemeId(): string | null {
  return useContext(ThemeIdContext);
}

/** The active Theme's resolved AI Daily Digest adaptation config. */
export function useThemeAiDaily(): ResolvedThemeAiDailyConfig {
  return useContext(ThemeAiDailyContext);
}
