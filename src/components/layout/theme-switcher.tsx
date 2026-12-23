import { ChevronDown, Palette } from "lucide-react";
import DropdownMenu from "@/components/ui/dropdown-menu";
import {
  useVisitorTheme,
  type VisitorThemeChoice,
} from "@/features/theme/components/visitor-theme-context";
import { BUILT_IN_THEME_IDS, isThemeId } from "@/features/theme/theme-ids";
import { BUILT_IN_THEME_NAMES } from "@/features/theme/theme-names";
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
  const currentThemeLabel = isThemeId(effectiveThemeId)
    ? BUILT_IN_THEME_NAMES[effectiveThemeId]()
    : effectiveThemeId;

  const options = [
    {
      value: "default",
      label: m.visitor_theme_site_default(),
    },
    ...BUILT_IN_THEME_IDS.map((id) => ({
      value: id,
      label: BUILT_IN_THEME_NAMES[id](),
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
              {currentThemeLabel}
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
