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
import { KluRail, KluTopBar } from "./klu-rail";

function KluBanner({
  bannerRef,
  home,
  shown,
}: {
  bannerRef: React.Ref<HTMLDivElement>;
  home: boolean;
  shown: boolean;
}) {
  const { siteConfig } = useRouteContext({ from: "__root__" });
  const bannerFocus = useBannerFocus();
  if (!shown) return null;
  const centred = isFocalPointCentred(bannerFocus);

  return (
    <div ref={bannerRef} className="klu-banner" data-home={home}>
      <img
        src={getPublicImageSrc(
          siteConfig.bannerImage,
          PUBLIC_IMAGE_WIDTH.banner,
        )}
        alt="banner"
        fetchPriority={home ? "high" : "auto"}
        style={
          centred
            ? undefined
            : { objectPosition: focalObjectPosition(bannerFocus) }
        }
      />
      {home && siteConfig.tagline ? (
        <div className="klu-banner-overlay">
          <h1 className="klu-tagline">{siteConfig.tagline}</h1>
        </div>
      ) : null}
    </div>
  );
}

function KluSidebar({
  cards,
  showToc,
}: {
  cards: Array<SidebarCard>;
  showToc: boolean;
}) {
  if (cards.length === 0 && !showToc) return null;

  return (
    <div className="klu-side-column">
      {showToc ? (
        <div className="klu-toc-card">
          <p className="klu-toc-title">{m.post_toc()}</p>
          <TocSlot className="klu-toc-slot" />
        </div>
      ) : null}
      {cards.length > 0 ? (
        <aside className="klu-side-cards" data-shell-region="sidebar">
          {cards.map((card) => (
            <div key={card.id} className="klu-side-card" data-kind={card.kind}>
              {card.content}
            </div>
          ))}
        </aside>
      ) : null}
    </div>
  );
}

/**
 * 「Klu 暗夜」: GitHub Primer-inspired minimalist shell with a fixed full-height
 * left sidebar rail, crisp 1px borders, gradient monogram badge, and compact
 * card layout.
 */
function KluShell({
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
  const hasBanner = isHomePage || pageOnScreen === "inner";
  const hasSide = sidebarCards.length > 0 || isPostPage;

  const bannerRef = useRef<HTMLDivElement>(null);
  const firstScreenHeight = useCallback(() => {
    const banner = bannerRef.current;
    if (!banner) return 0;
    return Math.max(0, banner.getBoundingClientRect().bottom + window.scrollY);
  }, []);

  const chrome = { navOptions, user, isLoading: isSessionLoading, logout };

  return (
    <FirstScreenProvider height={firstScreenHeight}>
      <div
        className="klu-shell"
        data-theme-shell="klu"
        data-home={isHomePage}
        data-post={isPostPage || undefined}
        data-focused={isFocused || undefined}
        data-has-side={hasSide || undefined}
      >
        <KluTopBar {...chrome} />

        <div className="klu-frame" data-shell-region="body">
          <KluRail {...chrome} />

          <div className="klu-workspace">
            <div className="klu-workspace-inner">
              <div className="klu-content-col">
                <KluBanner
                  bannerRef={bannerRef}
                  home={isHomePage}
                  shown={hasBanner}
                />

                <main className="klu-main" data-shell-region="main">
                  {children}
                </main>

                <div className="klu-footer" data-shell-region="footer">
                  {footer}
                </div>
              </div>

              <KluSidebar cards={sidebarCards} showToc={isPostPage} />
            </div>
          </div>

          <div className="klu-floating">{floatingActions}</div>
        </div>
      </div>
    </FirstScreenProvider>
  );
}

export const kluShell: ThemeShell = {
  id: "klu",
  Shell: KluShell,
  identityInFirstScreen: [],
  taglineOn: ["home"],
};
