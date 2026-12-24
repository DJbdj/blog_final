import { ORPCError } from "@orpc/client";
import { mediaInvalidReason } from "@/features/media/utils/media-invalid-reason";
import {
  contentTooLargeMessage,
  isContentTooLarge,
} from "@/features/posts/components/post-editor/post-editor.model";
import type {
  ImageProblem,
  ImportMarkdownError,
  UnsavedImage,
} from "@/features/posts/utils/import-markdown";
import { orpcClient } from "@/lib/orpc";
import { toast } from "@/lib/toast";
import { m } from "@/paraglide/messages";

// What an import answers names files and gives reasons, and comes after a wait
// the Admin may have looked away in: it stays longer than other toasts, and a
// long address wraps.
export const IMPORT_TOAST = {
  duration: 12_000,
  classNames: {
    title: "wrap-anywhere",
    description: "wrap-anywhere whitespace-pre-line",
  },
};

const IMAGE_PROBLEMS: Record<ImageProblem, () => string> = {
  TYPE_MISMATCH: m.media_invalid_type_mismatch,
  EMPTY: m.admin_posts_import_image_empty,
  TOO_LARGE: m.media_validation_file_too_large,
};

/** An address short enough for a toast, with its end, the file name, kept. */
function shortAddress(address: string) {
  return address.length > 100
    ? `${address.slice(0, 50)}…${address.slice(-49)}`
    : address;
}

function imageName(src: string) {
  return /^data:/i.test(src) ? "data:image" : shortAddress(src);
}

/** The first few of `lines`, and how many more there are. */
function shortList(lines: Array<string>) {
  const rest = lines.length - 3;
  return [
    ...lines.slice(0, 3),
    ...(rest > 0 ? [m.admin_posts_import_more({ count: rest })] : []),
  ].join("\n");
}

export function showImportError(error: ImportMarkdownError) {
  const { reason } = error;
  switch (reason) {
    case "DOCUMENT_INVALID":
      toast.error(m.admin_posts_import_invalid(), IMPORT_TOAST);
      return;
    case "SEVERAL_DOCUMENTS":
      toast.error(m.admin_posts_import_several(), IMPORT_TOAST);
      return;
    case "DOCUMENT_NOT_UTF8":
      toast.error(m.admin_posts_import_not_utf8(), {
        ...IMPORT_TOAST,
        description: m.admin_posts_import_not_utf8_desc(),
      });
      return;
    case "IMAGE_MISSING":
      toast.error(
        m.admin_posts_import_image_missing({ name: imageName(error.src) }),
        {
          ...IMPORT_TOAST,
          description: m.admin_posts_import_image_missing_desc(),
        },
      );
      return;
    case "IMAGE_REFUSED":
      toast.error(
        m.admin_posts_import_image_failed({ name: imageName(error.src) }),
        { ...IMPORT_TOAST, description: IMAGE_PROBLEMS[error.detail]() },
      );
      return;
    case "IMAGE_UPLOAD_FAILED":
      toast.error(
        m.admin_posts_import_image_failed({ name: imageName(error.src) }),
        {
          ...IMPORT_TOAST,
          description:
            mediaInvalidReason(error.cause) ??
            m.admin_posts_import_image_upload_failed(),
        },
      );
      return;
    default:
      reason satisfies never;
  }
}

/** Why the server did not take the draft of an imported article. */
export function showImportedDraftError(error: unknown) {
  if (isContentTooLarge(error)) {
    toast.error(contentTooLargeMessage(error), IMPORT_TOAST);
    return;
  }
  if (error instanceof ORPCError && error.code === "CONTENT_IMAGE_NOT_FOUND") {
    const { images = [] } = (error.data ?? {}) as { images?: Array<string> };
    toast.error(m.admin_posts_import_images_not_found(), {
      ...IMPORT_TOAST,
      description: shortList(images.map(imageName)),
    });
    return;
  }
  if (error instanceof ORPCError && error.code === "CONTENT_LINK_INVALID") {
    const { links = [] } = (error.data ?? {}) as { links?: Array<string> };
    toast.error(m.admin_posts_import_links_invalid(), {
      ...IMPORT_TOAST,
      description: shortList(links.map(shortAddress)),
    });
    return;
  }
  toast.error(m.admin_posts_create_failed());
}

function unsavedImageReason(cause: unknown) {
  const code = cause instanceof ORPCError ? cause.code : null;
  if (code === "MEDIA_IMPORT_FAILED") {
    return m.admin_posts_import_unsaved_download();
  }
  if (code === "MEDIA_INVALID_URL") {
    return m.admin_posts_import_unsaved_address();
  }
  return mediaInvalidReason(cause) ?? m.admin_posts_import_unsaved_unknown();
}

export function showUnsavedImages(images: Array<UnsavedImage>) {
  if (!images.length) return;
  const lines = images.map(({ src, cause }) =>
    m.admin_posts_import_unsaved_image({
      name: imageName(src),
      reason: unsavedImageReason(cause),
    }),
  );
  toast.warning(m.admin_posts_import_unsaved({ count: images.length }), {
    ...IMPORT_TOAST,
    description: shortList(lines),
  });
}

export async function importMarkdownWithMedia(files: Array<File>) {
  const { importMarkdown } =
    await import("@/features/posts/utils/import-markdown");
  return importMarkdown(
    files,
    (source) =>
      typeof source === "string"
        ? orpcClient.media.importFromUrl({ url: source })
        : orpcClient.media.upload({ image: source }),
    window.location.origin,
  );
}
