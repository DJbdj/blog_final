import {
  PostPopularitySnapshotSchema,
  type PostPopularitySnapshot,
} from "./post-popularity.schema";

const DAY_MS = 24 * 60 * 60 * 1000;
export const POST_POPULARITY_WINDOW_DAYS = 30;
export const POST_POPULARITY_MAX_AGE_MS = 7 * DAY_MS;

export type PostPopularityWindow = {
  startAt: number;
  endAt: number;
};

export type PostPopularityMetric = {
  path: string;
  pageviews: number;
};

export type PostPopularityDailyViews = PostPopularitySnapshot["daily"][number];

export type PublishedPostPopularityRef = {
  postId: number;
  publicSlug: string;
  publishedAt: number;
};

export function getPostPopularityWindow(now: Date): PostPopularityWindow {
  const todayStart = Date.UTC(
    now.getUTCFullYear(),
    now.getUTCMonth(),
    now.getUTCDate(),
  );
  return {
    startAt: todayStart - POST_POPULARITY_WINDOW_DAYS * DAY_MS,
    endAt: todayStart - 1,
  };
}

export function postSlugFromPath(path: string): string | null {
  let pathname: string;
  try {
    pathname = new URL(path, "https://blog.invalid").pathname;
  } catch {
    return null;
  }

  const normalized =
    pathname.length > 1 ? pathname.replace(/\/+$/, "") : pathname;
  const match = /^\/post\/([^/]+)$/.exec(normalized);
  if (!match?.[1]) return null;

  try {
    return decodeURIComponent(match[1]);
  } catch {
    return null;
  }
}

export function buildPostPopularitySnapshot({
  metrics,
  posts,
  window,
  syncedAt,
  daily = [],
  allTimeMetrics,
  localTotals,
}: {
  metrics: PostPopularityMetric[];
  posts: PublishedPostPopularityRef[];
  window: PostPopularityWindow;
  syncedAt: number;
  daily?: PostPopularityDailyViews[];
  allTimeMetrics?: PostPopularityMetric[];
  localTotals?: ReadonlyArray<{ postId: number; views: number }>;
}): PostPopularitySnapshot {
  const postBySlug = new Map(posts.map((post) => [post.publicSlug, post]));
  const scoreByPostId = new Map<number, number>();

  for (const metric of metrics) {
    if (!Number.isFinite(metric.pageviews) || metric.pageviews <= 0) continue;
    const slug = postSlugFromPath(metric.path);
    if (!slug) continue;
    const post = postBySlug.get(slug);
    if (!post) continue;
    scoreByPostId.set(
      post.postId,
      (scoreByPostId.get(post.postId) ?? 0) + Math.floor(metric.pageviews),
    );
  }

  const publishedAtByPostId = new Map(
    posts.map((post) => [post.postId, post.publishedAt]),
  );
  const entries = [...scoreByPostId.entries()]
    .map(([postId, score]) => ({ postId, score }))
    .sort(
      (a, b) =>
        b.score - a.score ||
        (publishedAtByPostId.get(b.postId) ?? 0) -
          (publishedAtByPostId.get(a.postId) ?? 0) ||
        b.postId - a.postId,
    );

  let totals: Array<{ postId: number; views: number }> | undefined;
  if (allTimeMetrics !== undefined || localTotals !== undefined) {
    const allTimeByPostId = new Map<number, number>();
    for (const metric of allTimeMetrics ?? []) {
      if (!Number.isFinite(metric.pageviews) || metric.pageviews <= 0) continue;
      const slug = postSlugFromPath(metric.path);
      if (!slug) continue;
      const post = postBySlug.get(slug);
      if (!post) continue;
      allTimeByPostId.set(
        post.postId,
        (allTimeByPostId.get(post.postId) ?? 0) + Math.floor(metric.pageviews),
      );
    }

    const localTotalByPostId = new Map<number, number>();
    for (const row of localTotals ?? []) {
      if (!publishedAtByPostId.has(row.postId)) continue;
      if (!Number.isFinite(row.views) || row.views <= 0) continue;
      localTotalByPostId.set(row.postId, Math.floor(row.views));
    }

    totals = [];
    for (const post of posts) {
      const views = Math.max(
        scoreByPostId.get(post.postId) ?? 0,
        allTimeByPostId.get(post.postId) ?? 0,
        localTotalByPostId.get(post.postId) ?? 0,
      );
      if (views > 0) {
        totals.push({ postId: post.postId, views });
      }
    }
    totals.sort(
      (a, b) =>
        b.views - a.views ||
        (publishedAtByPostId.get(b.postId) ?? 0) -
          (publishedAtByPostId.get(a.postId) ?? 0) ||
        b.postId - a.postId,
    );
  }

  return PostPopularitySnapshotSchema.parse({
    entries,
    ...(totals !== undefined ? { totals } : {}),
    windowStart: window.startAt,
    windowEnd: window.endAt,
    syncedAt,
    daily,
  });
}

export function buildLocalPostPopularitySnapshot({
  postDailySums,
  postTotals,
  posts,
  window,
  syncedAt,
  daily = [],
}: {
  postDailySums: ReadonlyArray<{ postId: number; views: number }>;
  postTotals: ReadonlyArray<{ postId: number; views: number }>;
  posts: PublishedPostPopularityRef[];
  window: PostPopularityWindow;
  syncedAt: number;
  daily?: PostPopularityDailyViews[];
}): PostPopularitySnapshot {
  const publishedById = new Map(posts.map((post) => [post.postId, post]));
  const metrics: PostPopularityMetric[] = [];
  for (const row of postDailySums) {
    const post = publishedById.get(row.postId);
    if (!post || !Number.isFinite(row.views) || row.views <= 0) continue;
    metrics.push({
      path: `/post/${encodeURIComponent(post.publicSlug)}`,
      pageviews: Math.floor(row.views),
    });
  }

  return buildPostPopularitySnapshot({
    metrics,
    posts,
    window,
    syncedAt,
    daily,
    localTotals: postTotals,
  });
}

export function isPostPopularitySnapshotUsable(
  snapshot: PostPopularitySnapshot,
  now = Date.now(),
): boolean {
  return now - snapshot.syncedAt <= POST_POPULARITY_MAX_AGE_MS;
}

/**
 * Whether `next` renders exactly like `previous` did: the same posts with the
 * same scores in the same order. A previous snapshot too old to rank rendered
 * no counts at all, so it never matches.
 */
export function isPostPopularityUnchanged(
  previous: PostPopularitySnapshot | null,
  next: PostPopularitySnapshot,
  now = Date.now(),
): boolean {
  if (!previous || !isPostPopularitySnapshotUsable(previous, now)) return false;
  const previousTotals = previous.totals ?? [];
  const nextTotals = next.totals ?? [];
  return (
    previous.entries.length === next.entries.length &&
    previous.entries.every(
      (entry, index) =>
        entry.postId === next.entries[index]?.postId &&
        entry.score === next.entries[index]?.score,
    ) &&
    previousTotals.length === nextTotals.length &&
    previousTotals.every(
      (entry, index) =>
        entry.postId === nextTotals[index]?.postId &&
        entry.views === nextTotals[index]?.views,
    )
  );
}

export function withViewCounts<T extends { id: number }>(
  posts: T[],
  snapshot: PostPopularitySnapshot | null,
  now = Date.now(),
): Array<T & { viewCount?: number }> {
  if (!snapshot || !isPostPopularitySnapshotUsable(snapshot, now)) {
    return posts;
  }

  const scores = new Map(
    snapshot.entries.map((entry) => [entry.postId, entry.score]),
  );
  return posts.map((post) => ({
    ...post,
    viewCount: scores.get(post.id) ?? 0,
  }));
}

export function withArchiveMetrics<T extends { id: number }>(
  posts: T[],
  snapshot: PostPopularitySnapshot | null,
  now = Date.now(),
): Array<T & { recentViews?: number; totalViews?: number }> {
  if (!snapshot || !isPostPopularitySnapshotUsable(snapshot, now)) {
    return posts;
  }

  const recentScores = new Map(
    snapshot.entries.map((entry) => [entry.postId, entry.score]),
  );
  const totalScores = new Map(
    (snapshot.totals ?? []).map((entry) => [entry.postId, entry.views]),
  );
  return posts.map((post) => {
    const recentViews = recentScores.get(post.id) ?? 0;
    const totalViews = Math.max(totalScores.get(post.id) ?? 0, recentViews);
    return {
      ...post,
      recentViews,
      totalViews,
    };
  });
}
