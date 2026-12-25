import { useCallback, useEffect, useRef, useState } from "react";

export const AI_DAILY_VISIT_STORAGE_KEY = "flare_ai_daily_last_visit_date";

/** Fallback in-memory map for browsers where `localStorage` is restricted. */
const memoryVisitedDates = new Map<string, string>();

/**
 * Formats a `Date` as `YYYY-MM-DD` in the visitor's local calendar timezone so
 * the daily first-visit expansion resets at local midnight (00:00).
 */
export function formatLocalDateKey(date: Date = new Date()): string {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

function readStoredVisitDate(storageKey: string): string | null {
  if (typeof window === "undefined") return null;
  try {
    const stored = window.localStorage.getItem(storageKey);
    if (stored) return stored;
  } catch {
    // Fall back to in-memory record when storage access is denied.
  }
  return memoryVisitedDates.get(storageKey) ?? null;
}

function writeStoredVisitDate(storageKey: string, dateKey: string): void {
  memoryVisitedDates.set(storageKey, dateKey);
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(storageKey, dateKey);
  } catch {
    // Ignore quota / private-browsing storage errors; in-memory fallback holds it.
  }
}

/** Clears the in-memory fallback map (used in unit tests). */
export function clearDailyVisitMemoryFallback(): void {
  memoryVisitedDates.clear();
}

export interface UseDailyFirstVisitCollapseOptions {
  /** `localStorage` key used to record the last visited calendar date. */
  storageKey?: string;
  /** Optional clock override for deterministic testing. */
  now?: () => Date;
}

export interface DailyFirstVisitCollapseState {
  expanded: boolean;
  hydrated: boolean;
  onToggle: () => void;
  setExpanded: (open: boolean) => void;
}

/**
 * Controls a card that automatically expands on the visitor's first visit of
 * each local calendar day, starts collapsed on subsequent visits that same day,
 * and remains manually toggleable at any time.
 *
 * Initial SSR render starts collapsed (`false`) so server-cached HTML matches
 * client hydration without DOM mismatches, and `useEffect` resolves today's
 * state once per mount (StrictMode-safe).
 */
export function useDailyFirstVisitCollapse({
  storageKey = AI_DAILY_VISIT_STORAGE_KEY,
  now,
}: UseDailyFirstVisitCollapseOptions = {}): DailyFirstVisitCollapseState {
  const [expanded, setExpanded] = useState(false);
  const [hydrated, setHydrated] = useState(false);
  const nowRef = useRef(now);
  nowRef.current = now;

  // Guard against React StrictMode double-invoking `useEffect` on the same
  // mount after writing today's date into `localStorage`.
  const evaluatedKeyRef = useRef<string | null>(null);
  const mountDecisionRef = useRef<boolean>(false);

  useEffect(() => {
    if (evaluatedKeyRef.current !== storageKey) {
      evaluatedKeyRef.current = storageKey;
      const today = formatLocalDateKey(
        nowRef.current ? nowRef.current() : new Date(),
      );
      const lastVisited = readStoredVisitDate(storageKey);
      const isFirstVisitToday = lastVisited !== today;
      mountDecisionRef.current = isFirstVisitToday;
      if (isFirstVisitToday) {
        writeStoredVisitDate(storageKey, today);
      }
    }
    setExpanded(mountDecisionRef.current);
    setHydrated(true);
  }, [storageKey]);

  const onToggle = useCallback(() => {
    setExpanded((prev) => !prev);
  }, []);

  return {
    expanded,
    hydrated,
    onToggle,
    setExpanded,
  };
}
