import { invalidate } from "@/features/cache/public-cache";
import * as PostPopularityRepo from "@/features/post-popularity/data/post-popularity.data";
import {
  isUmamiSubscriptionRequiredError,
  resolvePopularitySourceConfig,
  resolveUmamiApiConfig,
  umamiClient,
  type PopularitySourceConfig,
  type UmamiApiConfig,
} from "@/features/post-popularity/data/umami-api";
import {
  createPageviewDeduplicator,
  fillLocalDailyViews,
  getLocalDailyRetentionCutoff,
  getLocalPopularityWindow,
  parseUmamiPageviewEvent,
  utcDayStart,
} from "@/features/post-popularity/local-views";
import {
  buildLocalPostPopularitySnapshot,
  buildPostPopularitySnapshot,
  getPostPopularityWindow,
  isPostPopularitySnapshotUsable,
  isPostPopularityUnchanged,
  POST_POPULARITY_MAX_AGE_MS,
  withArchiveMetrics,
  withViewCounts,
  type PostPopularityDailyViews,
  type PostPopularityMetric,
  type PostPopularityWindow,
  type PublishedPostPopularityRef,
} from "@/features/post-popularity/post-popularity";
import {
  PostPopularitySyncStatusSchema,
  type PostPopularitySnapshot,
  type PostPopularityStatusRecord,
  type PostPopularitySyncStatus,
} from "@/features/post-popularity/post-popularity.schema";
import { popularPosts } from "@/features/posts/posts.cache";
import type { PostItem } from "@/features/posts/schema/posts.schema";
import { serverEnv, type ServerEnv } from "@/lib/env/server.env";
import type { Result } from "@/lib/errors";
import { err, ok } from "@/lib/errors";

type PopularityReadContext = DbContext & {
  executionCtx: ExecutionContext;
};

type SyncResult = Result<PostPopularitySyncStatus, { reason: "SYNC_FAILED" }>;

type LocalPopularityDependencies = {
  recordLocalPageview: typeof PostPopularityRepo.recordLocalPageview;
  listLocalPostDailySums: typeof PostPopularityRepo.listLocalPostDailySums;
  listLocalSiteDailyViews: typeof PostPopularityRepo.listLocalSiteDailyViews;
  listLocalPostTotalViews: typeof PostPopularityRepo.listLocalPostTotalViews;
  pruneLocalDailyViewsBefore?: typeof PostPopularityRepo.pruneLocalDailyViewsBefore;
  deduplicator?: ReturnType<typeof createPageviewDeduplicator>;
};

type Dependencies = {
  now: () => Date;
  resolveConfig: (env: Env) => UmamiApiConfig;
  resolveSource?: (env: Env) => PopularitySourceConfig;
  getPathMetrics: (
    config: UmamiApiConfig,
    window: PostPopularityWindow,
  ) => Promise<PostPopularityMetric[]>;
  getAllTimePathMetrics?: (
    config: UmamiApiConfig,
    window: PostPopularityWindow,
  ) => Promise<PostPopularityMetric[]>;
  getDailyViews: (
    config: UmamiApiConfig,
    window: PostPopularityWindow,
  ) => Promise<PostPopularityDailyViews[]>;
  listPublishedPosts: (db: DB) => Promise<PublishedPostPopularityRef[]>;
  readSnapshot: (env: Env) => Promise<PostPopularitySnapshot | null>;
  writeSnapshot: (env: Env, snapshot: PostPopularitySnapshot) => Promise<void>;
  readStatus: (env: Env) => Promise<PostPopularityStatusRecord | null>;
  writeStatus: (env: Env, status: PostPopularityStatusRecord) => Promise<void>;
  invalidate: (
    context: DbContext & { executionCtx: ExecutionContext },
  ) => Promise<void>;
  getPopularPosts: (
    context: PopularityReadContext,
    params: {
      limit: number;
      snapshotVersion: number;
      postIds: number[];
    },
  ) => Promise<PostItem[]>;
  local?: LocalPopularityDependencies;
};

const SNAPSHOT_VERIFY_TTL_MS = 5 * 60 * 1000;

function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

function readExpectedWebsiteId(env: Env): string | undefined {
  try {
    return serverEnv(env).UMAMI_WEBSITE_ID?.trim() || undefined;
  } catch {
    return (env as Partial<ServerEnv>).UMAMI_WEBSITE_ID?.trim() || undefined;
  }
}

function toSyncStatus({
  configured,
  configError,
  snapshot,
  status,
  now,
}: {
  configured: boolean;
  configError: string | null;
  snapshot: PostPopularitySnapshot | null;
  status: PostPopularityStatusRecord | null;
  now: number;
}): PostPopularitySyncStatus {
  return PostPopularitySyncStatusSchema.parse({
    configured,
    expired: snapshot ? !isPostPopularitySnapshotUsable(snapshot, now) : false,
    postCount: snapshot?.entries.length ?? 0,
    lastAttemptAt: status?.lastAttemptAt ?? null,
    lastSuccessAt: status?.lastSuccessAt ?? snapshot?.syncedAt ?? null,
    expiresAt: snapshot?.syncedAt
      ? snapshot.syncedAt + POST_POPULARITY_MAX_AGE_MS
      : null,
    lastError: configError ?? status?.lastError ?? null,
    windowStart: snapshot?.windowStart ?? status?.windowStart ?? null,
    windowEnd: snapshot?.windowEnd ?? status?.windowEnd ?? null,
  });
}

export function createPostPopularityService(dependencies: Dependencies) {
  const deduplicator =
    dependencies.local?.deduplicator ?? createPageviewDeduplicator();
  let usableSnapshotVerifiedUntil = 0;

  function resolveSource(env: Env): PopularitySourceConfig {
    if (dependencies.resolveSource) {
      return dependencies.resolveSource(env);
    }
    return {
      mode: "umami",
      umami: dependencies.resolveConfig(env),
    };
  }

  /** The sync status together with the snapshot it describes, from one read. */
  async function getStatusWithSnapshot(context: BaseContext): Promise<{
    status: PostPopularitySyncStatus;
    snapshot: PostPopularitySnapshot | null;
  }> {
    const now = dependencies.now().getTime();
    const [snapshot, status] = await Promise.all([
      dependencies.readSnapshot(context.env),
      dependencies.readStatus(context.env),
    ]);
    let configured = true;
    let configError: string | null = null;
    try {
      resolveSource(context.env);
    } catch (error) {
      configured = false;
      configError = errorMessage(error);
    }

    return {
      status: toSyncStatus({
        configured,
        configError,
        snapshot,
        status,
        now,
      }),
      snapshot,
    };
  }

  async function getStatus(context: BaseContext) {
    return (await getStatusWithSnapshot(context)).status;
  }

  async function buildFromLocalViews(
    context: DbContext,
    now: Date,
    attemptedAt: number,
  ): Promise<{
    window: PostPopularityWindow;
    snapshot: PostPopularitySnapshot;
  }> {
    const local = dependencies.local;
    if (!local) {
      throw new Error("Local popularity storage is not configured");
    }

    const window = getLocalPopularityWindow(now);
    const range = {
      startDayUtc: utcDayStart(window.startAt),
      endDayUtc: utcDayStart(window.endAt),
    };

    const [posts, postDailySums, siteDailyRows, postTotals] = await Promise.all(
      [
        dependencies.listPublishedPosts(context.db),
        local.listLocalPostDailySums(context.db, range),
        local.listLocalSiteDailyViews(context.db, range),
        local.listLocalPostTotalViews(context.db),
        local.pruneLocalDailyViewsBefore
          ? local
              .pruneLocalDailyViewsBefore(
                context.db,
                getLocalDailyRetentionCutoff(now),
              )
              .catch((pruneError: unknown) => {
                console.error(
                  JSON.stringify({
                    message: "post popularity local daily prune failed",
                    error: errorMessage(pruneError),
                  }),
                );
              })
          : Promise.resolve(),
      ],
    );

    const snapshot = buildLocalPostPopularitySnapshot({
      postDailySums,
      postTotals,
      posts,
      window,
      syncedAt: attemptedAt,
      daily: fillLocalDailyViews(siteDailyRows, window),
    });

    return { window, snapshot };
  }

  async function buildFromUmamiApi(
    context: DbContext,
    config: UmamiApiConfig,
    now: Date,
    attemptedAt: number,
  ): Promise<{
    window: PostPopularityWindow;
    snapshot: PostPopularitySnapshot;
  }> {
    const window = getPostPopularityWindow(now);
    const [metrics, posts] = await Promise.all([
      dependencies.getPathMetrics(config, window),
      dependencies.listPublishedPosts(context.db),
    ]);
    const [daily, allTimeMetrics, localTotals] = await Promise.all([
      // The per-day series is extra: failing to get it must not fail the sync.
      dependencies.getDailyViews(config, window).catch((error: unknown) => {
        console.error(
          JSON.stringify({
            message: "post popularity daily views failed",
            error: errorMessage(error),
          }),
        );
        return [];
      }),
      dependencies.getAllTimePathMetrics
        ? dependencies
            .getAllTimePathMetrics(config, {
              startAt: 0,
              endAt: window.endAt,
            })
            .catch((error: unknown) => {
              console.error(
                JSON.stringify({
                  message: "post popularity all-time metrics failed",
                  error: errorMessage(error),
                }),
              );
              return undefined;
            })
        : Promise.resolve(undefined),
      dependencies.local
        ? dependencies.local
            .listLocalPostTotalViews(context.db)
            .catch(() => undefined)
        : Promise.resolve(undefined),
    ]);

    const snapshot = buildPostPopularitySnapshot({
      metrics,
      posts,
      window,
      syncedAt: attemptedAt,
      daily,
      ...(allTimeMetrics !== undefined ? { allTimeMetrics } : {}),
      ...(localTotals !== undefined ? { localTotals } : {}),
    });

    return { window, snapshot };
  }

  async function sync(
    context: DbContext & { executionCtx: ExecutionContext },
  ): Promise<SyncResult> {
    const now = dependencies.now();
    const attemptedAt = now.getTime();
    let effectiveWindow = getPostPopularityWindow(now);
    const [previousStatus, previousSnapshot] = await Promise.all([
      dependencies.readStatus(context.env),
      dependencies.readSnapshot(context.env),
    ]);
    let snapshotWritten = false;

    try {
      const source = resolveSource(context.env);
      let built: {
        window: PostPopularityWindow;
        snapshot: PostPopularitySnapshot;
      };

      if (source.mode === "local") {
        built = await buildFromLocalViews(context, now, attemptedAt);
      } else {
        try {
          built = await buildFromUmamiApi(
            context,
            source.umami,
            now,
            attemptedAt,
          );
        } catch (error) {
          if (dependencies.local && isUmamiSubscriptionRequiredError(error)) {
            console.warn(
              JSON.stringify({
                message:
                  "umami cloud api requires active subscription; falling back to local post views",
                error: errorMessage(error),
              }),
            );
            built = await buildFromLocalViews(context, now, attemptedAt);
          } else {
            throw error;
          }
        }
      }

      effectiveWindow = built.window;
      const { snapshot } = built;
      await dependencies.writeSnapshot(context.env, snapshot);
      snapshotWritten = true;
      usableSnapshotVerifiedUntil = Math.min(
        attemptedAt + SNAPSHOT_VERIFY_TTL_MS,
        snapshot.syncedAt + POST_POPULARITY_MAX_AGE_MS,
      );

      // Skip the purge only when the last sync finished its own purge;
      // otherwise cached pages may still show what that snapshot replaced.
      const lastSyncCompleted =
        previousStatus?.lastError === null &&
        previousStatus.lastSuccessAt === previousSnapshot?.syncedAt;
      if (
        !lastSyncCompleted ||
        !isPostPopularityUnchanged(previousSnapshot, snapshot, attemptedAt)
      ) {
        await dependencies.invalidate(context);
      }
      const status = {
        lastAttemptAt: attemptedAt,
        lastSuccessAt: attemptedAt,
        lastError: null,
        windowStart: effectiveWindow.startAt,
        windowEnd: effectiveWindow.endAt,
      } satisfies PostPopularityStatusRecord;
      await dependencies.writeStatus(context.env, status);
      return ok(
        toSyncStatus({
          configured: true,
          configError: null,
          snapshot,
          status,
          now: attemptedAt,
        }),
      );
    } catch (error) {
      const message = errorMessage(error);
      console.error(
        JSON.stringify({
          message: "post popularity sync failed",
          error: message,
        }),
      );
      await dependencies
        .writeStatus(context.env, {
          lastAttemptAt: attemptedAt,
          lastSuccessAt: snapshotWritten
            ? attemptedAt
            : (previousStatus?.lastSuccessAt ?? null),
          lastError: message,
          windowStart: effectiveWindow.startAt,
          windowEnd: effectiveWindow.endAt,
        })
        .catch((statusError) =>
          console.error(
            JSON.stringify({
              message: "post popularity status write failed",
              error: errorMessage(statusError),
            }),
          ),
        );
      return err({ reason: "SYNC_FAILED" });
    }
  }

  /**
   * Records a valid public pageview from `/api/send` into D1 counters without
   * blocking upstream forwarding. When no usable snapshot exists yet (or the
   * last sync failed with Umami Cloud's 403 subscription gate), initializes one
   * automatically.
   */
  async function recordSendEvent(
    context: DbContext & { executionCtx: ExecutionContext },
    input: {
      method: string;
      headers: Headers;
      bodyText: string;
    },
  ): Promise<boolean> {
    if (input.method !== "POST" || !dependencies.local) {
      return false;
    }

    try {
      const parsed = parseUmamiPageviewEvent(input.bodyText, {
        expectedWebsiteId: readExpectedWebsiteId(context.env),
        userAgent: input.headers.get("user-agent"),
      });
      if (!parsed) return false;

      const nowMs = dependencies.now().getTime();
      const ip = input.headers.get("cf-connecting-ip");
      if (!deduplicator.shouldCount(ip, parsed.pathname, nowMs)) {
        return false;
      }

      await dependencies.local.recordLocalPageview(context.db, {
        postSlug: parsed.postSlug,
        dayUtc: utcDayStart(nowMs),
        nowMs,
      });

      if (nowMs >= usableSnapshotVerifiedUntil) {
        const [snapshot, status] = await Promise.all([
          dependencies.readSnapshot(context.env),
          dependencies.readStatus(context.env),
        ]);
        const hasSubscriptionError = Boolean(
          status?.lastError &&
          isUmamiSubscriptionRequiredError(new Error(status.lastError)),
        );
        if (
          !snapshot ||
          !isPostPopularitySnapshotUsable(snapshot, nowMs) ||
          hasSubscriptionError
        ) {
          await sync(context);
        } else {
          usableSnapshotVerifiedUntil = Math.min(
            nowMs + SNAPSHOT_VERIFY_TTL_MS,
            snapshot.syncedAt + POST_POPULARITY_MAX_AGE_MS,
          );
        }
      }

      return true;
    } catch (error) {
      console.error(
        JSON.stringify({
          message: "post popularity local pageview record failed",
          error: errorMessage(error),
        }),
      );
      return false;
    }
  }

  async function getPopular(
    context: PopularityReadContext,
    limit = 5,
  ): Promise<PostItem[]> {
    const snapshot = await dependencies.readSnapshot(context.env);
    if (
      !snapshot ||
      !isPostPopularitySnapshotUsable(snapshot, dependencies.now().getTime())
    ) {
      return [];
    }

    const posts = await dependencies.getPopularPosts(context, {
      limit,
      snapshotVersion: snapshot.syncedAt,
      postIds: snapshot.entries.map((entry) => entry.postId),
    });
    return withViewCounts(posts, snapshot, dependencies.now().getTime());
  }

  async function attachViewCounts<T extends { id: number }>(
    context: BaseContext,
    posts: T[],
  ): Promise<Array<T & { viewCount?: number }>> {
    const snapshot = await dependencies.readSnapshot(context.env);
    return withViewCounts(posts, snapshot, dependencies.now().getTime());
  }

  async function attachArchiveMetrics<T extends { id: number }>(
    context: BaseContext,
    posts: T[],
  ): Promise<Array<T & { recentViews?: number; totalViews?: number }>> {
    const snapshot = await dependencies.readSnapshot(context.env);
    return withArchiveMetrics(posts, snapshot, dependencies.now().getTime());
  }

  return {
    getStatus,
    getStatusWithSnapshot,
    sync,
    recordSendEvent,
    getPopular,
    attachViewCounts,
    attachArchiveMetrics,
    resetVerificationCache: () => {
      usableSnapshotVerifiedUntil = 0;
      deduplicator.clear();
    },
  };
}

export const postPopularityService = createPostPopularityService({
  now: () => new Date(),
  resolveConfig: (env) => resolveUmamiApiConfig(serverEnv(env)),
  resolveSource: (env) => resolvePopularitySourceConfig(serverEnv(env)),
  getPathMetrics: (config, window) =>
    umamiClient.getPathMetrics(config, window),
  getAllTimePathMetrics: (config, window) =>
    umamiClient.getPathMetrics(config, window),
  getDailyViews: (config, window) => umamiClient.getDailyViews(config, window),
  listPublishedPosts: PostPopularityRepo.listPublishedPosts,
  readSnapshot: PostPopularityRepo.readSnapshot,
  writeSnapshot: PostPopularityRepo.writeSnapshot,
  readStatus: PostPopularityRepo.readStatus,
  writeStatus: PostPopularityRepo.writeStatus,
  invalidate: (context) => invalidate.postPopularityUpdated(context),
  getPopularPosts: (context, params) => popularPosts.get(context, params),
  local: {
    recordLocalPageview: PostPopularityRepo.recordLocalPageview,
    listLocalPostDailySums: PostPopularityRepo.listLocalPostDailySums,
    listLocalSiteDailyViews: PostPopularityRepo.listLocalSiteDailyViews,
    listLocalPostTotalViews: PostPopularityRepo.listLocalPostTotalViews,
    pruneLocalDailyViewsBefore: PostPopularityRepo.pruneLocalDailyViewsBefore,
  },
});
