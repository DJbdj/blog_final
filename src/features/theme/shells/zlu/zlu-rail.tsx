import { Link, useLocation, useRouteContext } from "@tanstack/react-router";
import { ChevronsUpDown, Search, UserIcon } from "lucide-react";
import { useState } from "react";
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
import { Skeleton } from "@/components/ui/skeleton";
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
import { ZluBrand } from "./zlu-brand";

export interface ZluRailProps {
  navOptions: Array<NavOption>;
  user?: UserInfo;
  isLoading: boolean;
  logout: () => Promise<void>;
}

const AVATAR_SIZE = 80;
const ACCOUNT_PANEL_ID = "zlu-account-panel";

function ZluProfile() {
  const { siteConfig } = useRouteContext({ from: "__root__" });
  return (
    <div className="zlu-profile">
      <Link to="/" className="zlu-avatar" aria-label={m.profile_avatar_label()}>
        <img
          src={getPublicImageSrc(siteConfig.avatar, PUBLIC_IMAGE_WIDTH.avatar)}
          alt=""
          width={AVATAR_SIZE}
          height={AVATAR_SIZE}
        />
      </Link>
      <p className="zlu-author">{siteConfig.author}</p>
      {siteConfig.description ? (
        <p className="zlu-description">{siteConfig.description}</p>
      ) : null}
    </div>
  );
}

function ZluSearchEntry() {
  const onSearchPage = useLocation({
    select: (location) => location.pathname === "/search",
  });
  return (
    <Link
      to="/search"
      className={buttonClass({ variant: "plain", className: "zlu-search" })}
      data-current={onSearchPage || undefined}
    >
      <Search size={16} strokeWidth={1.75} aria-hidden="true" />
      <span>{m.nav_search()}</span>
    </Link>
  );
}

function ZluNavLinkRow({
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
    <div className="zlu-nav-row" data-child={child || undefined}>
      <PublicNavLink
        option={option}
        className={cn("zlu-nav-link", current && "zlu-nav-current")}
      />
      {child ? null : (
        <span className="zlu-nav-icon" aria-hidden="true">
          <Icon size={17} strokeWidth={1.75} />
        </span>
      )}
    </div>
  );
}

function ZluNavGroupRows({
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
  const panelId = `zlu-nav-panel-${group.id}`;
  return (
    <div className="zlu-nav-group">
      <div className="zlu-nav-row">
        <Button
          variant="plain"
          className={cn(
            "zlu-nav-link zlu-nav-trigger",
            holds && !open && "zlu-nav-current",
          )}
          aria-expanded={open}
          aria-controls={panelId}
          aria-current={holds ? "true" : undefined}
          data-holds-current={holds || undefined}
          onClick={onToggle}
        >
          <span className="truncate">{group.label}</span>
          <DisclosureChevron size={16} />
        </Button>
        <span className="zlu-nav-icon" aria-hidden="true">
          <GROUP_ICON size={17} strokeWidth={1.75} />
        </span>
      </div>
      <DisclosurePanel id={panelId} open={open} className="zlu-nav-panel">
        {group.children.map((child) => (
          <ZluNavLinkRow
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

function ZluNavigation({ navOptions }: { navOptions: Array<NavOption> }) {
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
    <nav className="zlu-nav" aria-label={m.nav_main_label()}>
      {navOptions.map((option) =>
        isNavGroup(option) ? (
          <ZluNavGroupRows
            key={option.id}
            group={option}
            current={current}
            open={open.has(option.id)}
            onToggle={() =>
              setSaved((state) => toggleRailGroup(state, keys.get(option.id)!))
            }
          />
        ) : (
          <ZluNavLinkRow
            key={option.id}
            option={option}
            current={option.id === current?.id}
          />
        ),
      )}
    </nav>
  );
}

function ZluAccount({ navOptions, user, isLoading, logout }: ZluRailProps) {
  const pathname = useLocation({ select: (location) => location.pathname });
  const { open, present, toggle, close, panelProps } = useMenuPanel(pathname);
  const label = user ? m.profile_title() : m.nav_login_register();

  return (
    <div className="zlu-account">
      <Button
        variant="plain"
        className="zlu-account-button"
        aria-label={label}
        title={label}
        aria-expanded={open}
        aria-controls={ACCOUNT_PANEL_ID}
        onClick={(event) => toggle(event.currentTarget, false)}
      >
        {isLoading ? (
          <>
            <Skeleton className="zlu-account-mark" />
            <Skeleton className="h-3.5 w-16" />
          </>
        ) : (
          <>
            {user?.image ? (
              <img className="zlu-account-mark" src={user.image} alt="" />
            ) : (
              <span className="zlu-account-mark">
                <UserIcon size={16} strokeWidth={1.75} />
              </span>
            )}
            <span className="zlu-account-name">
              {user ? user.name : m.nav_login_register()}
            </span>
            <ChevronsUpDown
              size={14}
              className="zlu-account-chevron"
              aria-hidden="true"
            />
          </>
        )}
      </Button>
      {present ? (
        <div
          {...panelProps}
          id={ACCOUNT_PANEL_ID}
          className="zlu-account-panel fuwari-popover-motion"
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

export function ZluRail(props: ZluRailProps) {
  return (
    <header className="zlu-rail">
      <div className="zlu-rail-body">
        <ZluBrand />
        <ZluProfile />
        <ZluSearchEntry />
        <ZluNavigation navOptions={props.navOptions} />
      </div>
      <div className="zlu-rail-foot">
        <SocialLinks className="zlu-socials" />
        <div className="zlu-tools">
          <ZluAccount {...props} />
          <ThemeSwitcher className="zlu-tool" />
          <ColourSchemeToggle className="zlu-tool" />
          <LanguageSwitcher className="zlu-tool" />
        </div>
      </div>
    </header>
  );
}
