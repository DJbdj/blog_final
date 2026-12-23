import { Link, useLocation, useRouteContext } from "@tanstack/react-router";
import { ChevronsUpDown, Home, Menu, Search, UserIcon, X } from "lucide-react";
import { useEffect, useState } from "react";
import { ColourSchemeToggle } from "@/components/common/colour-scheme-toggle";
import { LanguageSwitcher } from "@/components/layout/language-switcher";
import type {
  NavGroupOption,
  NavLinkOption,
  NavOption,
  UserInfo,
} from "@/components/layout/layout-props";
import { MobileMenu } from "@/components/layout/mobile-menu";
import {
  currentNavLink,
  isNavGroup,
  isNavOptionCurrent,
} from "@/components/layout/nav-options";
import { PublicNavLink } from "@/components/layout/public-nav-link";
import { SocialLinks } from "@/components/layout/social-links";
import { ThemeSwitcher } from "@/components/layout/theme-switcher";
import { useMenuPanel } from "@/components/layout/use-menu-panel";
import { Button, buttonClass } from "@/components/ui/button";
import { DisclosureChevron, DisclosurePanel } from "@/components/ui/disclosure";
import { IconButton, iconButtonClass } from "@/components/ui/icon-button";
import { Sheet } from "@/components/ui/sheet";
import { Skeleton } from "@/components/ui/skeleton";
import { resolveBrandMarkImage } from "@/features/config/utils/brand-mark";
import {
  getPublicImageSrc,
  PUBLIC_IMAGE_WIDTH,
} from "@/features/media/utils/media.utils";
import {
  entryIcon,
  GROUP_ICON,
  groupKeys,
  initialRailGroups,
  openGroupIds,
  reconcileRailGroups,
  toggleRailGroup,
} from "@/features/theme/shells/sidebar/nav-entry";
import { cn } from "@/lib/utils";
import { m } from "@/paraglide/messages";

export interface KluChromeProps {
  navOptions: Array<NavOption>;
  user?: UserInfo;
  isLoading: boolean;
  logout: () => Promise<void>;
}

const BRAND_MARK_SIZE = 32;
const AVATAR_SIZE = 72;
const ACCOUNT_PANEL_ID = "klu-account-panel";
const DRAWER_ID = "klu-navigation-drawer";

function KluBrandMark() {
  const { siteConfig } = useRouteContext({ from: "__root__" });
  if (siteConfig.brandMark === "none") return null;
  const image = resolveBrandMarkImage(siteConfig.brandMark, siteConfig);
  if (!image) {
    return (
      <span className="klu-brand-mark" data-mark="default">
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
      className="klu-brand-mark"
      data-mark={image.kind}
    />
  );
}

export function KluBrand() {
  const { siteConfig } = useRouteContext({ from: "__root__" });
  return (
    <Link to="/" className="klu-brand" title={siteConfig.title}>
      <KluBrandMark />
      <span className="klu-brand-title">{siteConfig.title}</span>
    </Link>
  );
}

function KluIdentity() {
  const { siteConfig } = useRouteContext({ from: "__root__" });
  return (
    <div className="klu-identity">
      <Link to="/" className="klu-avatar" aria-label={m.profile_avatar_label()}>
        <img
          src={getPublicImageSrc(siteConfig.avatar, PUBLIC_IMAGE_WIDTH.avatar)}
          alt=""
          width={AVATAR_SIZE}
          height={AVATAR_SIZE}
        />
      </Link>
      <div className="klu-identity-copy">
        <p className="klu-author">{siteConfig.author}</p>
        {siteConfig.description ? (
          <p className="klu-description">{siteConfig.description}</p>
        ) : null}
      </div>
    </div>
  );
}

function KluSearchEntry() {
  const onSearchPage = useLocation({
    select: (location) => location.pathname === "/search",
  });
  return (
    <Link
      to="/search"
      className={buttonClass({ variant: "plain", className: "klu-search" })}
      data-current={onSearchPage || undefined}
    >
      <Search size={15} strokeWidth={1.75} aria-hidden="true" />
      <span>{m.nav_search()}</span>
    </Link>
  );
}

function KluNavLinkRow({
  option,
  current,
  child = false,
}: {
  option: NavLinkOption;
  current: boolean;
  child?: boolean;
}) {
  const Icon = entryIcon(option);
  return (
    <div className="klu-nav-row" data-child={child || undefined}>
      <PublicNavLink
        option={option}
        className={cn("klu-nav-link", current && "klu-nav-current")}
      />
      {child ? null : (
        <span className="klu-nav-icon" aria-hidden="true">
          <Icon size={16} strokeWidth={1.75} />
        </span>
      )}
    </div>
  );
}

function KluNavGroupRows({
  group,
  current,
  open,
  onToggle,
}: {
  group: NavGroupOption;
  current: NavLinkOption | null;
  open: boolean;
  onToggle: () => void;
}) {
  const holds = isNavOptionCurrent(group, current);
  const panelId = `klu-nav-panel-${group.id}`;
  return (
    <div className="klu-nav-group">
      <div className="klu-nav-row">
        <Button
          variant="plain"
          className={cn(
            "klu-nav-link klu-nav-trigger",
            holds && !open && "klu-nav-current",
          )}
          aria-expanded={open}
          aria-controls={panelId}
          aria-current={holds ? "true" : undefined}
          data-holds-current={holds || undefined}
          onClick={onToggle}
        >
          <span className="truncate">{group.label}</span>
          <DisclosureChevron size={15} />
        </Button>
        <span className="klu-nav-icon" aria-hidden="true">
          <GROUP_ICON size={16} strokeWidth={1.75} />
        </span>
      </div>
      <DisclosurePanel id={panelId} open={open} className="klu-nav-panel">
        {group.children.map((child) => (
          <KluNavLinkRow
            key={child.id}
            option={child}
            current={child.id === current?.id}
            child
          />
        ))}
      </DisclosurePanel>
    </div>
  );
}

function KluNavigation({ navOptions }: { navOptions: Array<NavOption> }) {
  const pathname = useLocation({ select: (location) => location.pathname });
  const current = currentNavLink(navOptions, pathname);
  const [saved, setSaved] = useState(() =>
    initialRailGroups(navOptions, pathname),
  );
  const groups = reconcileRailGroups(saved, navOptions, pathname);
  if (groups !== saved) setSaved(groups);
  const open = openGroupIds(navOptions, groups);
  const keys = groupKeys(navOptions);

  return (
    <nav className="klu-nav" aria-label={m.nav_main_label()}>
      {navOptions.map((option) =>
        isNavGroup(option) ? (
          <KluNavGroupRows
            key={option.id}
            group={option}
            current={current}
            open={open.has(option.id)}
            onToggle={() =>
              setSaved((state) => toggleRailGroup(state, keys.get(option.id)!))
            }
          />
        ) : (
          <KluNavLinkRow
            key={option.id}
            option={option}
            current={option.id === current?.id}
          />
        ),
      )}
    </nav>
  );
}

function KluAccount({ navOptions, user, isLoading, logout }: KluChromeProps) {
  const pathname = useLocation({ select: (location) => location.pathname });
  const { open, present, toggle, close, panelProps } = useMenuPanel(pathname);
  const label = user ? m.profile_title() : m.nav_login_register();

  return (
    <div className="klu-account">
      <Button
        variant="plain"
        className="klu-account-button"
        aria-label={label}
        title={label}
        aria-expanded={open}
        aria-controls={ACCOUNT_PANEL_ID}
        onClick={(event) => toggle(event.currentTarget, false)}
      >
        {isLoading ? (
          <>
            <Skeleton className="klu-account-mark" />
            <Skeleton className="h-3.5 w-16" />
          </>
        ) : (
          <>
            {user?.image ? (
              <img className="klu-account-mark" src={user.image} alt="" />
            ) : (
              <span className="klu-account-mark">
                <UserIcon size={15} strokeWidth={1.75} />
              </span>
            )}
            <span className="klu-account-name">
              {user ? user.name : m.nav_login_register()}
            </span>
            <ChevronsUpDown
              size={14}
              className="klu-account-chevron"
              aria-hidden="true"
            />
          </>
        )}
      </Button>
      {present ? (
        <div
          {...panelProps}
          id={ACCOUNT_PANEL_ID}
          className="klu-account-panel fuwari-popover-motion"
        >
          <MobileMenu
            navOptions={navOptions}
            user={user}
            isLoading={isLoading}
            logout={logout}
            mobile={false}
            onClose={close}
          />
        </div>
      ) : null}
    </div>
  );
}

export function KluRail(props: KluChromeProps) {
  return (
    <header className="klu-rail">
      <div className="klu-rail-body">
        <KluBrand />
        <KluIdentity />
        <KluSearchEntry />
        <KluNavigation navOptions={props.navOptions} />
      </div>
      <div className="klu-rail-foot">
        <SocialLinks className="klu-socials" />
        <div className="klu-tools">
          <KluAccount {...props} />
          <ThemeSwitcher className="klu-tool" />
          <ColourSchemeToggle className="klu-tool" />
          <LanguageSwitcher className="klu-tool" />
        </div>
      </div>
    </header>
  );
}

export function KluTopBar({
  navOptions,
  user,
  isLoading,
  logout,
}: KluChromeProps) {
  const pathname = useLocation({ select: (location) => location.pathname });
  const [open, setOpen] = useState(false);
  const close = () => setOpen(false);

  useEffect(() => {
    setOpen(false);
  }, [pathname]);

  useEffect(() => {
    if (!open) return;
    const resize = () => setOpen(false);
    window.addEventListener("resize", resize);
    return () => window.removeEventListener("resize", resize);
  }, [open]);

  return (
    <>
      <header className="klu-topbar">
        <div className="klu-topbar-inner">
          <KluBrand />
          <div className="klu-topbar-actions">
            <Link
              to="/search"
              className={iconButtonClass({ size: "lg" })}
              aria-label={m.nav_search()}
              title={m.nav_search()}
            >
              <Search size={19} strokeWidth={1.75} />
            </Link>
            <IconButton
              size="lg"
              label={m.common_open_menu()}
              aria-expanded={open}
              aria-controls={DRAWER_ID}
              onClick={() => setOpen(true)}
            >
              <Menu size={20} strokeWidth={1.75} />
            </IconButton>
          </div>
        </div>
      </header>
      <Sheet
        open={open}
        onClose={close}
        side="right"
        as="aside"
        id={DRAWER_ID}
        aria-label={m.nav_menu_label()}
        className="klu-drawer"
        backdropClassName="klu-drawer-backdrop"
      >
        <div className="klu-drawer-head">
          <KluBrand />
          <IconButton size="lg" label={m.common_close()} onClick={close}>
            <X size={20} strokeWidth={1.75} />
          </IconButton>
        </div>
        <div className="klu-drawer-body">
          <MobileMenu
            navOptions={navOptions}
            user={user}
            isLoading={isLoading}
            logout={logout}
            mobile
            onClose={close}
            lead={(option) => {
              const Icon = isNavGroup(option) ? GROUP_ICON : entryIcon(option);
              return (
                <Icon
                  size={17}
                  strokeWidth={1.75}
                  aria-hidden="true"
                  className="klu-drawer-icon"
                />
              );
            }}
          />
        </div>
      </Sheet>
    </>
  );
}
