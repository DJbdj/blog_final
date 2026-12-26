export type JsonlSortOption =
  | "line"
  | "score_desc"
  | "score_asc"
  | "conf_desc"
  | "conf_asc"
  | "size_desc"
  | "duration_desc";

export type JsonlBadgeTone =
  | "neutral"
  | "primary"
  | "success"
  | "warning"
  | "danger";

export interface JsonlParseError {
  lineNumber: number;
  message: string;
  rawLine: string;
}

export interface JsonlScoreLevel {
  levelKey: string;
  probability: number;
  legend?: string;
}

export interface JsonlDimensionEntry {
  key: string;
  kind: "noul" | "score" | "other";
  rawType: string;
  /** Normalized 0..1 score/value from details or derived from answers. */
  value: number | null;
  weight: number | null;
  /** Weighted contribution (`value * weight`). */
  contribution: number | null;
  confidence: number | null;
  raw: number | null;
  /** For bool/noul dimensions. */
  probabilityTrue: number | null;
  probabilityFalse: number | null;
  /** For score dimensions. */
  score: number | null;
  maxScore: number | null;
  levels: Array<JsonlScoreLevel>;
  /** Fallback text representation for non-standard answer payloads. */
  otherSummary?: string;
}

export interface JsonlResultRecord {
  id: string;
  lineNumber: number;
  key: string;
  path: string;
  fileName: string;
  directory: string;
  sizeMb: number | null;
  status: string;
  isError: boolean;
  error: string | null;
  scorePct: number | null;
  avgConfidence: number | null;
  verdict: string | null;
  windowCount: number | null;
  durationSeconds: number | null;
  ts: string | null;
  dimensions: Array<JsonlDimensionEntry>;
  rawObject: Record<string, unknown>;
}

export interface JsonlParseResult {
  records: Array<JsonlResultRecord>;
  errors: Array<JsonlParseError>;
}

export interface JsonlDimensionAggregate {
  key: string;
  kind: "noul" | "score" | "other";
  count: number;
  weight: number | null;
  avgValue: number | null;
  avgContribution: number | null;
  avgConfidence: number | null;
}

export interface JsonlDatasetSummary {
  total: number;
  okCount: number;
  errorCount: number;
  avgScorePct: number | null;
  minScorePct: number | null;
  maxScorePct: number | null;
  avgConfidence: number | null;
  totalSizeMb: number;
  totalDurationSeconds: number;
  verdicts: Array<{ verdict: string; count: number }>;
  dimensions: Array<JsonlDimensionAggregate>;
}

export interface JsonlFilterOptions {
  query?: string;
  verdict?: string | null;
  sort?: JsonlSortOption;
}

export const ERROR_FILTER_VALUE = "__error__";

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function asFiniteNumber(value: unknown): number | null {
  if (typeof value === "number" && Number.isFinite(value)) return value;
  if (typeof value === "string" && value.trim() !== "") {
    const parsed = Number(value);
    if (Number.isFinite(parsed)) return parsed;
  }
  return null;
}

function asString(value: unknown): string | null {
  if (typeof value === "string") return value;
  return null;
}

export function splitPathParts(
  filePath: string,
  fallbackName: string,
): { fileName: string; directory: string } {
  const trimmed = filePath.trim();
  if (!trimmed) return { fileName: fallbackName, directory: "" };
  const normalized = trimmed.replaceAll("\\", "/");
  const lastSlash = normalized.lastIndexOf("/");
  if (lastSlash === -1) return { fileName: normalized, directory: "" };
  const fileName = normalized.slice(lastSlash + 1) || normalized;
  const directory = normalized.slice(0, lastSlash);
  return { fileName, directory };
}

function parseNumberMap(value: unknown): Record<string, number> {
  if (!isRecord(value)) return {};
  const result: Record<string, number> = {};
  for (const [k, v] of Object.entries(value)) {
    const num = asFiniteNumber(v);
    if (num !== null) result[k] = num;
  }
  return result;
}

function parseStringMap(value: unknown): Record<string, string> {
  if (!isRecord(value)) return {};
  const result: Record<string, string> = {};
  for (const [k, v] of Object.entries(value)) {
    if (typeof v === "string") result[k] = v;
  }
  return result;
}

function buildDimensionEntry(
  dimKey: string,
  answerRaw: unknown,
  detailRaw: unknown,
): JsonlDimensionEntry {
  const answer = isRecord(answerRaw) ? answerRaw : null;
  const detail = isRecord(detailRaw) ? detailRaw : null;

  const rawType = asString(answer?.type)?.toLowerCase() ?? "other";
  const probabilities = parseNumberMap(answer?.probabilities);
  const legend = parseStringMap(answer?.legend);

  const detailValue = asFiniteNumber(detail?.value);
  const weight = asFiniteNumber(detail?.weight);
  const detailRawVal = asFiniteNumber(detail?.raw);
  const confidence =
    asFiniteNumber(detail?.confidence) ?? asFiniteNumber(answer?.confidence);

  const isBoolLike =
    rawType === "noul" ||
    rawType === "bool" ||
    rawType === "boolean" ||
    asFiniteNumber(answer?.noul) !== null ||
    ("true" in probabilities && "false" in probabilities);

  const isScoreLike =
    rawType === "score" ||
    asFiniteNumber(answer?.score) !== null ||
    Object.keys(legend).length > 0;

  if (isScoreLike && !isBoolLike) {
    const score = asFiniteNumber(answer?.score) ?? detailRawVal;
    const levelKeys = Array.from(
      new Set([...Object.keys(legend), ...Object.keys(probabilities)]),
    ).sort((a, b) => {
      const numA = Number(a);
      const numB = Number(b);
      if (Number.isFinite(numA) && Number.isFinite(numB)) return numA - numB;
      return a.localeCompare(b);
    });
    const numericLevels = levelKeys
      .map((k) => Number(k))
      .filter((n) => Number.isFinite(n));
    const maxScore =
      numericLevels.length > 0
        ? Math.max(...numericLevels)
        : levelKeys.length > 1
          ? levelKeys.length - 1
          : null;
    const levels: Array<JsonlScoreLevel> = levelKeys.map((levelKey) => ({
      levelKey,
      probability: probabilities[levelKey] ?? 0,
      legend: legend[levelKey],
    }));

    const value =
      detailValue ??
      (score !== null && maxScore !== null && maxScore > 0
        ? score / maxScore
        : null);
    const contribution =
      value !== null && weight !== null ? value * weight : null;

    return {
      key: dimKey,
      kind: "score",
      rawType: asString(answer?.type) ?? "score",
      value,
      weight,
      contribution,
      confidence,
      raw: detailRawVal ?? score,
      probabilityTrue: null,
      probabilityFalse: null,
      score,
      maxScore,
      levels,
    };
  }

  if (isBoolLike) {
    const probTrue =
      asFiniteNumber(probabilities.true) ??
      asFiniteNumber(answer?.noul) ??
      asFiniteNumber(answer?.bool) ??
      detailRawVal ??
      detailValue;
    const probFalse =
      asFiniteNumber(probabilities.false) ??
      (probTrue !== null ? Math.max(0, 1 - probTrue) : null);
    const value = detailValue ?? probTrue;
    const contribution =
      value !== null && weight !== null ? value * weight : null;

    return {
      key: dimKey,
      kind: "noul",
      rawType: asString(answer?.type) ?? "noul",
      value,
      weight,
      contribution,
      confidence,
      raw: detailRawVal ?? probTrue,
      probabilityTrue: probTrue,
      probabilityFalse: probFalse,
      score: null,
      maxScore: null,
      levels: [],
    };
  }

  const value = detailValue ?? asFiniteNumber(answer?.value);
  const contribution =
    value !== null && weight !== null ? value * weight : null;
  return {
    key: dimKey,
    kind: "other",
    rawType: asString(answer?.type) ?? "custom",
    value,
    weight,
    contribution,
    confidence,
    raw: detailRawVal,
    probabilityTrue: null,
    probabilityFalse: null,
    score: null,
    maxScore: null,
    levels: [],
    otherSummary:
      answerRaw !== undefined ? JSON.stringify(answerRaw) : undefined,
  };
}

function normalizeRecord(
  raw: Record<string, unknown>,
  lineNumber: number,
  index: number,
): JsonlResultRecord {
  const key = asString(raw.key) ?? "";
  const path = asString(raw.path) ?? "";
  const fallbackName = key ? key.slice(0, 12) : `#${lineNumber}`;
  const { fileName, directory } = splitPathParts(path, fallbackName);

  const status = asString(raw.status)?.trim() || "unknown";
  const error = asString(raw.error);
  const isError =
    (status.toLowerCase() !== "ok" && status.toLowerCase() !== "success") ||
    Boolean(error);

  const answers = isRecord(raw.answers) ? raw.answers : {};
  const details = isRecord(raw.details) ? raw.details : {};
  const dimKeys = Array.from(
    new Set([...Object.keys(answers), ...Object.keys(details)]),
  );
  const dimensions = dimKeys.map((dimKey) =>
    buildDimensionEntry(dimKey, answers[dimKey], details[dimKey]),
  );

  const rawVerdict = asString(raw.verdict)?.trim();

  return {
    id: `${lineNumber}-${key || index}`,
    lineNumber,
    key,
    path,
    fileName,
    directory,
    sizeMb: asFiniteNumber(raw.size_mb),
    status,
    isError,
    error: error || null,
    scorePct: asFiniteNumber(raw.score_pct),
    avgConfidence: asFiniteNumber(raw.avg_confidence),
    verdict: rawVerdict ? rawVerdict.toUpperCase() : null,
    windowCount: asFiniteNumber(raw.window_count),
    durationSeconds: asFiniteNumber(raw.duration_seconds),
    ts: asString(raw.ts),
    dimensions,
    rawObject: raw,
  };
}

/**
 * Parses a JSONL (newline-delimited JSON) or JSON array string into normalized
 * evaluation records without aborting when individual lines are malformed.
 */
export function parseJsonlResults(rawText: string): JsonlParseResult {
  const cleaned = rawText.replace(/^\uFEFF/, "");
  const trimmed = cleaned.trim();
  if (!trimmed) return { records: [], errors: [] };

  // Support standard JSON array files as a friendly fallback.
  if (trimmed.startsWith("[")) {
    try {
      const parsed: unknown = JSON.parse(trimmed);
      if (Array.isArray(parsed)) {
        const records: Array<JsonlResultRecord> = [];
        const errors: Array<JsonlParseError> = [];
        parsed.forEach((item, idx) => {
          if (isRecord(item)) {
            records.push(normalizeRecord(item, idx + 1, idx));
          } else {
            errors.push({
              lineNumber: idx + 1,
              message: "Expected a JSON object entry",
              rawLine: JSON.stringify(item),
            });
          }
        });
        return { records, errors };
      }
    } catch {
      // Fall through to line-by-line JSONL parsing.
    }
  }

  const lines = cleaned.split(/\r?\n/);
  const records: Array<JsonlResultRecord> = [];
  const errors: Array<JsonlParseError> = [];

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i]?.trim() ?? "";
    if (!line) continue;
    try {
      const parsed: unknown = JSON.parse(line);
      if (!isRecord(parsed)) {
        errors.push({
          lineNumber: i + 1,
          message: "JSON value is not an object",
          rawLine: line,
        });
        continue;
      }
      records.push(normalizeRecord(parsed, i + 1, records.length));
    } catch (err) {
      errors.push({
        lineNumber: i + 1,
        message: err instanceof Error ? err.message : "Invalid JSON syntax",
        rawLine: line,
      });
    }
  }

  return { records, errors };
}

export function summarizeJsonlResults(
  records: ReadonlyArray<JsonlResultRecord>,
): JsonlDatasetSummary {
  let okCount = 0;
  let errorCount = 0;
  let scoreSum = 0;
  let scoreCount = 0;
  let minScorePct: number | null = null;
  let maxScorePct: number | null = null;
  let confSum = 0;
  let confCount = 0;
  let totalSizeMb = 0;
  let totalDurationSeconds = 0;

  const verdictCounts = new Map<string, number>();
  const dimAcc = new Map<
    string,
    {
      kind: "noul" | "score" | "other";
      count: number;
      weight: number | null;
      valueSum: number;
      valueCount: number;
      contribSum: number;
      contribCount: number;
      confSum: number;
      confCount: number;
    }
  >();

  for (const record of records) {
    if (record.isError) errorCount++;
    else okCount++;

    if (record.scorePct !== null) {
      scoreSum += record.scorePct;
      scoreCount++;
      minScorePct =
        minScorePct === null
          ? record.scorePct
          : Math.min(minScorePct, record.scorePct);
      maxScorePct =
        maxScorePct === null
          ? record.scorePct
          : Math.max(maxScorePct, record.scorePct);
    }

    if (record.avgConfidence !== null) {
      confSum += record.avgConfidence;
      confCount++;
    }

    if (record.sizeMb !== null) totalSizeMb += record.sizeMb;
    if (record.durationSeconds !== null) {
      totalDurationSeconds += record.durationSeconds;
    }

    if (record.verdict) {
      verdictCounts.set(
        record.verdict,
        (verdictCounts.get(record.verdict) ?? 0) + 1,
      );
    }

    for (const dim of record.dimensions) {
      const current = dimAcc.get(dim.key) ?? {
        kind: dim.kind,
        count: 0,
        weight: dim.weight,
        valueSum: 0,
        valueCount: 0,
        contribSum: 0,
        contribCount: 0,
        confSum: 0,
        confCount: 0,
      };
      current.count++;
      if (current.weight === null && dim.weight !== null) {
        current.weight = dim.weight;
      }
      if (dim.value !== null) {
        current.valueSum += dim.value;
        current.valueCount++;
      }
      if (dim.contribution !== null) {
        current.contribSum += dim.contribution;
        current.contribCount++;
      }
      if (dim.confidence !== null) {
        current.confSum += dim.confidence;
        current.confCount++;
      }
      dimAcc.set(dim.key, current);
    }
  }

  const verdicts = Array.from(verdictCounts.entries())
    .map(([verdict, count]) => ({ verdict, count }))
    .sort((a, b) => b.count - a.count || a.verdict.localeCompare(b.verdict));

  const dimensions: Array<JsonlDimensionAggregate> = Array.from(
    dimAcc.entries(),
  ).map(([key, item]) => ({
    key,
    kind: item.kind,
    count: item.count,
    weight: item.weight,
    avgValue: item.valueCount > 0 ? item.valueSum / item.valueCount : null,
    avgContribution:
      item.contribCount > 0 ? item.contribSum / item.contribCount : null,
    avgConfidence: item.confCount > 0 ? item.confSum / item.confCount : null,
  }));

  return {
    total: records.length,
    okCount,
    errorCount,
    avgScorePct: scoreCount > 0 ? scoreSum / scoreCount : null,
    minScorePct,
    maxScorePct,
    avgConfidence: confCount > 0 ? confSum / confCount : null,
    totalSizeMb,
    totalDurationSeconds,
    verdicts,
    dimensions,
  };
}

function compareNullableNumbers(
  a: number | null,
  b: number | null,
  direction: "asc" | "desc",
): number {
  if (a === null && b === null) return 0;
  if (a === null) return 1;
  if (b === null) return -1;
  return direction === "desc" ? b - a : a - b;
}

export function filterAndSortJsonlRecords(
  records: ReadonlyArray<JsonlResultRecord>,
  { query = "", verdict = null, sort = "line" }: JsonlFilterOptions = {},
): Array<JsonlResultRecord> {
  const q = query.trim().toLowerCase();
  const filtered = records.filter((record) => {
    if (verdict === ERROR_FILTER_VALUE) {
      if (!record.isError) return false;
    } else if (verdict && record.verdict !== verdict) {
      return false;
    }

    if (!q) return true;
    const haystack = [
      record.fileName,
      record.path,
      record.key,
      record.verdict ?? "",
      record.status,
      record.error ?? "",
    ]
      .join(" ")
      .toLowerCase();
    return haystack.includes(q);
  });

  const sorted = [...filtered];
  sorted.sort((a, b) => {
    switch (sort) {
      case "score_desc":
        return (
          compareNullableNumbers(a.scorePct, b.scorePct, "desc") ||
          a.lineNumber - b.lineNumber
        );
      case "score_asc":
        return (
          compareNullableNumbers(a.scorePct, b.scorePct, "asc") ||
          a.lineNumber - b.lineNumber
        );
      case "conf_desc":
        return (
          compareNullableNumbers(a.avgConfidence, b.avgConfidence, "desc") ||
          a.lineNumber - b.lineNumber
        );
      case "conf_asc":
        return (
          compareNullableNumbers(a.avgConfidence, b.avgConfidence, "asc") ||
          a.lineNumber - b.lineNumber
        );
      case "size_desc":
        return (
          compareNullableNumbers(a.sizeMb, b.sizeMb, "desc") ||
          a.lineNumber - b.lineNumber
        );
      case "duration_desc":
        return (
          compareNullableNumbers(
            a.durationSeconds,
            b.durationSeconds,
            "desc",
          ) || a.lineNumber - b.lineNumber
        );
      case "line":
      default:
        return a.lineNumber - b.lineNumber;
    }
  });
  return sorted;
}

export function resolveVerdictTone(
  verdict: string | null,
  isError = false,
): JsonlBadgeTone {
  if (isError) return "danger";
  if (!verdict) return "neutral";
  const upper = verdict.toUpperCase();
  if (
    upper.includes("KEEP") ||
    upper.includes("PASS") ||
    upper.includes("ACCEPT") ||
    upper.includes("GOOD") ||
    upper === "OK"
  ) {
    return "success";
  }
  if (
    upper.includes("REVIEW") ||
    upper.includes("CHECK") ||
    upper.includes("WARN") ||
    upper.includes("MAYBE")
  ) {
    return "warning";
  }
  if (
    upper.includes("DROP") ||
    upper.includes("REJECT") ||
    upper.includes("DELETE") ||
    upper.includes("FAIL") ||
    upper.includes("ERROR")
  ) {
    return "danger";
  }
  return "primary";
}

export function formatDuration(seconds: number | null): string {
  if (seconds === null || !Number.isFinite(seconds) || seconds < 0) return "—";
  const rounded = Math.round(seconds);
  const hours = Math.floor(rounded / 3600);
  const mins = Math.floor((rounded % 3600) / 60);
  const secs = rounded % 60;
  const pad = (n: number) => String(n).padStart(2, "0");
  return hours > 0
    ? `${hours}:${pad(mins)}:${pad(secs)}`
    : `${pad(mins)}:${pad(secs)}`;
}

export function formatSizeMb(sizeMb: number | null): string {
  if (sizeMb === null || !Number.isFinite(sizeMb)) return "—";
  if (sizeMb >= 1024) return `${(sizeMb / 1024).toFixed(2)} GB`;
  return `${sizeMb.toFixed(1)} MB`;
}

export function formatSigned(value: number | null, digits = 2): string {
  if (value === null || !Number.isFinite(value)) return "—";
  const fixed = Number(value.toFixed(digits));
  const formatted = Number.isInteger(fixed)
    ? String(fixed)
    : fixed.toFixed(digits);
  return fixed > 0 ? `+${formatted}` : formatted;
}

export function formatPct(ratio: number | null, digits = 1): string {
  if (ratio === null || !Number.isFinite(ratio)) return "—";
  return `${(ratio * 100).toFixed(digits)}%`;
}

export const SAMPLE_JSONL_RESULTS = [
  JSON.stringify({
    key: "d0d39c6a901e6cafc1cdfe08ffd0e77067fce5fb",
    path: "/content/drive/MyDrive/HDD备份/010.1/(new)Video1(2).mp4",
    size_mb: 110.15,
    status: "ok",
    error: null,
    answers: {
      has_watermark: {
        type: "noul",
        noul: 0.11714444444444444,
        confidence: 0.8828555555555556,
        probabilities: {
          true: 0.11714444444444444,
          false: 0.8828555555555556,
        },
      },
      has_hardsub: {
        type: "noul",
        noul: 0.05252222222222222,
        confidence: 0.9474777777777779,
        probabilities: {
          true: 0.05252222222222222,
          false: 0.9474777777777779,
        },
      },
      is_uncut: {
        type: "noul",
        noul: 0.5384666666666666,
        confidence: 0.5384666666666666,
        probabilities: {
          true: 0.5384666666666666,
          false: 0.46153333333333335,
        },
      },
      favorite_outfit: {
        type: "noul",
        noul: 0.13973333333333335,
        confidence: 0.8602666666666666,
        probabilities: {
          true: 0.13973333333333335,
          false: 0.8602666666666666,
        },
      },
      quality: {
        type: "score",
        score: 1.7621497144991638,
        confidence: 0.38535809726258097,
        legend: {
          "0": "Poor: blurry, dark, or shaky throughout.",
          "1": "Fair: mostly watchable but with noticeable flaws such as compression artifacts, occasional blur, or poor lighting.",
          "2": "Good: clear and stable with solid lighting.",
          "3": "Excellent: professional-grade visual quality with crisp, stable images and balanced lighting.",
        },
        probabilities: {
          "0": 0.05879863582176413,
          "1": 0.3380481403864814,
          "2": 0.38535809726258097,
          "3": 0.2177951265291735,
        },
      },
    },
    details: {
      has_watermark: {
        value: 0.1171,
        weight: -12.0,
        confidence: 0.8828555555555556,
        raw: 0.11714444444444444,
      },
      has_hardsub: {
        value: 0.0525,
        weight: -6.0,
        confidence: 0.9474777777777779,
        raw: 0.05252222222222222,
      },
      is_uncut: {
        value: 0.5385,
        weight: 10.0,
        confidence: 0.5384666666666666,
        raw: 0.5384666666666666,
      },
      favorite_outfit: {
        value: 0.1397,
        weight: 15.0,
        confidence: 0.8602666666666666,
        raw: 0.13973333333333335,
      },
      quality: {
        value: 0.5874,
        weight: 15.0,
        confidence: 0.38535809726258097,
        raw: 1.7621497144991638,
      },
    },
    score_pct: 62.56,
    avg_confidence: 0.7229,
    verdict: "REVIEW",
    window_count: 9,
    duration_seconds: 254.333333,
    ts: "2026-12-18T05:21:56",
  }),
  JSON.stringify({
    key: "07b79fcd13c92700649bc5e8e6d9810b522077a0",
    path: "/content/drive/MyDrive/HDD备份/010.1/video_2025-10-01_14-52-19.mp4",
    size_mb: 142.57,
    status: "ok",
    error: null,
    answers: {
      has_watermark: {
        type: "noul",
        noul: 0.088825,
        confidence: 0.9111750000000001,
        probabilities: {
          true: 0.088825,
          false: 0.9111750000000001,
        },
      },
      has_hardsub: {
        type: "noul",
        noul: 0.034965,
        confidence: 0.965035,
        probabilities: {
          true: 0.034965,
          false: 0.965035,
        },
      },
      is_uncut: {
        type: "noul",
        noul: 0.62097,
        confidence: 0.62097,
        probabilities: {
          true: 0.62097,
          false: 0.37903000000000003,
        },
      },
      favorite_outfit: {
        type: "noul",
        noul: 0.12082,
        confidence: 0.8791800000000001,
        probabilities: {
          true: 0.12082,
          false: 0.8791800000000001,
        },
      },
      quality: {
        type: "score",
        score: 1.3958241534939917,
        confidence: 0.47135786118252865,
        legend: {
          "0": "Poor: blurry, dark, or shaky throughout.",
          "1": "Fair: mostly watchable but with noticeable flaws such as compression artifacts, occasional blur, or poor lighting.",
          "2": "Good: clear and stable with solid lighting.",
          "3": "Excellent: professional-grade visual quality with crisp, stable images and balanced lighting.",
        },
        probabilities: {
          "0": 0.10702839226248392,
          "1": 0.47135786118252865,
          "2": 0.3403749473534995,
          "3": 0.081238799201488,
        },
      },
    },
    details: {
      has_watermark: {
        value: 0.0888,
        weight: -12.0,
        confidence: 0.9111750000000001,
        raw: 0.088825,
      },
      has_hardsub: {
        value: 0.035,
        weight: -6.0,
        confidence: 0.965035,
        raw: 0.034965,
      },
      is_uncut: {
        value: 0.621,
        weight: 10.0,
        confidence: 0.62097,
        raw: 0.62097,
      },
      favorite_outfit: {
        value: 0.1208,
        weight: 15.0,
        confidence: 0.8791800000000001,
        raw: 0.12082,
      },
      quality: {
        value: 0.4653,
        weight: 15.0,
        confidence: 0.47135786118252865,
        raw: 1.3958241534939917,
      },
    },
    score_pct: 61.83,
    avg_confidence: 0.7695,
    verdict: "REVIEW",
    window_count: 20,
    duration_seconds: 597.041667,
    ts: "2026-12-18T05:22:27",
  }),
].join("\n");
