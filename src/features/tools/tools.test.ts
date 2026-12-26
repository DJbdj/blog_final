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
  ERROR_FILTER_VALUE,
  filterAndSortJsonlRecords,
  formatDuration,
  formatSizeMb,
  parseJsonlResults,
  resolveVerdictTone,
  SAMPLE_JSONL_RESULTS,
  summarizeJsonlResults,
} from "./builtin/jsonl-analyzer/jsonl-analyzer.parser";
import { JsonlAnalyzerTool } from "./builtin/jsonl-analyzer/jsonl-analyzer-tool";
import {
  analyzeQuestions,
  parseQuestionsYaml,
  SAMPLE_QUESTIONS_YAML,
  serializeQuestionsYaml,
  validateQuestions,
} from "./builtin/question-editor/question-editor.yaml";
import { QuestionEditorTool } from "./builtin/question-editor/question-editor-tool";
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
  JSONL_ANALYZER_TOOL_ID,
  QUESTION_EDITOR_TOOL_ID,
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

  it("registers JSONL analyzer and Question editor in default metadata", () => {
    expect(isNonDefaultToolId(JSONL_ANALYZER_TOOL_ID)).toBe(true);
    expect(isNonDefaultToolId(QUESTION_EDITOR_TOOL_ID)).toBe(true);
    expect(resolveToolMeta(JSONL_ANALYZER_TOOL_ID)?.id).toBe(
      JSONL_ANALYZER_TOOL_ID,
    );
    expect(resolveToolMeta(QUESTION_EDITOR_TOOL_ID)?.id).toBe(
      QUESTION_EDITOR_TOOL_ID,
    );
  });
});

describe("JSONL results analyzer parser & UI", () => {
  it("parses results.jsonl records, handles malformed lines, and summarizes metrics", () => {
    const withErrorLine = `${SAMPLE_JSONL_RESULTS}\nnot valid json\n{"key":"err1","path":"/tmp/bad.mp4","status":"error","error":"decode failed","size_mb":12.5,"verdict":"DROP"}`;
    const parsed = parseJsonlResults(withErrorLine);

    expect(parsed.errors).toHaveLength(1);
    expect(parsed.errors[0]?.lineNumber).toBe(3);
    expect(parsed.records).toHaveLength(3);

    const first = parsed.records[0]!;
    expect(first.fileName).toBe("(new)Video1(2).mp4");
    expect(first.directory).toBe("/content/drive/MyDrive/HDD备份/010.1");
    expect(first.scorePct).toBe(62.56);
    expect(first.verdict).toBe("REVIEW");
    expect(first.dimensions).toHaveLength(5);

    const quality = first.dimensions.find((d) => d.key === "quality");
    expect(quality?.kind).toBe("score");
    expect(quality?.maxScore).toBe(3);
    expect(quality?.levels).toHaveLength(4);
    expect(quality?.levels[2]?.legend).toContain("Good:");

    const watermark = first.dimensions.find((d) => d.key === "has_watermark");
    expect(watermark?.kind).toBe("noul");
    expect(watermark?.weight).toBe(-12);
    expect(watermark?.contribution).toBeCloseTo(0.1171 * -12, 3);

    const summary = summarizeJsonlResults(parsed.records);
    expect(summary.total).toBe(3);
    expect(summary.okCount).toBe(2);
    expect(summary.errorCount).toBe(1);
    expect(summary.avgScorePct).toBeCloseTo((62.56 + 61.83) / 2, 2);
    expect(summary.dimensions).toHaveLength(5);

    const errorsOnly = filterAndSortJsonlRecords(parsed.records, {
      verdict: ERROR_FILTER_VALUE,
    });
    expect(errorsOnly).toHaveLength(1);
    expect(errorsOnly[0]?.fileName).toBe("bad.mp4");

    const sortedByDuration = filterAndSortJsonlRecords(parsed.records, {
      sort: "duration_desc",
    });
    expect(sortedByDuration[0]?.fileName).toBe("video_2025-10-01_14-52-19.mp4");

    expect(formatDuration(254.333)).toBe("04:14");
    expect(formatSizeMb(2048)).toBe("2.00 GB");
    expect(resolveVerdictTone("KEEP")).toBe("success");
    expect(resolveVerdictTone("REVIEW")).toBe("warning");
    expect(resolveVerdictTone("DROP")).toBe("danger");
  });

  it("loads sample JSONL in UI, filters records, and toggles raw JSON", () => {
    render(createElement(JsonlAnalyzerTool));

    const loadSampleBtn = screen.getByRole("button", {
      name: /加载示例数据|Load sample/i,
    });
    fireEvent.click(loadSampleBtn);

    expect(screen.getAllByText("(new)Video1(2).mp4").length).toBeGreaterThan(0);
    expect(
      screen.getAllByText("video_2025-10-01_14-52-19.mp4").length,
    ).toBeGreaterThan(0);

    const searchBox = screen.getByRole("searchbox");
    fireEvent.change(searchBox, { target: { value: "2025-10-01" } });
    expect(screen.queryByText("(new)Video1(2).mp4")).toBeNull();
    expect(
      screen.getAllByText("video_2025-10-01_14-52-19.mp4").length,
    ).toBeGreaterThan(0);

    const rawToggleBtn = screen.getByRole("button", {
      name: /查看原始 JSON|Show raw JSON/i,
    });
    fireEvent.click(rawToggleBtn);
    expect(document.querySelector(".jsonl-raw-pre")?.textContent).toContain(
      "07b79fcd13c92700649bc5e8e6d9810b522077a0",
    );
  });
});

describe("Question YAML editor parser, serializer & UI", () => {
  it("parses PyYAML questions.yaml with indentless sequences & multiline scalars and round-trips losslessly", () => {
    const doc = parseQuestionsYaml(SAMPLE_QUESTIONS_YAML);
    expect(doc.questions).toHaveLength(5);

    const watermark = doc.questions[0]!;
    expect(watermark.key).toBe("has_watermark");
    expect(watermark.type).toBe("bool");
    expect(watermark.weight).toBe(-12);
    expect(watermark.instructions).toBe(
      "Does a persistent, clearly visible watermark, channel logo, or station identification code appear for most of the video?",
    );
    expect(watermark.boolCriteria.true_description).toBe(
      "A fixed watermark, logo, or channel code is visible for most of the runtime.",
    );
    expect(watermark.boolCriteria.false_description).toBe(
      "No persistent watermark; at most brief, partial, or easily missed markings.",
    );

    const quality = doc.questions[4]!;
    expect(quality.key).toBe("quality");
    expect(quality.type).toBe("score");
    expect(quality.weight).toBe(15);
    expect(quality.scoreCriteria).toHaveLength(4);
    expect(quality.scoreCriteria[0]).toBe(
      "Poor: blurry, dark, or shaky throughout.",
    );
    expect(quality.scoreCriteria[1]).toBe(
      "Fair: mostly watchable but with noticeable flaws such as compression artifacts, occasional blur, or poor lighting.",
    );

    const analysis = analyzeQuestions(doc.questions);
    expect(analysis.total).toBe(5);
    expect(analysis.boolCount).toBe(4);
    expect(analysis.scoreCount).toBe(1);
    expect(analysis.positiveWeightSum).toBe(40);
    expect(analysis.negativeWeightSum).toBe(-18);
    expect(analysis.totalAbsWeight).toBe(58);
    expect(validateQuestions(doc.questions)).toHaveLength(0);

    // Round-trip serialize -> re-parse produces identical semantic data.
    const exported = serializeQuestionsYaml(doc);
    const reparsed = parseQuestionsYaml(exported);
    expect(reparsed.questions.map((q) => q.key)).toEqual(
      doc.questions.map((q) => q.key),
    );
    expect(reparsed.questions[4]?.scoreCriteria).toEqual(
      doc.questions[4]?.scoreCriteria,
    );
    expect(reparsed.questions[0]?.boolCriteria).toEqual(
      doc.questions[0]?.boolCriteria,
    );
  });

  it("detects validation issues such as duplicate keys and missing criteria", () => {
    const doc = parseQuestionsYaml(SAMPLE_QUESTIONS_YAML);
    doc.questions[1]!.key = "has_watermark";
    doc.questions[2]!.weight = 0;
    doc.questions[2]!.weightText = "0";
    doc.questions[3]!.instructions = "";

    const issues = validateQuestions(doc.questions);
    expect(issues.some((i) => i.code === "duplicate_key")).toBe(true);
    expect(issues.some((i) => i.code === "zero_weight")).toBe(true);
    expect(issues.some((i) => i.code === "empty_instructions")).toBe(true);
  });

  it("loads sample YAML, edits a question online, syncs YAML source, and triggers download export", () => {
    render(createElement(QuestionEditorTool));

    const loadSampleBtn = screen.getByRole("button", {
      name: /加载示例配置|Load sample/i,
    });
    fireEvent.click(loadSampleBtn);

    const keyInput = document.getElementById(
      "qedit-field-key",
    ) as HTMLInputElement;
    expect(keyInput).not.toBeNull();
    expect(keyInput.value).toBe("has_watermark");

    fireEvent.change(keyInput, { target: { value: "watermark_flag" } });

    // Switch to YAML source tab and verify live serialization updated.
    const yamlTab = screen.getByRole("radio", {
      name: /YAML 源码|YAML source/i,
    });
    fireEvent.click(yamlTab);
    const textarea = document.querySelector<HTMLTextAreaElement>(
      ".qedit-yaml-textarea",
    );
    expect(textarea?.value).toContain("- key: watermark_flag");

    // Verify export calls Blob URL lifecycle cleanly.
    const createUrl = vi
      .spyOn(URL, "createObjectURL")
      .mockReturnValue("blob:mock-yaml");
    const revokeUrl = vi
      .spyOn(URL, "revokeObjectURL")
      .mockImplementation(() => {});
    const clickSpy = vi
      .spyOn(HTMLAnchorElement.prototype, "click")
      .mockImplementation(() => {});

    const exportBtn = screen.getByRole("button", {
      name: /导出保存|Export YAML/i,
    });
    fireEvent.click(exportBtn);

    expect(createUrl).toHaveBeenCalledTimes(1);
    expect(clickSpy).toHaveBeenCalledTimes(1);
    expect(revokeUrl).toHaveBeenCalledWith("blob:mock-yaml");

    createUrl.mockRestore();
    revokeUrl.mockRestore();
    clickSpy.mockRestore();
  });
});
