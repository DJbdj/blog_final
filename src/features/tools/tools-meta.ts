import { m } from "@/paraglide/messages";

export interface ToolMeta {
  id: string;
  title: () => string;
  description: () => string;
  badge?: () => string;
}

export const DEFAULT_TOOL_ID = "sql-words";
export const JSONL_ANALYZER_TOOL_ID = "jsonl-analyzer";
export const QUESTION_EDITOR_TOOL_ID = "question-editor";

export const TOOL_METAS: ReadonlyArray<ToolMeta> = [
  {
    id: DEFAULT_TOOL_ID,
    title: m.tools_sql_words_title,
    description: m.tools_sql_words_desc,
    badge: m.tools_sql_words_badge,
  },
  {
    id: JSONL_ANALYZER_TOOL_ID,
    title: m.tools_jsonl_title,
    description: m.tools_jsonl_desc,
    badge: m.tools_jsonl_badge,
  },
  {
    id: QUESTION_EDITOR_TOOL_ID,
    title: m.tools_question_title,
    description: m.tools_question_desc,
    badge: m.tools_question_badge,
  },
];

/**
 * Resolves the requested tool metadata, falling back to the first registered
 * tool when no id is given or the id is unknown.
 */
export function resolveToolMeta(
  id?: string | null,
  tools: ReadonlyArray<ToolMeta> = TOOL_METAS,
): ToolMeta | null {
  if (tools.length === 0) return null;
  if (!id) return tools[0] ?? null;
  return tools.find((tool) => tool.id === id) ?? tools[0] ?? null;
}

/**
 * True only for a known tool id other than the default one, so edge cache keys
 * keep `/tools` canonical for the default tool and ignore unknown parameters.
 */
export function isNonDefaultToolId(
  id?: string | null,
  tools: ReadonlyArray<ToolMeta> = TOOL_METAS,
): id is string {
  if (!id || tools.length === 0) return false;
  const defaultId = tools[0]?.id;
  return id !== defaultId && tools.some((tool) => tool.id === id);
}
