import {
  POST_POPULARITY_WINDOW_DAYS,
  postSlugFromPath,
  type PostPopularityDailyViews,
  type PostPopularityWindow,
} from "@/features/post-popularity/post-popularity";
import { hasThemePreviewParams } from "@/features/theme/utils/theme-preview-params";

const DAY_MS = 24 * 60 * 60 * 1000;
export const LOCAL_DAILY_RETENTION_DAYS = 120;
const DEFAULT_DEDUP_WINDOW_MS = 60_000;
const DEFAULT_DEDUP_MAX_ENTRIES = 2048;

const BOT_USER_AGENT_RE =
  /bot|crawler|spider|slurp|bingpreview|facebookexternalhit|headlesschrome|lighthouse|pagespeed|curl|wget|python-requests|python-urllib|go-http-client|uptimerobot|pingdom|statuscake|datadog/i;

export type ParsedUmamiPageview = {
  pathname: string;
  postSlug: string | null;
};

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

export function utcDayStart(timestamp: number): number {
  return Math.floor(timestamp / DAY_MS) * DAY_MS;
}

/**
 * Rolling 30 UTC calendar days ending today (inclusive), used for local D1
 * aggregation so views recorded earlier on the same day appear immediately.
 */
export function getLocalPopularityWindow(now: Date): PostPopularityWindow {
  const todayStart = Date.UTC(
    now.getUTCFullYear(),
    now.getUTCMonth(),
    now.getUTCDate(),
  );
  return {
    startAt: todayStart - (POST_POPULARITY_WINDOW_DAYS - 1) * DAY_MS,
    endAt: todayStart + DAY_MS - 1,
  };
}

export function getLocalDailyRetentionCutoff(now: Date): number {
  const todayStart = Date.UTC(
    now.getUTCFullYear(),
    now.getUTCMonth(),
    now.getUTCDate(),
  );
  return todayStart - LOCAL_DAILY_RETENTION_DAYS * DAY_MS;
}

/** Fills one `{ day, views }` entry per UTC day across `window`, oldest first. */
export function fillLocalDailyViews(
  rows: ReadonlyArray<{ dayUtc: number; views: number }>,
  window: PostPopularityWindow,
): PostPopularityDailyViews[] {
  const viewsByDay = new Map<number, number>();
  for (const row of rows) {
    const day = utcDayStart(row.dayUtc);
    viewsByDay.set(
      day,
      (viewsByDay.get(day) ?? 0) + Math.max(0, Math.floor(row.views)),
    );
  }

  const daily: PostPopularityDailyViews[] = [];
  const startDay = utcDayStart(window.startAt);
  const endDay = utcDayStart(window.endAt);
  for (let day = startDay; day <= endDay; day += DAY_MS) {
    daily.push({ day, views: viewsByDay.get(day) ?? 0 });
  }
  return daily;
}

function isExcludedPathname(pathname: string): boolean {
  return (
    pathname === "/admin" ||
    pathname.startsWith("/admin/") ||
    pathname === "/api" ||
    pathname.startsWith("/api/") ||
    pathname === "/auth" ||
    pathname.startsWith("/auth/") ||
    pathname === "/stats.js"
  );
}

/**
 * Validates an inbound `/api/send` JSON payload as a public Umami pageview
 * event (excluding custom named events, bots, wrong website IDs, Admin routes,
 * and Theme previews).
 */
export function parseUmamiPageviewEvent(
  bodyText: string,
  options: {
    expectedWebsiteId?: string;
    userAgent?: string | null;
  } = {},
): ParsedUmamiPageview | null {
  if (options.userAgent && BOT_USER_AGENT_RE.test(options.userAgent)) {
    return null;
  }

  let body: unknown;
  try {
    body = JSON.parse(bodyText);
  } catch {
    return null;
  }

  if (!isRecord(body) || body.type !== "event" || !isRecord(body.payload)) {
    return null;
  }

  // In Umami's `/api/send` contract, `payload.name` marks a custom event rather
  // than a pageview.
  if (body.payload.name !== undefined && body.payload.name !== null) {
    if (
      typeof body.payload.name !== "string" ||
      body.payload.name.trim().length > 0
    ) {
      return null;
    }
  }

  const website =
    typeof body.payload.website === "string" ? body.payload.website.trim() : "";
  if (!website) return null;

  const expectedWebsiteId = options.expectedWebsiteId?.trim();
  if (expectedWebsiteId && website !== expectedWebsiteId) {
    return null;
  }

  const rawUrl =
    typeof body.payload.url === "string" ? body.payload.url.trim() : "";
  if (!rawUrl) return null;

  let parsedUrl: URL;
  try {
    parsedUrl = new URL(rawUrl, "https://blog.invalid");
  } catch {
    return null;
  }

  if (hasThemePreviewParams(parsedUrl)) {
    return null;
  }

  const pathname =
    parsedUrl.pathname.length > 1
      ? parsedUrl.pathname.replace(/\/+$/, "")
      : parsedUrl.pathname;

  if (!pathname.startsWith("/") || isExcludedPathname(pathname)) {
    return null;
  }

  return {
    pathname,
    postSlug: postSlugFromPath(pathname),
  };
}

/**
 * Ephemeral in-isolate cooldown filter preventing rapid refreshes or duplicate
 * beacons from the same IP + path within `windowMs` from inflating local view
 * counts, without persisting any visitor identifier.
 */
export function createPageviewDeduplicator({
  windowMs = DEFAULT_DEDUP_WINDOW_MS,
  maxEntries = DEFAULT_DEDUP_MAX_ENTRIES,
}: {
  windowMs?: number;
  maxEntries?: number;
} = {}) {
  const seen = new Map<string, number>();

  function evictExpired(nowMs: number) {
    for (const [key, expiresAt] of seen) {
      if (expiresAt <= nowMs) {
        seen.delete(key);
      }
    }
  }

  function shouldCount(
    ip: string | null | undefined,
    pathname: string,
    nowMs: number,
  ): boolean {
    const normalizedIp = ip?.trim();
    if (!normalizedIp) return true;

    const key = `${normalizedIp}\0${pathname}`;
    const existingExpiry = seen.get(key);
    if (existingExpiry !== undefined && existingExpiry > nowMs) {
      return false;
    }

    if (seen.size >= maxEntries) {
      evictExpired(nowMs);
      if (seen.size >= maxEntries) {
        const oldestKey = seen.keys().next().value;
        if (oldestKey !== undefined) {
          seen.delete(oldestKey);
        }
      }
    }

    seen.set(key, nowMs + windowMs);
    return true;
  }

  return {
    shouldCount,
    clear: () => seen.clear(),
  };
}
