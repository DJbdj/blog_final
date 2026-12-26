import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { ColourScheme } from "@/components/common/colour-scheme-provider";
import { useThemeId } from "@/features/theme/components/theme-recipe";
import {
  injectToolThemeBridge,
  readToolThemeSnapshot,
  TOOL_THEME_MESSAGE_TYPE,
  type ToolThemeMessage,
  type ToolThemeSnapshot,
} from "../adapters/theme-bridge";

function readDocumentColourScheme(): ColourScheme {
  if (typeof document === "undefined") return "light";
  return document.documentElement.classList.contains("dark") ? "dark" : "light";
}

function readDocumentThemeId(fallback: string | null): string {
  if (typeof document !== "undefined") {
    const attr = document.documentElement.dataset.theme;
    if (attr) return attr;
  }
  return fallback ?? "default";
}

export interface HtmlToolFrameProps {
  title: string;
  html?: string;
  src?: string;
  minHeight?: number;
  expanded?: boolean;
}

/**
 * Sandboxed host for standalone HTML tools. Injects and live-syncs the site's
 * `--tool-*` theme tokens and light/dark Colour Scheme into the embedded frame.
 */
export function HtmlToolFrame({
  title,
  html,
  src,
  minHeight = 680,
  expanded = false,
}: HtmlToolFrameProps) {
  const contextThemeId = useThemeId();
  const hostRef = useRef<HTMLDivElement>(null);
  const frameRef = useRef<HTMLIFrameElement>(null);
  const [initialSnapshot, setInitialSnapshot] = useState<
    ToolThemeSnapshot | undefined
  >(undefined);

  const collectSnapshot = useCallback((): ToolThemeSnapshot | null => {
    const host = hostRef.current;
    if (!host) return null;
    return readToolThemeSnapshot(
      host,
      readDocumentThemeId(contextThemeId),
      readDocumentColourScheme(),
    );
  }, [contextThemeId]);

  const pushThemeToFrame = useCallback(() => {
    const snapshot = collectSnapshot();
    const targetWindow = frameRef.current?.contentWindow;
    if (!snapshot || !targetWindow) return;
    const message: ToolThemeMessage = {
      type: TOOL_THEME_MESSAGE_TYPE,
      payload: snapshot,
    };
    targetWindow.postMessage(message, "*");
  }, [collectSnapshot]);

  useEffect(() => {
    const snapshot = collectSnapshot();
    if (snapshot) {
      setInitialSnapshot((prev) => prev ?? snapshot);
    }
    pushThemeToFrame();

    if (typeof MutationObserver === "undefined") return;
    const observer = new MutationObserver(() => {
      pushThemeToFrame();
    });
    observer.observe(document.documentElement, {
      attributes: true,
      attributeFilter: ["class", "style", "data-theme"],
    });
    return () => observer.disconnect();
  }, [collectSnapshot, pushThemeToFrame]);

  const bridgedDoc = useMemo(() => {
    if (!html) return undefined;
    return injectToolThemeBridge(html, initialSnapshot);
  }, [html, initialSnapshot]);

  return (
    <div
      ref={hostRef}
      className="tool-surface-root"
      data-expanded={expanded ? "true" : undefined}
    >
      <iframe
        ref={frameRef}
        title={title}
        src={bridgedDoc ? undefined : src}
        srcDoc={bridgedDoc}
        sandbox="allow-scripts allow-same-origin"
        className="tool-html-iframe"
        style={expanded ? undefined : { minHeight: `${minHeight}px` }}
        onLoad={pushThemeToFrame}
      />
    </div>
  );
}
