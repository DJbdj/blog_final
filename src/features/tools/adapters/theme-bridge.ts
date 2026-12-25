import type { ColourScheme } from "@/components/common/colour-scheme-provider";

/**
 * Standardized CSS custom properties exposed to both built-in React tools and
 * embedded standalone HTML tools (`--tool-*`).
 */
export const TOOL_THEME_TOKEN_NAMES = [
  "--tool-bg",
  "--tool-surface",
  "--tool-raised",
  "--tool-code-bg",
  "--tool-accent",
  "--tool-solid-bg",
  "--tool-solid-bg-hover",
  "--tool-tonal-bg",
  "--tool-tonal-bg-hover",
  "--tool-tonal-bg-active",
  "--tool-tonal-fg",
  "--tool-hover-bg",
  "--tool-active-bg",
  "--tool-fg",
  "--tool-fg-muted",
  "--tool-fg-subtle",
  "--tool-fg-faint",
  "--tool-border",
  "--tool-border-soft",
  "--tool-radius",
  "--tool-control-radius",
  "--tool-chip-radius",
  "--tool-heading-font",
  "--tool-body-font",
  "--tool-mono-font",
  "--tool-success-fg",
  "--tool-success-bg",
  "--tool-warning-fg",
  "--tool-warning-bg",
  "--tool-danger-fg",
  "--tool-danger-bg",
] as const;

export type ToolThemeTokenName = (typeof TOOL_THEME_TOKEN_NAMES)[number];

export interface ToolThemeSnapshot {
  themeId: string;
  colourScheme: ColourScheme;
  tokens: Partial<Record<ToolThemeTokenName, string>>;
}

export interface ToolThemeMessage {
  type: "flare-tool:theme";
  payload: ToolThemeSnapshot;
}

export const TOOL_THEME_MESSAGE_TYPE = "flare-tool:theme" as const;

/** Reads resolved `--tool-*` computed values from a `.tool-surface-root` host. */
export function readToolThemeSnapshot(
  element: Element,
  themeId: string,
  colourScheme: ColourScheme,
): ToolThemeSnapshot {
  const computed = getComputedStyle(element);
  const tokens: Partial<Record<ToolThemeTokenName, string>> = {};
  for (const name of TOOL_THEME_TOKEN_NAMES) {
    const value = computed.getPropertyValue(name).trim();
    if (value) tokens[name] = value;
  }
  return { themeId, colourScheme, tokens };
}

/** Formats a snapshot's tokens into a `:root { ... }` CSS declaration block. */
export function formatToolThemeCss(
  tokens: Partial<Record<ToolThemeTokenName, string>>,
): string {
  const declarations = TOOL_THEME_TOKEN_NAMES.flatMap((name) => {
    const value = tokens[name]?.trim();
    if (!value || /[{}]/.test(value)) return [];
    return [`  ${name}: ${value};`];
  });
  return `:root {\n${declarations.join("\n")}\n}`;
}

/**
 * Builds the `<style>` + message-listener `<script>` snippet injected into
 * standalone HTML tools so they inherit `--tool-*` variables, `data-theme`,
 * and `.light` / `.dark` classes and update live on `postMessage`.
 */
export function buildToolThemeBridgeMarkup(
  snapshot?: Partial<ToolThemeSnapshot>,
): string {
  const css = formatToolThemeCss(snapshot?.tokens ?? {});
  const initialScheme = snapshot?.colourScheme === "dark" ? "dark" : "light";
  const initialTheme = snapshot?.themeId ?? "default";

  const runtimeScript = `(function(){
  var root = document.documentElement;
  root.classList.remove("light", "dark");
  root.classList.add(${JSON.stringify(initialScheme)});
  root.dataset.theme = ${JSON.stringify(initialTheme)};
  root.dataset.colourScheme = ${JSON.stringify(initialScheme)};
  function apply(payload) {
    if (!payload || typeof payload !== "object") return;
    var scheme = payload.colourScheme === "dark" ? "dark" : "light";
    root.classList.remove("light", "dark");
    root.classList.add(scheme);
    root.dataset.colourScheme = scheme;
    if (typeof payload.themeId === "string") {
      root.dataset.theme = payload.themeId;
    }
    var tokens = payload.tokens;
    if (tokens && typeof tokens === "object") {
      var keys = Object.keys(tokens);
      for (var i = 0; i < keys.length; i++) {
        var key = keys[i];
        if (key.indexOf("--tool-") === 0 && typeof tokens[key] === "string") {
          root.style.setProperty(key, tokens[key]);
        }
      }
    }
    window.FLARE_TOOL_THEME = payload;
    window.dispatchEvent(new CustomEvent(${JSON.stringify(TOOL_THEME_MESSAGE_TYPE)}, { detail: payload }));
  }
  window.addEventListener("message", function(event) {
    if (event.data && event.data.type === ${JSON.stringify(TOOL_THEME_MESSAGE_TYPE)}) {
      apply(event.data.payload);
    }
  });
})();`;

  return `<style id="flare-tool-theme-vars">\n${css}\n</style>\n<script id="flare-tool-theme-bridge">${runtimeScript}</script>`;
}

/** Injects the theme bridge right before `</head>` (or at the start of the HTML). */
export function injectToolThemeBridge(
  rawHtml: string,
  snapshot?: Partial<ToolThemeSnapshot>,
): string {
  const bridge = buildToolThemeBridgeMarkup(snapshot);
  const headClose = /<\/head>/i.exec(rawHtml);
  if (headClose && headClose.index !== undefined) {
    return `${rawHtml.slice(0, headClose.index)}${bridge}\n${rawHtml.slice(headClose.index)}`;
  }
  return `${bridge}\n${rawHtml}`;
}
