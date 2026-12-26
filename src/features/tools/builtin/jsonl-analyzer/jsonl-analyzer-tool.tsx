import {
  AlertTriangle,
  Code2,
  FileJson,
  FileUp,
  RotateCcw,
  ShieldCheck,
  Sparkles,
  Trash2,
} from "lucide-react";
import { type ChangeEvent, useMemo, useRef, useState } from "react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Callout } from "@/components/ui/callout";
import { CopyButton } from "@/components/ui/copy-button";
import { EmptyState } from "@/components/ui/empty-state";
import { Input } from "@/components/ui/input";
import { SearchField } from "@/components/ui/search-field";
import { Select, type SelectOption } from "@/components/ui/select";
import { useExternalFileDrop } from "@/hooks/use-external-file-drop";
import { m } from "@/paraglide/messages";
import {
  ERROR_FILTER_VALUE,
  filterAndSortJsonlRecords,
  formatDuration,
  formatPct,
  formatSigned,
  formatSizeMb,
  type JsonlDimensionEntry,
  type JsonlParseError,
  type JsonlResultRecord,
  type JsonlSortOption,
  parseJsonlResults,
  resolveVerdictTone,
  SAMPLE_JSONL_RESULTS,
  summarizeJsonlResults,
} from "./jsonl-analyzer.parser";
import "./jsonl-analyzer-tool.css";

export interface JsonlAnalyzerToolProps {
  expanded?: boolean;
}

function clampPct(value: number | null): number {
  if (value === null || !Number.isFinite(value)) return 0;
  return Math.max(0, Math.min(100, value));
}

function DimensionCard({ dim }: { dim: JsonlDimensionEntry }) {
  const weightTone =
    dim.weight === null
      ? "neutral"
      : dim.weight < 0
        ? "danger"
        : dim.weight > 0
          ? "success"
          : "neutral";

  const bestScoreLevel =
    dim.kind === "score" && dim.levels.length > 0
      ? dim.levels.reduce((best, item) =>
          item.probability > best.probability ? item : best,
        ).levelKey
      : null;

  return (
    <article className="jsonl-dim-card">
      <div className="jsonl-dim-header">
        <div className="jsonl-dim-title-group">
          <code className="jsonl-dim-key">{dim.key}</code>
          <Badge size="sm" tone="neutral">
            {dim.rawType}
          </Badge>
          {dim.weight !== null ? (
            <Badge size="sm" tone={weightTone}>
              {m.tools_jsonl_detail_weight({
                weight: formatSigned(dim.weight, 1),
              })}
            </Badge>
          ) : null}
        </div>
        <div className="jsonl-dim-metrics">
          {dim.contribution !== null ? (
            <span
              className="jsonl-dim-contrib"
              data-sign={
                dim.contribution > 0
                  ? "pos"
                  : dim.contribution < 0
                    ? "neg"
                    : "zero"
              }
            >
              {m.tools_jsonl_detail_contrib({
                contrib: formatSigned(dim.contribution, 2),
              })}
            </span>
          ) : null}
          {dim.confidence !== null ? (
            <span className="jsonl-dim-meta-chip">
              {m.tools_jsonl_detail_confidence({
                confidence: formatPct(dim.confidence, 1),
              })}
            </span>
          ) : null}
        </div>
      </div>

      {dim.kind === "noul" ? (
        <div className="jsonl-noul-body">
          <div className="jsonl-prob-row">
            <span className="jsonl-prob-label">
              {m.tools_jsonl_detail_prob_true()}
            </span>
            <div className="jsonl-bar-track" aria-hidden="true">
              <div
                className="jsonl-bar-fill"
                data-tone={
                  dim.weight !== null && dim.weight < 0 ? "danger" : "accent"
                }
                style={{
                  width: `${clampPct((dim.probabilityTrue ?? 0) * 100)}%`,
                }}
              />
            </div>
            <span className="jsonl-prob-value">
              {formatPct(dim.probabilityTrue, 1)}
            </span>
          </div>
          <div className="jsonl-prob-row">
            <span className="jsonl-prob-label">
              {m.tools_jsonl_detail_prob_false()}
            </span>
            <div className="jsonl-bar-track" aria-hidden="true">
              <div
                className="jsonl-bar-fill"
                data-tone="muted"
                style={{
                  width: `${clampPct((dim.probabilityFalse ?? 0) * 100)}%`,
                }}
              />
            </div>
            <span className="jsonl-prob-value">
              {formatPct(dim.probabilityFalse, 1)}
            </span>
          </div>
          {dim.raw !== null ? (
            <div className="jsonl-dim-footnote">
              {m.tools_jsonl_detail_raw_value({ raw: dim.raw.toFixed(4) })}
            </div>
          ) : null}
        </div>
      ) : dim.kind === "score" ? (
        <div className="jsonl-score-body">
          {dim.score !== null && dim.maxScore !== null ? (
            <div className="jsonl-score-headline">
              <span>
                {m.tools_jsonl_detail_score_value({
                  score: dim.score.toFixed(2),
                  max: String(dim.maxScore),
                })}
              </span>
              {dim.value !== null ? (
                <span className="jsonl-dim-meta-chip">
                  {formatPct(dim.value, 1)}
                </span>
              ) : null}
            </div>
          ) : null}
          <div className="jsonl-score-levels">
            {dim.levels.map((level) => {
              const isPeak = level.levelKey === bestScoreLevel;
              return (
                <div
                  key={level.levelKey}
                  className="jsonl-score-level"
                  data-peak={isPeak ? "true" : undefined}
                >
                  <div className="jsonl-prob-row">
                    <span className="jsonl-level-badge">{level.levelKey}</span>
                    <div className="jsonl-bar-track" aria-hidden="true">
                      <div
                        className="jsonl-bar-fill"
                        data-tone={isPeak ? "accent" : "muted"}
                        style={{
                          width: `${clampPct(level.probability * 100)}%`,
                        }}
                      />
                    </div>
                    <span className="jsonl-prob-value">
                      {formatPct(level.probability, 1)}
                    </span>
                  </div>
                  {level.legend ? (
                    <p className="jsonl-level-legend">{level.legend}</p>
                  ) : null}
                </div>
              );
            })}
          </div>
        </div>
      ) : (
        <div className="jsonl-other-body">
          {dim.otherSummary ? (
            <code className="jsonl-other-code">{dim.otherSummary}</code>
          ) : null}
        </div>
      )}
    </article>
  );
}

export function JsonlAnalyzerTool({
  expanded = false,
}: JsonlAnalyzerToolProps) {
  const [sourceName, setSourceName] = useState<string | null>(null);
  const [records, setRecords] = useState<Array<JsonlResultRecord>>([]);
  const [parseErrors, setParseErrors] = useState<Array<JsonlParseError>>([]);
  const [readError, setReadError] = useState<string | null>(null);

  const [query, setQuery] = useState("");
  const [selectedVerdict, setSelectedVerdict] = useState<string | null>(null);
  const [sortBy, setSortBy] = useState<JsonlSortOption>("line");
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [showRawJson, setShowRawJson] = useState(false);

  const fileInputRef = useRef<HTMLInputElement>(null);
  const detailRef = useRef<HTMLDivElement>(null);
  const rowRefs = useRef<Map<string, HTMLTableRowElement>>(new Map());

  const loadRawText = (name: string, content: string) => {
    const parsed = parseJsonlResults(content);
    setSourceName(name);
    setRecords(parsed.records);
    setParseErrors(parsed.errors);
    setReadError(
      parsed.records.length === 0 && parsed.errors.length === 0
        ? m.tools_jsonl_empty_file()
        : null,
    );
    setQuery("");
    setSelectedVerdict(null);
    setSortBy("line");
    setSelectedId(parsed.records[0]?.id ?? null);
    setShowRawJson(false);
  };

  const handleFiles = async (files: Array<File>) => {
    const file = files[0];
    if (!file) return;
    try {
      const text = await file.text();
      loadRawText(file.name, text);
    } catch {
      setReadError(m.tools_jsonl_read_error());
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
    loadRawText(m.tools_jsonl_sample_name(), SAMPLE_JSONL_RESULTS);
  };

  const handleClear = () => {
    setSourceName(null);
    setRecords([]);
    setParseErrors([]);
    setReadError(null);
    setQuery("");
    setSelectedVerdict(null);
    setSortBy("line");
    setSelectedId(null);
    setShowRawJson(false);
  };

  const summary = useMemo(() => summarizeJsonlResults(records), [records]);

  const filteredRecords = useMemo(
    () =>
      filterAndSortJsonlRecords(records, {
        query,
        verdict: selectedVerdict,
        sort: sortBy,
      }),
    [records, query, selectedVerdict, sortBy],
  );

  const activeRecord = useMemo(() => {
    if (filteredRecords.length === 0) return null;
    if (selectedId) {
      const exact = filteredRecords.find((item) => item.id === selectedId);
      if (exact) return exact;
    }
    return filteredRecords[0] ?? null;
  }, [filteredRecords, selectedId]);

  const activeRawJson = useMemo(() => {
    if (!activeRecord || !showRawJson) return "";
    return JSON.stringify(activeRecord.rawObject, null, 2);
  }, [activeRecord, showRawJson]);

  const selectRecord = (id: string, scrollRow = false) => {
    setSelectedId(id);
    setShowRawJson(false);
    if (detailRef.current) {
      detailRef.current.scrollTop = 0;
    }
    if (scrollRow) {
      const row = rowRefs.current.get(id);
      row?.focus();
      row?.scrollIntoView({ block: "nearest" });
    }
  };

  const sortOptions: Array<SelectOption> = [
    { value: "line", label: m.tools_jsonl_sort_line() },
    { value: "score_desc", label: m.tools_jsonl_sort_score_desc() },
    { value: "score_asc", label: m.tools_jsonl_sort_score_asc() },
    { value: "conf_desc", label: m.tools_jsonl_sort_conf_desc() },
    { value: "conf_asc", label: m.tools_jsonl_sort_conf_asc() },
    { value: "size_desc", label: m.tools_jsonl_sort_size_desc() },
    { value: "duration_desc", label: m.tools_jsonl_sort_duration_desc() },
  ];

  const hasFilters =
    query.trim().length > 0 || selectedVerdict !== null || sortBy !== "line";
  const hasLoadedData = records.length > 0;

  return (
    <div
      className="jsonl-tool tool-surface-root"
      data-expanded={expanded ? "true" : undefined}
      data-dropping={dropping ? "true" : undefined}
      {...dropHandlers}
    >
      <Input
        ref={fileInputRef}
        hidden
        className="hidden"
        type="file"
        accept=".jsonl,.ndjson,.json,.txt,application/json,text/plain"
        onChange={handleFileInputChange}
      />

      {!hasLoadedData ? (
        <div
          className="jsonl-dropzone"
          data-dropping={dropping ? "true" : undefined}
        >
          <div className="jsonl-dropzone-icon" aria-hidden="true">
            <FileJson size={28} />
          </div>
          <h3 className="jsonl-dropzone-title">{m.tools_jsonl_drop_title()}</h3>
          <p className="jsonl-dropzone-desc">{m.tools_jsonl_drop_desc()}</p>
          <div className="jsonl-dropzone-actions">
            <Button
              variant="primary"
              size="md"
              icon={<FileUp size={16} />}
              onClick={() => fileInputRef.current?.click()}
            >
              {m.tools_jsonl_select_file()}
            </Button>
            <Button
              variant="regular"
              size="md"
              icon={<Sparkles size={16} />}
              onClick={handleLoadSample}
            >
              {m.tools_jsonl_load_sample()}
            </Button>
          </div>
          <div className="jsonl-privacy-note">
            <ShieldCheck size={14} aria-hidden="true" />
            <span>{m.tools_jsonl_local_only_hint()}</span>
          </div>
        </div>
      ) : (
        <div className="jsonl-file-bar">
          <div className="jsonl-file-info">
            <span className="jsonl-file-icon" aria-hidden="true">
              <FileJson size={16} />
            </span>
            <span className="jsonl-file-name">{sourceName}</span>
            <Badge size="sm" tone="neutral">
              {m.tools_jsonl_local_only_hint()}
            </Badge>
          </div>
          <div className="jsonl-file-actions">
            <Button
              variant="regular"
              size="sm"
              icon={<FileUp size={14} />}
              onClick={() => fileInputRef.current?.click()}
            >
              {m.tools_jsonl_replace_file()}
            </Button>
            <Button
              variant="regular"
              size="sm"
              icon={<Sparkles size={14} />}
              onClick={handleLoadSample}
            >
              {m.tools_jsonl_load_sample()}
            </Button>
            <Button
              variant="plain"
              size="sm"
              tone="danger"
              icon={<Trash2 size={14} />}
              onClick={handleClear}
            >
              {m.tools_jsonl_clear()}
            </Button>
          </div>
        </div>
      )}

      {readError ? (
        <Callout tone="danger" icon={AlertTriangle}>
          {readError}
        </Callout>
      ) : null}

      {parseErrors.length > 0 ? (
        <Callout tone="warning" icon={AlertTriangle}>
          <div className="jsonl-parse-errors">
            <strong>
              {m.tools_jsonl_parse_errors_title({
                count: parseErrors.length,
              })}
            </strong>
            <ul className="jsonl-parse-errors-list">
              {parseErrors.slice(0, 5).map((item) => (
                <li key={item.lineNumber}>
                  {m.tools_jsonl_parse_error_line({
                    line: item.lineNumber,
                    message: item.message,
                  })}
                </li>
              ))}
            </ul>
          </div>
        </Callout>
      ) : null}

      {hasLoadedData ? (
        <>
          <div className="jsonl-stats-grid">
            <div className="jsonl-stat-card">
              <span className="jsonl-stat-label">
                {m.tools_jsonl_stat_records()}
              </span>
              <span className="jsonl-stat-value">{summary.total}</span>
              <span className="jsonl-stat-sub">
                {m.tools_jsonl_stat_ok_err({
                  ok: summary.okCount,
                  errors: summary.errorCount,
                })}
              </span>
            </div>

            <div className="jsonl-stat-card">
              <span className="jsonl-stat-label">
                {m.tools_jsonl_stat_avg_score()}
              </span>
              <span className="jsonl-stat-value" data-accent="true">
                {summary.avgScorePct !== null
                  ? `${summary.avgScorePct.toFixed(2)}%`
                  : "—"}
              </span>
              <span className="jsonl-stat-sub">
                {summary.minScorePct !== null && summary.maxScorePct !== null
                  ? m.tools_jsonl_stat_score_range({
                      min: summary.minScorePct.toFixed(1),
                      max: summary.maxScorePct.toFixed(1),
                    })
                  : "—"}
              </span>
            </div>

            <div className="jsonl-stat-card">
              <span className="jsonl-stat-label">
                {m.tools_jsonl_stat_avg_conf()}
              </span>
              <span className="jsonl-stat-value">
                {formatPct(summary.avgConfidence, 1)}
              </span>
              <span className="jsonl-stat-sub">
                {summary.verdicts
                  .slice(0, 2)
                  .map((item) => `${item.verdict} ${item.count}`)
                  .join(" · ") || "—"}
              </span>
            </div>

            <div className="jsonl-stat-card">
              <span className="jsonl-stat-label">
                {m.tools_jsonl_stat_volume()}
              </span>
              <span className="jsonl-stat-value">
                {formatSizeMb(summary.totalSizeMb)}
              </span>
              <span className="jsonl-stat-sub">
                {formatDuration(summary.totalDurationSeconds)}
              </span>
            </div>
          </div>

          {summary.dimensions.length > 0 ? (
            <div className="jsonl-dim-overview">
              <span className="jsonl-section-caption">
                {m.tools_jsonl_dimensions_overview()}
              </span>
              <div className="jsonl-dim-overview-strip">
                {summary.dimensions.map((dim) => (
                  <div key={dim.key} className="jsonl-dim-pill-card">
                    <div className="jsonl-dim-pill-top">
                      <code className="jsonl-dim-pill-key">{dim.key}</code>
                      {dim.weight !== null ? (
                        <span
                          className="jsonl-dim-pill-weight"
                          data-sign={
                            dim.weight > 0
                              ? "pos"
                              : dim.weight < 0
                                ? "neg"
                                : "zero"
                          }
                        >
                          {formatSigned(dim.weight, 1)}
                        </span>
                      ) : null}
                    </div>
                    <div className="jsonl-dim-pill-metrics">
                      {dim.avgValue !== null ? (
                        <span>
                          {m.tools_jsonl_dim_avg_value({
                            value: (dim.avgValue * 100).toFixed(1),
                          })}
                        </span>
                      ) : null}
                      {dim.avgContribution !== null ? (
                        <span>
                          {m.tools_jsonl_dim_avg_contrib({
                            contrib: formatSigned(dim.avgContribution, 2),
                          })}
                        </span>
                      ) : null}
                    </div>
                  </div>
                ))}
              </div>
            </div>
          ) : null}

          <div className="jsonl-toolbar">
            <SearchField
              value={query}
              onValueChange={setQuery}
              placeholder={m.tools_jsonl_search_placeholder()}
              clearLabel={m.tools_jsonl_search_clear()}
              shortcut={expanded ? undefined : "/"}
              className="jsonl-search"
            />
            <Select
              aria-label={m.tools_jsonl_sort_label()}
              value={sortBy}
              options={sortOptions}
              onChange={(next) => setSortBy(next as JsonlSortOption)}
              className="jsonl-sort-select"
            />
            <div className="jsonl-toolbar-meta">
              {hasFilters ? (
                <Button
                  variant="regular"
                  size="sm"
                  icon={<RotateCcw size={14} />}
                  onClick={() => {
                    setQuery("");
                    setSelectedVerdict(null);
                    setSortBy("line");
                  }}
                >
                  {m.tools_jsonl_reset_filters()}
                </Button>
              ) : null}
              <span className="jsonl-count" aria-live="polite">
                {m.tools_jsonl_count({
                  shown: filteredRecords.length,
                  total: records.length,
                })}
              </span>
            </div>
          </div>

          <div
            className="jsonl-verdict-filters"
            role="group"
            aria-label={m.tools_jsonl_filter_label()}
          >
            <Button
              variant={selectedVerdict === null ? "primary" : "regular"}
              size="sm"
              className="jsonl-filter-btn"
              aria-pressed={selectedVerdict === null}
              onClick={() => setSelectedVerdict(null)}
            >
              {m.tools_jsonl_filter_all()}
              <span className="jsonl-filter-count">{records.length}</span>
            </Button>
            {summary.verdicts.map((entry) => {
              const active = selectedVerdict === entry.verdict;
              return (
                <Button
                  key={entry.verdict}
                  variant={active ? "primary" : "regular"}
                  size="sm"
                  className="jsonl-filter-btn"
                  aria-pressed={active}
                  onClick={() =>
                    setSelectedVerdict((prev) =>
                      prev === entry.verdict ? null : entry.verdict,
                    )
                  }
                >
                  {entry.verdict}
                  <span className="jsonl-filter-count">{entry.count}</span>
                </Button>
              );
            })}
            {summary.errorCount > 0 ? (
              <Button
                variant={
                  selectedVerdict === ERROR_FILTER_VALUE ? "primary" : "regular"
                }
                size="sm"
                className="jsonl-filter-btn"
                aria-pressed={selectedVerdict === ERROR_FILTER_VALUE}
                onClick={() =>
                  setSelectedVerdict((prev) =>
                    prev === ERROR_FILTER_VALUE ? null : ERROR_FILTER_VALUE,
                  )
                }
              >
                {m.tools_jsonl_filter_error()}
                <span className="jsonl-filter-count">{summary.errorCount}</span>
              </Button>
            ) : null}
          </div>

          <div className="jsonl-body">
            <div className="jsonl-table-scroll">
              <table className="jsonl-table">
                <thead>
                  <tr>
                    <th scope="col" className="jsonl-col-line">
                      {m.tools_jsonl_col_line()}
                    </th>
                    <th scope="col" className="jsonl-col-file">
                      {m.tools_jsonl_col_file()}
                    </th>
                    <th scope="col" className="jsonl-col-verdict">
                      {m.tools_jsonl_col_verdict()}
                    </th>
                    <th scope="col" className="jsonl-col-score">
                      {m.tools_jsonl_col_score()}
                    </th>
                    <th scope="col" className="jsonl-col-conf">
                      {m.tools_jsonl_col_confidence()}
                    </th>
                    <th scope="col" className="jsonl-col-meta">
                      {m.tools_jsonl_col_meta()}
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {filteredRecords.length === 0 ? (
                    <tr>
                      <td colSpan={6}>
                        <EmptyState description={m.tools_jsonl_no_results()} />
                      </td>
                    </tr>
                  ) : (
                    filteredRecords.map((record, index) => {
                      const isSelected = activeRecord?.id === record.id;
                      const verdictLabel = record.verdict ?? record.status;
                      return (
                        <tr
                          key={record.id}
                          ref={(node) => {
                            if (node) rowRefs.current.set(record.id, node);
                            else rowRefs.current.delete(record.id);
                          }}
                          tabIndex={0}
                          aria-selected={isSelected}
                          data-selected={isSelected ? "true" : undefined}
                          className="jsonl-row"
                          onClick={() => selectRecord(record.id)}
                          onKeyDown={(event) => {
                            if (event.key === "Enter" || event.key === " ") {
                              event.preventDefault();
                              selectRecord(record.id);
                            } else if (event.key === "ArrowDown") {
                              event.preventDefault();
                              const next = filteredRecords[index + 1];
                              if (next) selectRecord(next.id, true);
                            } else if (event.key === "ArrowUp") {
                              event.preventDefault();
                              const prev = filteredRecords[index - 1];
                              if (prev) selectRecord(prev.id, true);
                            }
                          }}
                        >
                          <td className="jsonl-col-line">
                            {record.lineNumber}
                          </td>
                          <td className="jsonl-col-file">
                            <div className="jsonl-file-cell">
                              <span
                                className="jsonl-cell-filename"
                                title={record.path || record.fileName}
                              >
                                {record.fileName}
                              </span>
                              {record.directory ? (
                                <span
                                  className="jsonl-cell-dir"
                                  title={record.directory}
                                >
                                  {record.directory}
                                </span>
                              ) : null}
                            </div>
                          </td>
                          <td className="jsonl-col-verdict">
                            <Badge
                              size="sm"
                              tone={resolveVerdictTone(
                                record.verdict,
                                record.isError,
                              )}
                            >
                              {verdictLabel}
                            </Badge>
                          </td>
                          <td className="jsonl-col-score">
                            {record.scorePct !== null ? (
                              <div className="jsonl-inline-score">
                                <span>{record.scorePct.toFixed(2)}%</span>
                                <div
                                  className="jsonl-mini-track"
                                  aria-hidden="true"
                                >
                                  <div
                                    className="jsonl-mini-fill"
                                    style={{
                                      width: `${clampPct(record.scorePct)}%`,
                                    }}
                                  />
                                </div>
                              </div>
                            ) : (
                              "—"
                            )}
                          </td>
                          <td className="jsonl-col-conf">
                            {formatPct(record.avgConfidence, 1)}
                          </td>
                          <td className="jsonl-col-meta">
                            <span>{formatSizeMb(record.sizeMb)}</span>
                            <span className="jsonl-meta-sep">·</span>
                            <span>
                              {formatDuration(record.durationSeconds)}
                            </span>
                          </td>
                        </tr>
                      );
                    })
                  )}
                </tbody>
              </table>
            </div>

            <div ref={detailRef} className="jsonl-detail">
              {activeRecord ? (
                <>
                  <div className="jsonl-detail-header">
                    <div className="jsonl-detail-badges">
                      <Badge
                        size="sm"
                        tone={resolveVerdictTone(
                          activeRecord.verdict,
                          activeRecord.isError,
                        )}
                      >
                        {activeRecord.verdict ?? activeRecord.status}
                      </Badge>
                      <Badge
                        size="sm"
                        tone={activeRecord.isError ? "danger" : "success"}
                      >
                        {activeRecord.status}
                      </Badge>
                      <span className="jsonl-detail-line-tag">
                        #{activeRecord.lineNumber}
                      </span>
                    </div>

                    <div className="jsonl-detail-title-row">
                      <h3 className="jsonl-detail-filename">
                        {activeRecord.fileName}
                      </h3>
                      <div className="jsonl-detail-score-box">
                        <span className="jsonl-detail-score-num">
                          {activeRecord.scorePct !== null
                            ? `${activeRecord.scorePct.toFixed(2)}%`
                            : "—"}
                        </span>
                        <span className="jsonl-detail-conf-num">
                          {m.tools_jsonl_detail_confidence({
                            confidence: formatPct(
                              activeRecord.avgConfidence,
                              1,
                            ),
                          })}
                        </span>
                      </div>
                    </div>
                  </div>

                  {activeRecord.error ? (
                    <Callout tone="danger" icon={AlertTriangle}>
                      <strong>{m.tools_jsonl_detail_error()}: </strong>
                      <span>{activeRecord.error}</span>
                    </Callout>
                  ) : null}

                  <div className="jsonl-meta-grid">
                    {activeRecord.path ? (
                      <div className="jsonl-meta-row jsonl-meta-span">
                        <span className="jsonl-meta-label">
                          {m.tools_jsonl_detail_path()}
                        </span>
                        <div className="jsonl-meta-copyable">
                          <code className="jsonl-meta-code">
                            {activeRecord.path}
                          </code>
                          <CopyButton
                            text={activeRecord.path}
                            label={m.tools_jsonl_copy_value()}
                            copiedLabel={m.tools_jsonl_copied()}
                          />
                        </div>
                      </div>
                    ) : null}

                    {activeRecord.key ? (
                      <div className="jsonl-meta-row jsonl-meta-span">
                        <span className="jsonl-meta-label">
                          {m.tools_jsonl_detail_key()}
                        </span>
                        <div className="jsonl-meta-copyable">
                          <code className="jsonl-meta-code">
                            {activeRecord.key}
                          </code>
                          <CopyButton
                            text={activeRecord.key}
                            label={m.tools_jsonl_copy_value()}
                            copiedLabel={m.tools_jsonl_copied()}
                          />
                        </div>
                      </div>
                    ) : null}

                    <div className="jsonl-meta-row">
                      <span className="jsonl-meta-label">
                        {m.tools_jsonl_detail_size()}
                      </span>
                      <span className="jsonl-meta-val">
                        {formatSizeMb(activeRecord.sizeMb)}
                      </span>
                    </div>

                    <div className="jsonl-meta-row">
                      <span className="jsonl-meta-label">
                        {m.tools_jsonl_detail_duration()}
                      </span>
                      <span className="jsonl-meta-val">
                        {formatDuration(activeRecord.durationSeconds)}
                        {activeRecord.durationSeconds !== null
                          ? ` (${activeRecord.durationSeconds.toFixed(1)}s)`
                          : ""}
                      </span>
                    </div>

                    <div className="jsonl-meta-row">
                      <span className="jsonl-meta-label">
                        {m.tools_jsonl_detail_windows()}
                      </span>
                      <span className="jsonl-meta-val">
                        {activeRecord.windowCount ?? "—"}
                      </span>
                    </div>

                    <div className="jsonl-meta-row">
                      <span className="jsonl-meta-label">
                        {m.tools_jsonl_detail_ts()}
                      </span>
                      <span className="jsonl-meta-val">
                        {activeRecord.ts ?? "—"}
                      </span>
                    </div>
                  </div>

                  <hr className="jsonl-divider" />

                  <div className="jsonl-dimensions-section">
                    <span className="jsonl-section-caption">
                      {m.tools_jsonl_detail_dimensions()}
                    </span>
                    {activeRecord.dimensions.length > 0 ? (
                      <div className="jsonl-dimensions-list">
                        {activeRecord.dimensions.map((dim) => (
                          <DimensionCard key={dim.key} dim={dim} />
                        ))}
                      </div>
                    ) : (
                      <EmptyState
                        size="compact"
                        description={m.tools_jsonl_detail_no_dimensions()}
                      />
                    )}
                  </div>

                  <div className="jsonl-raw-section">
                    <div className="jsonl-raw-actions">
                      <Button
                        variant="regular"
                        size="sm"
                        icon={<Code2 size={14} />}
                        onClick={() => setShowRawJson((prev) => !prev)}
                      >
                        {showRawJson
                          ? m.tools_jsonl_detail_hide_raw()
                          : m.tools_jsonl_detail_show_raw()}
                      </Button>
                      {showRawJson ? (
                        <CopyButton
                          text={activeRawJson}
                          label={m.tools_jsonl_copy_value()}
                          copiedLabel={m.tools_jsonl_copied()}
                        />
                      ) : null}
                    </div>
                    {showRawJson ? (
                      <pre className="jsonl-raw-pre">
                        <code>{activeRawJson}</code>
                      </pre>
                    ) : null}
                  </div>
                </>
              ) : (
                <EmptyState description={m.tools_jsonl_select_hint()} />
              )}
            </div>
          </div>
        </>
      ) : null}
    </div>
  );
}

export default JsonlAnalyzerTool;
