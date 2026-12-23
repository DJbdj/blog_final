import { Link, useLocation, useRouteContext } from "@tanstack/react-router";
import { ChevronDown, Home, Menu, Search, UserIcon, X } from "lucide-react";
import { useEffect, useState } from "react";
import { ColourSchemeToggle } from "@/components/common/colour-scheme-toggle";
import { LanguageSwitcher } from "@/components/layout/language-switcher";
import type { NavOption, UserInfo } from "@/components/layout/layout-props";
import { MobileMenu } from "@/components/layout/mobile-menu";
import { NavGroupMenu } from "@/components/layout/nav-group-menu";
import { isNavGroup } from "@/components/layout/nav-options";
import { PublicNavLink } from "@/components/layout/public-nav-link";
import { ThemeSwitcher } from "@/components/layout/theme-switcher";
import { useMenuPanel } from "@/components/layout/use-menu-panel";
import { IconButton, iconButtonClass } from "@/components/ui/icon-button";
import { Skeleton } from "@/components/ui/skeleton";
import { resolveBrandMarkImage } from "@/features/config/utils/brand-mark";
import {
  getPublicImageSrc,
  PUBLIC_IMAGE_WIDTH,
} from "@/features/media/utils/media.utils";
import { m } from "@/paraglide/messages";

interface MagicNavbarProps {
  navOptions: Array<NavOption>;
  isLoading?: boolean;
  user?: UserInfo;
  logout: () => Promise<void>;
}

const BRAND_MARK_SIZE = 28;
const PANEL_ID = "magic-navigation-panel";

function MagicBrandMark() {
  const { siteConfig } = useRouteContext({ from: "__root__" });
  if (siteConfig.brandMark === "none") return null;
  const image = resolveBrandMarkImage(siteConfig.brandMark, siteConfig);
  if (!image) {
    return (
      <span className="magic-brand-mark" data-mark="default">
        <Home size={16} strokeWidth={2} />
      </span>
    );
  }
  return (
    <img
      src={
        image.kind === "avatar"
          ? getPublicImageSrc(image.src, PUBLIC_IMAGE_WIDTH.avatar)
          : image.src
      }
      alt=""
      width={BRAND_MARK_SIZE}
      height={BRAND_MARK_SIZE}
      className="magic-brand-mark"
      data-mark={image.kind}
    />
  );
}

export function MagicNavbar({
  user,
  navOptions,
  isLoading,
  logout,
}: MagicNavbarProps) {
  const { siteConfig } = useRouteContext({ from: "__root__" });
  const pathname = useLocation({ select: (location) => location.pathname });
  const [scrolled, setScrolled] = useState(false);
  const { open, mobile, present, toggle, close, panelProps } =
    useMenuPanel(pathname);

  useEffect(() => {
    const update = () => setScrolled(window.scrollY > 12);
    update();
    window.addEventListener("scroll", update, { passive: true });
    return () => window.removeEventListener("scroll", update);
  }, []);

  return (
    <header className="magic-navbar" data-scrolled={scrolled || open}>
      <div className="magic-navbar-inner">
        <Link to="/" className="magic-brand" title={siteConfig.title}>
          <MagicBrandMark />
          <span>{siteConfig.title}</span>
        </Link>

        <nav className="magic-links" aria-label={m.nav_main_label()}>
          {navOptions.map((option) =>
            isNavGroup(option) ? (
              <NavGroupMenu
                key={option.id}
                group={option}
                navOptions={navOptions}
                className="magic-link"
                activeClassName="magic-link-active"
              />
            ) : (
              <PublicNavLink
                key={option.id}
                option={option}
                className="magic-link"
                activeClassName="magic-link-active"
              />
            ),
          )}
        </nav>

        <div className="magic-tools">
          <Link
            to="/search"
            className={iconButtonClass({ size: "lg", className: "magic-tool" })}
            aria-label={m.nav_search()}
            title={m.nav_search()}
          >
            <Search size={18} strokeWidth={1.75} />
          </Link>
          <div className="magic-desktop-tools">
            <ThemeSwitcher className="magic-tool" />
            <ColourSchemeToggle className="magic-tool" />
            <LanguageSwitcher className="magic-tool" />
            <IconButton
              size="lg"
              className="magic-tool magic-account"
              label={user ? m.profile_title() : m.nav_login_register()}
              aria-expanded={open && !mobile}
              aria-controls={PANEL_ID}
              onClick={(event) => toggle(event.currentTarget, false)}
            >
              {isLoading ? (
                <Skeleton className="w-6.5 h-6.5 rounded-full" />
              ) : user?.image ? (
                <img src={user.image} alt="" />
              ) : (
                <UserIcon size={18} strokeWidth={1.75} />
              )}
              <ChevronDown size={12} className="magic-chevron" />
            </IconButton>
          </div>
          <IconButton
            size="lg"
            className="magic-tool magic-menu-trigger"
            label={open && mobile ? m.common_close() : m.common_open_menu()}
            aria-expanded={open && mobile}
            aria-controls={PANEL_ID}
            onClick={(event) => toggle(event.currentTarget, true)}
          >
            {open && mobile ? (
              <X size={20} strokeWidth={1.75} />
            ) : (
              <Menu size={20} strokeWidth={1.75} />
            )}
          </IconButton>
        </div>

        {present ? (
          <div
            {...panelProps}
            id={PANEL_ID}
            className="magic-panel fuwari-popover-motion"
          >
            <MobileMenu
              navOptions={navOptions}
              user={user}
              isLoading={isLoading}
              logout={logout}
              mobile={mobile}
              onClose={close}
            />
          </div>
        ) : null}
      </div>
    </header>
  );
}
