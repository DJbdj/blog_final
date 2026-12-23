import { QueryClientContext, useQuery } from "@tanstack/react-query";
import { Link, useRouteContext } from "@tanstack/react-router";
import { ChevronRight, Megaphone, TrendingUp } from "lucide-react";
import { useContext } from "react";
import { homePostsQuery, popularPostsQuery } from "@/features/posts/queries";
import { m } from "@/paraglide/messages";

export function ZluNoticeCard() {
  const { siteConfig } = useRouteContext({ from: "__root__" });
  const text = siteConfig.description?.trim() || m.zlu_notice_default();

  return (
    <section className="zlu-widget-card fuwari-onload-animation">
      <h3 className="zlu-widget-title">
        <Megaphone size={15} aria-hidden="true" />
        <span>{m.zlu_notice_title()}</span>
      </h3>
      <p className="zlu-notice-copy">{text}</p>
    </section>
  );
}

function ZluPopularPostsList() {
  const { data: popular } = useQuery({
    ...popularPostsQuery(5),
    staleTime: 1000 * 60 * 10,
  });
  const needsFallback = !popular || popular.length === 0;
  const { data: homeData } = useQuery({
    ...homePostsQuery(1),
    staleTime: 1000 * 60 * 10,
    enabled: needsFallback,
  });

  const posts =
    popular && popular.length > 0
      ? popular.slice(0, 5)
      : (homeData?.items ?? []).slice(0, 5);

  if (posts.length === 0) return null;

  return (
    <section className="zlu-widget-card fuwari-onload-animation">
      <h3 className="zlu-widget-title">
        <TrendingUp size={15} aria-hidden="true" />
        <span>{m.zlu_popular_posts_title()}</span>
      </h3>
      <div className="zlu-popular-list">
        {posts.map((post) => (
          <Link
            key={post.slug}
            to="/post/$slug"
            params={{ slug: post.slug }}
            className="zlu-popular-item"
          >
            <ChevronRight
              size={14}
              aria-hidden="true"
              className="zlu-popular-chevron"
            />
            <span className="zlu-popular-title">{post.title}</span>
          </Link>
        ))}
      </div>
    </section>
  );
}

export function ZluPopularPostsCard() {
  const queryClient = useContext(QueryClientContext);
  if (!queryClient) return null;
  return <ZluPopularPostsList />;
}
