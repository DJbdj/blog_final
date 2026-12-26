import type { JSONContent } from "@tiptap/core";
import { invalidate } from "@/features/cache/public-cache";
import * as CategoryService from "@/features/categories/categories.service";
import * as CategoryRepo from "@/features/categories/data/categories.data";
import * as MediaRepo from "@/features/media/data/media.data";
import * as MediaService from "@/features/media/service/media.service";
import * as MomentRepo from "@/features/moments/data/moments.data";
import type {
  ImportXMomentDirectMedia,
  ImportXMomentInput,
  ImportXMomentResult,
  MomentAttachmentInput,
} from "@/features/moments/schema/moments.schema";
import * as MomentService from "@/features/moments/services/moments.service";
import type { MomentContentError } from "@/features/moments/services/moments.service";
import {
  MOMENT_ATTACHMENTS_MAX,
  MOMENT_TEXT_MAX_LENGTH,
  MOMENT_VIDEOS_MAX,
  momentTextLength,
} from "@/features/moments/utils/moment-rules";
import {
  appendXReplyContext,
  buildXLongPostFields,
  cleanXMultilineText,
  parseFxTwitterPayload,
  parseXStatusInput,
  type ResolvedXTweetPayload,
  X_POST_CATEGORY_NAME,
  xPostSlug,
} from "@/features/moments/utils/moment-x";
import { toAdminMoment } from "@/features/moments/utils/public-moment";
import * as PostRepo from "@/features/posts/data/posts.data";
import * as PostMarkdownService from "@/features/posts/services/post-markdown.service";
import * as PostService from "@/features/posts/services/posts.service";
import { mediaPathKey } from "@/features/posts/utils/content";
import { toWholeSecond } from "@/features/posts/utils/date";
import {
  type DirectVideo,
  directVideoAddress,
  directVideoAttrs,
  directVideoOf,
} from "@/features/posts/utils/video-source";
import { serverEnv } from "@/lib/env/server.env";
import { err, ok, type Result } from "@/lib/errors";

type SyncContext = DbContext & { executionCtx: ExecutionContext };

export type ImportXMomentError =
  | MomentContentError
  | { reason: "MOMENT_X_URL_INVALID" }
  | { reason: "MOMENT_X_NOT_FOUND" }
  | { reason: "MOMENT_X_FETCH_FAILED" }
  | { reason: "MOMENT_X_MEDIA_FAILED"; url: string }
  | { reason: "MOMENT_X_POST_PUBLISH_FAILED" };

const FXTWITTER_BASES = [
  "https://api.fxtwitter.com",
  "https://api.fixupx.com",
] as const;

type ArchivedMediaItem =
  | {
      type: "image";
      url: string;
      width: number | null;
      height: number | null;
    }
  | {
      type: "video";
      direct: DirectVideo;
    };

async function findExistingImported(
  db: DB,
  externalId: string,
): Promise<ImportXMomentResult | null> {
  const existingMoment = await MomentRepo.findMomentByExternalId(
    db,
    "x",
    externalId,
  );
  if (existingMoment) {
    return {
      kind: "moment",
      created: false,
      moment: toAdminMoment(existingMoment),
    };
  }

  const existingPost = await PostRepo.findPostBySlug(
    db,
    xPostSlug(externalId),
    { publicOnly: false },
  );
  if (existingPost && existingPost.publicSnapshotJson !== null) {
    return {
      kind: "post",
      created: false,
      post: {
        id: existingPost.id,
        slug: existingPost.publicSlug ?? existingPost.slug,
        title: existingPost.title,
      },
    };
  }

  return null;
}

async function fetchTweetFromFxEndpoints(
  externalId: string,
  siteHost: string,
): Promise<
  Result<
    ResolvedXTweetPayload,
    { reason: "MOMENT_X_NOT_FOUND" } | { reason: "MOMENT_X_FETCH_FAILED" }
  >
> {
  const userAgent = `FlareStackBlog (+https://${siteHost})`;

  for (const base of FXTWITTER_BASES) {
    let response: Response;
    try {
      response = await fetch(`${base}/status/${externalId}`, {
        headers: {
          accept: "application/json",
          "user-agent": userAgent,
        },
        signal: AbortSignal.timeout(10_000),
      });
    } catch {
      continue;
    }

    if (response.status === 404) {
      await response.body?.cancel().catch(() => undefined);
      return err({ reason: "MOMENT_X_NOT_FOUND" });
    }
    if (!response.ok) {
      await response.body?.cancel().catch(() => undefined);
      continue;
    }

    let json: unknown;
    try {
      json = await response.json();
    } catch {
      continue;
    }

    const code =
      json && typeof json === "object" && "code" in json
        ? (json as { code?: unknown }).code
        : undefined;
    if (code === 404) {
      return err({ reason: "MOMENT_X_NOT_FOUND" });
    }

    const parsed = parseFxTwitterPayload(json, externalId);
    if (parsed) return ok(parsed);
  }

  return err({ reason: "MOMENT_X_FETCH_FAILED" });
}

async function archiveMediaList(
  context: SyncContext,
  externalId: string,
  externalUrl: string,
  items: ReadonlyArray<ImportXMomentDirectMedia>,
): Promise<Result<Array<ArchivedMediaItem>, ImportXMomentError>> {
  if (items.length > MOMENT_ATTACHMENTS_MAX) {
    return err({
      reason: "MOMENT_TOO_MANY_ATTACHMENTS",
      limit: MOMENT_ATTACHMENTS_MAX,
      count: items.length,
    });
  }
  const videoCount = items.filter((item) => item.type === "video").length;
  if (videoCount > MOMENT_VIDEOS_MAX) {
    return err({
      reason: "MOMENT_TOO_MANY_VIDEOS",
      limit: MOMENT_VIDEOS_MAX,
      count: videoCount,
    });
  }

  const siteHost = serverEnv(context.env).DOMAIN;
  const archived: Array<ArchivedMediaItem> = [];

  for (const [index, item] of items.entries()) {
    if (item.type === "image") {
      const localKey = mediaPathKey(item.url.trim(), siteHost);
      if (localKey) {
        const localMedia = await MediaRepo.findMediaByKey(context.db, localKey);
        if (!localMedia) {
          return err({
            reason: "MOMENT_IMAGE_NOT_FOUND",
            images: [`/images/${localKey}`],
          });
        }
        archived.push({
          type: "image",
          url: localMedia.url,
          width: localMedia.width,
          height: localMedia.height,
        });
        continue;
      }

      const imported = await MediaService.importFromUrl(context, {
        url: item.url,
        name: `x-${externalId}-${index + 1}`,
      });
      if (imported.error) {
        return err({ reason: "MOMENT_X_MEDIA_FAILED", url: item.url });
      }
      archived.push({
        type: "image",
        url: imported.data.url,
        width: imported.data.width,
        height: imported.data.height,
      });
      continue;
    }

    const src = directVideoAddress(item.src.trim());
    if (!src) {
      return err({
        reason: "MOMENT_VIDEO_INVALID",
        detail: "NOT_HTTPS" as const,
        addresses: [item.src],
      });
    }

    let posterUrl: string | null = null;
    if (item.poster?.trim()) {
      const importedPoster = await MediaService.importFromUrl(context, {
        url: item.poster.trim(),
        name: `x-${externalId}-poster-${index + 1}`,
      });
      if (!importedPoster.error) {
        posterUrl = `https://${siteHost}${importedPoster.data.url}`;
      } else {
        posterUrl = directVideoAddress(item.poster.trim());
      }
    }

    const direct = directVideoOf({
      provider: "direct",
      src,
      cover: posterUrl,
      title: null,
      pageUrl: directVideoAddress(externalUrl),
      duration: item.duration ?? null,
    });
    if (!direct) {
      return err({
        reason: "MOMENT_VIDEO_INVALID",
        detail: "NOT_HTTPS" as const,
        addresses: [item.src],
      });
    }
    archived.push({ type: "video", direct });
  }

  return ok(archived);
}

async function ensureXPostCategory(context: SyncContext) {
  const existing = await CategoryRepo.findCategoryByName(
    context.db,
    X_POST_CATEGORY_NAME,
  );
  if (existing) return existing;

  const created = await CategoryService.createCategory(context, {
    name: X_POST_CATEGORY_NAME,
  });
  if (!created.error) return created.data;

  const reason = created.error.reason;
  switch (reason) {
    case "CATEGORY_NAME_ALREADY_EXISTS": {
      const raced = await CategoryRepo.findCategoryByName(
        context.db,
        X_POST_CATEGORY_NAME,
      );
      if (raced) return raced;
      throw new Error(`Category ${X_POST_CATEGORY_NAME} vanished after create`);
    }
    default:
      reason satisfies never;
      throw new Error("Unexpected Category creation failure");
  }
}

function plainParagraphsDoc(text: string): JSONContent {
  const paragraphs = text
    .split(/\n{2,}/)
    .map((block) => block.trim())
    .filter(Boolean);
  return {
    type: "doc",
    content:
      paragraphs.length > 0
        ? paragraphs.map((paragraph) => ({
            type: "paragraph",
            content: paragraph
              .split("\n")
              .flatMap((line, idx) =>
                idx === 0
                  ? line
                    ? [{ type: "text", text: line }]
                    : []
                  : [
                      { type: "hardBreak" },
                      ...(line ? [{ type: "text", text: line }] : []),
                    ],
              ),
          }))
        : [{ type: "paragraph" }],
  };
}

async function buildLongTweetPostContent(
  context: SyncContext,
  bodyMarkdown: string,
  archivedMedia: ReadonlyArray<ArchivedMediaItem>,
  externalUrl: string,
): Promise<JSONContent> {
  const parsed = await PostMarkdownService.resolveMarkdownContent<{
    contentMarkdown?: string;
    contentJson?: JSONContent | null;
  }>(context, {
    contentMarkdown: bodyMarkdown,
  });
  const baseNodes =
    !parsed.error && parsed.data.contentJson?.content
      ? parsed.data.contentJson.content
      : (plainParagraphsDoc(bodyMarkdown).content ?? []);

  const mediaNodes: Array<JSONContent> = archivedMedia.map((item) =>
    item.type === "image"
      ? {
          type: "image",
          attrs: {
            src: item.url,
            alt: "",
            title: null,
            width: item.width,
            height: item.height,
            uploadId: null,
          },
        }
      : {
          type: "video",
          attrs: { ...directVideoAttrs(item.direct) },
        },
  );

  const originParagraph: JSONContent = {
    type: "paragraph",
    content: [
      { type: "text", text: "原文发布于 X：" },
      {
        type: "text",
        text: externalUrl,
        marks: [{ type: "link", attrs: { href: externalUrl } }],
      },
    ],
  };

  return {
    type: "doc",
    content: [...baseNodes, ...mediaNodes, originParagraph],
  };
}

async function publishLongTweetAsPost(
  context: SyncContext,
  payload: {
    externalId: string;
    externalUrl: string;
    text: string;
    postedAt: Date;
  },
  archivedMedia: ReadonlyArray<ArchivedMediaItem>,
): Promise<Result<ImportXMomentResult, ImportXMomentError>> {
  const slug = xPostSlug(payload.externalId);
  const category = await ensureXPostCategory(context);
  const { title, bodyMarkdown, summary } = buildXLongPostFields(
    payload.text,
    payload.postedAt,
  );
  const contentJson = await buildLongTweetPostContent(
    context,
    bodyMarkdown,
    archivedMedia,
    payload.externalUrl,
  );

  // If a previous interrupted attempt left an unpublished draft at `x-{id}`,
  // reuse it instead of colliding on the unique slug index.
  const existingDraft = await PostRepo.findPostBySlug(context.db, slug, {
    publicOnly: false,
  });

  let postId: number;
  let saveToken: string;

  if (existingDraft) {
    if (existingDraft.publicSnapshotJson !== null) {
      return ok({
        kind: "post",
        created: false,
        post: {
          id: existingDraft.id,
          slug: existingDraft.publicSlug ?? existingDraft.slug,
          title: existingDraft.title,
        },
      });
    }
    postId = existingDraft.id;
    saveToken = existingDraft.saveToken;
  } else {
    const draft = await PostService.createDraft(context, {
      title,
      summary,
      contentJson,
    });
    if (draft.error) {
      return err({ reason: "MOMENT_X_POST_PUBLISH_FAILED" });
    }
    postId = draft.data.id;
    saveToken = draft.data.saveToken;
  }

  const now = toWholeSecond(new Date());
  const rawPostedAt = toWholeSecond(payload.postedAt);
  const safePublishedAt =
    Number.isNaN(rawPostedAt.getTime()) || rawPostedAt > now
      ? now
      : rawPostedAt;

  const updated = await PostService.updatePost(context, {
    id: postId,
    saveToken,
    data: {
      title,
      summary,
      slug,
      contentJson,
      categoryId: category.id,
      publishedAt: safePublishedAt,
    },
  });

  if (updated.error) {
    if (updated.error.reason === "SLUG_TAKEN") {
      if (!existingDraft) {
        await PostService.deletePost(context, { id: postId });
      }
      const raced = await PostRepo.findPostBySlug(context.db, slug, {
        publicOnly: false,
      });
      if (raced) {
        return ok({
          kind: "post",
          created: false,
          post: {
            id: raced.id,
            slug: raced.publicSlug ?? raced.slug,
            title: raced.title,
          },
        });
      }
    }
    return err({ reason: "MOMENT_X_POST_PUBLISH_FAILED" });
  }

  const published = await PostService.publishPost(context, {
    id: postId,
    saveToken: updated.data.saveToken,
  });
  if (published.error) {
    return err({ reason: "MOMENT_X_POST_PUBLISH_FAILED" });
  }

  return ok({
    kind: "post",
    created: true,
    post: {
      id: postId,
      slug,
      title,
    },
  });
}

async function saveStandardTweetAsMoment(
  context: SyncContext,
  payload: {
    externalId: string;
    externalUrl: string;
    text: string;
    postedAt: Date;
  },
  archivedMedia: ReadonlyArray<ArchivedMediaItem>,
): Promise<Result<ImportXMomentResult, ImportXMomentError>> {
  const attachmentInputs: Array<MomentAttachmentInput> = archivedMedia.map(
    (item) =>
      item.type === "image"
        ? { type: "image", url: item.url }
        : {
            type: "video",
            src: item.direct.src,
            poster: item.direct.cover,
            page: item.direct.pageUrl,
            ...(item.direct.duration !== null && {
              duration: item.direct.duration,
            }),
          },
  );

  const content = await MomentService.resolveContent(context, {
    text: payload.text,
    attachments: attachmentInputs,
  });
  if (content.error) return content;

  const hadMoments = await MomentRepo.hasMoments(context.db);
  const postedAt = Number.isNaN(payload.postedAt.getTime())
    ? toWholeSecond(new Date())
    : toWholeSecond(payload.postedAt);

  let id: number;
  try {
    id = await MomentRepo.insertMoment(context.db, {
      ...content.data,
      postedAt,
      source: "x",
      externalId: payload.externalId,
      externalUrl: payload.externalUrl,
    });
  } catch (error) {
    if (MomentRepo.isMomentDuplicateExternal(error)) {
      const raced = await MomentRepo.findMomentByExternalId(
        context.db,
        "x",
        payload.externalId,
      );
      if (raced) {
        return ok({
          kind: "moment",
          created: false,
          moment: toAdminMoment(raced),
        });
      }
    }
    if (MomentRepo.isMomentImageGone(error)) {
      const recheck = await MomentService.resolveContent(context, {
        text: payload.text,
        attachments: attachmentInputs,
      });
      if (recheck.error) return recheck;
    }
    throw error;
  }

  await invalidate.momentChanged(context, {
    id,
    navigationChanged: !hadMoments,
  });

  const created = await MomentRepo.findMomentById(context.db, id);
  if (!created) throw new Error(`Moment ${id} vanished after insert`);

  return ok({
    kind: "moment",
    created: true,
    moment: toAdminMoment(created),
  });
}

/**
 * Imports an X status idempotently, either by fetching its URL or from a
 * pre-parsed payload:
 * - Standard posts (<= 1000 Unicode code points) become Moments with
 *   `source: "x"`, archiving images into Media.
 * - Long posts (> 1000 Unicode code points) are published immediately as Posts
 *   under Category 「X推文」 with slug `x-{externalId}`.
 */
export async function importXMoment(
  context: SyncContext,
  input: ImportXMomentInput,
): Promise<Result<ImportXMomentResult, ImportXMomentError>> {
  const siteHost = serverEnv(context.env).DOMAIN;

  let resolved: ResolvedXTweetPayload;
  if ("url" in input) {
    const parsedUrl = parseXStatusInput(input.url);
    if (!parsedUrl) {
      return err({ reason: "MOMENT_X_URL_INVALID" });
    }
    const existing = await findExistingImported(
      context.db,
      parsedUrl.externalId,
    );
    if (existing) return ok(existing);

    const fetched = await fetchTweetFromFxEndpoints(
      parsedUrl.externalId,
      siteHost,
    );
    if (fetched.error) return fetched;
    resolved = fetched.data;

    if (resolved.replyTo && resolved.replyTo.statusId !== resolved.externalId) {
      const parentFetched = await fetchTweetFromFxEndpoints(
        resolved.replyTo.statusId,
        siteHost,
      );
      const fallbackParentUrl = resolved.replyTo.screenName
        ? `https://x.com/${resolved.replyTo.screenName}/status/${resolved.replyTo.statusId}`
        : `https://x.com/i/status/${resolved.replyTo.statusId}`;
      const replyContext = parentFetched.error
        ? {
            screenName: resolved.replyTo.screenName,
            text: null,
            url: fallbackParentUrl,
          }
        : {
            screenName:
              parentFetched.data.authorScreenName ??
              resolved.replyTo.screenName,
            name: parentFetched.data.authorName ?? null,
            text: parentFetched.data.ownText ?? parentFetched.data.text,
            url: parentFetched.data.externalUrl,
          };
      resolved = {
        ...resolved,
        text: appendXReplyContext(resolved.text, replyContext),
      };
    }
  } else {
    const existing = await findExistingImported(context.db, input.externalId);
    if (existing) return ok(existing);

    let externalUrl = `https://x.com/i/status/${input.externalId}`;
    if (input.externalUrl?.trim()) {
      const parsedExternal = parseXStatusInput(input.externalUrl);
      if (!parsedExternal || parsedExternal.externalId !== input.externalId) {
        return err({ reason: "MOMENT_X_URL_INVALID" });
      }
      externalUrl = parsedExternal.canonicalUrl;
    }

    resolved = {
      externalId: input.externalId,
      externalUrl,
      text: cleanXMultilineText(input.text ?? ""),
      postedAt: input.postedAt ?? new Date(),
      media: input.media ?? [],
    };
  }

  if (resolved.text === "" && resolved.media.length === 0) {
    return err({ reason: "MOMENT_EMPTY" });
  }

  const archived = await archiveMediaList(
    context,
    resolved.externalId,
    resolved.externalUrl,
    resolved.media,
  );
  if (archived.error) return archived;

  if (momentTextLength(resolved.text) > MOMENT_TEXT_MAX_LENGTH) {
    return publishLongTweetAsPost(context, resolved, archived.data);
  }

  return saveStandardTweetAsMoment(context, resolved, archived.data);
}
