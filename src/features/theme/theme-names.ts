import { m } from "@/paraglide/messages";
import type { ThemeId } from "./theme-ids";

/**
 * Display names of the built-in Themes, kept separate from `themes.ts` so UI
 * controls inside Theme Shells (such as `ThemeSwitcher`) can list them without
 * creating a circular import back into the Theme registry.
 */
export const BUILT_IN_THEME_NAMES = {
  zlu: m.theme_zlu_name,
  klu: m.theme_klu_name,
  magic: m.theme_magic_name,
  classic: m.theme_classic_name,
  namecard: m.theme_namecard_name,
  immersive: m.theme_immersive_name,
  sidebar: m.theme_sidebar_name,
} satisfies Record<ThemeId, () => string>;
