import { ChevronDown, Palette } from "lucide-react";
import DropdownMenu from "@/components/ui/dropdown-menu";
import { isThemeId } from "@/features/theme/theme-ids";
import { selectTheme, THEMES } from "@/features/theme/themes";
import {
  useVisitorTheme,
  type VisitorThemeChoice,
} from "@/features/theme/components/visitor-theme-provider";
import { cn } from "@/lib/utils";
import { m } from "@/paraglide/messages";

export function ThemeSwitcher({
  className,
  showLabel = false,
}: {
  className?: string;
  showLabel?: boolean;
}) {
  const { visitorThemeId, effectiveThemeId, setVisitorTheme } =
    useVisitorTheme();
  const currentValue: VisitorThemeChoice = visitorThemeId ?? "default";
  const currentTheme = selectTheme(effectiveThemeId);

  const options = [
    {
      value: "default",
      label: m.visitor_theme_site_default(),
    },
    ...THEMES.map((theme) => ({
      value: theme.id,
      label: theme.name(),
    })),
  ];

  return (
    <DropdownMenu
      value={currentValue}
      options={options}
      onChange={(next) => {
        if (next === "default") {
          setVisitorTheme("default");
        } else if (isThemeId(next)) {
          setVisitorTheme(next);
        }
      }}
      ariaLabel={m.visitor_theme_switch_label()}
      triggerClassName={cn("group", className)}
      trigger={
        <>
          <Palette
            size={showLabel ? 15 : 17}
            strokeWidth={1.6}
            className="transition-transform group-hover:scale-110"
          />
          {showLabel ? (
            <span className="ml-1.5 text-xs font-medium truncate max-w-24">
              {currentTheme.name()}
            </span>
          ) : null}
          <ChevronDown
            size={12}
            className="ml-1 opacity-70 transition-transform duration-200 group-aria-expanded:rotate-180"
          />
        </>
      }
    />
  );
}
