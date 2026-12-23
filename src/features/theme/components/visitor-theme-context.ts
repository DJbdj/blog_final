import { createContext, use } from "react";
import { DEFAULT_THEME_ID, type ThemeId } from "../theme-ids";

export const VISITOR_THEME_STORAGE_KEY = "visitor-preset-theme";
export type VisitorThemeChoice = ThemeId | "default";

export interface VisitorThemeContextValue {
  /** Explicit visitor override, or null when following the site default. */
  visitorThemeId: ThemeId | null;
  /** Resolved Theme id currently active on public pages. */
  effectiveThemeId: string;
  /** Whether an Admin preview overrides visitor selection. */
  isPreviewing: boolean;
  setVisitorTheme: (choice: VisitorThemeChoice) => void;
}

const FALLBACK_CONTEXT: VisitorThemeContextValue = {
  visitorThemeId: null,
  effectiveThemeId: DEFAULT_THEME_ID,
  isPreviewing: false,
  setVisitorTheme: () => {},
};

export const VisitorThemeContext =
  createContext<VisitorThemeContextValue>(FALLBACK_CONTEXT);

export function useVisitorTheme(): VisitorThemeContextValue {
  return use(VisitorThemeContext);
}
