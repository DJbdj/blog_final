import {
  index,
  integer,
  primaryKey,
  sqliteTable,
} from "drizzle-orm/sqlite-core";
import { PostsTable } from "./posts.table";

/**
 * Aggregated public pageviews per UTC calendar day (`day_utc` is UTC midnight
 * in epoch milliseconds). Stores counts only — never visitor IPs or raw events.
 */
export const SiteDailyViewsTable = sqliteTable("site_daily_views", {
  dayUtc: integer("day_utc").primaryKey(),
  views: integer("views").notNull().default(0),
});

/**
 * Aggregated views of each published Post per UTC calendar day, used to compute
 * rolling 30-day popularity (`recentViews`) when Umami's REST API is unavailable
 * (such as Umami Cloud's free Hobby plan).
 */
export const PostDailyViewsTable = sqliteTable(
  "post_daily_views",
  {
    postId: integer("post_id")
      .notNull()
      .references(() => PostsTable.id, { onDelete: "cascade" }),
    dayUtc: integer("day_utc").notNull(),
    views: integer("views").notNull().default(0),
  },
  (table) => [
    primaryKey({ columns: [table.postId, table.dayUtc] }),
    index("post_daily_views_day_utc_idx").on(table.dayUtc),
  ],
);

/**
 * Cumulative all-time views per Post (`totalViews`), preserved across daily
 * window pruning so features like the archive activity tree can size nodes by
 * historical readership.
 */
export const PostTotalViewsTable = sqliteTable("post_total_views", {
  postId: integer("post_id")
    .primaryKey()
    .references(() => PostsTable.id, { onDelete: "cascade" }),
  views: integer("views").notNull().default(0),
  updatedAt: integer("updated_at").notNull(),
});
