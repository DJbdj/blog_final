import { Lightbulb, RotateCcw } from "lucide-react";
import { useMemo, useRef, useState } from "react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Callout } from "@/components/ui/callout";
import { CopyButton } from "@/components/ui/copy-button";
import { EmptyState } from "@/components/ui/empty-state";
import { SearchField } from "@/components/ui/search-field";
import { m } from "@/paraglide/messages";
import {
  filterSqlWords,
  getSqlCategories,
  getSqlWords,
} from "./sql-words.parser";
import "./sql-words-tool.css";

export interface SqlWordsToolProps {
  expanded?: boolean;
}

export function SqlWordsTool({ expanded = false }: SqlWordsToolProps) {
  const allWords = useMemo(() => getSqlWords(), []);
  const categories = useMemo(() => getSqlCategories(allWords), [allWords]);

  const [query, setQuery] = useState("");
  const [selectedCategory, setSelectedCategory] = useState<string | null>(null);
  const [selectedId, setSelectedId] = useState<number | null>(
    () => allWords[0]?.id ?? null,
  );

  const detailRef = useRef<HTMLDivElement>(null);
  const rowRefs = useRef<Map<number, HTMLTableRowElement>>(new Map());

  const filteredWords = useMemo(
    () =>
      filterSqlWords(allWords, {
        query,
        category: selectedCategory,
      }),
    [allWords, query, selectedCategory],
  );

  const activeWord = useMemo(() => {
    if (filteredWords.length === 0) return null;
    if (selectedId !== null) {
      const exact = filteredWords.find((entry) => entry.id === selectedId);
      if (exact) return exact;
    }
    return filteredWords[0] ?? null;
  }, [filteredWords, selectedId]);

  const selectWord = (id: number, scrollRow = false) => {
    setSelectedId(id);
    if (detailRef.current) {
      detailRef.current.scrollTop = 0;
    }
    if (scrollRow) {
      const row = rowRefs.current.get(id);
      row?.focus();
      row?.scrollIntoView({ block: "nearest" });
    }
  };

  const hasFilters = query.trim().length > 0 || selectedCategory !== null;

  const handleReset = () => {
    setQuery("");
    setSelectedCategory(null);
  };

  return (
    <div
      className="sql-tool tool-surface-root"
      data-expanded={expanded ? "true" : undefined}
    >
      <div className="sql-tool-toolbar">
        <SearchField
          value={query}
          onValueChange={setQuery}
          placeholder={m.tools_sql_search_placeholder()}
          clearLabel={m.tools_sql_search_clear()}
          shortcut={expanded ? undefined : "/"}
          className="sql-tool-search"
        />
        <div className="sql-tool-toolbar-meta">
          {hasFilters ? (
            <Button
              variant="regular"
              size="sm"
              icon={<RotateCcw size={14} />}
              onClick={handleReset}
            >
              {m.tools_sql_reset_filters()}
            </Button>
          ) : null}
          <span className="sql-tool-count" aria-live="polite">
            {m.tools_sql_count({
              shown: filteredWords.length,
              total: allWords.length,
            })}
          </span>
        </div>
      </div>

      <div
        className="sql-tool-categories"
        role="group"
        aria-label={m.tools_sql_category_filter_label()}
      >
        <Button
          variant={selectedCategory === null ? "primary" : "regular"}
          size="sm"
          className="sql-tool-cat-btn"
          aria-pressed={selectedCategory === null}
          onClick={() => setSelectedCategory(null)}
        >
          {m.tools_sql_category_all()}
          <span className="sql-tool-cat-count">{allWords.length}</span>
        </Button>
        {categories.map((cat) => {
          const isActive = selectedCategory === cat.full;
          return (
            <Button
              key={cat.full}
              variant={isActive ? "primary" : "regular"}
              size="sm"
              className="sql-tool-cat-btn"
              aria-pressed={isActive}
              onClick={() =>
                setSelectedCategory((prev) =>
                  prev === cat.full ? null : cat.full,
                )
              }
            >
              {cat.short}
              <span className="sql-tool-cat-count">{cat.count}</span>
            </Button>
          );
        })}
      </div>

      <div className="sql-tool-body">
        <div className="sql-tool-table-scroll">
          <table className="sql-tool-table">
            <thead>
              <tr>
                <th scope="col" className="sql-tool-col-id">
                  {m.tools_sql_col_id()}
                </th>
                <th scope="col" className="sql-tool-col-word">
                  {m.tools_sql_col_word()}
                </th>
                <th scope="col" className="sql-tool-col-meaning">
                  {m.tools_sql_col_meaning()}
                </th>
                <th scope="col" className="sql-tool-col-category">
                  {m.tools_sql_col_category()}
                </th>
              </tr>
            </thead>
            <tbody>
              {filteredWords.length === 0 ? (
                <tr>
                  <td colSpan={4}>
                    <EmptyState description={m.tools_sql_no_results()} />
                  </td>
                </tr>
              ) : (
                filteredWords.map((entry, index) => {
                  const isSelected = activeWord?.id === entry.id;
                  return (
                    <tr
                      key={entry.id}
                      ref={(node) => {
                        if (node) rowRefs.current.set(entry.id, node);
                        else rowRefs.current.delete(entry.id);
                      }}
                      tabIndex={0}
                      aria-selected={isSelected}
                      data-selected={isSelected ? "true" : undefined}
                      className="sql-tool-row"
                      onClick={() => selectWord(entry.id)}
                      onKeyDown={(event) => {
                        if (event.key === "Enter" || event.key === " ") {
                          event.preventDefault();
                          selectWord(entry.id);
                        } else if (event.key === "ArrowDown") {
                          event.preventDefault();
                          const next = filteredWords[index + 1];
                          if (next) selectWord(next.id, true);
                        } else if (event.key === "ArrowUp") {
                          event.preventDefault();
                          const prev = filteredWords[index - 1];
                          if (prev) selectWord(prev.id, true);
                        }
                      }}
                    >
                      <td className="sql-tool-col-id">{entry.id}</td>
                      <td className="sql-tool-col-word">{entry.word}</td>
                      <td className="sql-tool-col-meaning">{entry.meaning}</td>
                      <td className="sql-tool-col-category">
                        {entry.category}
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>

        <div ref={detailRef} className="sql-tool-detail">
          {activeWord ? (
            <>
              <div className="sql-tool-detail-header">
                <div>
                  <Badge tone="primary">{`【${activeWord.category}】`}</Badge>
                </div>
                <div className="sql-tool-word-line">
                  <span className="sql-tool-word-main">{activeWord.word}</span>
                  <span className="sql-tool-phonetic">
                    [{activeWord.phonetic}]
                  </span>
                </div>
                <div className="sql-tool-meaning-line">
                  <span className="sql-tool-field-label">
                    {m.tools_sql_meaning_label()}：
                  </span>
                  <span>{activeWord.meaning}</span>
                </div>
              </div>

              <hr className="sql-tool-divider" />

              <div className="sql-tool-examples">
                <span className="sql-tool-section-caption">
                  {m.tools_sql_examples_label()}
                </span>
                {activeWord.examples.map((example, exIndex) => (
                  <div
                    key={`${activeWord.id}-${exIndex}`}
                    className="sql-tool-example-card"
                  >
                    <div className="sql-tool-example-top">
                      <span
                        className="sql-tool-dialect"
                        data-dialect={example.dialectKind}
                      >
                        [{example.db}]
                      </span>
                      <code className="sql-tool-code">{example.code}</code>
                      <CopyButton
                        text={example.code}
                        label={m.common_copy_code()}
                        copiedLabel={m.common_code_copied()}
                        className="sql-tool-copy"
                      />
                    </div>
                    {example.comment ? (
                      <div className="sql-tool-comment">
                        -- {example.comment}
                      </div>
                    ) : null}
                  </div>
                ))}
              </div>

              <hr className="sql-tool-divider" />

              <div className="sql-tool-translation">
                <span className="sql-tool-field-label">
                  {m.tools_sql_translation_label()}：
                </span>
                <span>{activeWord.translation}</span>
              </div>

              {activeWord.extension ? (
                <Callout tone="warning" icon={Lightbulb}>
                  <span className="sql-tool-extension-title">
                    {m.tools_sql_extension_label()}
                  </span>
                  <div className="sql-tool-extension-text">
                    {activeWord.extension}
                  </div>
                </Callout>
              ) : null}
            </>
          ) : (
            <EmptyState description={m.tools_sql_select_hint()} />
          )}
        </div>
      </div>
    </div>
  );
}
