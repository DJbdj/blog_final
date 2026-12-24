import {
  createAdminTestContext,
  seedUser,
  waitForBackgroundTasks,
} from "tests/test-utils";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import * as PostPopularityRepo from "@/features/post-popularity/data/post-popularity.data";
import { postPopularityService } from "@/features/post-popularity/service/post-popularity.service";
import { handleUmamiSend } from "@/features/post-popularity/umami-send-handler";
import postsRouter from "@/features/posts/server/router";
import * as PostService from "@/features/posts/services/posts.service";
import type { ServerEnv } from "@/lib/env/server.env";
import { unwrap } from "@/lib/errors";
import { call } from "@orpc/server";

describe("Post popularity local capture & Umami Cloud 403 fallback", () => {
  let adminContext: ReturnType<typeof createAdminTestContext>;

  beforeEach(async () => {
    vi.restoreAllMocks();
    postPopularityService.resetVerificationCache();
    adminContext = createAdminTestContext();
    await seedUser(adminContext.db, adminContext.session.user);
  });

  afterEach(() => {
    postPopularityService.resetVerificationCache();
    vi.restoreAllMocks();
  });

  async function publishPost(title: string, slug: string): Promise<number> {
    const { id } = await PostService.createEmptyPost(adminContext);
    unwrap(
      await PostService.updatePost(adminContext, {
        id,
        data: { title, slug },
      }),
    );
    unwrap(await PostService.publishPost(adminContext, { id }));
    await waitForBackgroundTasks(adminContext.executionCtx);
    return id;
  }

  it("captures public /api/send pageviews into D1, deduplicates rapid repeats, and skips bots/custom events", async () => {
    const alphaId = await publishPost("Alpha Post", "alpha-post");
    const upstreamFetcher = vi
      .fn<typeof fetch>()
      .mockImplementation(async () => new Response("ok", { status: 200 }));

    const cloudEnv: Env & Partial<ServerEnv> = {
      ...adminContext.env,
      UMAMI_SRC: "https://cloud.umami.is",
      UMAMI_WEBSITE_ID: "site-123",
    };

    function sendEvent(
      payload: Record<string, unknown>,
      headers: Record<string, string> = {},
    ) {
      return handleUmamiSend(
        new Request("https://example.com/api/send", {
          method: "POST",
          headers: {
            "content-type": "application/json",
            "cf-connecting-ip": "203.0.113.10",
            "user-agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64)",
            ...headers,
          },
          body: JSON.stringify({
            type: "event",
            payload: {
              website: "site-123",
              ...payload,
            },
          }),
        }),
        { env: cloudEnv, executionCtx: adminContext.executionCtx },
        upstreamFetcher,
      );
    }

    // 1. Valid post pageview -> forwarded + counted
    const res1 = await sendEvent({ url: "/post/alpha-post" });
    expect(res1.status).toBe(200);
    await waitForBackgroundTasks(adminContext.executionCtx);

    // 2. Immediate duplicate refresh from same IP on same path -> forwarded, not double-counted
    await sendEvent({ url: "/post/alpha-post" });
    await waitForBackgroundTasks(adminContext.executionCtx);

    // 3. Different visitor IP on same post -> counted
    await sendEvent(
      { url: "/post/alpha-post" },
      { "cf-connecting-ip": "198.51.100.22" },
    );
    await waitForBackgroundTasks(adminContext.executionCtx);

    // 4. Bot User-Agent -> ignored locally
    await sendEvent(
      { url: "/post/alpha-post" },
      {
        "cf-connecting-ip": "198.51.100.99",
        "user-agent": "Googlebot/2.1 (+http://www.google.com/bot.html)",
      },
    );
    // 5. Custom named event -> ignored locally
    await sendEvent(
      { url: "/post/alpha-post", name: "copy-code" },
      { "cf-connecting-ip": "198.51.100.88" },
    );
    // 6. Wrong website ID -> ignored locally
    await sendEvent(
      { website: "other-site", url: "/post/alpha-post" },
      { "cf-connecting-ip": "198.51.100.77" },
    );
    // 7. Homepage visit -> counted in site daily views, not post views
    await sendEvent({ url: "/" }, { "cf-connecting-ip": "198.51.100.55" });
    await waitForBackgroundTasks(adminContext.executionCtx);

    expect(upstreamFetcher).toHaveBeenCalledTimes(7);

    const syncResult = await postPopularityService.sync({
      ...adminContext,
      env: cloudEnv,
    });
    expect(syncResult.error).toBeNull();
    expect(syncResult.data?.configured).toBe(true);
    expect(syncResult.data?.lastError).toBeNull();

    const snapshot = await PostPopularityRepo.readSnapshot(cloudEnv);
    expect(snapshot?.entries).toEqual([{ postId: alphaId, score: 2 }]);
    expect(snapshot?.totals).toEqual([{ postId: alphaId, views: 2 }]);
    const totalSiteDaily = (snapshot?.daily ?? []).reduce(
      (sum, bucket) => sum + bucket.views,
      0,
    );
    expect(totalSiteDaily).toBe(3);
  });

  it("recovers from Umami Cloud 403 subscription error and serves recentViews and historical totalViews to archive tree", async () => {
    const recentPostId = await publishPost("Recent Popular", "recent-popular");
    const evergreenPostId = await publishPost("Evergreen Classic", "evergreen");

    const nowMs = Date.now();
    const DAY_MS = 24 * 60 * 60 * 1000;
    const todayUtc = Math.floor(nowMs / DAY_MS) * DAY_MS;
    const sixtyDaysAgoUtc = todayUtc - 60 * DAY_MS;

    // Seed 5 views from 60 days ago on evergreen post (outside 30-day recent window, inside all-time totalViews)
    for (let i = 0; i < 5; i++) {
      await PostPopularityRepo.recordLocalPageview(adminContext.db, {
        postSlug: "evergreen",
        dayUtc: sixtyDaysAgoUtc,
        nowMs: sixtyDaysAgoUtc + i,
      });
    }
    // Seed 12 recent views today on recent-popular post, and 2 recent views today on evergreen
    for (let i = 0; i < 12; i++) {
      await PostPopularityRepo.recordLocalPageview(adminContext.db, {
        postSlug: "recent-popular",
        dayUtc: todayUtc,
        nowMs: nowMs + i,
      });
    }
    for (let i = 0; i < 2; i++) {
      await PostPopularityRepo.recordLocalPageview(adminContext.db, {
        postSlug: "evergreen",
        dayUtc: todayUtc,
        nowMs: nowMs + 100 + i,
      });
    }

    // Simulate a deployment that still has an Umami Cloud Hobby API key configured
    // and previously recorded the 403 subscription failure.
    const cloudEnvWithHobbyKey: Env & Partial<ServerEnv> = {
      ...adminContext.env,
      UMAMI_SRC: "https://cloud.umami.is",
      UMAMI_WEBSITE_ID: "site-123",
      UMAMI_API_KEY: "umami_hobby_key",
    };

    await PostPopularityRepo.writeStatus(cloudEnvWithHobbyKey, {
      lastAttemptAt: nowMs - 3600_000,
      lastSuccessAt: null,
      lastError:
        'Umami metrics request failed: 403 Forbidden - {"error":{"message":"API access requires an active subscription.","code":"forbidden","status":403}}',
      windowStart: null,
      windowEnd: null,
    });

    const fetchSpy = vi.spyOn(globalThis, "fetch").mockResolvedValue(
      new Response(
        JSON.stringify({
          error: {
            message: "API access requires an active subscription.",
            code: "forbidden",
            status: 403,
          },
        }),
        { status: 403, statusText: "Forbidden" },
      ),
    );

    const syncResult = await postPopularityService.sync({
      ...adminContext,
      env: cloudEnvWithHobbyKey,
    });
    expect(fetchSpy).toHaveBeenCalled();
    expect(syncResult.error).toBeNull();
    expect(syncResult.data?.lastError).toBeNull();

    const archiveItems = await call(postsRouter.archive, undefined, {
      context: {
        ...adminContext,
        env: cloudEnvWithHobbyKey,
        headers: new Headers(),
      },
    });

    const byId = new Map(archiveItems.map((item) => [item.id, item]));
    expect(byId.get(recentPostId)).toMatchObject({
      slug: "recent-popular",
      recentViews: 12,
      totalViews: 12,
    });
    expect(byId.get(evergreenPostId)).toMatchObject({
      slug: "evergreen",
      recentViews: 2,
      totalViews: 7,
    });
  });
});
