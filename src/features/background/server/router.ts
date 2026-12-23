import {
  type DailyCoverImage,
  DailyCoverImageSchema,
  type LandscapeImage,
  LandscapeImageSchema,
} from "@/features/background/background.schema";
import { serverEnv } from "@/lib/env/server.env";
import { publicProcedure } from "@/lib/orpc/procedure";

const PEXELS_CACHE_TTL_SECONDS = 3600;
const PEXELS_DAILY_COVER_TTL_SECONDS = 86400;

async function fetchLandscapeImage(env: Env): Promise<LandscapeImage | null> {
  const { PEXELS_API_KEY } = serverEnv(env);
  if (!PEXELS_API_KEY) {
    return null;
  }

  const hourBucket = Math.floor(Date.now() / (60 * 60 * 1000));
  const randomPage = Math.floor(Math.random() * 50) + 1;
  const cacheKey = `pexels:landscape:${hourBucket}:${randomPage}`;

  const cached = await env.KV.get<LandscapeImage>(cacheKey, "json");
  if (cached) {
    return cached;
  }

  try {
    const response = await fetch(
      `https://api.pexels.com/v1/search?query=landscape,nature,scenic&orientation=landscape&per_page=10&page=${randomPage}`,
      {
        headers: { Authorization: PEXELS_API_KEY },
      },
    );

    if (!response.ok) {
      console.error(
        JSON.stringify({
          message: "Pexels API error",
          status: response.status,
        }),
      );
      return null;
    }

    const data = (await response.json()) as {
      photos?: Array<{
        src?: { landscape?: string };
        url?: string;
        photographer?: string;
      }>;
    };

    const photos = (data.photos ?? []).filter(
      (
        photo,
      ): photo is {
        src: { landscape: string };
        url: string;
        photographer: string;
      } =>
        typeof photo.src?.landscape === "string" &&
        typeof photo.url === "string" &&
        typeof photo.photographer === "string",
    );

    if (photos.length === 0) {
      return null;
    }

    const photo = photos[Math.floor(Math.random() * photos.length)]!;
    const result: LandscapeImage = {
      src: { landscape: photo.src.landscape },
      url: photo.url,
      photographer: photo.photographer,
    };

    await env.KV.put(cacheKey, JSON.stringify(result), {
      expirationTtl: PEXELS_CACHE_TTL_SECONDS,
    });

    return result;
  } catch (error) {
    console.error(
      JSON.stringify({
        message: "Pexels fetch failed",
        error: error instanceof Error ? error.message : String(error),
      }),
    );
    return null;
  }
}

const landscape = publicProcedure
  .route({
    method: "GET",
    path: "/background/landscape",
    summary: "Get a random landscape background photo",
    description:
      "Returns a Pexels landscape photo for the light-mode backdrop, cached in KV for one hour, or null when PEXELS_API_KEY is not configured.",
    tags: ["Background"],
  })
  .output(LandscapeImageSchema.nullable())
  .handler(({ context }) => fetchLandscapeImage(context.env));

async function fetchDailyCoverImage(env: Env): Promise<DailyCoverImage | null> {
  const { PEXELS_API_KEY } = serverEnv(env);
  if (!PEXELS_API_KEY) {
    return null;
  }

  const dayBucket = Math.floor(Date.now() / (24 * 60 * 60 * 1000));
  const cacheKey = `pexels:cover:${dayBucket}`;

  const cached = await env.KV.get<DailyCoverImage>(cacheKey, "json");
  if (cached) {
    return cached;
  }

  type RawPhoto = {
    src?: { large?: string; landscape?: string };
    url?: string;
    photographer?: string;
  };
  const toValidPhotos = (photos: Array<RawPhoto> | undefined) =>
    (photos ?? []).filter(
      (
        photo,
      ): photo is {
        src: { large: string; landscape: string };
        url: string;
        photographer: string;
      } =>
        typeof photo.src?.large === "string" &&
        typeof photo.src?.landscape === "string" &&
        typeof photo.url === "string" &&
        typeof photo.photographer === "string",
    );

  try {
    let response = await fetch("https://api.pexels.com/v1/curated?per_page=1", {
      headers: { Authorization: PEXELS_API_KEY },
    });

    if (!response.ok) {
      const randomPage = Math.floor(Math.random() * 50) + 1;
      response = await fetch(
        `https://api.pexels.com/v1/search?query=nature,texture,abstract&orientation=landscape&per_page=5&page=${randomPage}`,
        { headers: { Authorization: PEXELS_API_KEY } },
      );
      if (!response.ok) return null;
    }

    const data = (await response.json()) as { photos?: Array<RawPhoto> };
    const valid = toValidPhotos(data.photos);
    if (valid.length === 0) return null;

    const picked = valid[Math.floor(Math.random() * valid.length)]!;
    const result: DailyCoverImage = {
      src: { large: picked.src.large, landscape: picked.src.landscape },
      url: picked.url,
      photographer: picked.photographer,
    };

    await env.KV.put(cacheKey, JSON.stringify(result), {
      expirationTtl: PEXELS_DAILY_COVER_TTL_SECONDS,
    });

    return result;
  } catch (error) {
    console.error(
      JSON.stringify({
        message: "Pexels cover fetch failed",
        error: error instanceof Error ? error.message : String(error),
      }),
    );
    return null;
  }
}

const cover = publicProcedure
  .route({
    method: "GET",
    path: "/background/cover",
    summary: "Get a daily fallback cover photo",
    description:
      "Returns a Pexels daily curated photo for posts without an explicit or inline cover image, cached in KV for 24 hours, or null when PEXELS_API_KEY is not configured.",
    tags: ["Background"],
  })
  .output(DailyCoverImageSchema.nullable())
  .handler(({ context }) => fetchDailyCoverImage(context.env));

export default {
  landscape,
  cover,
};
