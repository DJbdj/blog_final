import * as CacheService from "@/features/cache/cache.service";
import type {
  DashboardRange,
  DashboardResponse,
} from "@/features/dashboard/dashboard.schema";
import { ALL_RANGES } from "@/features/dashboard/dashboard.schema";
import * as DashboardRepo from "@/features/dashboard/data/dashboard.data";
import * as MediaRepo from "@/features/media/data/media.data";
import * as PageviewRepo from "@/features/pageview/data/pageview.data";
import {
  CachedAllRangesSchema,
  PAGEVIEW_CACHE_KEYS,
  type TrafficRangeData,
} from "@/features/pageview/pageview.schema";
import { serverEnv } from "@/lib/env/server.env";
import { m } from "@/paraglide/messages";

function getTimeRange(range: DashboardRange) {
  const now = new Date();
  const endAt = now;

  let startAt: Date;
  let prevStartAt: Date;

  if (range === "24h") {
    startAt = new Date(now);
    startAt.setHours(startAt.getHours() - 24, 0, 0, 0);
    prevStartAt = new Date(startAt);
    prevStartAt.setHours(prevStartAt.getHours() - 24);
  } else {
    const days = range === "7d" ? 7 : range === "30d" ? 30 : 90;
    startAt = new Date(now);
    startAt.setDate(startAt.getDate() - days);
    startAt.setHours(0, 0, 0, 0);
    prevStartAt = new Date(startAt);
    prevStartAt.setDate(prevStartAt.getDate() - days);
  }

  return { startAt, endAt, prevStartAt };
}

async function fetchTrafficDataForRange(
  db: DbContext["db"],
  range: DashboardRange,
): Promise<TrafficRangeData> {
  const { startAt, endAt, prevStartAt } = getTimeRange(range);
  const unit = range === "24h" ? "hour" : "day";

  const [stats, prevStats, traffic, topPages] = await Promise.all([
    PageviewRepo.getStats(db, startAt, endAt),
    PageviewRepo.getStats(db, prevStartAt, startAt),
    PageviewRepo.getTrafficTrend(db, startAt, endAt, unit),
    PageviewRepo.getTopPages(db, startAt, endAt, 5),
  ]);

  // Normalize and aggregate
  const aggregated = new Map<string, number>();
  (topPagesRaw || []).forEach((p) => {
    if (!p) return;
    // Normalize: remove query and hash
    let path = p.x;
    if (path.includes("#")) path = path.split("#")[0];
    if (path.includes("?")) path = path.split("?")[0];

    aggregated.set(path, (aggregated.get(path) || 0) + p.y);
  });

  // Filter and convert to array of objects
  const mergedPages = Array.from(aggregated.entries())
    .map(([x, y]) => ({ x, y }))
    .sort((a, b) => b.y - a.y)
    .slice(0, 5);

  // Fetch titles for top pages
  const topPages = mergedPages.map((p) => {
    const slug = p.x.replace(/^\/post\//, "").replace(/\/$/, "");
    return {
      x: slug || p.x, // Use slug
      y: p.y,
    };
  });

  let cachedOverview;
  const cachedTraffic: Array<{ date: number; views: number }> = [];

  if (stats) {
    cachedOverview = {
      visitors: {
        value: stats.visitors.value,
        prev: prevStats?.visitors.value || 0,
      },
      pageViews: {
        value: stats.pageviews.value,
        prev: prevStats?.pageviews.value || 0,
      },
      visits: {
        value: stats.visits.value,
        prev: prevStats?.visits.value || 0,
      },
      bounces: {
        value: stats.bounces.value,
        prev: prevStats?.bounces.value || 0,
      },
      totalTime: {
        value: stats.totaltime.value,
        prev: prevStats?.totaltime.value || 0,
      },
    };
  }

  if (pageViews?.pageviews) {
    const rawData = new Map<number, number>();
    pageViews.pageviews.forEach((p: { x: string; y: number }) => {
      if (!p) return;
      const d = new Date(p.x);
      if (range === "24h") d.setMinutes(0, 0, 0);
      else d.setHours(0, 0, 0, 0);
      rawData.set(d.getTime(), p.y);
    });

    const loopEnd =
      range === "24h"
        ? new Date(now).setMinutes(0, 0, 0)
        : new Date(now).setHours(0, 0, 0, 0);

    const current = new Date(startAt);
    while (current.getTime() <= loopEnd) {
      const t = current.getTime();
      cachedTraffic.push({
        date: t,
        views: rawData.get(t) || 0,
      });

      if (range === "24h") {
        current.setHours(current.getHours() + 1);
      } else {
        current.setDate(current.getDate() + 1);
        current.setHours(0, 0, 0, 0);
      }
    }
  }

  return {
    overview: {
      pageViews: { value: stats.pv, prev: prevStats.pv },
      visitors: { value: stats.uv, prev: prevStats.uv },
      visits: { value: stats.pv, prev: prevStats.pv },
      bounces: { value: 0, prev: 0 },
    },
    traffic,
    topPages: topPages.map((p) => ({ x: p.title || p.slug, y: p.views })),
    lastUpdated: Date.now(),
  };
}

export async function getDashboardStats(
  context: DbContext & { executionCtx: ExecutionContext },
) {
  const { db, env } = context;
  const { UMAMI_SRC } = serverEnv(env);

  const umamiUrl = UMAMI_SRC ? new URL(UMAMI_SRC).origin : undefined;

  const [
    pendingComments,
    publishedPosts,
    drafts,
    mediaSize,
    recentComments,
    recentPosts,
    recentUsers,
  ] = await Promise.all([
    DashboardRepo.getPendingCommentsCount(db),
    DashboardRepo.getPublishedPostsCount(db),
    DashboardRepo.getDraftsCount(db),
    MediaRepo.getTotalMediaSize(db),
    DashboardRepo.getRecentComments(db, 10),
    DashboardRepo.getRecentPosts(db, 10),
    DashboardRepo.getRecentUsers(db, 10),
  ]);

  // Fetch traffic data from self-hosted pageview stats
  const fetcher = async () => {
    const results = await Promise.all(
      ALL_RANGES.map(async (range) => ({
        range,
        data: await fetchTrafficDataForRange(db, range),
      })),
    );

    return Object.fromEntries(
      results.map(({ range, data }) => [range, data]),
    ) as NonNullable<DashboardResponse["trafficByRange"]>;
  };

  const trafficByRange = await CacheService.get(
    context,
    PAGEVIEW_CACHE_KEYS.traffic,
    CachedAllRangesSchema,
    fetcher,
    { ttl: "3h" },
  );

  const activities = [
    ...recentComments
      .filter((c): c is typeof c & { post: NonNullable<typeof c.post> } => c.post != null)
      .map((c) => ({
        type: "comment" as const,
        text: `用户 ${c.user?.name || "Anonymous"} 在《${c.post.title}》下评论了`,
        time: c.createdAt,
        link: `/post/${c.post.slug}?highlightCommentId=${c.id}&rootId=${c.rootId ?? c.id}#comment-${c.id}`,
        rootId: c.rootId ?? c.id,
      })),
    ...recentPosts.map((p) => ({
      type: "post" as const,
      text: m.admin_overview_activity_post_published({
        postTitle: p.title,
      }),
      time: p.publishedAt,
      link: `/post/${p.slug}`,
    })),
    ...recentUsers.map((u) => ({
      type: "user" as const,
      text: m.admin_overview_activity_user_registered({
        userName: u.name,
      }),
      time: u.createdAt,
    })),
  ]
    .sort((a, b) => {
      const timeA = a.time ? new Date(a.time).getTime() : 0;
      const timeB = b.time ? new Date(b.time).getTime() : 0;
      return timeB - timeA;
    })
    .slice(0, 10);

  return {
    stats: {
      pendingComments,
      publishedPosts,
      drafts,
      mediaSize,
    },
    activities,
    trafficByRange,
    umamiUrl,
  };
}
