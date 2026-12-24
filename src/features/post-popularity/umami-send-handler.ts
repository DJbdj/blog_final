import { postPopularityService } from "@/features/post-popularity/service/post-popularity.service";
import { getDb } from "@/lib/db";
import { serverEnv } from "@/lib/env/server.env";
import { umamiSendRequest } from "@/lib/http/umami-send";

export async function handleUmamiSend(
  request: Request,
  context: {
    env: Env;
    executionCtx: ExecutionContext;
  },
  fetcher: typeof fetch = fetch,
): Promise<Response> {
  const env = serverEnv(context.env);
  const umamiSrc = env.UMAMI_SRC?.trim();
  const umamiWebsiteId = env.UMAMI_WEBSITE_ID?.trim();
  if (!umamiSrc && !umamiWebsiteId) {
    return new Response("Not Found", { status: 404 });
  }

  if (request.method === "POST") {
    const cloned = request.clone();
    context.executionCtx.waitUntil(
      cloned
        .text()
        .then((bodyText) =>
          postPopularityService.recordSendEvent(
            {
              env: context.env,
              db: getDb(context.env),
              executionCtx: context.executionCtx,
            },
            {
              method: cloned.method,
              headers: cloned.headers,
              bodyText,
            },
          ),
        )
        .catch((error: unknown) => {
          console.error(
            JSON.stringify({
              message: "api/send local view capture failed",
              error: error instanceof Error ? error.message : String(error),
            }),
          );
        }),
    );
  }

  if (!umamiSrc) {
    return new Response(null, { status: 202 });
  }

  const sendUrl = new URL("/api/send", umamiSrc).toString();
  return fetcher(await umamiSendRequest(request, sendUrl));
}
