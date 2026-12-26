export type QuestionType = "bool" | "score";

export interface BoolCriteria {
  true_description: string;
  false_description: string;
}

export interface QuestionItem {
  id: string;
  key: string;
  type: QuestionType;
  weight: number;
  weightText: string;
  instructions: string;
  boolCriteria: BoolCriteria;
  scoreCriteria: Array<string>;
  extraFields: Record<string, unknown>;
}

export interface QuestionDocument {
  questions: Array<QuestionItem>;
  extraTopLevel: Record<string, unknown>;
}

export interface QuestionWeightShare {
  id: string;
  key: string;
  type: QuestionType;
  weight: number;
  sharePct: number;
}

export interface QuestionAnalysis {
  total: number;
  boolCount: number;
  scoreCount: number;
  positiveWeightSum: number;
  negativeWeightSum: number;
  totalAbsWeight: number;
  shares: Array<QuestionWeightShare>;
}

export type QuestionIssueCode =
  | "empty_key"
  | "duplicate_key"
  | "invalid_weight"
  | "zero_weight"
  | "empty_instructions"
  | "empty_bool_criteria"
  | "min_score_criteria"
  | "empty_score_level";

export interface QuestionValidationIssue {
  id: string;
  questionId: string;
  questionIndex: number;
  questionKey: string;
  severity: "error" | "warning";
  code: QuestionIssueCode;
}

let nextItemSeq = 1;

export function createQuestionId(): string {
  nextItemSeq += 1;
  return `q-${nextItemSeq}`;
}

export function createEmptyQuestion(type: QuestionType): QuestionItem {
  return {
    id: createQuestionId(),
    key: "",
    type,
    weight: type === "bool" ? 10 : 15,
    weightText: type === "bool" ? "10" : "15",
    instructions: "",
    boolCriteria: {
      true_description: "",
      false_description: "",
    },
    scoreCriteria:
      type === "score"
        ? ["Poor: ...", "Fair: ...", "Good: ...", "Excellent: ..."]
        : ["", ""],
    extraFields: {},
  };
}

// ---------------------------------------------------------------------------
// Minimal, YAML 1.2 / PyYAML-compatible parser (supports indentless sequences,
// multi-line single/double/plain folded scalars, literal/folded block scalars,
// nested mappings/sequences, comments, and JSON flow collections).
// ---------------------------------------------------------------------------

interface YamlCursor {
  lines: Array<string>;
  index: number;
}

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function countIndent(line: string): number {
  let indent = 0;
  while (indent < line.length && line[indent] === " ") indent++;
  return indent;
}

function stripInlineComment(raw: string): string {
  let inSingle = false;
  let inDouble = false;
  for (let i = 0; i < raw.length; i++) {
    const ch = raw[i];
    if (ch === "'" && !inDouble) {
      if (inSingle && raw[i + 1] === "'") {
        i++;
        continue;
      }
      inSingle = !inSingle;
    } else if (ch === '"' && !inSingle) {
      if (inDouble && ch === '"') {
        let backslashes = 0;
        let k = i - 1;
        while (k >= 0 && raw[k] === "\\") {
          backslashes++;
          k--;
        }
        if (backslashes % 2 === 1) continue;
      }
      inDouble = !inDouble;
    } else if (
      ch === "#" &&
      !inSingle &&
      !inDouble &&
      (i === 0 || raw[i - 1] === " " || raw[i - 1] === "\t")
    ) {
      return raw.slice(0, i).trimEnd();
    }
  }
  return raw.trimEnd();
}

function skipIgnoredLines(cursor: YamlCursor): void {
  while (cursor.index < cursor.lines.length) {
    const raw = cursor.lines[cursor.index] ?? "";
    const trimmed = raw.trim();
    if (
      trimmed === "" ||
      trimmed.startsWith("#") ||
      trimmed === "---" ||
      trimmed === "..."
    ) {
      cursor.index++;
      continue;
    }
    break;
  }
}

function isSequenceLine(trimmed: string): boolean {
  return trimmed === "-" || trimmed.startsWith("- ");
}

function findMappingColon(text: string): number {
  let inSingle = false;
  let inDouble = false;
  let braceDepth = 0;
  let bracketDepth = 0;
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (inDouble && ch === "\\") {
      i++;
      continue;
    }
    if (ch === "'" && !inDouble) {
      if (inSingle && text[i + 1] === "'") {
        i++;
        continue;
      }
      inSingle = !inSingle;
    } else if (ch === '"' && !inSingle) {
      inDouble = !inDouble;
    } else if (!inSingle && !inDouble) {
      if (ch === "{") braceDepth++;
      else if (ch === "}") braceDepth = Math.max(0, braceDepth - 1);
      else if (ch === "[") bracketDepth++;
      else if (ch === "]") bracketDepth = Math.max(0, bracketDepth - 1);
      else if (
        ch === ":" &&
        braceDepth === 0 &&
        bracketDepth === 0 &&
        (i + 1 === text.length || text[i + 1] === " " || text[i + 1] === "\t")
      ) {
        return i;
      }
    }
  }
  return -1;
}

function unescapeDoubleQuoted(raw: string): string {
  let out = "";
  for (let i = 0; i < raw.length; i++) {
    const ch = raw[i];
    if (ch !== "\\" || i + 1 >= raw.length) {
      out += ch;
      continue;
    }
    const next = raw[i + 1];
    i++;
    switch (next) {
      case "n":
        out += "\n";
        break;
      case "r":
        out += "\r";
        break;
      case "t":
        out += "\t";
        break;
      case '"':
        out += '"';
        break;
      case "\\":
        out += "\\";
        break;
      case "/":
        out += "/";
        break;
      case "0":
        out += "\0";
        break;
      case "u": {
        const hex = raw.slice(i + 1, i + 5);
        if (/^[0-9a-fA-F]{4}$/.test(hex)) {
          out += String.fromCharCode(Number.parseInt(hex, 16));
          i += 4;
        } else {
          out += "\\u";
        }
        break;
      }
      default:
        out += next;
        break;
    }
  }
  return out;
}

function foldFlowLines(rawLines: Array<string>): string {
  if (rawLines.length === 1) return rawLines[0] ?? "";
  let out = rawLines[0]!.trimEnd();
  let emptyCount = 0;
  for (let i = 1; i < rawLines.length; i++) {
    const segment = rawLines[i]!.trim();
    if (segment === "") {
      emptyCount++;
      continue;
    }
    if (emptyCount > 0) {
      out += "\n".repeat(emptyCount) + segment;
      emptyCount = 0;
    } else {
      out += (out.length > 0 ? " " : "") + segment;
    }
  }
  if (emptyCount > 0) {
    out += "\n".repeat(emptyCount);
  }
  return out;
}

function readSingleQuotedScalar(
  firstFragment: string,
  cursor: YamlCursor,
  startLineNumber: number,
): string {
  const segments: Array<string> = [];
  let current = firstFragment.slice(1); // drop opening '

  while (true) {
    let i = 0;
    let closedAt = -1;
    let decoded = "";
    while (i < current.length) {
      if (current[i] === "'") {
        if (current[i + 1] === "'") {
          decoded += "'";
          i += 2;
          continue;
        }
        closedAt = i;
        break;
      }
      decoded += current[i];
      i++;
    }

    if (closedAt !== -1) {
      segments.push(decoded);
      const trailing = stripInlineComment(current.slice(closedAt + 1)).trim();
      if (trailing !== "") {
        throw new Error(
          `Unexpected characters after closing quote on line ${startLineNumber}`,
        );
      }
      return foldFlowLines(segments);
    }

    segments.push(decoded);
    if (cursor.index >= cursor.lines.length) {
      throw new Error(
        `Unterminated single-quoted string starting at line ${startLineNumber}`,
      );
    }
    current = cursor.lines[cursor.index] ?? "";
    cursor.index++;
  }
}

function readDoubleQuotedScalar(
  firstFragment: string,
  cursor: YamlCursor,
  startLineNumber: number,
): string {
  const segments: Array<string> = [];
  let current = firstFragment.slice(1); // drop opening "

  while (true) {
    let i = 0;
    let closedAt = -1;
    let rawChunk = "";
    while (i < current.length) {
      const ch = current[i];
      if (ch === "\\" && i + 1 < current.length) {
        rawChunk += ch + current[i + 1];
        i += 2;
        continue;
      }
      if (ch === '"') {
        closedAt = i;
        break;
      }
      rawChunk += ch;
      i++;
    }

    if (closedAt !== -1) {
      segments.push(unescapeDoubleQuoted(rawChunk));
      const trailing = stripInlineComment(current.slice(closedAt + 1)).trim();
      if (trailing !== "") {
        throw new Error(
          `Unexpected characters after closing quote on line ${startLineNumber}`,
        );
      }
      return foldFlowLines(segments);
    }

    segments.push(unescapeDoubleQuoted(rawChunk));
    if (cursor.index >= cursor.lines.length) {
      throw new Error(
        `Unterminated double-quoted string starting at line ${startLineNumber}`,
      );
    }
    current = cursor.lines[cursor.index] ?? "";
    cursor.index++;
  }
}

function readBlockScalar(
  header: string,
  cursor: YamlCursor,
  parentIndent: number,
): string {
  const match = /^([|>])([+-])?(\d+)?$/.exec(header.trim());
  if (!match) {
    throw new Error(`Invalid block scalar header: ${header}`);
  }
  const style = match[1] as "|" | ">";
  const chomp = (match[2] as "+" | "-" | undefined) ?? "clip";
  const explicitIndent = match[3] ? Number(match[3]) : null;

  const collected: Array<{ indent: number; text: string; blank: boolean }> = [];
  let blockIndent: number | null =
    explicitIndent !== null ? parentIndent + explicitIndent : null;

  while (cursor.index < cursor.lines.length) {
    const line = cursor.lines[cursor.index] ?? "";
    if (line.trim() === "") {
      collected.push({ indent: 0, text: "", blank: true });
      cursor.index++;
      continue;
    }
    const indent = countIndent(line);
    if (blockIndent === null) {
      if (indent <= parentIndent) break;
      blockIndent = indent;
    }
    if (indent < blockIndent) break;
    collected.push({
      indent,
      text: line.slice(blockIndent),
      blank: false,
    });
    cursor.index++;
  }

  let trailingBlankCount = 0;
  while (collected.length > 0 && collected[collected.length - 1]?.blank) {
    collected.pop();
    trailingBlankCount++;
  }

  if (collected.length === 0) {
    return chomp === "+" ? "\n".repeat(trailingBlankCount) : "";
  }

  let result = "";
  if (style === "|") {
    result = collected
      .map((entry) => (entry.blank ? "" : entry.text))
      .join("\n");
  } else {
    // Folded block scalar (>): fold single newlines between non-indented lines into spaces.
    let out = "";
    let blankRun = 0;
    let prevIndented = false;
    for (let i = 0; i < collected.length; i++) {
      const entry = collected[i]!;
      if (entry.blank) {
        blankRun++;
        continue;
      }
      const isMoreIndented = entry.text.startsWith(" ");
      if (out.length === 0) {
        out = entry.text;
      } else if (blankRun > 0) {
        out +=
          "\n".repeat(blankRun) +
          (isMoreIndented || prevIndented ? "\n" : "") +
          entry.text;
        blankRun = 0;
      } else if (isMoreIndented || prevIndented) {
        out += `\n${entry.text}`;
      } else {
        out += ` ${entry.text}`;
      }
      prevIndented = isMoreIndented;
    }
    result = out;
  }

  if (chomp === "-") return result;
  if (chomp === "+") return result + "\n".repeat(trailingBlankCount + 1);
  return `${result}\n`;
}

function parsePlainScalarAtom(text: string): unknown {
  if (
    text === "" ||
    text === "null" ||
    text === "~" ||
    text === "Null" ||
    text === "NULL"
  ) {
    return null;
  }
  if (text === "true" || text === "True" || text === "TRUE") return true;
  if (text === "false" || text === "False" || text === "FALSE") return false;
  if (/^[+-]?(?:\d+\.?\d*|\.\d+)(?:[eE][+-]?\d+)?$/.test(text)) {
    const num = Number(text);
    if (Number.isFinite(num)) return num;
  }
  if (
    (text.startsWith("[") && text.endsWith("]")) ||
    (text.startsWith("{") && text.endsWith("}"))
  ) {
    try {
      return JSON.parse(text);
    } catch {
      // Keep as plain string if not valid JSON flow syntax.
    }
  }
  return text;
}

function readPlainScalar(
  firstLine: string,
  cursor: YamlCursor,
  parentIndent: number,
): unknown {
  const cleanedFirst = stripInlineComment(firstLine).trim();
  const segments: Array<string> = [cleanedFirst];

  while (cursor.index < cursor.lines.length) {
    const peek = cursor.lines[cursor.index] ?? "";
    const trimmed = peek.trim();
    if (trimmed === "") {
      // Only fold blank lines if a continuation line follows with indent > parentIndent.
      let lookahead = cursor.index + 1;
      while (
        lookahead < cursor.lines.length &&
        (cursor.lines[lookahead] ?? "").trim() === ""
      ) {
        lookahead++;
      }
      if (lookahead >= cursor.lines.length) break;
      const nextNonEmpty = cursor.lines[lookahead] ?? "";
      const nextIndent = countIndent(nextNonEmpty);
      const nextTrimmed = nextNonEmpty.trim();
      if (
        nextIndent <= parentIndent ||
        nextTrimmed.startsWith("#") ||
        isSequenceLine(nextTrimmed) ||
        findMappingColon(nextTrimmed) !== -1
      ) {
        break;
      }
      segments.push("");
      cursor.index++;
      continue;
    }
    if (trimmed.startsWith("#")) break;
    const indent = countIndent(peek);
    if (indent <= parentIndent) break;
    if (isSequenceLine(trimmed) || findMappingColon(trimmed) !== -1) break;
    segments.push(stripInlineComment(trimmed));
    cursor.index++;
  }

  if (segments.length === 1) {
    return parsePlainScalarAtom(segments[0]!);
  }
  return foldFlowLines(segments);
}

function parseInlineValue(
  rawValue: string,
  cursor: YamlCursor,
  parentIndent: number,
  lineNumber: number,
): unknown {
  const trimmed = rawValue.trimStart();
  if (trimmed === "" || trimmed.startsWith("#")) return null;
  if (trimmed.startsWith("'")) {
    return readSingleQuotedScalar(trimmed, cursor, lineNumber);
  }
  if (trimmed.startsWith('"')) {
    return readDoubleQuotedScalar(trimmed, cursor, lineNumber);
  }
  if (/^[|>][+-]?\d*(?:\s*#.*)?$/.test(trimmed)) {
    return readBlockScalar(stripInlineComment(trimmed), cursor, parentIndent);
  }
  return readPlainScalar(trimmed, cursor, parentIndent);
}

function unquoteKey(rawKey: string): string {
  const trimmed = rawKey.trim();
  if (trimmed.startsWith("'") && trimmed.endsWith("'") && trimmed.length >= 2) {
    return trimmed.slice(1, -1).replaceAll("''", "'");
  }
  if (trimmed.startsWith('"') && trimmed.endsWith('"') && trimmed.length >= 2) {
    return unescapeDoubleQuoted(trimmed.slice(1, -1));
  }
  return trimmed;
}

function parseSequence(cursor: YamlCursor, seqIndent: number): Array<unknown> {
  const items: Array<unknown> = [];

  while (true) {
    skipIgnoredLines(cursor);
    if (cursor.index >= cursor.lines.length) break;

    const rawLine = cursor.lines[cursor.index] ?? "";
    const indent = countIndent(rawLine);
    const trimmed = rawLine.trim();
    if (indent !== seqIndent || !isSequenceLine(trimmed)) {
      break;
    }

    const lineNumber = cursor.index + 1;
    cursor.index++;

    const afterDash = rawLine.slice(indent + 1);
    const trimmedAfter = afterDash.trim();

    if (trimmedAfter === "" || trimmedAfter.startsWith("#")) {
      skipIgnoredLines(cursor);
      if (cursor.index >= cursor.lines.length) {
        items.push(null);
        continue;
      }
      const nextIndent = countIndent(cursor.lines[cursor.index] ?? "");
      if (nextIndent > seqIndent) {
        items.push(parseBlock(cursor, nextIndent));
      } else {
        items.push(null);
      }
      continue;
    }

    const itemIndent =
      indent + 1 + (afterDash.length - afterDash.trimStart().length);
    const colonIdx = findMappingColon(trimmedAfter);
    if (
      colonIdx !== -1 &&
      !trimmedAfter.startsWith("'") &&
      !trimmedAfter.startsWith('"') &&
      !trimmedAfter.startsWith("[") &&
      !trimmedAfter.startsWith("{")
    ) {
      // Inline mapping inside a sequence item: `- key: value` followed by lines at `itemIndent`.
      const entryObj: Record<string, unknown> = {};
      const key = unquoteKey(trimmedAfter.slice(0, colonIdx));
      const rest = trimmedAfter.slice(colonIdx + 1).trimStart();
      if (rest === "" || rest.startsWith("#")) {
        entryObj[key] = parseNestedMappingValue(cursor, itemIndent);
      } else {
        entryObj[key] = parseInlineValue(rest, cursor, itemIndent, lineNumber);
      }
      parseMappingEntries(cursor, itemIndent, entryObj);
      items.push(entryObj);
      continue;
    }

    items.push(parseInlineValue(trimmedAfter, cursor, seqIndent, lineNumber));
  }

  return items;
}

function parseNestedMappingValue(
  cursor: YamlCursor,
  parentIndent: number,
): unknown {
  skipIgnoredLines(cursor);
  if (cursor.index >= cursor.lines.length) return null;

  const nextLine = cursor.lines[cursor.index] ?? "";
  const nextIndent = countIndent(nextLine);
  const nextTrimmed = nextLine.trim();

  // PyYAML outputs indentless sequences at the same indent as the parent key.
  if (nextIndent === parentIndent && isSequenceLine(nextTrimmed)) {
    return parseSequence(cursor, nextIndent);
  }
  if (nextIndent > parentIndent) {
    return parseBlock(cursor, nextIndent);
  }
  return null;
}

function parseMappingEntries(
  cursor: YamlCursor,
  mapIndent: number,
  target: Record<string, unknown>,
): Record<string, unknown> {
  while (true) {
    skipIgnoredLines(cursor);
    if (cursor.index >= cursor.lines.length) break;

    const rawLine = cursor.lines[cursor.index] ?? "";
    const indent = countIndent(rawLine);
    const trimmed = rawLine.trim();
    if (indent !== mapIndent || isSequenceLine(trimmed)) break;

    const colonIdx = findMappingColon(trimmed);
    if (colonIdx === -1) {
      throw new Error(
        `Expected "key: value" mapping entry on line ${cursor.index + 1}`,
      );
    }

    const lineNumber = cursor.index + 1;
    cursor.index++;

    const key = unquoteKey(trimmed.slice(0, colonIdx));
    const rest = trimmed.slice(colonIdx + 1).trimStart();
    if (rest === "" || rest.startsWith("#")) {
      target[key] = parseNestedMappingValue(cursor, mapIndent);
    } else {
      target[key] = parseInlineValue(rest, cursor, mapIndent, lineNumber);
    }
  }
  return target;
}

function parseBlock(cursor: YamlCursor, blockIndent: number): unknown {
  skipIgnoredLines(cursor);
  if (cursor.index >= cursor.lines.length) return null;
  const line = cursor.lines[cursor.index] ?? "";
  const trimmed = line.trim();
  if (isSequenceLine(trimmed)) {
    return parseSequence(cursor, blockIndent);
  }
  if (findMappingColon(trimmed) !== -1) {
    return parseMappingEntries(cursor, blockIndent, {});
  }
  const lineNumber = cursor.index + 1;
  cursor.index++;
  return parseInlineValue(trimmed, cursor, blockIndent, lineNumber);
}

export function parseYaml(rawText: string): unknown {
  const cleaned = rawText.replace(/^\uFEFF/, "").replaceAll("\r\n", "\n");
  const trimmed = cleaned.trim();
  if (!trimmed) return null;

  // JSON is valid YAML 1.2.
  if (trimmed.startsWith("{") || trimmed.startsWith("[")) {
    try {
      return JSON.parse(trimmed);
    } catch {
      // Fall through to YAML block parser.
    }
  }

  const cursor: YamlCursor = {
    lines: cleaned.split("\n"),
    index: 0,
  };
  skipIgnoredLines(cursor);
  if (cursor.index >= cursor.lines.length) return null;
  const firstIndent = countIndent(cursor.lines[cursor.index] ?? "");
  return parseBlock(cursor, firstIndent);
}

function coerceString(value: unknown): string {
  if (typeof value === "string") return value;
  if (typeof value === "number" || typeof value === "boolean") {
    return String(value);
  }
  if (value === null || value === undefined) return "";
  return JSON.stringify(value);
}

function normalizeQuestionEntry(raw: unknown, index: number): QuestionItem {
  if (!isPlainObject(raw)) {
    throw new Error(`Question #${index + 1} must be a YAML mapping object`);
  }

  const key = coerceString(raw.key);
  const rawType = typeof raw.type === "string" ? raw.type.toLowerCase() : "";
  const rawCriteria = raw.criteria;

  const inferredType: QuestionType =
    rawType === "score" || Array.isArray(rawCriteria) ? "score" : "bool";

  const weightNum =
    typeof raw.weight === "number"
      ? raw.weight
      : typeof raw.weight === "string" && raw.weight.trim() !== ""
        ? Number(raw.weight)
        : 0;
  const safeWeight = Number.isFinite(weightNum) ? weightNum : 0;

  const instructions = coerceString(raw.instructions).replace(/\n+$/, "");

  let boolCriteria: BoolCriteria = {
    true_description: "",
    false_description: "",
  };
  let scoreCriteria: Array<string> = ["", ""];

  if (inferredType === "bool") {
    if (isPlainObject(rawCriteria)) {
      boolCriteria = {
        true_description: coerceString(rawCriteria.true_description),
        false_description: coerceString(rawCriteria.false_description),
      };
    }
  } else if (Array.isArray(rawCriteria)) {
    scoreCriteria = rawCriteria.map((entry) => coerceString(entry));
  } else if (isPlainObject(rawCriteria)) {
    scoreCriteria = Object.keys(rawCriteria)
      .sort((a, b) => Number(a) - Number(b))
      .map((k) => coerceString(rawCriteria[k]));
  }

  const knownKeys = new Set([
    "key",
    "type",
    "weight",
    "instructions",
    "criteria",
  ]);
  const extraFields: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(raw)) {
    if (!knownKeys.has(k)) extraFields[k] = v;
  }

  return {
    id: createQuestionId(),
    key,
    type: inferredType,
    weight: safeWeight,
    weightText: String(safeWeight),
    instructions,
    boolCriteria,
    scoreCriteria,
    extraFields,
  };
}

export function parseQuestionsYaml(rawText: string): QuestionDocument {
  const parsed = parseYaml(rawText);
  if (parsed === null) {
    return { questions: [], extraTopLevel: {} };
  }

  let rawQuestions: unknown;
  const extraTopLevel: Record<string, unknown> = {};

  if (Array.isArray(parsed)) {
    rawQuestions = parsed;
  } else if (isPlainObject(parsed)) {
    if (!("questions" in parsed)) {
      throw new Error('Missing top-level "questions" list');
    }
    rawQuestions = parsed.questions;
    for (const [k, v] of Object.entries(parsed)) {
      if (k !== "questions") extraTopLevel[k] = v;
    }
  } else {
    throw new Error("Root YAML value must be a mapping containing questions");
  }

  if (rawQuestions === null || rawQuestions === undefined) {
    return { questions: [], extraTopLevel };
  }
  if (!Array.isArray(rawQuestions)) {
    throw new Error('"questions" must be a YAML list');
  }

  return {
    questions: rawQuestions.map((entry, idx) =>
      normalizeQuestionEntry(entry, idx),
    ),
    extraTopLevel,
  };
}

// ---------------------------------------------------------------------------
// YAML Serializer (clean, PyYAML-compatible output matching questions.yaml)
// ---------------------------------------------------------------------------

const RESERVED_PLAIN_SCALARS = new Set([
  "null",
  "~",
  "true",
  "false",
  "yes",
  "no",
  "on",
  "off",
]);

function needsQuoting(value: string): boolean {
  if (value === "") return true;
  if (value.trim() !== value) return true;
  if (RESERVED_PLAIN_SCALARS.has(value.toLowerCase())) return true;
  if (/^[+-]?(?:\d+\.?\d*|\.\d+)(?:[eE][+-]?\d+)?$/.test(value)) return true;
  if (/^[-?:,[\]{}#&*!|>'"%@`]/.test(value)) return true;
  if (/:\s/.test(value) || value.endsWith(":")) return true;
  if (/\s#/.test(value)) return true;
  if (/[\t\r\n]/.test(value)) return true;
  return false;
}

function quoteSingleYaml(value: string): string {
  return `'${value.replaceAll("'", "''")}'`;
}

function formatYamlString(value: string, indentSpaces: number): string {
  const normalized = value.replaceAll("\r\n", "\n");
  if (normalized.includes("\n")) {
    const chomp = normalized.endsWith("\n") ? "|" : "|-";
    const body = normalized.endsWith("\n")
      ? normalized.slice(0, -1)
      : normalized;
    const prefix = " ".repeat(indentSpaces);
    const lines = body
      .split("\n")
      .map((line) => (line === "" ? "" : `${prefix}${line}`));
    return `${chomp}\n${lines.join("\n")}`;
  }
  if (!needsQuoting(normalized)) return normalized;
  return quoteSingleYaml(normalized);
}

function serializeGenericValue(value: unknown, indent: number): string {
  if (value === null || value === undefined) return "null";
  if (typeof value === "boolean" || typeof value === "number") {
    return String(value);
  }
  if (typeof value === "string") {
    return formatYamlString(value, indent + 2);
  }
  if (Array.isArray(value)) {
    if (value.length === 0) return "[]";
    const pad = " ".repeat(indent);
    return (
      "\n" +
      value
        .map((item) => {
          const serialized = serializeGenericValue(item, indent + 2);
          if (serialized.startsWith("\n")) {
            return `${pad}-${serialized}`;
          }
          return `${pad}- ${serialized}`;
        })
        .join("\n")
    );
  }
  if (isPlainObject(value)) {
    const entries = Object.entries(value);
    if (entries.length === 0) return "{}";
    const pad = " ".repeat(indent);
    return (
      "\n" +
      entries
        .map(([k, v]) => {
          const serialized = serializeGenericValue(v, indent + 2);
          if (serialized.startsWith("\n")) {
            return `${pad}${k}:${serialized}`;
          }
          return `${pad}${k}: ${serialized}`;
        })
        .join("\n")
    );
  }
  return quoteSingleYaml(coerceString(value));
}

export function serializeQuestionsYaml(doc: QuestionDocument): string {
  const lines: Array<string> = [];

  for (const [k, v] of Object.entries(doc.extraTopLevel)) {
    const serialized = serializeGenericValue(v, 2);
    if (serialized.startsWith("\n")) {
      lines.push(`${k}:${serialized}`);
    } else {
      lines.push(`${k}: ${serialized}`);
    }
  }

  if (doc.questions.length === 0) {
    lines.push("questions: []");
    return `${lines.join("\n")}\n`;
  }

  lines.push("questions:");
  for (const item of doc.questions) {
    lines.push(`- key: ${formatYamlString(item.key, 4)}`);
    lines.push(`  type: ${item.type}`);
    const weightVal = Number.isFinite(item.weight) ? item.weight : 0;
    lines.push(`  weight: ${weightVal}`);
    lines.push(`  instructions: ${formatYamlString(item.instructions, 4)}`);

    if (item.type === "bool") {
      lines.push("  criteria:");
      lines.push(
        `    true_description: ${formatYamlString(item.boolCriteria.true_description, 6)}`,
      );
      lines.push(
        `    false_description: ${formatYamlString(item.boolCriteria.false_description, 6)}`,
      );
    } else if (item.scoreCriteria.length === 0) {
      lines.push("  criteria: []");
    } else {
      lines.push("  criteria:");
      for (const level of item.scoreCriteria) {
        lines.push(`  - ${formatYamlString(level, 4)}`);
      }
    }

    for (const [extraKey, extraVal] of Object.entries(item.extraFields)) {
      const serialized = serializeGenericValue(extraVal, 4);
      if (serialized.startsWith("\n")) {
        lines.push(`  ${extraKey}:${serialized}`);
      } else {
        lines.push(`  ${extraKey}: ${serialized}`);
      }
    }
  }

  return `${lines.join("\n")}\n`;
}

// ---------------------------------------------------------------------------
// Rubric analysis & validation
// ---------------------------------------------------------------------------

export function analyzeQuestions(
  questions: ReadonlyArray<QuestionItem>,
): QuestionAnalysis {
  let boolCount = 0;
  let scoreCount = 0;
  let positiveWeightSum = 0;
  let negativeWeightSum = 0;
  let totalAbsWeight = 0;

  for (const item of questions) {
    if (item.type === "bool") boolCount++;
    else scoreCount++;

    const w = Number.isFinite(item.weight) ? item.weight : 0;
    if (w > 0) positiveWeightSum += w;
    else if (w < 0) negativeWeightSum += w;
    totalAbsWeight += Math.abs(w);
  }

  const shares: Array<QuestionWeightShare> = questions.map((item) => {
    const w = Number.isFinite(item.weight) ? item.weight : 0;
    return {
      id: item.id,
      key: item.key || "(untitled)",
      type: item.type,
      weight: w,
      sharePct: totalAbsWeight > 0 ? (Math.abs(w) / totalAbsWeight) * 100 : 0,
    };
  });

  return {
    total: questions.length,
    boolCount,
    scoreCount,
    positiveWeightSum,
    negativeWeightSum,
    totalAbsWeight,
    shares,
  };
}

export function validateQuestions(
  questions: ReadonlyArray<QuestionItem>,
): Array<QuestionValidationIssue> {
  const issues: Array<QuestionValidationIssue> = [];
  const seenKeys = new Map<string, number>();

  questions.forEach((item, idx) => {
    const trimmedKey = item.key.trim();
    const labelKey = trimmedKey || `#${idx + 1}`;

    if (!trimmedKey) {
      issues.push({
        id: `${item.id}-empty-key`,
        questionId: item.id,
        questionIndex: idx + 1,
        questionKey: labelKey,
        severity: "error",
        code: "empty_key",
      });
    } else {
      const prevCount = seenKeys.get(trimmedKey) ?? 0;
      seenKeys.set(trimmedKey, prevCount + 1);
      if (prevCount >= 1) {
        issues.push({
          id: `${item.id}-dup-key`,
          questionId: item.id,
          questionIndex: idx + 1,
          questionKey: trimmedKey,
          severity: "error",
          code: "duplicate_key",
        });
      }
    }

    const parsedWeight = Number(item.weightText.trim());
    if (item.weightText.trim() === "" || !Number.isFinite(parsedWeight)) {
      issues.push({
        id: `${item.id}-invalid-weight`,
        questionId: item.id,
        questionIndex: idx + 1,
        questionKey: labelKey,
        severity: "error",
        code: "invalid_weight",
      });
    } else if (parsedWeight === 0) {
      issues.push({
        id: `${item.id}-zero-weight`,
        questionId: item.id,
        questionIndex: idx + 1,
        questionKey: labelKey,
        severity: "warning",
        code: "zero_weight",
      });
    }

    if (!item.instructions.trim()) {
      issues.push({
        id: `${item.id}-empty-instructions`,
        questionId: item.id,
        questionIndex: idx + 1,
        questionKey: labelKey,
        severity: "error",
        code: "empty_instructions",
      });
    }

    if (item.type === "bool") {
      if (
        !item.boolCriteria.true_description.trim() ||
        !item.boolCriteria.false_description.trim()
      ) {
        issues.push({
          id: `${item.id}-bool-criteria`,
          questionId: item.id,
          questionIndex: idx + 1,
          questionKey: labelKey,
          severity: "error",
          code: "empty_bool_criteria",
        });
      }
    } else {
      if (item.scoreCriteria.length < 2) {
        issues.push({
          id: `${item.id}-score-min`,
          questionId: item.id,
          questionIndex: idx + 1,
          questionKey: labelKey,
          severity: "error",
          code: "min_score_criteria",
        });
      }
      if (item.scoreCriteria.some((level) => !level.trim())) {
        issues.push({
          id: `${item.id}-score-empty`,
          questionId: item.id,
          questionIndex: idx + 1,
          questionKey: labelKey,
          severity: "warning",
          code: "empty_score_level",
        });
      }
    }
  });

  return issues;
}

export const SAMPLE_QUESTIONS_YAML = `questions:
- key: has_watermark
  type: bool
  weight: -12
  instructions: 'Does a persistent, clearly visible watermark, channel logo, or station
    identification code appear for most of the video?

    '
  criteria:
    true_description: A fixed watermark, logo, or channel code is visible for most
      of the runtime.
    false_description: No persistent watermark; at most brief, partial, or easily
      missed markings.
- key: has_hardsub
  type: bool
  weight: -6
  instructions: Are there burned-in (hardcoded) subtitles displayed for most of the
    video?
  criteria:
    true_description: Subtitles are burned into the picture for most of the runtime.
    false_description: No burned-in subtitles, or only occasional brief ones.
- key: is_uncut
  type: bool
  weight: 10
  instructions: Is this a full, uncut version of the content rather than a teaser,
    preview, or clip?
  criteria:
    true_description: A complete, continuous piece of content.
    false_description: A preview, teaser, compilation, or clearly edited short version.
- key: favorite_outfit
  type: bool
  weight: 15
  instructions: 'Is the main subject wearing clothing the user likes — specifically
    lace, stockings, lingerie, or a distinctive costume?

    '
  criteria:
    true_description: The main subject is clearly wearing one of the preferred garments
      for most of the time.
    false_description: Plain everyday wear, bare, or the preferred garment only appears
      briefly or partially.
- key: quality
  type: score
  weight: 15
  instructions: 'Rate the visual production quality of the video, considering resolution
    and sharpness, lighting, and camera stability.

    '
  criteria:
  - 'Poor: blurry, dark, or shaky throughout.'
  - 'Fair: mostly watchable but with noticeable flaws such as compression artifacts,
    occasional blur, or poor lighting.'
  - 'Good: clear and stable with solid lighting.'
  - 'Excellent: professional-grade visual quality with crisp, stable images and balanced
    lighting.'
`;
