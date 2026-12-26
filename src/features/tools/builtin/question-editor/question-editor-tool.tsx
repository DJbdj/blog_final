import {
  AlertTriangle,
  ArrowDown,
  ArrowUp,
  CheckCircle2,
  CopyPlus,
  Download,
  FileCode2,
  FilePlus2,
  FileUp,
  Plus,
  RotateCcw,
  Sparkles,
  Trash2,
} from "lucide-react";
import { type ChangeEvent, useMemo, useRef, useState } from "react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Callout } from "@/components/ui/callout";
import { CopyButton } from "@/components/ui/copy-button";
import { EmptyState } from "@/components/ui/empty-state";
import { IconButton } from "@/components/ui/icon-button";
import { Input, Textarea } from "@/components/ui/input";
import { SearchField } from "@/components/ui/search-field";
import { SegmentedControl } from "@/components/ui/segmented-control";
import { useExternalFileDrop } from "@/hooks/use-external-file-drop";
import { m } from "@/paraglide/messages";
import {
  analyzeQuestions,
  createEmptyQuestion,
  createQuestionId,
  parseQuestionsYaml,
  type QuestionDocument,
  type QuestionItem,
  type QuestionType,
  type QuestionValidationIssue,
  SAMPLE_QUESTIONS_YAML,
  serializeQuestionsYaml,
  validateQuestions,
} from "./question-editor.yaml";
import "./question-editor-tool.css";

export interface QuestionEditorToolProps {
  expanded?: boolean;
}

type EditorMode = "visual" | "yaml";

function formatSignedWeight(value: number): string {
  if (!Number.isFinite(value)) return "0";
  return value > 0 ? `+${value}` : String(value);
}

function formatIssueMessage(issue: QuestionValidationIssue): string {
  switch (issue.code) {
    case "empty_key":
      return m.tools_question_issue_empty_key({ index: issue.questionIndex });
    case "duplicate_key":
      return m.tools_question_issue_duplicate_key({ key: issue.questionKey });
    case "invalid_weight":
      return m.tools_question_issue_invalid_weight({ key: issue.questionKey });
    case "zero_weight":
      return m.tools_question_issue_zero_weight({ key: issue.questionKey });
    case "empty_instructions":
      return m.tools_question_issue_empty_instructions({
        key: issue.questionKey,
      });
    case "empty_bool_criteria":
      return m.tools_question_issue_empty_bool_criteria({
        key: issue.questionKey,
      });
    case "min_score_criteria":
      return m.tools_question_issue_min_score_criteria({
        key: issue.questionKey,
      });
    case "empty_score_level":
      return m.tools_question_issue_empty_score_level({
        key: issue.questionKey,
      });
    default:
      return issue.code satisfies never;
  }
}

export function QuestionEditorTool({
  expanded = false,
}: QuestionEditorToolProps) {
  const [doc, setDoc] = useState<QuestionDocument | null>(null);
  const [fileName, setFileName] = useState<string>("questions.yaml");
  const [baselineYaml, setBaselineYaml] = useState<string>("");
  const [parseError, setParseError] = useState<string | null>(null);

  const [mode, setMode] = useState<EditorMode>("visual");
  const [searchQuery, setSearchQuery] = useState("");
  const [selectedId, setSelectedId] = useState<string | null>(null);

  // Local draft when editing directly inside the YAML source tab.
  const [yamlDraft, setYamlDraft] = useState<string>("");
  const [yamlDraftDirty, setYamlDraftDirty] = useState(false);
  const [yamlAppliedNotice, setYamlAppliedNotice] = useState(false);

  const fileInputRef = useRef<HTMLInputElement>(null);

  const serializedYaml = useMemo(
    () => (doc ? serializeQuestionsYaml(doc) : ""),
    [doc],
  );

  const isModified = doc !== null && serializedYaml !== baselineYaml;

  const analysis = useMemo(() => analyzeQuestions(doc?.questions ?? []), [doc]);

  const issues = useMemo(() => validateQuestions(doc?.questions ?? []), [doc]);

  const issuesByQuestion = useMemo(() => {
    const map = new Map<string, Array<QuestionValidationIssue>>();
    for (const issue of issues) {
      const list = map.get(issue.questionId) ?? [];
      list.push(issue);
      map.set(issue.questionId, list);
    }
    return map;
  }, [issues]);

  const filteredQuestions = useMemo(() => {
    if (!doc) return [];
    const q = searchQuery.trim().toLowerCase();
    if (!q) return doc.questions;
    return doc.questions.filter(
      (item) =>
        item.key.toLowerCase().includes(q) ||
        item.instructions.toLowerCase().includes(q) ||
        item.type.toLowerCase().includes(q),
    );
  }, [doc, searchQuery]);

  const activeQuestion = useMemo(() => {
    if (!doc || doc.questions.length === 0) return null;
    if (selectedId) {
      const exact = doc.questions.find((item) => item.id === selectedId);
      if (exact) return exact;
    }
    return filteredQuestions[0] ?? doc.questions[0] ?? null;
  }, [doc, filteredQuestions, selectedId]);

  const activeIndex = useMemo(() => {
    if (!doc || !activeQuestion) return -1;
    return doc.questions.findIndex((item) => item.id === activeQuestion.id);
  }, [doc, activeQuestion]);

  const activeSharePct = useMemo(() => {
    if (!activeQuestion) return 0;
    return (
      analysis.shares.find((item) => item.id === activeQuestion.id)?.sharePct ??
      0
    );
  }, [analysis.shares, activeQuestion]);

  const loadYamlContent = (name: string, content: string) => {
    try {
      const parsed = parseQuestionsYaml(content);
      const canonical = serializeQuestionsYaml(parsed);
      setDoc(parsed);
      setFileName(name);
      setBaselineYaml(canonical);
      setYamlDraft(canonical);
      setYamlDraftDirty(false);
      setYamlAppliedNotice(false);
      setParseError(null);
      setSearchQuery("");
      setSelectedId(parsed.questions[0]?.id ?? null);
    } catch (err) {
      setParseError(
        m.tools_question_parse_error({
          message: err instanceof Error ? err.message : "Invalid YAML",
        }),
      );
    }
  };

  const handleFiles = async (files: Array<File>) => {
    const file = files[0];
    if (!file) return;
    try {
      const text = await file.text();
      loadYamlContent(file.name, text);
    } catch {
      setParseError(m.tools_question_read_error());
    }
  };

  const { dropping, handlers: dropHandlers } = useExternalFileDrop((files) => {
    void handleFiles(files);
  });

  const handleFileInputChange = (event: ChangeEvent<HTMLInputElement>) => {
    const input = event.currentTarget;
    if (input.files?.length) {
      void handleFiles(Array.from(input.files));
    }
    input.value = "";
  };

  const handleLoadSample = () => {
    loadYamlContent(m.tools_question_sample_name(), SAMPLE_QUESTIONS_YAML);
  };

  const handleStartBlank = () => {
    const first = createEmptyQuestion("bool");
    const blankDoc: QuestionDocument = {
      questions: [first],
      extraTopLevel: {},
    };
    const canonical = serializeQuestionsYaml(blankDoc);
    setDoc(blankDoc);
    setFileName(m.tools_question_new_name());
    setBaselineYaml(canonical);
    setYamlDraft(canonical);
    setYamlDraftDirty(false);
    setYamlAppliedNotice(false);
    setParseError(null);
    setSearchQuery("");
    setSelectedId(first.id);
    setMode("visual");
  };

  const handleRevert = () => {
    if (!baselineYaml) return;
    loadYamlContent(fileName, baselineYaml);
  };

  const handleClear = () => {
    setDoc(null);
    setBaselineYaml("");
    setYamlDraft("");
    setYamlDraftDirty(false);
    setYamlAppliedNotice(false);
    setParseError(null);
    setSearchQuery("");
    setSelectedId(null);
  };

  const mutateQuestions = (
    updater: (questions: Array<QuestionItem>) => Array<QuestionItem>,
  ) => {
    setDoc((prev) => {
      if (!prev) return prev;
      return {
        ...prev,
        questions: updater(prev.questions),
      };
    });
    setYamlDraftDirty(false);
    setYamlAppliedNotice(false);
  };

  const updateActiveQuestion = (
    patch: (item: QuestionItem) => QuestionItem,
  ) => {
    if (!activeQuestion) return;
    const targetId = activeQuestion.id;
    mutateQuestions((list) =>
      list.map((item) => (item.id === targetId ? patch(item) : item)),
    );
  };

  const handleAddQuestion = (type: QuestionType) => {
    const item = createEmptyQuestion(type);
    mutateQuestions((list) => [...list, item]);
    setSelectedId(item.id);
    setMode("visual");
  };

  const handleDuplicateActive = () => {
    if (!activeQuestion) return;
    const copy: QuestionItem = {
      ...activeQuestion,
      id: createQuestionId(),
      key: activeQuestion.key ? `${activeQuestion.key}_copy` : "",
      boolCriteria: { ...activeQuestion.boolCriteria },
      scoreCriteria: [...activeQuestion.scoreCriteria],
      extraFields: { ...activeQuestion.extraFields },
    };
    mutateQuestions((list) => {
      const idx = list.findIndex((item) => item.id === activeQuestion.id);
      if (idx === -1) return [...list, copy];
      const next = [...list];
      next.splice(idx + 1, 0, copy);
      return next;
    });
    setSelectedId(copy.id);
  };

  const handleDeleteActive = () => {
    if (!activeQuestion || !doc) return;
    const idx = doc.questions.findIndex(
      (item) => item.id === activeQuestion.id,
    );
    const nextList = doc.questions.filter(
      (item) => item.id !== activeQuestion.id,
    );
    mutateQuestions(() => nextList);
    const fallback = nextList[Math.min(idx, nextList.length - 1)] ?? null;
    setSelectedId(fallback?.id ?? null);
  };

  const handleMoveActive = (delta: -1 | 1) => {
    if (!activeQuestion) return;
    mutateQuestions((list) => {
      const idx = list.findIndex((item) => item.id === activeQuestion.id);
      const target = idx + delta;
      if (idx === -1 || target < 0 || target >= list.length) return list;
      const next = [...list];
      const [moved] = next.splice(idx, 1);
      if (moved) next.splice(target, 0, moved);
      return next;
    });
  };

  const handleSwitchMode = (nextMode: EditorMode) => {
    if (nextMode === "yaml") {
      setYamlDraft(serializedYaml);
      setYamlDraftDirty(false);
      setYamlAppliedNotice(false);
    }
    setMode(nextMode);
  };

  const handleApplyYamlDraft = () => {
    try {
      const parsed = parseQuestionsYaml(yamlDraft);
      setDoc(parsed);
      setSelectedId(parsed.questions[0]?.id ?? null);
      setYamlDraftDirty(false);
      setParseError(null);
      setYamlAppliedNotice(true);
    } catch (err) {
      setParseError(
        m.tools_question_parse_error({
          message: err instanceof Error ? err.message : "Invalid YAML",
        }),
      );
    }
  };

  const handleExportYaml = () => {
    const content =
      mode === "yaml" && yamlDraftDirty ? yamlDraft : serializedYaml;
    if (!content) return;
    const safeName =
      fileName.replace(/\s*\(.*\)$/, "").trim() || "questions.yaml";
    const downloadName = /\.(ya?ml)$/i.test(safeName)
      ? safeName
      : `${safeName}.yaml`;

    const blob = new Blob([content], { type: "text/yaml;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement("a");
    anchor.href = url;
    anchor.download = downloadName;
    document.body.appendChild(anchor);
    anchor.click();
    anchor.remove();
    URL.revokeObjectURL(url);
  };

  const displayedYaml = yamlDraftDirty ? yamlDraft : serializedYaml;
  const errorCount = issues.filter((item) => item.severity === "error").length;

  return (
    <div
      className="qedit-tool tool-surface-root"
      data-expanded={expanded ? "true" : undefined}
      data-dropping={dropping ? "true" : undefined}
      {...dropHandlers}
    >
      <Input
        ref={fileInputRef}
        hidden
        className="hidden"
        type="file"
        accept=".yaml,.yml,.json,.txt,text/yaml,application/x-yaml,text/plain"
        onChange={handleFileInputChange}
      />

      {!doc ? (
        <div
          className="qedit-dropzone"
          data-dropping={dropping ? "true" : undefined}
        >
          <div className="qedit-dropzone-icon" aria-hidden="true">
            <FileCode2 size={28} />
          </div>
          <h3 className="qedit-dropzone-title">
            {m.tools_question_drop_title()}
          </h3>
          <p className="qedit-dropzone-desc">{m.tools_question_drop_desc()}</p>
          <div className="qedit-dropzone-actions">
            <Button
              variant="primary"
              size="md"
              icon={<FileUp size={16} />}
              onClick={() => fileInputRef.current?.click()}
            >
              {m.tools_question_select_file()}
            </Button>
            <Button
              variant="regular"
              size="md"
              icon={<Sparkles size={16} />}
              onClick={handleLoadSample}
            >
              {m.tools_question_load_sample()}
            </Button>
            <Button
              variant="regular"
              size="md"
              icon={<FilePlus2 size={16} />}
              onClick={handleStartBlank}
            >
              {m.tools_question_create_new()}
            </Button>
          </div>
        </div>
      ) : (
        <div className="qedit-file-bar">
          <div className="qedit-file-info">
            <span className="qedit-file-icon" aria-hidden="true">
              <FileCode2 size={16} />
            </span>
            <span className="qedit-file-name">{fileName}</span>
            {isModified ? (
              <Badge size="sm" tone="warning">
                {m.tools_question_modified_badge()}
              </Badge>
            ) : null}
            <Badge
              size="sm"
              tone={
                issues.length === 0
                  ? "success"
                  : errorCount > 0
                    ? "danger"
                    : "warning"
              }
            >
              {issues.length === 0
                ? m.tools_question_validation_ok()
                : m.tools_question_validation_issues({ count: issues.length })}
            </Badge>
          </div>
          <div className="qedit-file-actions">
            <Button
              variant="regular"
              size="sm"
              icon={<FileUp size={14} />}
              onClick={() => fileInputRef.current?.click()}
            >
              {m.tools_question_select_file()}
            </Button>
            {isModified ? (
              <Button
                variant="regular"
                size="sm"
                icon={<RotateCcw size={14} />}
                onClick={handleRevert}
              >
                {m.tools_question_reset()}
              </Button>
            ) : null}
            <CopyButton
              text={displayedYaml}
              label={m.tools_question_copy_yaml()}
              copiedLabel={m.tools_question_copied()}
            />
            <Button
              variant="primary"
              size="sm"
              icon={<Download size={14} />}
              onClick={handleExportYaml}
            >
              {m.tools_question_export()}
            </Button>
            <Button
              variant="plain"
              size="sm"
              tone="danger"
              icon={<Trash2 size={14} />}
              onClick={handleClear}
            >
              {m.tools_question_clear()}
            </Button>
          </div>
        </div>
      )}

      {parseError ? (
        <Callout tone="danger" icon={AlertTriangle}>
          {parseError}
        </Callout>
      ) : null}

      {doc ? (
        <>
          <div className="qedit-stats-grid">
            <div className="qedit-stat-card">
              <span className="qedit-stat-label">
                {m.tools_question_stat_total()}
              </span>
              <span className="qedit-stat-value">{analysis.total}</span>
              <span className="qedit-stat-sub">
                {m.tools_question_stat_types({
                  boolCount: analysis.boolCount,
                  scoreCount: analysis.scoreCount,
                })}
              </span>
            </div>

            <div className="qedit-stat-card">
              <span className="qedit-stat-label">
                {m.tools_question_stat_pos_weight()}
              </span>
              <span className="qedit-stat-value" data-sign="pos">
                {formatSignedWeight(analysis.positiveWeightSum)}
              </span>
            </div>

            <div className="qedit-stat-card">
              <span className="qedit-stat-label">
                {m.tools_question_stat_neg_weight()}
              </span>
              <span className="qedit-stat-value" data-sign="neg">
                {formatSignedWeight(analysis.negativeWeightSum)}
              </span>
            </div>

            <div className="qedit-stat-card">
              <span className="qedit-stat-label">
                {m.tools_question_stat_abs_weight()}
              </span>
              <span className="qedit-stat-value" data-accent="true">
                {analysis.totalAbsWeight}
              </span>
            </div>
          </div>

          {analysis.shares.length > 0 && analysis.totalAbsWeight > 0 ? (
            <div className="qedit-share-panel">
              <div className="qedit-share-head">
                <span className="qedit-section-caption">
                  {m.tools_question_weight_share()}
                </span>
              </div>
              <div className="qedit-share-chips">
                {analysis.shares.map((share) => (
                  <Button
                    key={share.id}
                    variant="regular"
                    size="sm"
                    className="qedit-share-chip"
                    data-active={
                      activeQuestion?.id === share.id ? "true" : undefined
                    }
                    onClick={() => {
                      setSelectedId(share.id);
                      setMode("visual");
                    }}
                  >
                    <code className="qedit-share-key">{share.key}</code>
                    <span
                      className="qedit-share-weight"
                      data-sign={
                        share.weight > 0
                          ? "pos"
                          : share.weight < 0
                            ? "neg"
                            : "zero"
                      }
                    >
                      {formatSignedWeight(share.weight)}
                    </span>
                    <span className="qedit-share-pct">
                      {share.sharePct.toFixed(1)}%
                    </span>
                  </Button>
                ))}
              </div>
            </div>
          ) : null}

          {issues.length > 0 ? (
            <Callout
              tone={errorCount > 0 ? "danger" : "warning"}
              icon={AlertTriangle}
            >
              <div className="qedit-issues-list">
                {issues.map((issue) => (
                  <Button
                    key={issue.id}
                    variant="text"
                    size="sm"
                    className="qedit-issue-link"
                    onClick={() => {
                      setSelectedId(issue.questionId);
                      setMode("visual");
                    }}
                  >
                    {formatIssueMessage(issue)}
                  </Button>
                ))}
              </div>
            </Callout>
          ) : null}

          <div className="qedit-mode-bar">
            <SegmentedControl<EditorMode>
              aria-label={m.tools_question_mode_label()}
              value={mode}
              onValueChange={handleSwitchMode}
              size="sm"
              items={[
                { value: "visual", label: m.tools_question_mode_visual() },
                { value: "yaml", label: m.tools_question_mode_yaml() },
              ]}
            />
            <div className="qedit-add-actions">
              <Button
                variant="regular"
                size="sm"
                icon={<Plus size={14} />}
                onClick={() => handleAddQuestion("bool")}
              >
                {m.tools_question_add_bool()}
              </Button>
              <Button
                variant="regular"
                size="sm"
                icon={<Plus size={14} />}
                onClick={() => handleAddQuestion("score")}
              >
                {m.tools_question_add_score()}
              </Button>
            </div>
          </div>

          {mode === "visual" ? (
            <div className="qedit-workspace">
              <div className="qedit-sidebar">
                <SearchField
                  value={searchQuery}
                  onValueChange={setSearchQuery}
                  placeholder={m.tools_question_search_placeholder()}
                  clearLabel={m.tools_question_search_clear()}
                />
                <div className="qedit-list">
                  {doc.questions.length === 0 ? (
                    <EmptyState
                      size="compact"
                      description={m.tools_question_no_questions()}
                    />
                  ) : filteredQuestions.length === 0 ? (
                    <EmptyState
                      size="compact"
                      description={m.tools_question_no_matches()}
                    />
                  ) : (
                    filteredQuestions.map((item) => {
                      const isSelected = activeQuestion?.id === item.id;
                      const itemIssues = issuesByQuestion.get(item.id) ?? [];
                      const itemIdx = doc.questions.findIndex(
                        (q) => q.id === item.id,
                      );
                      const share =
                        analysis.shares.find((s) => s.id === item.id)
                          ?.sharePct ?? 0;

                      return (
                        <Button
                          key={item.id}
                          variant="plain"
                          size="md"
                          className="qedit-list-item"
                          data-selected={isSelected ? "true" : undefined}
                          aria-pressed={isSelected}
                          onClick={() => setSelectedId(item.id)}
                        >
                          <div className="qedit-list-item-inner">
                            <div className="qedit-list-item-top">
                              <span className="qedit-list-idx">
                                #{itemIdx + 1}
                              </span>
                              <code className="qedit-list-key">
                                {item.key || "(untitled)"}
                              </code>
                              {itemIssues.length > 0 ? (
                                <span
                                  className="qedit-issue-dot"
                                  data-severity={
                                    itemIssues.some(
                                      (i) => i.severity === "error",
                                    )
                                      ? "error"
                                      : "warning"
                                  }
                                  aria-hidden="true"
                                />
                              ) : null}
                            </div>
                            <div className="qedit-list-item-meta">
                              <Badge
                                size="sm"
                                tone={
                                  item.type === "score" ? "primary" : "neutral"
                                }
                              >
                                {item.type}
                              </Badge>
                              <Badge
                                size="sm"
                                tone={
                                  item.weight > 0
                                    ? "success"
                                    : item.weight < 0
                                      ? "danger"
                                      : "neutral"
                                }
                              >
                                {formatSignedWeight(item.weight)}
                              </Badge>
                              <span className="qedit-list-share">
                                {share.toFixed(1)}%
                              </span>
                            </div>
                          </div>
                        </Button>
                      );
                    })
                  )}
                </div>
              </div>

              <div className="qedit-editor-panel">
                {activeQuestion ? (
                  <>
                    <div className="qedit-editor-header">
                      <div className="qedit-editor-title-group">
                        <span className="qedit-editor-num">
                          #{activeIndex + 1}
                        </span>
                        <code className="qedit-editor-key-preview">
                          {activeQuestion.key || "(untitled)"}
                        </code>
                      </div>
                      <div className="qedit-editor-actions">
                        <IconButton
                          label={m.tools_question_move_up()}
                          disabled={activeIndex <= 0}
                          onClick={() => handleMoveActive(-1)}
                        >
                          <ArrowUp size={15} />
                        </IconButton>
                        <IconButton
                          label={m.tools_question_move_down()}
                          disabled={
                            activeIndex === -1 ||
                            activeIndex >= doc.questions.length - 1
                          }
                          onClick={() => handleMoveActive(1)}
                        >
                          <ArrowDown size={15} />
                        </IconButton>
                        <IconButton
                          label={m.tools_question_duplicate()}
                          onClick={handleDuplicateActive}
                        >
                          <CopyPlus size={15} />
                        </IconButton>
                        <IconButton
                          label={m.tools_question_delete()}
                          tone="danger"
                          onClick={handleDeleteActive}
                        >
                          <Trash2 size={15} />
                        </IconButton>
                      </div>
                    </div>

                    <div className="qedit-form-grid">
                      <div className="fuwari-form-field">
                        <label
                          htmlFor="qedit-field-key"
                          className="fuwari-form-field-label"
                        >
                          {m.tools_question_field_key()}
                        </label>
                        <Input
                          id="qedit-field-key"
                          className="qedit-mono-input"
                          value={activeQuestion.key}
                          placeholder={m.tools_question_field_key_placeholder()}
                          aria-invalid={
                            (
                              issuesByQuestion.get(activeQuestion.id) ?? []
                            ).some(
                              (i) =>
                                i.code === "empty_key" ||
                                i.code === "duplicate_key",
                            ) || undefined
                          }
                          onChange={(event) => {
                            const nextKey = event.target.value;
                            updateActiveQuestion((item) => ({
                              ...item,
                              key: nextKey,
                            }));
                          }}
                        />
                        <span className="fuwari-form-field-hint">
                          {m.tools_question_field_key_hint()}
                        </span>
                      </div>

                      <div className="fuwari-form-field">
                        <label
                          htmlFor="qedit-field-weight"
                          className="fuwari-form-field-label"
                        >
                          {m.tools_question_field_weight()}
                        </label>
                        <Input
                          id="qedit-field-weight"
                          type="number"
                          step="any"
                          className="qedit-mono-input"
                          value={activeQuestion.weightText}
                          aria-invalid={
                            (
                              issuesByQuestion.get(activeQuestion.id) ?? []
                            ).some((i) => i.code === "invalid_weight") ||
                            undefined
                          }
                          onChange={(event) => {
                            const rawText = event.target.value;
                            const num = Number(rawText.trim());
                            updateActiveQuestion((item) => ({
                              ...item,
                              weightText: rawText,
                              weight:
                                rawText.trim() !== "" && Number.isFinite(num)
                                  ? num
                                  : 0,
                            }));
                          }}
                        />
                        <span className="fuwari-form-field-hint">
                          {m.tools_question_field_weight_hint({
                            share: activeSharePct.toFixed(1),
                          })}
                        </span>
                      </div>
                    </div>

                    <div className="fuwari-form-field">
                      <span className="fuwari-form-field-label">
                        {m.tools_question_field_type()}
                      </span>
                      <SegmentedControl<QuestionType>
                        aria-label={m.tools_question_field_type()}
                        value={activeQuestion.type}
                        onValueChange={(nextType) =>
                          updateActiveQuestion((item) => ({
                            ...item,
                            type: nextType,
                            scoreCriteria:
                              nextType === "score" &&
                              item.scoreCriteria.length < 2
                                ? ["", ""]
                                : item.scoreCriteria,
                          }))
                        }
                        stretch
                        items={[
                          {
                            value: "bool",
                            label: m.tools_question_type_bool(),
                          },
                          {
                            value: "score",
                            label: m.tools_question_type_score(),
                          },
                        ]}
                      />
                    </div>

                    <div className="fuwari-form-field">
                      <label
                        htmlFor="qedit-field-instructions"
                        className="fuwari-form-field-label"
                      >
                        {m.tools_question_field_instructions()}
                      </label>
                      <Textarea
                        id="qedit-field-instructions"
                        autoGrow
                        rows={3}
                        value={activeQuestion.instructions}
                        placeholder={m.tools_question_field_instructions_placeholder()}
                        onChange={(event) => {
                          const nextText = event.target.value;
                          updateActiveQuestion((item) => ({
                            ...item,
                            instructions: nextText,
                          }));
                        }}
                      />
                    </div>

                    <div className="qedit-criteria-section">
                      <span className="fuwari-form-field-label">
                        {m.tools_question_field_criteria()}
                      </span>

                      {activeQuestion.type === "bool" ? (
                        <div className="qedit-bool-criteria">
                          <div className="fuwari-form-field">
                            <label
                              htmlFor="qedit-field-true-desc"
                              className="fuwari-form-field-label"
                            >
                              {m.tools_question_field_true_desc()}
                            </label>
                            <Textarea
                              id="qedit-field-true-desc"
                              autoGrow
                              rows={2}
                              value={
                                activeQuestion.boolCriteria.true_description
                              }
                              placeholder={m.tools_question_field_true_placeholder()}
                              onChange={(event) => {
                                const nextVal = event.target.value;
                                updateActiveQuestion((item) => ({
                                  ...item,
                                  boolCriteria: {
                                    ...item.boolCriteria,
                                    true_description: nextVal,
                                  },
                                }));
                              }}
                            />
                          </div>

                          <div className="fuwari-form-field">
                            <label
                              htmlFor="qedit-field-false-desc"
                              className="fuwari-form-field-label"
                            >
                              {m.tools_question_field_false_desc()}
                            </label>
                            <Textarea
                              id="qedit-field-false-desc"
                              autoGrow
                              rows={2}
                              value={
                                activeQuestion.boolCriteria.false_description
                              }
                              placeholder={m.tools_question_field_false_placeholder()}
                              onChange={(event) => {
                                const nextVal = event.target.value;
                                updateActiveQuestion((item) => ({
                                  ...item,
                                  boolCriteria: {
                                    ...item.boolCriteria,
                                    false_description: nextVal,
                                  },
                                }));
                              }}
                            />
                          </div>
                        </div>
                      ) : (
                        <div className="qedit-score-criteria">
                          {activeQuestion.scoreCriteria.map((level, idx) => (
                            <div
                              key={`${activeQuestion.id}-level-${idx}`}
                              className="qedit-score-row"
                            >
                              <div className="qedit-score-row-head">
                                <Badge size="sm" tone="primary">
                                  {m.tools_question_score_level({ index: idx })}
                                </Badge>
                                <div className="qedit-score-row-actions">
                                  <IconButton
                                    size="xs"
                                    label={m.tools_question_level_up()}
                                    disabled={idx === 0}
                                    onClick={() =>
                                      updateActiveQuestion((item) => {
                                        const next = [...item.scoreCriteria];
                                        const [moved] = next.splice(idx, 1);
                                        if (moved !== undefined) {
                                          next.splice(idx - 1, 0, moved);
                                        }
                                        return {
                                          ...item,
                                          scoreCriteria: next,
                                        };
                                      })
                                    }
                                  >
                                    <ArrowUp size={13} />
                                  </IconButton>
                                  <IconButton
                                    size="xs"
                                    label={m.tools_question_level_down()}
                                    disabled={
                                      idx >=
                                      activeQuestion.scoreCriteria.length - 1
                                    }
                                    onClick={() =>
                                      updateActiveQuestion((item) => {
                                        const next = [...item.scoreCriteria];
                                        const [moved] = next.splice(idx, 1);
                                        if (moved !== undefined) {
                                          next.splice(idx + 1, 0, moved);
                                        }
                                        return {
                                          ...item,
                                          scoreCriteria: next,
                                        };
                                      })
                                    }
                                  >
                                    <ArrowDown size={13} />
                                  </IconButton>
                                  <IconButton
                                    size="xs"
                                    tone="danger"
                                    label={m.tools_question_remove_level()}
                                    disabled={
                                      activeQuestion.scoreCriteria.length <= 1
                                    }
                                    onClick={() =>
                                      updateActiveQuestion((item) => ({
                                        ...item,
                                        scoreCriteria:
                                          item.scoreCriteria.filter(
                                            (_, i) => i !== idx,
                                          ),
                                      }))
                                    }
                                  >
                                    <Trash2 size={13} />
                                  </IconButton>
                                </div>
                              </div>
                              <Textarea
                                autoGrow
                                rows={2}
                                aria-label={m.tools_question_score_level({
                                  index: idx,
                                })}
                                value={level}
                                placeholder={m.tools_question_score_placeholder()}
                                onChange={(event) => {
                                  const nextText = event.target.value;
                                  updateActiveQuestion((item) => ({
                                    ...item,
                                    scoreCriteria: item.scoreCriteria.map(
                                      (entry, i) =>
                                        i === idx ? nextText : entry,
                                    ),
                                  }));
                                }}
                              />
                            </div>
                          ))}
                          <Button
                            variant="regular"
                            size="sm"
                            icon={<Plus size={14} />}
                            onClick={() =>
                              updateActiveQuestion((item) => ({
                                ...item,
                                scoreCriteria: [...item.scoreCriteria, ""],
                              }))
                            }
                          >
                            {m.tools_question_add_level()}
                          </Button>
                        </div>
                      )}
                    </div>
                  </>
                ) : (
                  <EmptyState description={m.tools_question_select_hint()} />
                )}
              </div>
            </div>
          ) : (
            <div className="qedit-yaml-panel">
              <p className="qedit-yaml-hint">{m.tools_question_yaml_hint()}</p>
              {yamlAppliedNotice ? (
                <Callout tone="success" icon={CheckCircle2}>
                  {m.tools_question_yaml_applied()}
                </Callout>
              ) : null}
              <Textarea
                mono
                rows={18}
                className="qedit-yaml-textarea"
                aria-label={m.tools_question_mode_yaml()}
                value={displayedYaml}
                onChange={(event) => {
                  setYamlDraft(event.target.value);
                  setYamlDraftDirty(true);
                  setYamlAppliedNotice(false);
                }}
              />
              <div className="qedit-yaml-actions">
                <Button
                  variant="primary"
                  size="sm"
                  disabled={!yamlDraftDirty}
                  onClick={handleApplyYamlDraft}
                >
                  {m.tools_question_yaml_apply()}
                </Button>
                <Button
                  variant="regular"
                  size="sm"
                  disabled={!yamlDraftDirty}
                  onClick={() => {
                    setYamlDraft(serializedYaml);
                    setYamlDraftDirty(false);
                    setParseError(null);
                  }}
                >
                  {m.tools_question_yaml_revert()}
                </Button>
              </div>
            </div>
          )}
        </>
      ) : null}
    </div>
  );
}

export default QuestionEditorTool;
