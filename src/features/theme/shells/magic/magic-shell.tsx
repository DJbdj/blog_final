import { useRouteContext } from "@tanstack/react-router";
import { useCallback, useRef } from "react";
import {
  focalObjectPosition,
  isFocalPointCentred,
} from "@/components/ui/focal-point";
import {
  getPublicImageSrc,
  PUBLIC_IMAGE_WIDTH,
} from "@/features/media/utils/media.utils";
import { FirstScreenProvider } from "@/features/theme/components/first-screen";
import { TocSlot } from "@/features/theme/components/toc-slot";
import type {
  SidebarCard,
  ThemeShell,
  ThemeShellProps,
} from "@/features/theme/theme-shell";
import { useBannerFocus } from "@/features/theme/utils/theme-preview-live";
import { m } from "@/paraglide/messages";
import { MagicNavbar } from "./magic-navbar";

function MagicHero({
  heroRef,
  home,
  shown,
}: {
  heroRef: React.Ref<HTMLDivElement>;
  home: boolean;
  shown: boolean;
}) {
  const { siteConfig } = useRouteContext({ from: "__root__" });
  const bannerFocus = useBannerFocus();
  if (!shown) return null;
  const centred = isFocalPointCentred(bannerFocus);

  return (
    <div ref={heroRef} className="magic-hero" data-home={home}>
      <img
        src={getPublicImageSrc(
          siteConfig.bannerImage,
          PUBLIC_IMAGE_WIDTH.banner,
        )}
        alt="banner"
        fetchPriority={home ? "high" : "auto"}
        className="magic-hero-image"
        style={
          centred
            ? undefined
            : { objectPosition: focalObjectPosition(bannerFocus) }
        }
      />
      <div className="magic-hero-scrim" />
      {home ? (
        <div className="magic-hero-copy">
          {siteConfig.tagline ? (
            <h1 className="magic-hero-tagline">{siteConfig.tagline}</h1>
          ) : (
            <p className="magic-hero-title">{siteConfig.title}</p>
          )}
          {siteConfig.description ? (
            <p className="magic-hero-desc">{siteConfig.description}</p>
          ) : null}
        </div>
      ) : null}
    </div>
  );
}

function MagicSidebar({
  cards,
  showToc,
}: {
  cards: Array<SidebarCard>;
  showToc: boolean;
}) {
  if (cards.length === 0 && !showToc) return null;

  return (
    <div className="magic-side-column">
      {showToc ? (
        <div className="magic-toc-card">
          <p className="magic-toc-title">{m.post_toc()}</p>
          <TocSlot className="magic-toc-slot" />
        </div>
      ) : null}
      {cards.length > 0 ? (
        <aside className="magic-side-cards" data-shell-region="sidebar">
          {cards.map((card) => (
            <div
              key={card.id}
              className="magic-side-card"
              data-kind={card.kind}
            >
              {card.content}
            </div>
          ))}
        </aside>
      ) : null}
    </div>
  );
}

/**
 * 「Magic 极简」: modern clean top-navbar shell with a centered hero banner,
 * crisp 12px cards that lift with blue border highlights on hover, and a
 * 2-column reading workspace.
 */
function MagicShell({
  pageOnScreen,
  navOptions,
  sidebarCards,
  user,
  isSessionLoading,
  logout,
  children,
  footer,
  floatingActions,
}: ThemeShellProps) {
  const isHomePage = pageOnScreen === "home";
  const isPostPage = pageOnScreen === "post";
  const isFocused = pageOnScreen === "focused";
  const hasHero = isHomePage || pageOnScreen === "inner";
  const hasSide = sidebarCards.length > 0 || isPostPage;

  const heroRef = useRef<HTMLDivElement>(null);
  const firstScreenHeight = useCallback(() => {
    const hero = heroRef.current;
    if (!hero) return 0;
    return Math.max(0, hero.getBoundingClientRect().bottom + window.scrollY);
  }, []);

  return (
    <FirstScreenProvider height={firstScreenHeight}>
      <div
        className="magic-shell"
        data-theme-shell="magic"
        data-home={isHomePage}
        data-post={isPostPage || undefined}
        data-focused={isFocused || undefined}
        data-has-side={hasSide || undefined}
      >
        <MagicNavbar
          navOptions={navOptions}
          user={user}
          isLoading={isSessionLoading}
          logout={logout}
        />

        <div className="magic-body" data-shell-region="body">
          <MagicHero heroRef={heroRef} home={isHomePage} shown={hasHero} />

          <div className="magic-columns">
            <main className="magic-main" data-shell-region="main">
              {children}
            </main>

            <MagicSidebar cards={sidebarCards} showToc={isPostPage} />
          </div>

          <div className="magic-footer" data-shell-region="footer">
            {footer}
          </div>

          <div className="magic-floating">{floatingActions}</div>
        </div>
      </div>
    </FirstScreenProvider>
  );
}

export const magicShell: ThemeShell = {
  id: "magic",
  Shell: MagicShell,
  identityInFirstScreen: [],
  taglineOn: ["home"],
};
