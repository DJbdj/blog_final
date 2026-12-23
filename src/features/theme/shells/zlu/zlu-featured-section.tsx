import { Link } from "@tanstack/react-router";
import { Calendar, Clock, Star } from "lucide-react";
import { useState } from "react";
import { useFallbackCoverUrl } from "@/features/background/queries";
import {
  getPublicImageSrc,
  PUBLIC_IMAGE_WIDTH,
} from "@/features/media/utils/media.utils";
import type { PostItem } from "@/features/posts/schema/posts.schema";
import { formatPublicPostDate } from "@/features/posts/utils/format-public-post-date";
import { m } from "@/paraglide/messages";

interface ZluFeaturedSectionProps {
  posts: Array<PostItem>;
  /** When true, shows an empty state message when no featured posts are pinned. */
  showEmpty?: boolean;
}

function FeaturedCardCover({
  post,
  fallbackUrl,
}: {
  post: PostItem;
  fallbackUrl: string;
}) {
  const [failed, setFailed] = useState(false);
  const src = post.cover
    ? getPublicImageSrc(post.cover.url, PUBLIC_IMAGE_WIDTH.rowCover)
    : fallbackUrl;

  if (failed || !src) {
    return (
      <div className="zlu-featured-cover zlu-featured-cover-fallback">
        <Star size={28} strokeWidth={1.5} aria-hidden="true" />
      </div>
    );
  }

  return (
    <div className="zlu-featured-cover">
      <img
        src={src}
        alt={post.title}
        className="zlu-featured-image"
        loading="lazy"
        onError={() => setFailed(true)}
      />
    </div>
  );
}

/**
 * Horizontal-scroll Featured Posts ("精选文章") strip shown at the top of the
 * homepage when the ZLu or Magic theme is active.
 */
export function ZluFeaturedSection({
  posts,
  showEmpty = false,
}: ZluFeaturedSectionProps) {
  const needsFallback = posts.some((post) => !post.cover);
  const fallbackUrl = useFallbackCoverUrl(needsFallback);

  if (posts.length === 0) {
    if (!showEmpty) return null;
    return (
      <section
        className="zlu-featured-section fuwari-onload-animation"
        style={{ animationDelay: "var(--fuwari-content-delay)" }}
        aria-label={m.zlu_featured_posts_title()}
      >
        <h2 className="zlu-featured-title">
          <Star size={18} className="zlu-featured-star" fill="currentColor" />
          <span>{m.zlu_featured_posts_title()}</span>
        </h2>
        <p className="zlu-featured-empty">{m.zlu_featured_empty()}</p>
      </section>
    );
  }

  return (
    <section
      className="zlu-featured-section fuwari-onload-animation"
      style={{ animationDelay: "var(--fuwari-content-delay)" }}
      aria-label={m.zlu_featured_posts_title()}
    >
      <h2 className="zlu-featured-title">
        <Star size={18} className="zlu-featured-star" fill="currentColor" />
        <span>{m.zlu_featured_posts_title()}</span>
      </h2>
      <div className="zlu-featured-scroll">
        {posts.map((post) => (
          <article key={post.slug} className="zlu-featured-card">
            <Link
              to="/post/$slug"
              params={{ slug: post.slug }}
              className="zlu-featured-card-link"
            >
              <FeaturedCardCover post={post} fallbackUrl={fallbackUrl} />
              <div className="zlu-featured-content">
                <div className="zlu-featured-badge">
                  <Star size={12} fill="currentColor" aria-hidden="true" />
                  <span>{m.zlu_featured_badge()}</span>
                </div>
                <h3 className="zlu-featured-title-text">{post.title}</h3>
                {post.summary ? (
                  <p className="zlu-featured-summary">{post.summary}</p>
                ) : null}
                <div className="zlu-featured-meta">
                  {post.publishedAt ? (
                    <span className="zlu-featured-meta-item">
                      <Calendar size={12} aria-hidden="true" />
                      <time dateTime={post.publishedAt.toISOString()}>
                        {formatPublicPostDate(post.publishedAt)}
                      </time>
                    </span>
                  ) : null}
                  {post.readTimeInMinutes ? (
                    <span className="zlu-featured-meta-item">
                      <Clock size={12} aria-hidden="true" />
                      <span>
                        {m.read_time({ count: post.readTimeInMinutes })}
                      </span>
                    </span>
                  ) : null}
                </div>
              </div>
            </Link>
          </article>
        ))}
      </div>
    </section>
  );
}
