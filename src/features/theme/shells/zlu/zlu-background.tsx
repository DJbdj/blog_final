import { QueryClientContext } from "@tanstack/react-query";
import { useContext, useState } from "react";
import { useColourScheme } from "@/components/common/colour-scheme-provider";
import { useLandscapeImage } from "@/features/background/queries";
import { m } from "@/paraglide/messages";

function ZluBackgroundImage() {
  const { data: photo } = useLandscapeImage(true);
  const [loadedUrl, setLoadedUrl] = useState<string | null>(null);

  if (!photo) return null;

  const imageUrl = photo.src.landscape;
  const isLoaded = loadedUrl === imageUrl;

  return (
    <>
      <div
        className="zlu-bg-layer"
        data-loaded={isLoaded || undefined}
        aria-hidden="true"
      >
        <img
          src={imageUrl}
          alt=""
          className="zlu-bg-image"
          onLoad={() => setLoadedUrl(imageUrl)}
        />
        <div className="zlu-bg-veil" />
      </div>
      {isLoaded ? (
        <a
          href={photo.url}
          target="_blank"
          rel="noopener noreferrer"
          className="zlu-bg-credit"
        >
          {m.zlu_bg_photo_credit({ photographer: photo.photographer })}
        </a>
      ) : null}
    </>
  );
}

/**
 * Light-mode blurred Pexels landscape backdrop for the ZLu theme.
 * Silently no-ops in dark mode or when rendered outside a QueryClientProvider.
 */
export function ZluBackgroundLayer() {
  const { colourScheme } = useColourScheme();
  const queryClient = useContext(QueryClientContext);

  if (colourScheme !== "light" || !queryClient) {
    return null;
  }

  return <ZluBackgroundImage />;
}
