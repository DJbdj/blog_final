import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { siteDomainQuery } from "@/features/config/queries";
import { ToolsPage } from "@/features/tools/components/tools-page";
import { ToolsPageSkeleton } from "@/features/tools/components/tools-page-skeleton";
import {
  DEFAULT_TOOL_ID,
  isNonDefaultToolId,
  resolveToolMeta,
} from "@/features/tools/tools-meta";
import { toolsSearchSchema } from "@/features/tools/tools-search";
import { buildCanonicalUrl, canonicalLink } from "@/lib/seo";
import { m } from "@/paraglide/messages";

export const Route = createFileRoute("/_public/tools")({
  validateSearch: toolsSearchSchema,
  component: ToolsRouteComponent,
  pendingComponent: ToolsRouteSkeleton,
  loaderDeps: ({ search }) => ({
    tool: search.tool,
  }),
  loader: async ({ context, deps }) => {
    const domain = await context.queryClient.ensureQueryData(siteDomainQuery);
    const activeMeta = resolveToolMeta(deps.tool);
    const canonicalTool = isNonDefaultToolId(deps.tool) ? deps.tool : undefined;

    return {
      title: activeMeta
        ? `${activeMeta.title()} · ${m.tools_title()}`
        : m.tools_title(),
      description: activeMeta ? activeMeta.description() : m.tools_desc(),
      canonicalHref: buildCanonicalUrl(
        domain,
        "/tools",
        canonicalTool ? { tool: canonicalTool } : undefined,
      ),
    };
  },
  head: ({ loaderData }) => ({
    meta: [
      {
        title: loaderData?.title,
      },
      {
        name: "description",
        content: loaderData?.description,
      },
    ],
    links: [canonicalLink(loaderData?.canonicalHref ?? "/tools")],
  }),
});

function ToolsRouteComponent() {
  const search = Route.useSearch();
  const navigate = useNavigate({ from: Route.fullPath });

  const handleSelectTool = (toolId: string) => {
    void navigate({
      search: (prev) => ({
        ...prev,
        tool: toolId === DEFAULT_TOOL_ID ? undefined : toolId,
      }),
      replace: true,
    });
  };

  return (
    <ToolsPage selectedToolId={search.tool} onSelectTool={handleSelectTool} />
  );
}

function ToolsRouteSkeleton() {
  return <ToolsPageSkeleton />;
}
