import { useInfiniteQuery } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import { ArrowUpRight, Clock, Newspaper } from "lucide-react";
import {
  useEffect,
  useId,
  useMemo,
  useRef,
  useState,
  type ComponentType,
} from "react";
import { Button } from "@/components/ui/button";
import { DisclosureChevron, DisclosurePanel } from "@/components/ui/disclosure";
import {
  getPublicImageSrc,
  PUBLIC_IMAGE_WIDTH,
} from "@/features/media/utils/media.utils";
import {
  useDailyFirstVisitCollapse,
  type UseDailyFirstVisitCollapseOptions,
} from "@/features/posts/hooks/use-daily-first-visit-collapse";
import { AI_DAILY_CATEGORY_NAME } from "@/features/posts/posts.constants";
import { aiDailyPostsInfiniteQuery } from "@/features/posts/queries";
import type { PostItem } from "@/features/posts/schema/posts.schema";
import { formatPublicPostDate } from "@/features/posts/utils/format-public-post-date";
import { withCategoryFilter } from "@/features/posts/utils/post-public-search";
import type {
  AiDailySectionRenderProps,
  AiDailyVariant,
} from "@/features/theme/ai-daily";
import { useThemeAiDaily } from "@/features/theme/components/theme-recipe";
import { m } from "@/paraglide/messages";
import "./ai-daily-section.css";

function formatShortDigestDate(date: Date): string {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return `${year}.${month}.${day}`;
}

function AiDailyCoverThumb({ post }: { post: PostItem }) {
  const [failed, setFailed] = useState(false);
  if (!post.cover || failed) return null;
  const src = getPublicImageSrc(post.cover.url, PUBLIC_IMAGE_WIDTH.rowCover);
  if (!src) return null;

  return (
    <div className="ai-daily-item-thumb" aria-hidden="true">
      <img src={src} alt="" loading="lazy" onError={() => setFailed(true)} />
    </div>
  );
}

/**
 * Default Theme-adaptive "AI日报" card view. Styled via `--theme-*` and
 * `--ai-daily-*` CSS custom properties so it harmonizes with any Theme.
 */
export function DefaultAiDailySectionView({
  posts,
  categoryName,
  expanded,
  onToggle,
  hasMore,
  isLoadingMore,
  onLoadMore,
  showEmpty,
  variant,
}: AiDailySectionRenderProps) {
  const panelId = useId();
  const scrollRef = useRef<HTMLDivElement>(null);
  const sentinelRef = useRef<HTMLDivElement>(null);

  // Automatically fetch subsequent cursor pages when scrolling inside the card
  // so every post in the category is reachable in place.
  useEffect(() => {
    if (!expanded || !hasMore || isLoadingMore || !onLoadMore) return;
    const sentinel = sentinelRef.current;
    if (!sentinel || typeof IntersectionObserver === "undefined") return;

    const observer = new IntersectionObserver(
      (entries) => {
        if (entries[0]?.isIntersecting) {
          onLoadMore();
        }
      },
      {
        root: variant === "strip" ? null : scrollRef.current,
        threshold: 0.1,
      },
    );
    observer.observe(sentinel);
    return () => observer.disconnect();
  }, [expanded, hasMore, isLoadingMore, onLoadMore, variant]);

  if (posts.length === 0 && !showEmpty) {
    return null;
  }

  const latestPost = posts[0];
  // Use the exact public Category spelling from a matched Post so
  // `/posts?categoryName=…` always resolves even when casing differs.
  const matchedCategoryName =
    latestPost?.category &&
    latestPost.category.name.toLowerCase() === categoryName.toLowerCase()
      ? latestPost.category.name
      : categoryName;

  return (
    <section
      className="ai-daily-section fuwari-card-base fuwari-card-panel fuwari-onload-animation"
      style={{ animationDelay: "var(--fuwari-content-delay)" }}
      aria-label={m.ai_daily_title()}
      data-ai-daily=""
      data-open={expanded}
      data-variant={variant}
      data-empty={posts.length === 0 || undefined}
    >
      <div className="ai-daily-header">
        <h2 className="ai-daily-heading">
          <Button
            variant="plain"
            className="ai-daily-trigger"
            aria-expanded={expanded}
            aria-controls={panelId}
            onClick={onToggle}
          >
            <span className="ai-daily-trigger-lead">
              <Newspaper
                size={18}
                className="ai-daily-icon"
                aria-hidden="true"
              />
              <span className="ai-daily-title">{m.ai_daily_title()}</span>
              {posts.length > 0 ? (
                <span className="ai-daily-count">
                  {m.ai_daily_count({ count: posts.length })}
                </span>
              ) : null}
              {!expanded && latestPost ? (
                <span className="ai-daily-latest">
                  {m.ai_daily_latest_prefix({ title: latestPost.title })}
                </span>
              ) : null}
            </span>
            <span className="ai-daily-trigger-tail">
              <span>
                {expanded ? m.ai_daily_collapse() : m.ai_daily_expand()}
              </span>
              <DisclosureChevron size={16} />
            </span>
          </Button>
        </h2>

        {posts.length > 0 && expanded ? (
          <Link
            to="/posts"
            search={withCategoryFilter(matchedCategoryName)}
            className="ai-daily-view-all"
          >
            <span>{m.ai_daily_view_all()}</span>
            <ArrowUpRight size={13} aria-hidden="true" />
          </Link>
        ) : null}
      </div>

      <DisclosurePanel id={panelId} open={expanded}>
        <div className="ai-daily-panel-inner">
          {posts.length === 0 ? (
            <p className="ai-daily-empty">
              {m.ai_daily_empty({ category: categoryName })}
            </p>
          ) : (
            <div
              ref={scrollRef}
              className="ai-daily-body"
              data-variant={variant}
            >
              {posts.map((post) => {
                const displayDate = post.publishedAt ?? post.createdAt;
                return (
                  <article key={post.slug} className="ai-daily-item">
                    <Link
                      to="/post/$slug"
                      params={{ slug: post.slug }}
                      className="ai-daily-item-link"
                    >
                      <div className="ai-daily-item-main">
                        <div className="ai-daily-item-meta">
                          {displayDate ? (
                            <time
                              dateTime={displayDate.toISOString()}
                              title={formatPublicPostDate(displayDate)}
                              className="ai-daily-date-badge"
                            >
                              <span
                                className="ai-daily-date-dot"
                                aria-hidden="true"
                              />
                              <span>{formatShortDigestDate(displayDate)}</span>
                            </time>
                          ) : null}
                          {post.readTimeInMinutes ? (
                            <span className="ai-daily-read-time">
                              <Clock size={11} aria-hidden="true" />
                              <span>
                                {m.read_time({ count: post.readTimeInMinutes })}
                              </span>
                            </span>
                          ) : null}
                        </div>
                        <h3 className="ai-daily-item-title">{post.title}</h3>
                        {post.summary ? (
                          <p className="ai-daily-item-summary">
                            {post.summary}
                          </p>
                        ) : null}
                      </div>
                      {variant !== "list" ? (
                        <AiDailyCoverThumb post={post} />
                      ) : null}
                    </Link>
                  </article>
                );
              })}

              {hasMore && onLoadMore ? (
                <div ref={sentinelRef} className="ai-daily-more">
                  <Button
                    variant="plain"
                    size="sm"
                    loading={isLoadingMore}
                    onClick={onLoadMore}
                  >
                    {m.ai_daily_load_more()}
                  </Button>
                </div>
              ) : null}
            </div>
          )}
        </div>
      </DisclosurePanel>
    </section>
  );
}

export interface AiDailySectionProps extends UseDailyFirstVisitCollapseOptions {
  posts: Array<PostItem>;
  categoryName?: string;
  variant?: AiDailyVariant;
  showEmpty?: boolean;
  hasMore?: boolean;
  isLoadingMore?: boolean;
  onLoadMore?: () => void;
  /** Optional Theme-provided renderer overriding `DefaultAiDailySectionView`. */
  Component?: ComponentType<AiDailySectionRenderProps>;
}

/**
 * Shared "AI日报" card controller: binds the daily first-visit expand /
 * subsequent-visit collapse state to either `DefaultAiDailySectionView` or the
 * active Theme's custom `Component`.
 */
export function AiDailySection({
  posts,
  categoryName = AI_DAILY_CATEGORY_NAME,
  variant = "cards",
  showEmpty = false,
  hasMore = false,
  isLoadingMore = false,
  onLoadMore,
  Component = DefaultAiDailySectionView,
  storageKey,
  now,
}: AiDailySectionProps) {
  const collapse = useDailyFirstVisitCollapse({ storageKey, now });

  return (
    <Component
      posts={posts}
      categoryName={categoryName}
      expanded={collapse.expanded}
      hydrated={collapse.hydrated}
      onToggle={collapse.onToggle}
      setExpanded={collapse.setExpanded}
      hasMore={hasMore}
      isLoadingMore={isLoadingMore}
      onLoadMore={onLoadMore}
      showEmpty={showEmpty}
      variant={variant}
    />
  );
}

/**
 * Self-fetching wrapper for Themes that set `aiDaily.placement = "custom"` and
 * mount the AI Daily card inside their own `ThemeShell` (rail, sidebar, hero)
 * instead of relying on `HomePage`.
 */
export function ConnectedAiDailySection(
  overrides: Partial<
    Pick<
      AiDailySectionProps,
      "variant" | "showEmpty" | "categoryName" | "Component"
    >
  > = {},
) {
  const themeConfig = useThemeAiDaily();
  const categoryName = overrides.categoryName ?? themeConfig.categoryName;
  const { data, fetchNextPage, hasNextPage, isFetchingNextPage } =
    useInfiniteQuery(aiDailyPostsInfiniteQuery(categoryName));

  const posts = useMemo(
    () => data?.pages.flatMap((page) => page.items) ?? [],
    [data],
  );

  return (
    <AiDailySection
      posts={posts}
      categoryName={categoryName}
      variant={overrides.variant ?? themeConfig.variant}
      showEmpty={overrides.showEmpty ?? themeConfig.showEmpty}
      hasMore={hasNextPage}
      isLoadingMore={isFetchingNextPage}
      onLoadMore={() => void fetchNextPage()}
      Component={overrides.Component ?? themeConfig.Component}
    />
  );
}
