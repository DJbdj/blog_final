import { EmptyState } from "@/components/ui/empty-state";
import { POPULAR_POSTS_LIMIT } from "@/features/posts/posts.constants";
import type {
  ArchivePostItem,
  PostItem,
} from "@/features/posts/schema/posts.schema";
import {
  useThemeAiDaily,
  useThemeId,
  useThemeRecipe,
} from "@/features/theme/components/theme-recipe";
import { ZluActivityTree } from "@/features/theme/shells/zlu/zlu-activity-tree";
import { ZluFeaturedSection } from "@/features/theme/shells/zlu/zlu-featured-section";
import { m } from "@/paraglide/messages";
import { AiDailySection } from "./ai-daily-section";
import { HomePagination } from "./home-pagination";
import { PostCard } from "./post-card";

export { POPULAR_POSTS_LIMIT };

interface HomePageProps {
  posts: Array<PostItem>;
  popularPosts?: Array<PostItem>;
  pinnedPosts?: Array<PostItem>;
  archivePosts?: Array<ArchivePostItem>;
  aiDailyPosts?: Array<PostItem>;
  aiDailyHasMore?: boolean;
  aiDailyLoadingMore?: boolean;
  onLoadMoreAiDaily?: () => void;
  page: number;
  totalPages: number;
}

export function HomePage({
  posts,
  popularPosts,
  pinnedPosts,
  archivePosts,
  aiDailyPosts,
  aiDailyHasMore = false,
  aiDailyLoadingMore = false,
  onLoadMoreAiDaily,
  page,
  totalPages,
}: HomePageProps) {
  const popularSlugs = new Set((popularPosts ?? []).map((post) => post.slug));
  const themeId = useThemeId();
  const aiDaily = useThemeAiDaily();
  const resolvedPinned =
    pinnedPosts ?? posts.filter((post) => Boolean(post.pinnedAt));

  const showAiDaily =
    aiDaily.enabled &&
    aiDaily.placement !== "custom" &&
    (aiDaily.pages === "all" || page === 1);
  const resolvedAiDailyPosts =
    aiDailyPosts ??
    posts.filter(
      (post) =>
        post.category?.name.toLowerCase() ===
        aiDaily.categoryName.toLowerCase(),
    );
  const aiDailyElement = showAiDaily ? (
    <AiDailySection
      posts={resolvedAiDailyPosts}
      categoryName={aiDaily.categoryName}
      variant={aiDaily.variant}
      showEmpty={aiDaily.showEmpty}
      hasMore={aiDailyHasMore}
      isLoadingMore={aiDailyLoadingMore}
      onLoadMore={onLoadMoreAiDaily}
      Component={aiDaily.Component}
    />
  ) : null;

  // ZLu homepage restores the classic ZLu structure:
  // AI Daily Digest + Horizontal Featured Posts strip + Article Activity Tree.
  if (themeId === "zlu") {
    const aiDailySlugs = new Set(resolvedAiDailyPosts.map((post) => post.slug));
    const excludedArchiveCategory = aiDaily.categoryName.trim().toLowerCase();
    const resolvedArchivePosts = (archivePosts ?? []).filter(
      (post) =>
        !aiDailySlugs.has(post.slug) &&
        (!excludedArchiveCategory ||
          post.category?.name.toLowerCase() !== excludedArchiveCategory),
    );
    return (
      <div className="flex flex-col gap-6">
        {aiDaily.placement === "above-featured" ? aiDailyElement : null}
        <ZluFeaturedSection posts={resolvedPinned} showEmpty />
        {aiDaily.placement === "below-featured" ? aiDailyElement : null}
        <ZluActivityTree posts={resolvedArchivePosts} />
      </div>
    );
  }

  const magicFeatured = themeId === "magic" && page === 1 ? resolvedPinned : [];

  // Cards stand apart from md up and join into one surface on phones; rows
  // sit on the page with a rule between them at every width; tiles are a
  // grid, two abreast where the list itself is wide enough (styles.css).
  const form = useThemeRecipe().postCard;
  const rows = form === "row";
  const tiles = form === "tile";
  // A grid of no tiles would leave the page numbers alone on the page.
  if (tiles && posts.length === 0) {
    const emptyState = (
      <EmptyState
        size="compact"
        className="fuwari-onload-animation fuwari-card-base fuwari-card-panel w-full py-12"
        style={{ animationDelay: "var(--fuwari-content-delay)" }}
        description={m.posts_no_posts()}
      />
    );
    if (!aiDailyElement) return emptyState;
    return (
      <div className="flex flex-col gap-6">
        {aiDailyElement}
        {emptyState}
      </div>
    );
  }
  return (
    <div
      className={
        tiles ? "@container flex flex-col gap-6" : "flex flex-col gap-4"
      }
    >
      {aiDaily.placement === "above-featured" ? aiDailyElement : null}
      {magicFeatured.length > 0 ? (
        <ZluFeaturedSection posts={magicFeatured} />
      ) : null}
      {aiDaily.placement === "below-featured" ? aiDailyElement : null}
      <div
        className={
          tiles
            ? "fuwari-tile-grid"
            : rows
              ? "flex flex-col"
              : "flex flex-col rounded-(--theme-card-radius) bg-(--theme-surface) py-1 md:py-0 md:bg-transparent md:gap-4"
        }
      >
        {posts.map((post, i) => (
          <div
            key={post.slug}
            className={
              tiles
                ? "fuwari-onload-animation fuwari-tile-cell"
                : rows && i > 0
                  ? "fuwari-onload-animation py-(--theme-row-pad-y) fuwari-list-rule"
                  : "fuwari-onload-animation py-(--theme-row-pad-y)"
            }
            style={{
              animationDelay: `calc(var(--fuwari-content-delay) + ${i * 50}ms)`,
            }}
          >
            <PostCard
              post={post}
              index={i}
              pinned={Boolean(post.pinnedAt)}
              popular={!post.pinnedAt && popularSlugs.has(post.slug)}
            />
            {form === "card" && i < posts.length - 1 && (
              <div className="border-t border-dashed mx-6 border-(--theme-rule,var(--fuwari-divider)) md:hidden" />
            )}
          </div>
        ))}
      </div>
      <HomePagination page={page} totalPages={totalPages} />
    </div>
  );
}
