import { SQL_WORDS_RAW_TEXT } from "./sql-words.data";

export type SqlDialectKind = "default" | "mysql" | "sqlserver" | "oracle";

export interface SqlExample {
  db: string;
  dialectKind: SqlDialectKind;
  code: string;
  comment: string | null;
  rawSql: string;
}

export interface SqlWordEntry {
  id: number;
  word: string;
  phonetic: string;
  meaning: string;
  examples: Array<SqlExample>;
  translation: string;
  category: string;
  shortCategory: string;
  extension: string;
  searchIndex: string;
}

const EXAMPLE_PATTERN = /^例句(?:\((.*?)\))?[：:](.*)$/;
const WORD_PATTERN = /^(\d+)\.\s+([A-Z_]+)\s+\[(.*?)\]\s+(.*)$/;

export function resolveDialectKind(db: string): SqlDialectKind {
  const lower = db.toLowerCase();
  if (
    lower.includes("mysql") ||
    lower.includes("pg") ||
    lower.includes("postgres")
  ) {
    return "mysql";
  }
  if (lower.includes("sql server") || lower.includes("mssql")) {
    return "sqlserver";
  }
  if (lower.includes("oracle")) {
    return "oracle";
  }
  return "default";
}

export function shortenCategoryName(category: string): string {
  return category.replace(/^[一二三四五六七八九十]+、\s*/, "").trim();
}

function splitSqlExample(rawSql: string): {
  code: string;
  comment: string | null;
} {
  const commentIndex = rawSql.indexOf(" -- ");
  if (commentIndex === -1) {
    return { code: rawSql.trim(), comment: null };
  }
  return {
    code: rawSql.slice(0, commentIndex).trim(),
    comment: rawSql.slice(commentIndex + 4).trim(),
  };
}

function buildSearchIndex(entry: Omit<SqlWordEntry, "searchIndex">): string {
  return [
    entry.word,
    entry.phonetic,
    entry.meaning,
    entry.translation,
    entry.category,
    entry.extension,
    ...entry.examples.flatMap((ex) => [ex.db, ex.rawSql]),
  ]
    .join("\n")
    .toUpperCase();
}

export function parseSqlWords(textData: string): Array<SqlWordEntry> {
  const words: Array<Omit<SqlWordEntry, "searchIndex">> = [];
  let currentCategory = "未分类";
  let currentWord: Omit<SqlWordEntry, "searchIndex"> | null = null;
  let inExtension = false;

  const lines = textData.split(/\r?\n/);

  for (const rawLine of lines) {
    const line = rawLine.trim();
    if (!line || line.startsWith("====")) continue;

    if (line.startsWith("【") && line.endsWith("】")) {
      currentCategory = line.slice(1, -1);
      inExtension = false;
      continue;
    }

    const wordMatch = WORD_PATTERN.exec(line);
    if (wordMatch) {
      if (currentWord) {
        words.push(currentWord);
      }
      currentWord = {
        id: Number.parseInt(wordMatch[1]!, 10),
        word: wordMatch[2]!,
        phonetic: wordMatch[3]!,
        meaning: wordMatch[4]!,
        examples: [],
        translation: "",
        category: currentCategory,
        shortCategory: shortenCategoryName(currentCategory),
        extension: "",
      };
      inExtension = false;
      continue;
    }

    const EXTENSION_PREFIX = "💡 扩展：";
    if (line.startsWith(EXTENSION_PREFIX) && currentWord) {
      currentWord.extension = `${line
        .slice(EXTENSION_PREFIX.length)
        .replace(/^[：:]\s*/, "")
        .trim()}\n`;
      inExtension = true;
      continue;
    }

    if (inExtension && currentWord) {
      const isNewField =
        line.startsWith("例句") ||
        line.startsWith("译文") ||
        line.startsWith("【") ||
        /^\d+\./.test(line);
      if (!isNewField) {
        currentWord.extension += `${line}\n`;
        continue;
      }
      inExtension = false;
    }

    const exampleMatch = EXAMPLE_PATTERN.exec(line);
    if (exampleMatch && currentWord) {
      const db = exampleMatch[1] || "通用";
      const rawSql = (exampleMatch[2] ?? "").trim();
      const { code, comment } = splitSqlExample(rawSql);
      currentWord.examples.push({
        db,
        dialectKind: resolveDialectKind(db),
        code,
        comment,
        rawSql,
      });
      inExtension = false;
      continue;
    }

    if (line.startsWith("译文：") && currentWord) {
      currentWord.translation = line.slice(3).trim();
      inExtension = false;
      continue;
    }
  }

  if (currentWord) {
    words.push(currentWord);
  }

  return words.map((entry) => {
    const normalized = {
      ...entry,
      extension: entry.extension.trim(),
    };
    return {
      ...normalized,
      searchIndex: buildSearchIndex(normalized),
    };
  });
}

let cachedWords: Array<SqlWordEntry> | null = null;
let cachedCategories: Array<{
  full: string;
  short: string;
  count: number;
}> | null = null;

export function getSqlWords(): Array<SqlWordEntry> {
  if (!cachedWords) {
    cachedWords = parseSqlWords(SQL_WORDS_RAW_TEXT);
  }
  return cachedWords;
}

export function getSqlCategories(
  entries: ReadonlyArray<SqlWordEntry> = getSqlWords(),
): Array<{ full: string; short: string; count: number }> {
  if (entries === cachedWords && cachedCategories) {
    return cachedCategories;
  }
  const map = new Map<string, { full: string; short: string; count: number }>();
  for (const entry of entries) {
    const existing = map.get(entry.category);
    if (existing) {
      existing.count += 1;
    } else {
      map.set(entry.category, {
        full: entry.category,
        short: entry.shortCategory,
        count: 1,
      });
    }
  }
  const result = [...map.values()];
  if (entries === cachedWords) {
    cachedCategories = result;
  }
  return result;
}

export function filterSqlWords(
  entries: ReadonlyArray<SqlWordEntry>,
  options: { query?: string; category?: string | null },
): Array<SqlWordEntry> {
  const normalizedQuery = (options.query ?? "").trim().toUpperCase();
  const category = options.category || null;

  if (!normalizedQuery && !category) {
    return [...entries];
  }

  return entries.filter((entry) => {
    if (category && entry.category !== category) return false;
    if (normalizedQuery && !entry.searchIndex.includes(normalizedQuery)) {
      return false;
    }
    return true;
  });
}
