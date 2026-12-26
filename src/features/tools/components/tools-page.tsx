import { Maximize2 } from "lucide-react";
import { Suspense, useState } from "react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/empty-state";
import { FuwariModal } from "@/components/ui/fuwari-modal";
import { Skeleton } from "@/components/ui/skeleton";
import { useThemeRecipe } from "@/features/theme/components/theme-recipe";
import { m } from "@/paraglide/messages";
import {
  resolveToolDefinition,
  TOOLS_REGISTRY,
  type ToolDefinition,
} from "../tools-registry";
import { HtmlToolFrame } from "./html-tool-frame";
import "../styles/tool-theme.css";
import "./tools-page.css";

export interface ToolsPageProps {
  selectedToolId?: string;
  onSelectTool?: (toolId: string) => void;
  tools?: ReadonlyArray<ToolDefinition>;
}

function ToolSurfaceFallback() {
  return (
    <div className="space-y-3 py-2" aria-busy="true">
      <Skeleton className="h-11 w-full rounded-xl" />
      <Skeleton className="h-44 w-full rounded-xl" />
      <Skeleton className="h-56 w-full rounded-xl" />
    </div>
  );
}

function ToolSurface({
  tool,
  expanded = false,
}: {
  tool: ToolDefinition;
  expanded?: boolean;
}) {
  const { implementation } = tool;
  if (implementation.kind === "component") {
    const { Component } = implementation;
    return (
      <Suspense fallback={<ToolSurfaceFallback />}>
        <Component expanded={expanded} />
      </Suspense>
    );
  }
  return (
    <HtmlToolFrame
      title={tool.title()}
      html={implementation.html}
      src={implementation.src}
      minHeight={implementation.minHeight}
      expanded={expanded}
    />
  );
}

export function ToolsPage({
  selectedToolId,
  onSelectTool,
  tools = TOOLS_REGISTRY,
}: ToolsPageProps) {
  const { headingAccent } = useThemeRecipe();
  const activeTool = resolveToolDefinition(selectedToolId, tools);
  const [expanded, setExpanded] = useState(false);
  const [modalMounted, setModalMounted] = useState(false);

  const openExpanded = () => {
    setModalMounted(true);
    setExpanded(true);
  };

  return (
    <section className="tools-page fuwari-card-base fuwari-card-panel fuwari-content-enter">
      <header
        className="tools-heading"
        data-accent={headingAccent === "off" ? "off" : undefined}
      >
        <h1>{m.tools_title()}</h1>
        {activeTool ? (
          <Button
            variant="regular"
            size="md"
            icon={<Maximize2 size={15} />}
            className="tools-expand-btn"
            onClick={openExpanded}
          >
            {m.tools_expand()}
          </Button>
        ) : null}
        <p>{m.tools_desc()}</p>
      </header>

      {activeTool ? (
        <>
          <nav className="tools-switcher" aria-label={m.tools_switcher_label()}>
            {tools.map((tool) => {
              const Icon = tool.icon;
              const isActive = tool.id === activeTool.id;
              return (
                <Button
                  key={tool.id}
                  variant="regular"
                  size="md"
                  icon={<Icon size={16} />}
                  aria-pressed={isActive}
                  data-active={isActive ? "true" : undefined}
                  className="tools-switcher-item"
                  onClick={() => onSelectTool?.(tool.id)}
                >
                  <span>{tool.title()}</span>
                  {tool.badge ? (
                    <Badge size="sm" tone={isActive ? "primary" : "neutral"}>
                      {tool.badge()}
                    </Badge>
                  ) : null}
                </Button>
              );
            })}
          </nav>

          <div className="tools-active-meta">
            <div className="tools-active-title-row">
              <span className="tools-active-icon" aria-hidden="true">
                <activeTool.icon size={16} />
              </span>
              <h2 className="tools-active-name">{activeTool.title()}</h2>
              {activeTool.badge ? (
                <Badge size="sm" tone="primary">
                  {activeTool.badge()}
                </Badge>
              ) : null}
            </div>
            <p className="tools-active-desc">{activeTool.description()}</p>
          </div>

          <div className="tool-workspace-frame">
            <ToolSurface tool={activeTool} />
          </div>

          {modalMounted ? (
            <FuwariModal
              open={expanded}
              onClose={() => setExpanded(false)}
              title={activeTool.title()}
              className="fuwari-modal-fullscreen"
            >
              <div className="tool-workspace-frame tools-modal-body">
                <ToolSurface tool={activeTool} expanded />
              </div>
            </FuwariModal>
          ) : null}
        </>
      ) : (
        <div className="pt-6">
          <EmptyState description={m.tools_empty()} />
        </div>
      )}
    </section>
  );
}
