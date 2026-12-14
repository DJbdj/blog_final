import { Link, useLocation } from "@tanstack/react-router";
import { Menu, Search, X } from "lucide-react";
import { useEffect, useState } from "react";
import { isNavGroup } from "@/components/layout/nav-options";
import { MobileMenu } from "@/components/layout/mobile-menu";
import { IconButton, iconButtonClass } from "@/components/ui/icon-button";
import { Sheet } from "@/components/ui/sheet";
import {
  entryIcon,
  GROUP_ICON,
} from "@/features/theme/shells/sidebar/nav-entry";
import { m } from "@/paraglide/messages";
import { ZluBrand } from "./zlu-brand";
import type { ZluRailProps } from "./zlu-rail";

const DRAWER_ID = "zlu-navigation-drawer";

export function ZluTopBar({
  navOptions,
  user,
  isLoading,
  logout,
}: ZluRailProps) {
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
      <header className="zlu-topbar">
        <div className="zlu-topbar-inner">
          <IconButton
            size="lg"
            label={m.common_open_menu()}
            aria-expanded={open}
            aria-controls={DRAWER_ID}
            onClick={() => setOpen(true)}
          >
            <Menu size={20} strokeWidth={1.75} />
          </IconButton>
          <ZluBrand />
          <Link
            to="/search"
            className={iconButtonClass({ size: "lg" })}
            aria-label={m.nav_search()}
            title={m.nav_search()}
          >
            <Search size={20} strokeWidth={1.75} />
          </Link>
        </div>
      </header>
      <Sheet
        open={open}
        onClose={close}
        side="left"
        as="aside"
        id={DRAWER_ID}
        aria-label={m.nav_menu_label()}
        className="zlu-drawer"
        backdropClassName="zlu-drawer-backdrop"
      >
        <div className="zlu-drawer-head">
          <ZluBrand />
          <IconButton size="lg" label={m.common_close()} onClick={close}>
            <X size={20} strokeWidth={1.75} />
          </IconButton>
        </div>
        <div className="zlu-drawer-body">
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
                  size={18}
                  strokeWidth={1.75}
                  aria-hidden="true"
                  className="zlu-drawer-icon"
                />
              );
            }}
          />
        </div>
      </Sheet>
    </>
  );
}
