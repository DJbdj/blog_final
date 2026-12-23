import {
  createContext,
  use,
  useCallback,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from "react";
import { flushSync } from "react-dom";
import { DEFAULT_THEME_ID, isThemeId, type ThemeId } from "../theme-ids";
import { selectTheme } from "../themes";

export const VISITOR_THEME_STORAGE_KEY = "visitor-preset-theme";
export type VisitorThemeChoice = ThemeId | "default";

interface VisitorThemeContextValue {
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

const VisitorThemeContext =
  createContext<VisitorThemeContextValue>(FALLBACK_CONTEXT);

function readStoredVisitorTheme(): ThemeId | null {
  if (typeof window === "undefined") return null;
  try {
    const raw = window.localStorage.getItem(VISITOR_THEME_STORAGE_KEY);
    return isThemeId(raw) ? raw : null;
  } catch {
    return null;
  }
}

function writeStoredVisitorTheme(choice: VisitorThemeChoice) {
  if (typeof window === "undefined") return;
  try {
    if (choice === "default") {
      window.localStorage.removeItem(VISITOR_THEME_STORAGE_KEY);
    } else {
      window.localStorage.setItem(VISITOR_THEME_STORAGE_KEY, choice);
    }
  } catch {
    // Ignore storage quota / private mode failures.
  }
}

/**
 * Ensures `href` is linked in `<head>` before swapping the active shell so the
 * visitor never sees an unstyled frame when switching preset Themes.
 */
function preloadThemeStylesheet(href: string): Promise<void> {
  if (typeof document === "undefined" || !href) return Promise.resolve();
  const existing = Array.from(
    document.querySelectorAll<HTMLLinkElement>('link[rel="stylesheet"]'),
  ).some(
    (link) => link.getAttribute("href") === href || link.href.endsWith(href),
  );
  if (existing) return Promise.resolve();

  return new Promise((resolve) => {
    const link = document.createElement("link");
    link.rel = "stylesheet";
    link.href = href;
    link.dataset.visitorPreload = href;
    let settled = false;
    const finish = () => {
      if (settled) return;
      settled = true;
      resolve();
    };
    const timer = window.setTimeout(finish, 180);
    link.onload = () => {
      window.clearTimeout(timer);
      finish();
    };
    link.onerror = () => {
      window.clearTimeout(timer);
      finish();
    };
    document.head.appendChild(link);
  });
}

interface VisitorThemeProviderProps {
  siteThemeId: string | undefined;
  previewThemeId: string | undefined;
  isPublicRoute: boolean;
  children: ReactNode;
}

export function VisitorThemeProvider({
  siteThemeId,
  previewThemeId,
  isPublicRoute,
  children,
}: VisitorThemeProviderProps) {
  const [visitorThemeId, setVisitorThemeId] = useState<ThemeId | null>(null);

  useEffect(() => {
    const stored = readStoredVisitorTheme();
    if (!stored) return;
    const target = selectTheme(stored);
    let cancelled = false;
    void preloadThemeStylesheet(target.stylesheet).then(() => {
      if (!cancelled) setVisitorThemeId(stored);
    });
    return () => {
      cancelled = true;
    };
  }, []);

  const resolvedSiteId = selectTheme(siteThemeId ?? DEFAULT_THEME_ID).id;
  const isPreviewing = Boolean(previewThemeId);
  const effectiveThemeId = previewThemeId ?? visitorThemeId ?? resolvedSiteId;
  const effectiveTheme = selectTheme(effectiveThemeId);

  useEffect(() => {
    if (typeof document === "undefined") return;
    if (isPublicRoute) {
      document.documentElement.dataset.theme = effectiveTheme.id;
    } else {
      delete document.documentElement.dataset.theme;
    }
  }, [effectiveTheme.id, isPublicRoute]);

  const setVisitorTheme = useCallback(
    (choice: VisitorThemeChoice) => {
      const nextId = choice === "default" ? null : choice;
      writeStoredVisitorTheme(choice);
      const targetTheme = selectTheme(nextId ?? resolvedSiteId);

      void preloadThemeStylesheet(targetTheme.stylesheet).then(() => {
        const reducedMotion =
          typeof window !== "undefined" &&
          typeof window.matchMedia === "function" &&
          window.matchMedia("(prefers-reduced-motion: reduce)").matches;

        if (
          typeof document !== "undefined" &&
          typeof document.startViewTransition === "function" &&
          !reducedMotion
        ) {
          document.startViewTransition(() => {
            flushSync(() => {
              setVisitorThemeId(nextId);
            });
          });
          return;
        }
        setVisitorThemeId(nextId);
      });
    },
    [resolvedSiteId],
  );

  const value = useMemo<VisitorThemeContextValue>(
    () => ({
      visitorThemeId,
      effectiveThemeId: effectiveTheme.id,
      isPreviewing,
      setVisitorTheme,
    }),
    [effectiveTheme.id, isPreviewing, setVisitorTheme, visitorThemeId],
  );

  const needsOverrideStylesheet =
    isPublicRoute && !isPreviewing && effectiveTheme.id !== resolvedSiteId;

  return (
    <VisitorThemeContext value={value}>
      {needsOverrideStylesheet ? (
        <link
          rel="stylesheet"
          href={effectiveTheme.stylesheet}
          data-visitor-theme={effectiveTheme.id}
        />
      ) : null}
      {children}
    </VisitorThemeContext>
  );
}

export function useVisitorTheme(): VisitorThemeContextValue {
  return use(VisitorThemeContext);
}
