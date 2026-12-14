import { useRouteContext } from "@tanstack/react-router";
import type { Ref } from "react";
import {
  focalObjectPosition,
  isFocalPointCentred,
} from "@/components/ui/focal-point";
import {
  getPublicImageSrc,
  PUBLIC_IMAGE_WIDTH,
} from "@/features/media/utils/media.utils";
import { useBannerFocus } from "@/features/theme/utils/theme-preview-live";

export function ZluHeadline({ shown }: { shown: boolean }) {
  const { siteConfig } = useRouteContext({ from: "__root__" });
  if (!shown || !siteConfig.tagline) return null;
  return (
    <div className="zlu-headline">
      <h1>{siteConfig.tagline}</h1>
    </div>
  );
}

export function ZluBanner({
  ref,
  home,
  shown,
}: {
  ref: Ref<HTMLDivElement>;
  home: boolean;
  shown: boolean;
}) {
  const { siteConfig } = useRouteContext({ from: "__root__" });
  const bannerFocus = useBannerFocus();
  if (!shown) return null;
  const centred = isFocalPointCentred(bannerFocus);
  return (
    <div ref={ref} className="zlu-banner" data-home={home}>
      <img
        src={getPublicImageSrc(
          siteConfig.bannerImage,
          PUBLIC_IMAGE_WIDTH.banner,
        )}
        alt="banner"
        fetchPriority={home ? "high" : "auto"}
        style={
          centred
            ? undefined
            : { objectPosition: focalObjectPosition(bannerFocus) }
        }
      />
    </div>
  );
}
