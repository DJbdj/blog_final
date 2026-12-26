import type { ImportXMomentDirectMedia } from "@/features/moments/schema/moments.schema";
import {
  MOMENT_TEXT_MAX_LENGTH,
  momentTextLength,
} from "@/features/moments/utils/moment-rules";
import {
  isValidPostTitle,
  POST_TITLE_MAX_LENGTH,
} from "@/features/posts/utils/post-fields";
import { directVideoAddress } from "@/features/posts/utils/video-source";
import { withoutControlCharacters } from "@/lib/unicode-text";

/** Category name where long X posts (> 1000 characters) are published. */
export const X_POST_CATEGORY_NAME = "X推文";

const X_STATUS_ID = /^\d{1,25}$/;
const X_SCREEN_NAME = /^[A-Za-z0-9_]{1,15}$/;

const ACCEPTED_X_HOSTS = new Set([
  "x.com",
  "twitter.com",
  "fxtwitter.com",
  "fixupx.com",
  "vxtwitter.com",
  "fixvx.com",
]);

const EMOJI_JOINER =
  /(?<=\p{Extended_Pictographic}[\p{Emoji_Modifier}\uFE0F]?)\u200D(?=\p{Extended_Pictographic})/gu;
const CONTROL_OR_FORMAT_ALL = /[\p{Cc}\p{Cf}]/gu;

/** Deterministic Post slug for a long X post, doubling as its deduplication key. */
export function xPostSlug(externalId: string): string {
  return `x-${externalId}`;
}

export interface ParsedXStatusRef {
  externalId: string;
  canonicalUrl: string;
}

function normalizeXHost(hostname: string): string {
  return hostname.toLowerCase().replace(/^(?:www\.|mobile\.|m\.)/, "");
}

/**
 * Extracts the numeric X status ID and canonical `https://x.com/.../status/{id}`
 * address from a pasted status URL or bare numeric ID.
 */
export function parseXStatusInput(raw: string): ParsedXStatusRef | null {
  const trimmed = raw.trim();
  if (!trimmed) return null;

  if (X_STATUS_ID.test(trimmed)) {
    return {
      externalId: trimmed,
      canonicalUrl: `https://x.com/i/status/${trimmed}`,
    };
  }

  const withScheme = /^[a-z][a-z\d+.-]*:\/\//i.test(trimmed)
    ? trimmed
    : `https://${trimmed}`;

  let url: URL;
  try {
    url = new URL(withScheme);
  } catch {
    return null;
  }
  if (url.protocol !== "https:" && url.protocol !== "http:") return null;
  if (!ACCEPTED_X_HOSTS.has(normalizeXHost(url.hostname))) return null;

  const parts = url.pathname.split("/").filter(Boolean);
  let screenName: string | null = null;
  let statusId: string | null = null;

  if (
    (parts[0] === "status" || parts[0] === "statuses") &&
    parts[1] &&
    X_STATUS_ID.test(parts[1])
  ) {
    statusId = parts[1];
  } else if (
    parts[0] === "i" &&
    (parts[1] === "status" || parts[1] === "statuses") &&
    parts[2] &&
    X_STATUS_ID.test(parts[2])
  ) {
    statusId = parts[2];
  } else if (
    parts[0] === "i" &&
    parts[1] === "web" &&
    (parts[2] === "status" || parts[2] === "statuses") &&
    parts[3] &&
    X_STATUS_ID.test(parts[3])
  ) {
    statusId = parts[3];
  } else if (
    parts[0] &&
    (parts[1] === "status" || parts[1] === "statuses") &&
    parts[2] &&
    X_STATUS_ID.test(parts[2])
  ) {
    if (parts[0].toLowerCase() !== "i" && !X_SCREEN_NAME.test(parts[0])) {
      return null;
    }
    screenName = parts[0].toLowerCase() === "i" ? null : parts[0];
    statusId = parts[2];
  }

  if (!statusId) return null;

  return {
    externalId: statusId,
    canonicalUrl: screenName
      ? `https://x.com/${screenName}/status/${statusId}`
      : `https://x.com/i/status/${statusId}`,
  };
}

/**
 * Removes invisible formatting characters X injects (such as bidi isolates
 * U+2066..U+2069 around links and @mentions) while preserving line breaks,
 * tabs, and zero-width joiners inside emoji sequences.
 */
export function cleanXMultilineText(raw: string): string {
  const normalized = raw.replace(/\r\n?/g, "\n");
  const joiners = new Set<number>();
  for (const match of normalized.matchAll(EMOJI_JOINER)) {
    joiners.add(match.index);
  }
  return normalized
    .replace(CONTROL_OR_FORMAT_ALL, (character, offset: number) => {
      if (character === "\n" || character === "\t") return character;
      if (joiners.has(offset)) return character;
      return "";
    })
    .trim();
}

/** Maximum graphemes kept from a replied-to parent post excerpt. */
export const X_REPLY_EXCERPT_MAX_GRAPHEMES = 280;

export interface XQuotedPost {
  screenName?: string | null;
  name?: string | null;
  text?: string | null;
  url?: string | null;
}

export interface XReplyTarget {
  statusId: string;
  screenName: string | null;
}

function formatXBlockquote(header: string, body: string, url: string): string {
  const lines = [`> ${header}`];
  if (body) {
    for (const line of body.split("\n")) {
      lines.push(line ? `> ${line}` : ">");
    }
  }
  if (url) {
    lines.push(`> ${url}`);
  }
  return lines.join("\n");
}

/**
 * Combines a tweet's main text with an optional quoted post block.
 */
export function composeXMomentText(
  rawText: string,
  quote?: XQuotedPost | null,
): string {
  const base = cleanXMultilineText(rawText);
  if (!quote) return base;

  const quoteBody = cleanXMultilineText(quote.text ?? "");
  const quoteUrl = quote.url?.trim() ?? "";
  if (!quoteBody && !quoteUrl) return base;

  const authorLabel = quote.screenName?.trim()
    ? `@${quote.screenName.trim().replace(/^@/, "")}`
    : quote.name?.trim() || "X";

  const block = formatXBlockquote(authorLabel, quoteBody, quoteUrl);
  return base ? `${base}\n\n${block}` : block;
}

const GRAPHEME_SEGMENTER = new Intl.Segmenter(undefined, {
  granularity: "grapheme",
});

function splitGraphemes(text: string): Array<string> {
  return Array.from(
    GRAPHEME_SEGMENTER.segment(text),
    (segment) => segment.segment,
  );
}

function truncateGraphemes(text: string, maxGraphemes: number): string {
  if (maxGraphemes <= 0) return "";
  const graphemes = splitGraphemes(text);
  if (graphemes.length <= maxGraphemes) return text;
  const sliced = graphemes.slice(0, maxGraphemes).join("").trimEnd();
  return sliced ? `${sliced}…` : "";
}

/**
 * Appends a replied-to parent post beneath a reply's text as a blockquote.
 * When the reply's own text fits within `MOMENT_TEXT_MAX_LENGTH`, the excerpt
 * is bounded so replying to a long post never overflows into a long Post.
 */
export function appendXReplyContext(
  rawBaseText: string,
  parent?: XQuotedPost | null,
): string {
  const base = cleanXMultilineText(rawBaseText);
  if (!parent) return base;

  const parentUrl = parent.url?.trim() ?? "";
  const rawParentBody = cleanXMultilineText(parent.text ?? "").replace(
    /\n{3,}/g,
    "\n\n",
  );
  if (!rawParentBody && !parentUrl) return base;

  const authorLabel = parent.screenName?.trim()
    ? `@${parent.screenName.trim().replace(/^@/, "")}`
    : parent.name?.trim() || "X";
  const header = `回复 ${authorLabel}`;

  const combine = (block: string) => (base ? `${base}\n\n${block}` : block);
  const cappedBody = truncateGraphemes(
    rawParentBody,
    X_REPLY_EXCERPT_MAX_GRAPHEMES,
  );
  const fullCandidate = combine(
    formatXBlockquote(header, cappedBody, parentUrl),
  );

  if (momentTextLength(base) > MOMENT_TEXT_MAX_LENGTH) {
    return fullCandidate;
  }

  if (momentTextLength(fullCandidate) <= MOMENT_TEXT_MAX_LENGTH) {
    return fullCandidate;
  }

  const minCandidate = combine(formatXBlockquote(header, "", parentUrl));
  if (momentTextLength(minCandidate) > MOMENT_TEXT_MAX_LENGTH) {
    return base;
  }

  if (!cappedBody) return minCandidate;

  const graphemes = splitGraphemes(cappedBody);
  let low = 0;
  let high = graphemes.length - 1;
  let best = minCandidate;

  while (low <= high) {
    const mid = Math.floor((low + high) / 2);
    const sliced = mid === 0 ? "" : graphemes.slice(0, mid).join("").trimEnd();
    const body = sliced ? `${sliced}…` : "";
    const candidate = combine(formatXBlockquote(header, body, parentUrl));
    if (momentTextLength(candidate) <= MOMENT_TEXT_MAX_LENGTH) {
      best = candidate;
      low = mid + 1;
    } else {
      high = mid - 1;
    }
  }

  return best;
}

function stripLeadingHeadingSyntax(line: string): string {
  return line
    .replace(/^#{1,6}\s+/, "")
    .replace(/^\*\*(.+)\*\*$/, "$1")
    .trim();
}

function shortenTitleCandidate(rawCandidate: string): string {
  const singleLine = withoutControlCharacters(rawCandidate, { emoji: true })
    .replace(/\s+/g, " ")
    .trim();
  if (!singleLine) return "";

  const graphemes = splitGraphemes(singleLine);
  if (graphemes.length <= 60) {
    return singleLine.slice(0, POST_TITLE_MAX_LENGTH).trim();
  }

  // Prefer cutting at natural clause punctuation between 16 and 56 graphemes.
  const windowText = graphemes.slice(0, 56).join("");
  const boundary = /^(.{16,55}?)[。！？；：，、.!?;:,]/.exec(windowText);
  if (boundary?.[1]) {
    return boundary[1].trim();
  }
  return `${graphemes.slice(0, 50).join("").trim()}…`;
}

export interface XLongPostFields {
  title: string;
  bodyMarkdown: string;
  summary: string | null;
}

/**
 * Derives a valid Post title, Markdown body, and plain-text summary for a long
 * X post (> 1000 code points).
 */
export function buildXLongPostFields(
  cleanedText: string,
  postedAt: Date,
): XLongPostFields {
  const lines = cleanedText.split("\n");
  const firstNonEmptyIndex = lines.findIndex((line) => line.trim() !== "");
  const firstLine =
    firstNonEmptyIndex >= 0 ? lines[firstNonEmptyIndex]!.trim() : "";

  const isMarkdownHeading = /^#{1,6}\s+\S/.test(firstLine);
  const rawTitleSource = stripLeadingHeadingSyntax(firstLine);
  const candidate = shortenTitleCandidate(rawTitleSource);

  const fallbackDate = Number.isNaN(postedAt.getTime())
    ? new Date().toISOString().slice(0, 10)
    : postedAt.toISOString().slice(0, 10);
  const fallbackTitle = `X 推文 ${fallbackDate}`;
  const title = isValidPostTitle(candidate) ? candidate : fallbackTitle;

  // When the first line is an explicit `# Heading`, omit it from the body so
  // it is not repeated immediately below the Post page's own H1.
  const bodyLines =
    isMarkdownHeading && firstNonEmptyIndex >= 0
      ? [
          ...lines.slice(0, firstNonEmptyIndex),
          ...lines.slice(firstNonEmptyIndex + 1),
        ]
      : lines;
  const bodyMarkdown = bodyLines.join("\n").trim() || cleanedText;

  const plainExcerpt = withoutControlCharacters(
    bodyMarkdown
      .replace(/^#{1,6}\s+/gm, "")
      .replace(/^>\s?/gm, "")
      .replace(/`+/g, ""),
    { emoji: true },
  )
    .replace(/\s+/g, " ")
    .trim();

  let summary: string | null = null;
  if (plainExcerpt) {
    const excerptGraphemes = splitGraphemes(plainExcerpt);
    summary =
      excerptGraphemes.length > 140
        ? `${excerptGraphemes.slice(0, 139).join("").trim()}…`
        : plainExcerpt;
  }

  return { title, bodyMarkdown, summary };
}

// ==================== FxTwitter / FixupX JSON response parser ====================

interface FxMediaVariant {
  content_type?: unknown;
  bitrate?: unknown;
  url?: unknown;
}

interface FxMediaItem {
  type?: unknown;
  url?: unknown;
  thumbnail_url?: unknown;
  duration?: unknown;
  variants?: Array<FxMediaVariant>;
}

interface FxArticleBlock {
  text?: unknown;
  type?: unknown;
}

interface FxTweetObject {
  id?: unknown;
  url?: unknown;
  text?: unknown;
  created_timestamp?: unknown;
  created_at?: unknown;
  replying_to?: unknown;
  replying_to_status?: unknown;
  author?: {
    name?: unknown;
    screen_name?: unknown;
  };
  quote?: {
    text?: unknown;
    url?: unknown;
    author?: {
      name?: unknown;
      screen_name?: unknown;
    };
  };
  article?: {
    title?: unknown;
    preview_text?: unknown;
    cover_media?: {
      media_info?: {
        original_img_url?: unknown;
      };
    };
    content?: {
      blocks?: Array<FxArticleBlock>;
    };
  };
  media?: {
    all?: Array<FxMediaItem>;
    photos?: Array<FxMediaItem>;
    videos?: Array<FxMediaItem>;
  };
}

export interface ResolvedXTweetPayload {
  externalId: string;
  externalUrl: string;
  text: string;
  postedAt: Date;
  media: Array<ImportXMomentDirectMedia>;
  authorScreenName?: string;
  authorName?: string;
  /** Cleaned main text without any appended quote block. */
  ownText?: string;
  replyTo?: XReplyTarget;
}

function bestMp4Address(item: FxMediaItem): string | null {
  if (Array.isArray(item.variants)) {
    const mp4Variants = item.variants
      .filter(
        (variant) =>
          (typeof variant.content_type !== "string" ||
            variant.content_type.toLowerCase().includes("mp4")) &&
          directVideoAddress(variant.url) !== null,
      )
      .sort(
        (a, b) =>
          (typeof b.bitrate === "number" ? b.bitrate : 0) -
          (typeof a.bitrate === "number" ? a.bitrate : 0),
      );
    const best = mp4Variants[0];
    if (best) {
      const address = directVideoAddress(best.url);
      if (address) return address;
    }
  }
  return directVideoAddress(item.url);
}

function toDirectMedia(
  item: FxMediaItem,
  fallbackKind?: "photo" | "video",
): ImportXMomentDirectMedia | null {
  const kind =
    typeof item.type === "string" ? item.type.toLowerCase() : fallbackKind;
  if (kind === "photo" || kind === "image") {
    const url = typeof item.url === "string" ? item.url.trim() : "";
    if (!/^https?:\/\//i.test(url)) return null;
    return { type: "image", url };
  }
  if (kind === "video" || kind === "gif" || kind === "animated_gif") {
    const src = bestMp4Address(item);
    if (!src) return null;
    const poster = directVideoAddress(item.thumbnail_url);
    const rawDuration =
      typeof item.duration === "number" && Number.isFinite(item.duration)
        ? Math.round(item.duration)
        : null;
    return {
      type: "video",
      src,
      ...(poster ? { poster } : {}),
      ...(rawDuration && rawDuration > 0 ? { duration: rawDuration } : {}),
    };
  }
  return null;
}

function assembleArticleMarkdown(
  article: NonNullable<FxTweetObject["article"]>,
) {
  const title = typeof article.title === "string" ? article.title.trim() : "";
  const blocks = Array.isArray(article.content?.blocks)
    ? article.content.blocks
        .map((block) => {
          const text = typeof block.text === "string" ? block.text.trim() : "";
          if (!text) return "";
          const blockType =
            typeof block.type === "string" ? block.type : "unstyled";
          if (blockType === "header-one") return `# ${text}`;
          if (blockType === "header-two") return `## ${text}`;
          if (blockType === "header-three") return `### ${text}`;
          if (blockType === "blockquote") return `> ${text}`;
          return text;
        })
        .filter(Boolean)
    : [];
  const body =
    blocks.length > 0
      ? blocks.join("\n\n")
      : typeof article.preview_text === "string"
        ? article.preview_text.trim()
        : "";
  if (title && body) return `# ${title}\n\n${body}`;
  return title ? `# ${title}` : body;
}

/**
 * Parses an FxTwitter / FixupX `/status/{id}` JSON response into normalized
 * tweet fields ready for media archiving and persistence.
 */
export function parseFxTwitterPayload(
  payload: unknown,
  fallbackId: string,
): ResolvedXTweetPayload | null {
  if (!payload || typeof payload !== "object") return null;
  const root = payload as { code?: unknown; tweet?: FxTweetObject };
  const tweet = root.tweet;
  if (!tweet || typeof tweet !== "object") return null;

  const rawId =
    typeof tweet.id === "string" && X_STATUS_ID.test(tweet.id)
      ? tweet.id
      : fallbackId;
  const screenName =
    typeof tweet.author?.screen_name === "string" &&
    X_SCREEN_NAME.test(tweet.author.screen_name)
      ? tweet.author.screen_name
      : null;
  const externalUrl = screenName
    ? `https://x.com/${screenName}/status/${rawId}`
    : typeof tweet.url === "string" && parseXStatusInput(tweet.url)
      ? parseXStatusInput(tweet.url)!.canonicalUrl
      : `https://x.com/i/status/${rawId}`;

  let postedAt = new Date();
  if (
    typeof tweet.created_timestamp === "number" &&
    Number.isFinite(tweet.created_timestamp) &&
    tweet.created_timestamp > 0
  ) {
    postedAt = new Date(Math.floor(tweet.created_timestamp) * 1000);
  } else if (typeof tweet.created_at === "string") {
    const parsedDate = new Date(tweet.created_at);
    if (!Number.isNaN(parsedDate.getTime())) {
      postedAt = parsedDate;
    }
  }

  const baseTweetText = typeof tweet.text === "string" ? tweet.text : "";
  const articleMarkdown = tweet.article
    ? assembleArticleMarkdown(tweet.article)
    : "";
  const chosenText =
    articleMarkdown.length > baseTweetText.trim().length
      ? articleMarkdown
      : baseTweetText;

  const text = composeXMomentText(
    chosenText,
    tweet.quote
      ? {
          screenName:
            typeof tweet.quote.author?.screen_name === "string"
              ? tweet.quote.author.screen_name
              : null,
          name:
            typeof tweet.quote.author?.name === "string"
              ? tweet.quote.author.name
              : null,
          text: typeof tweet.quote.text === "string" ? tweet.quote.text : null,
          url: typeof tweet.quote.url === "string" ? tweet.quote.url : null,
        }
      : null,
  );

  const media: Array<ImportXMomentDirectMedia> = [];
  if (Array.isArray(tweet.media?.all) && tweet.media.all.length > 0) {
    for (const item of tweet.media.all) {
      const converted = toDirectMedia(item);
      if (converted) media.push(converted);
    }
  } else {
    for (const photo of tweet.media?.photos ?? []) {
      const converted = toDirectMedia(photo, "photo");
      if (converted) media.push(converted);
    }
    for (const video of tweet.media?.videos ?? []) {
      const converted = toDirectMedia(video, "video");
      if (converted) media.push(converted);
    }
  }

  if (media.length === 0 && tweet.article?.cover_media?.media_info) {
    const coverUrl = tweet.article.cover_media.media_info.original_img_url;
    if (typeof coverUrl === "string" && /^https?:\/\//i.test(coverUrl.trim())) {
      media.push({ type: "image", url: coverUrl.trim() });
    }
  }

  const authorName =
    typeof tweet.author?.name === "string" && tweet.author.name.trim()
      ? tweet.author.name.trim()
      : null;
  const ownText = cleanXMultilineText(chosenText);
  const rawReplyStatus =
    typeof tweet.replying_to_status === "string" &&
    X_STATUS_ID.test(tweet.replying_to_status)
      ? tweet.replying_to_status
      : null;
  const rawReplyScreenName =
    typeof tweet.replying_to === "string" &&
    X_SCREEN_NAME.test(tweet.replying_to)
      ? tweet.replying_to
      : null;
  const replyTo: XReplyTarget | null =
    rawReplyStatus && rawReplyStatus !== rawId
      ? { statusId: rawReplyStatus, screenName: rawReplyScreenName }
      : null;

  return {
    externalId: rawId,
    externalUrl,
    text,
    postedAt,
    media,
    ...(screenName ? { authorScreenName: screenName } : {}),
    ...(authorName ? { authorName } : {}),
    ...(ownText !== text ? { ownText } : {}),
    ...(replyTo ? { replyTo } : {}),
  };
}
