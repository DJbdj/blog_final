import { createContext, useContext, type ReactNode } from "react";
import { DEFAULT_THEME_RECIPE, type ThemeRecipe } from "../theme-recipe";

const ThemeRecipeContext = createContext<ThemeRecipe>(DEFAULT_THEME_RECIPE);
const ThemeIdContext = createContext<string | null>(null);

/**
 * The host provides the current Theme's recipe around the public pages. The
 * page skeletons render inside it too, so a navigation never shows the other
 * form for a moment.
 */
export function ThemeRecipeProvider({
  recipe,
  themeId = null,
  children,
}: {
  recipe: ThemeRecipe;
  themeId?: string | null;
  children: ReactNode;
}) {
  return (
    <ThemeIdContext.Provider value={themeId}>
      <ThemeRecipeContext.Provider value={recipe}>
        {children}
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
