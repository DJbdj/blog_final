import { useCallback, useRef } from "react";
import { FirstScreenProvider } from "@/features/theme/components/first-screen";
import { TocSlot } from "@/features/theme/components/toc-slot";
import type {
  SidebarCard,
  ThemeShell,
  ThemeShellProps,
} from "@/features/theme/theme-shell";
import { m } from "@/paraglide/messages";
import { ZluBackgroundLayer } from "./zlu-background";
import { ZluBanner, ZluHeadline } from "./zlu-banner";
import { ZluRail } from "./zlu-rail";
import { ZluNoticeCard, ZluPopularPostsCard } from "./zlu-sidebar-widgets";
import { ZluTopBar } from "./zlu-top-bar";

const CARD_DELAY_MS = 120;
const CARD_STEP_MS = 45;

function ZluRightSidebar({
  cards,
  showToc,
  showWidgets,
}: {
  cards: Array<SidebarCard>;
  showToc: boolean;
  showWidgets: boolean;
}) {
  if (cards.length === 0 && !showToc && !showWidgets) return null;

  return (
    <div className="zlu-right-column">
      {showToc ? (
        <div className="zlu-toc-card">
          <p className="zlu-toc-title">{m.post_toc()}</p>
          <TocSlot className="zlu-toc-slot" />
        </div>
      ) : null}
      {showWidgets ? (
        <>
          <ZluNoticeCard />
          <ZluPopularPostsCard />
        </>
      ) : null}
      {cards.length > 0 ? (
        <aside className="zlu-right-cards" data-shell-region="sidebar">
          {cards.map((card, index) => (
            <div
              key={card.id}
              className="zlu-right-card fuwari-onload-animation"
              data-kind={card.kind}
              style={{
                animationDelay: `${CARD_DELAY_MS + index * CARD_STEP_MS}ms`,
              }}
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
 * 「ZLu」: a 3-column glassmorphism shell.
 * - Left sticky glass rail (>= 1024px) with brand, profile, search, navigation,
 *   social links, account menu, and colour/language switches.
 * - Center column with optional banner (home & inner pages), main content, and footer.
 * - Right sticky glass sidebar (>= 1280px, stacks below on smaller screens) with
 *   table of contents on post pages and shared sidebar cards.
 * - In light mode, renders a blurred Pexels landscape backdrop behind the frosted glass.
 */
function ZluShell({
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
  const hasRightColumn = !isFocused && (sidebarCards.length > 0 || isPostPage);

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
        className="zlu-shell"
        data-theme-shell="zlu"
        data-home={isHomePage}
        data-post={isPostPage || undefined}
        data-focused={isFocused || undefined}
        data-has-right={hasRightColumn || undefined}
      >
        <ZluBackgroundLayer />
        <ZluTopBar {...chrome} />

        <div className="zlu-frame" data-shell-region="body">
          <ZluRail {...chrome} />

          <div className="zlu-center">
            <ZluHeadline shown={isHomePage} />
            <ZluBanner ref={bannerRef} home={isHomePage} shown={hasBanner} />

            <main className="zlu-main" data-shell-region="main">
              {children}
            </main>

            <div
              className="zlu-footer fuwari-onload-animation"
              style={{ animationDelay: "220ms" }}
              data-shell-region="footer"
            >
              {footer}
            </div>
          </div>

          <ZluRightSidebar
            cards={sidebarCards}
            showToc={isPostPage}
            showWidgets={!isFocused}
          />

          <div className="zlu-floating">{floatingActions}</div>
        </div>
      </div>
    </FirstScreenProvider>
  );
}

export const zluShell: ThemeShell = {
  id: "zlu",
  Shell: ZluShell,
  identityInFirstScreen: [],
  taglineOn: ["home"],
};
