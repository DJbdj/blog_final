import { and, asc, eq, gte, gt, isNotNull, lt, lte, sql } from "drizzle-orm";
import type { PublishedPostPopularityRef } from "@/features/post-popularity/post-popularity";
import {
  POST_POPULARITY_KEYS,
  PostPopularitySnapshotSchema,
  PostPopularityStatusRecordSchema,
  type PostPopularitySnapshot,
  type PostPopularityStatusRecord,
} from "@/features/post-popularity/post-popularity.schema";
import type { DB } from "@/lib/db";
import {
  PostDailyViewsTable,
  PostsTable,
  PostTotalViewsTable,
  SiteDailyViewsTable,
} from "@/lib/db/schema";
import { serializeKey } from "@/features/cache/serialize";

const snapshotPublishedAt = sql<string>`json_extract(${PostsTable.publicSnapshotJson}, '$.publishedAt')`;

export async function listPublishedPosts(
  db: DB,
): Promise<PublishedPostPopularityRef[]> {
  const rows = await db
    .select({
      postId: PostsTable.id,
      publicSlug: PostsTable.publicSlug,
      publishedAt: snapshotPublishedAt,
    })
    .from(PostsTable)
    .where(
      and(
        isNotNull(PostsTable.publicSnapshotJson),
        isNotNull(PostsTable.publicSlug),
      ),
    );

  return rows.flatMap((row) => {
    if (!row.publicSlug) return [];
    const publishedAt = Date.parse(row.publishedAt);
    if (!Number.isFinite(publishedAt)) return [];
    return [{ postId: row.postId, publicSlug: row.publicSlug, publishedAt }];
  });
}

async function readJson<T>(
  env: Env,
  key: readonly (string | number)[],
  schema: { safeParse: (value: unknown) => { success: boolean; data?: T } },
): Promise<T | null> {
  const serializedKey = serializeKey(key);
  try {
    const stored = await env.KV.get(serializedKey, "json");
    if (stored === null || stored === undefined) return null;
    const parsed = schema.safeParse(stored);
    if (parsed.success) return parsed.data ?? null;
    console.error(
      JSON.stringify({
        message: "post popularity KV value is invalid",
        key: serializedKey,
      }),
    );
    return null;
  } catch (error) {
    console.error(
      JSON.stringify({
        message: "post popularity KV read failed",
        key: serializedKey,
        error: error instanceof Error ? error.message : String(error),
      }),
    );
    return null;
  }
}

async function writeJson(
  env: Env,
  key: readonly (string | number)[],
  value: unknown,
): Promise<void> {
  await env.KV.put(serializeKey(key), JSON.stringify(value));
}

export function readSnapshot(env: Env) {
  return readJson(
    env,
    POST_POPULARITY_KEYS.snapshot,
    PostPopularitySnapshotSchema,
  );
}

export async function writeSnapshot(
  env: Env,
  snapshot: PostPopularitySnapshot,
) {
  await writeJson(
    env,
    POST_POPULARITY_KEYS.snapshot,
    PostPopularitySnapshotSchema.parse(snapshot),
  );
}

export function readStatus(env: Env) {
  return readJson(
    env,
    POST_POPULARITY_KEYS.status,
    PostPopularityStatusRecordSchema,
  );
}

export async function writeStatus(
  env: Env,
  status: PostPopularityStatusRecord,
) {
  await writeJson(
    env,
    POST_POPULARITY_KEYS.status,
    PostPopularityStatusRecordSchema.parse(status),
  );
}

export async function recordLocalPageview(
  db: DB,
  params: {
    postSlug: string | null;
    dayUtc: number;
    nowMs: number;
  },
): Promise<{ postId: number | null }> {
  await db
    .insert(SiteDailyViewsTable)
    .values({ dayUtc: params.dayUtc, views: 1 })
    .onConflictDoUpdate({
      target: SiteDailyViewsTable.dayUtc,
      set: { views: sql`${SiteDailyViewsTable.views} + 1` },
    });

  if (!params.postSlug) {
    return { postId: null };
  }

  const publishedPost = await db
    .select({ id: PostsTable.id })
    .from(PostsTable)
    .where(
      and(
        eq(PostsTable.publicSlug, params.postSlug),
        isNotNull(PostsTable.publicSnapshotJson),
      ),
    )
    .get();

  if (!publishedPost) {
    return { postId: null };
  }

  await Promise.all([
    db
      .insert(PostDailyViewsTable)
      .values({
        postId: publishedPost.id,
        dayUtc: params.dayUtc,
        views: 1,
      })
      .onConflictDoUpdate({
        target: [PostDailyViewsTable.postId, PostDailyViewsTable.dayUtc],
        set: { views: sql`${PostDailyViewsTable.views} + 1` },
      }),
    db
      .insert(PostTotalViewsTable)
      .values({
        postId: publishedPost.id,
        views: 1,
        updatedAt: params.nowMs,
      })
      .onConflictDoUpdate({
        target: PostTotalViewsTable.postId,
        set: {
          views: sql`${PostTotalViewsTable.views} + 1`,
          updatedAt: params.nowMs,
        },
      }),
  ]);

  return { postId: publishedPost.id };
}

export async function listLocalPostDailySums(
  db: DB,
  range: { startDayUtc: number; endDayUtc: number },
): Promise<Array<{ postId: number; views: number }>> {
  const rows = await db
    .select({
      postId: PostDailyViewsTable.postId,
      views: sql<number>`cast(sum(${PostDailyViewsTable.views}) as integer)`,
    })
    .from(PostDailyViewsTable)
    .where(
      and(
        gte(PostDailyViewsTable.dayUtc, range.startDayUtc),
        lte(PostDailyViewsTable.dayUtc, range.endDayUtc),
      ),
    )
    .groupBy(PostDailyViewsTable.postId);

  return rows.filter((row) => row.views > 0);
}

export async function listLocalSiteDailyViews(
  db: DB,
  range: { startDayUtc: number; endDayUtc: number },
): Promise<Array<{ dayUtc: number; views: number }>> {
  return db
    .select({
      dayUtc: SiteDailyViewsTable.dayUtc,
      views: SiteDailyViewsTable.views,
    })
    .from(SiteDailyViewsTable)
    .where(
      and(
        gte(SiteDailyViewsTable.dayUtc, range.startDayUtc),
        lte(SiteDailyViewsTable.dayUtc, range.endDayUtc),
      ),
    )
    .orderBy(asc(SiteDailyViewsTable.dayUtc));
}

export async function listLocalPostTotalViews(
  db: DB,
): Promise<Array<{ postId: number; views: number }>> {
  return db
    .select({
      postId: PostTotalViewsTable.postId,
      views: PostTotalViewsTable.views,
    })
    .from(PostTotalViewsTable)
    .where(gt(PostTotalViewsTable.views, 0));
}

export async function pruneLocalDailyViewsBefore(
  db: DB,
  cutoffDayUtc: number,
): Promise<void> {
  await Promise.all([
    db
      .delete(SiteDailyViewsTable)
      .where(lt(SiteDailyViewsTable.dayUtc, cutoffDayUtc)),
    db
      .delete(PostDailyViewsTable)
      .where(lt(PostDailyViewsTable.dayUtc, cutoffDayUtc)),
  ]);
}
