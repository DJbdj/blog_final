import {
  type LandscapeImage,
  LandscapeImageSchema,
} from "@/features/background/background.schema";
import { serverEnv } from "@/lib/env/server.env";
import { publicProcedure } from "@/lib/orpc/procedure";

const PEXELS_CACHE_TTL_SECONDS = 3600;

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

export default {
  landscape,
};
