import type { JSONContent } from "@tiptap/core";
import { parsePastedMarkdown } from "@/features/posts/editor/extensions/markdown-paste/parse-markdown";

export interface ImportedMarkdownPost {
  title?: string;
  summary?: string;
  doc: JSONContent;
  localImageCount: number;
}

const FRONTMATTER_RE = /^---\r?\n([\s\S]*?)\r?\n---\r?\n?/;

function unquoteYamlValue(raw: string): string {
  const trimmed = raw.trim();
  if (
    (trimmed.startsWith('"') && trimmed.endsWith('"')) ||
    (trimmed.startsWith("'") && trimmed.endsWith("'"))
  ) {
    return trimmed.slice(1, -1).trim();
  }
  return trimmed;
}

function parseFrontmatter(raw: string): {
  title?: string;
  summary?: string;
  body: string;
} {
  const match = FRONTMATTER_RE.exec(raw);
  if (!match) return { body: raw };

  let title: string | undefined;
  let summary: string | undefined;
  const block = match[1] ?? "";

  for (const line of block.split(/\r?\n/)) {
    const colon = line.indexOf(":");
    if (colon <= 0) continue;
    const key = line.slice(0, colon).trim().toLowerCase();
    const value = unquoteYamlValue(line.slice(colon + 1));
    if (!value) continue;
    if (key === "title" && !title) {
      title = value;
    } else if ((key === "summary" || key === "description") && !summary) {
      summary = value;
    }
  }

  return {
    title,
    summary,
    body: raw.slice(match[0].length),
  };
}

/**
 * Parses a `.md` / `.markdown` file into a TipTap document plus optional
 * frontmatter title/summary, reusing the editor's Markdown parser.
 */
export function parseMarkdownFile(
  raw: string,
  fileName?: string,
): ImportedMarkdownPost {
  const { title: fmTitle, summary, body } = parseFrontmatter(raw);
  const { content, localImageCount } = parsePastedMarkdown(body);
  const fallbackTitle = fileName
    ? fileName.replace(/\.(?:md|markdown)$/i, "").trim() || undefined
    : undefined;

  return {
    title: fmTitle ?? fallbackTitle,
    summary,
    doc: {
      type: "doc",
      content: content.length > 0 ? content : [{ type: "paragraph" }],
    },
    localImageCount,
  };
}
