import {
  Database,
  FileJson,
  SlidersHorizontal,
  Wrench,
  type LucideIcon,
} from "lucide-react";
import { lazy, type ComponentType } from "react";
import { SqlWordsTool } from "./builtin/sql-words/sql-words-tool";
import {
  DEFAULT_TOOL_ID,
  JSONL_ANALYZER_TOOL_ID,
  QUESTION_EDITOR_TOOL_ID,
  resolveToolMeta,
  TOOL_METAS,
  type ToolMeta,
} from "./tools-meta";

const JsonlAnalyzerTool = lazy(
  () => import("./builtin/jsonl-analyzer/jsonl-analyzer-tool"),
);
const QuestionEditorTool = lazy(
  () => import("./builtin/question-editor/question-editor-tool"),
);

export type ToolImplementation =
  | {
      kind: "component";
      Component: ComponentType<{ expanded?: boolean }>;
    }
  | {
      kind: "html";
      html?: string;
      src?: string;
      minHeight?: number;
    };

export interface ToolDefinition extends ToolMeta {
  icon: LucideIcon;
  implementation: ToolImplementation;
}

const IMPLEMENTATIONS: Record<
  string,
  { icon: LucideIcon; implementation: ToolImplementation }
> = {
  [DEFAULT_TOOL_ID]: {
    icon: Database,
    implementation: {
      kind: "component",
      Component: SqlWordsTool,
    },
  },
  [JSONL_ANALYZER_TOOL_ID]: {
    icon: FileJson,
    implementation: {
      kind: "component",
      Component: JsonlAnalyzerTool,
    },
  },
  [QUESTION_EDITOR_TOOL_ID]: {
    icon: SlidersHorizontal,
    implementation: {
      kind: "component",
      Component: QuestionEditorTool,
    },
  },
};

export const TOOLS_REGISTRY: ReadonlyArray<ToolDefinition> = TOOL_METAS.map(
  (meta) => {
    const entry = IMPLEMENTATIONS[meta.id];
    return {
      ...meta,
      icon: entry?.icon ?? Wrench,
      implementation: entry?.implementation ?? {
        kind: "html",
        html: "",
      },
    };
  },
);

export function resolveToolDefinition(
  id?: string | null,
  tools: ReadonlyArray<ToolDefinition> = TOOLS_REGISTRY,
): ToolDefinition | null {
  const meta = resolveToolMeta(id, tools);
  if (!meta) return null;
  return tools.find((tool) => tool.id === meta.id) ?? tools[0] ?? null;
}
