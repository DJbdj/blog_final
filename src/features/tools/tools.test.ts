// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { Wrench } from "lucide-react";
import { createElement } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { ThemeRecipeProvider } from "@/features/theme/components/theme-recipe";
import { DEFAULT_THEME_RECIPE } from "@/features/theme/theme-recipe";
import {
  buildToolThemeBridgeMarkup,
  formatToolThemeCss,
  injectToolThemeBridge,
  TOOL_THEME_MESSAGE_TYPE,
} from "./adapters/theme-bridge";
import {
  filterSqlWords,
  getSqlCategories,
  getSqlWords,
  resolveDialectKind,
} from "./builtin/sql-words/sql-words.parser";
import { ToolsPage } from "./components/tools-page";
import {
  DEFAULT_TOOL_ID,
  isNonDefaultToolId,
  resolveToolMeta,
  type ToolMeta,
} from "./tools-meta";
import type { ToolDefinition } from "./tools-registry";
import { toolsSearchSchema } from "./tools-search";

afterEach(() => {
  cleanup();
});

describe("SQL words dataset & parser", () => {
  it("parses all 115 SQL core & dialect words across 10 categories without loss", () => {
    const words = getSqlWords();
    expect(words).toHaveLength(115);
    expect(words[0]?.id).toBe(1);
    expect(words[0]?.word).toBe("SELECT");
    expect(words[0]?.phonetic).toBe("sɪˈlekt");
    expect(words[0]?.examples.length).toBeGreaterThan(0);
    expect(words[0]?.translation).not.toBe("");
    expect(words[0]?.extension).not.toBe("");
    expect(words[0]?.extension.startsWith("：")).toBe(false);

    expect(words[114]?.id).toBe(115);
    expect(words[114]?.word).toBe("SEQUENCE");

    // Every word from 1..115 is present in order with at least one SQL example.
    words.forEach((entry, index) => {
      expect(entry.id).toBe(index + 1);
      expect(entry.examples.length).toBeGreaterThan(0);
      expect(entry.translation).not.toBe("");
    });

    const categories = getSqlCategories(words);
    expect(categories).toHaveLength(10);
    expect(categories.reduce((sum, cat) => sum + cat.count, 0)).toBe(115);
  });

  it("classifies multi-database dialect tags and splits inline SQL comments", () => {
    const words = getSqlWords();
    const limitEntry = words.find((w) => w.word === "LIMIT");
    expect(limitEntry).toBeDefined();
    expect(limitEntry?.examples).toHaveLength(3);
    expect(limitEntry?.examples.map((e) => e.dialectKind)).toEqual([
      "mysql",
      "sqlserver",
      "oracle",
    ]);
    expect(limitEntry?.examples[0]?.code).toBe("SELECT * FROM users LIMIT 10;");
    expect(limitEntry?.examples[0]?.comment).toContain("前 10 行");

    expect(resolveDialectKind("通用")).toBe("default");
    expect(resolveDialectKind("MySQL/PG")).toBe("mysql");
    expect(resolveDialectKind("SQL Server")).toBe("sqlserver");
    expect(resolveDialectKind("Oracle 12c+")).toBe("oracle");
  });

  it("filters by keyword, meaning, dialect SQL, and category together", () => {
    const words = getSqlWords();
    const categories = getSqlCategories(words);

    const byKeyword = filterSqlWords(words, { query: "coalesce" });
    expect(byKeyword.some((w) => w.word === "COALESCE")).toBe(true);

    const byDialect = filterSqlWords(words, { query: "ROWNUM" });
    expect(byDialect.some((w) => w.word === "ROWNUM")).toBe(true);

    const ddlCategory = categories[4]!.full;
    const byCategory = filterSqlWords(words, { category: ddlCategory });
    expect(byCategory).toHaveLength(categories[4]!.count);
    expect(byCategory.every((w) => w.category === ddlCategory)).toBe(true);

    const combined = filterSqlWords(words, {
      query: "PRIMARY",
      category: ddlCategory,
    });
    expect(combined.length).toBeGreaterThan(0);
    expect(combined.every((w) => w.category === ddlCategory)).toBe(true);
  });
});

describe("tool metadata & search schema", () => {
  const SAMPLE_METAS: ReadonlyArray<ToolMeta> = [
    {
      id: "sql-words",
      title: () => "SQL",
      description: () => "SQL reference",
    },
    {
      id: "json-fmt",
      title: () => "JSON",
      description: () => "JSON formatter",
    },
  ];

  it("resolves the requested tool and falls back to the default tool", () => {
    expect(resolveToolMeta(undefined, SAMPLE_METAS)?.id).toBe(DEFAULT_TOOL_ID);
    expect(resolveToolMeta("json-fmt", SAMPLE_METAS)?.id).toBe("json-fmt");
    expect(resolveToolMeta("unknown", SAMPLE_METAS)?.id).toBe(DEFAULT_TOOL_ID);
    expect(resolveToolMeta("any", [])).toBeNull();
  });

  it("identifies non-default registered tool ids for edge cache keys", () => {
    expect(isNonDefaultToolId(undefined, SAMPLE_METAS)).toBe(false);
    expect(isNonDefaultToolId("sql-words", SAMPLE_METAS)).toBe(false);
    expect(isNonDefaultToolId("unknown", SAMPLE_METAS)).toBe(false);
    expect(isNonDefaultToolId("json-fmt", SAMPLE_METAS)).toBe(true);
  });

  it("parses search queries safely with zod/mini", () => {
    expect(toolsSearchSchema.parse({})).toEqual({});
    expect(toolsSearchSchema.parse({ tool: "sql-words" })).toEqual({
      tool: "sql-words",
    });
    expect(toolsSearchSchema.parse({ tool: 123 })).toEqual({
      tool: undefined,
    });
  });
});

describe("HTML tool theme bridge", () => {
  it("formats CSS tokens and injects the live theme bridge before </head>", () => {
    const css = formatToolThemeCss({
      "--tool-bg": "#111827",
      "--tool-accent": "#60a5fa",
    });
    expect(css).toContain("--tool-bg: #111827;");
    expect(css).toContain("--tool-accent: #60a5fa;");

    const markup = buildToolThemeBridgeMarkup({
      themeId: "zlu",
      colourScheme: "dark",
      tokens: { "--tool-accent": "#60a5fa" },
    });
    expect(markup).toContain('id="flare-tool-theme-vars"');
    expect(markup).toContain(TOOL_THEME_MESSAGE_TYPE);

    const injected = injectToolThemeBridge(
      "<!doctype html><html><head><title>Demo</title></head><body>Hi</body></html>",
      { themeId: "klu", colourScheme: "dark" },
    );
    expect(injected.indexOf("flare-tool-theme-bridge")).toBeLessThan(
      injected.indexOf("</head>"),
    );
  });
});

describe("ToolsPage interaction", () => {
  it("renders the SQL tool, filters entries on search, and switches tools", () => {
    const onSelectTool = vi.fn();
    render(
      createElement(ThemeRecipeProvider, {
        recipe: DEFAULT_THEME_RECIPE,
        children: createElement(ToolsPage, { onSelectTool }),
      }),
    );

    expect(screen.getAllByText("SELECT").length).toBeGreaterThan(0);

    const searchInput = screen.getByRole("searchbox");
    fireEvent.change(searchInput, { target: { value: "TRUNCATE" } });
    expect(screen.getAllByText("TRUNCATE").length).toBeGreaterThan(0);

    // Clicking a row selects that keyword in the detail panel.
    fireEvent.change(searchInput, { target: { value: "" } });
    const whereCell = screen.getByText("WHERE");
    fireEvent.click(whereCell.closest("tr")!);
    expect(screen.getByText("[weər]")).toBeDefined();

    // Clicking the expand button mounts a fullscreen modal dialog.
    window.matchMedia ??= (query: string) =>
      ({
        matches: false,
        media: query,
        onchange: null,
        addListener: () => {},
        removeListener: () => {},
        addEventListener: () => {},
        removeEventListener: () => {},
        dispatchEvent: () => false,
      }) as MediaQueryList;
    HTMLDialogElement.prototype.showModal ??= function showModal() {
      this.setAttribute("open", "");
    };
    HTMLDialogElement.prototype.close ??= function close() {
      this.removeAttribute("open");
    };
    const expandBtn =
      document.querySelector<HTMLButtonElement>(".tools-expand-btn");
    expect(expandBtn).not.toBeNull();
    fireEvent.click(expandBtn!);
    const fullscreenDialog = document.querySelector(
      "dialog.fuwari-modal-fullscreen",
    );
    expect(fullscreenDialog).not.toBeNull();
    expect(
      fullscreenDialog?.querySelector('[data-expanded="true"]'),
    ).not.toBeNull();
  });

  it("hosts an embedded HTML tool via HtmlToolFrame with bridged srcDoc", () => {
    const customHtmlTool: ToolDefinition = {
      id: "html-demo",
      title: () => "HTML Demo Tool",
      description: () => "Embedded HTML tool",
      icon: Wrench,
      implementation: {
        kind: "html",
        html: "<!doctype html><html><head></head><body><div>Demo</div></body></html>",
      },
    };

    const { container } = render(
      createElement(ThemeRecipeProvider, {
        recipe: DEFAULT_THEME_RECIPE,
        themeId: "zlu",
        children: createElement(ToolsPage, {
          tools: [customHtmlTool],
          selectedToolId: "html-demo",
        }),
      }),
    );

    const iframe = container.querySelector("iframe");
    expect(iframe).not.toBeNull();
    expect(iframe?.getAttribute("title")).toBe("HTML Demo Tool");
    expect(iframe?.getAttribute("srcdoc")).toContain("flare-tool-theme-bridge");
  });
});
