import { useRouteContext } from "@tanstack/react-router";
import { XIcon } from "@/components/common/brand-icon";
import {
  getPublicImageSrc,
  PUBLIC_IMAGE_WIDTH,
} from "@/features/media/utils/media.utils";
import type { PublicMoment } from "@/features/moments/schema/moments.schema";

/**
 * The author's avatar at the head of a Moment and the box that writes one.
 * Moments synced from X carry the X brand mark instead of the site avatar.
 */
export function MomentAvatar({
  source = null,
}: {
  source?: PublicMoment["source"];
}) {
  const { siteConfig } = useRouteContext({ from: "__root__" });
  if (source === "x") {
    return (
      <span
        aria-hidden="true"
        className="flex size-10 shrink-0 items-center justify-center rounded-full bg-neutral-900 text-white dark:bg-neutral-100 dark:text-neutral-900"
      >
        <XIcon size={18} />
      </span>
    );
  }
  return (
    <img
      src={getPublicImageSrc(siteConfig.avatar, PUBLIC_IMAGE_WIDTH.avatar)}
      alt=""
      width={40}
      height={40}
      className="size-10 shrink-0 rounded-full object-cover"
    />
  );
}
