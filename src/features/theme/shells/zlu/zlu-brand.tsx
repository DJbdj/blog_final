import { Link, useRouteContext } from "@tanstack/react-router";
import { Home } from "lucide-react";
import { resolveBrandMarkImage } from "@/features/config/utils/brand-mark";
import {
  getPublicImageSrc,
  PUBLIC_IMAGE_WIDTH,
} from "@/features/media/utils/media.utils";

const BRAND_MARK_SIZE = 28;

function ZluBrandMark() {
  const { siteConfig } = useRouteContext({ from: "__root__" });
  if (siteConfig.brandMark === "none") return null;
  const image = resolveBrandMarkImage(siteConfig.brandMark, siteConfig);
  if (!image) {
    return (
      <span className="zlu-brand-mark" data-mark="default">
        <Home size={16} strokeWidth={2} />
      </span>
    );
  }
  return (
    <img
      src={
        image.kind === "avatar"
          ? getPublicImageSrc(image.src, PUBLIC_IMAGE_WIDTH.avatar)
          : image.src
      }
      alt=""
      width={BRAND_MARK_SIZE}
      height={BRAND_MARK_SIZE}
      className="zlu-brand-mark"
      data-mark={image.kind}
    />
  );
}

export function ZluBrand() {
  const { siteConfig } = useRouteContext({ from: "__root__" });
  return (
    <Link to="/" className="zlu-brand" title={siteConfig.title}>
      <ZluBrandMark />
      <span>{siteConfig.title}</span>
    </Link>
  );
}
