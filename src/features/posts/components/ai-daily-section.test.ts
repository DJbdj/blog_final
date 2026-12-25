// @vitest-environment jsdom
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import {
  createMemoryHistory,
  createRootRoute,
  createRouter,
  RouterProvider,
} from "@tanstack/react-router";
import { act, cleanup, fireEvent, render } from "@testing-library/react";
import { createElement, StrictMode, type ReactElement } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { resolveSiteConfig } from "@/features/config/config.resolve";
import {
  AI_DAILY_VISIT_STORAGE_KEY,
  clearDailyVisitMemoryFallback,
} from "@/features/posts/hooks/use-daily-first-visit-collapse";
import type {
  ArchivePostItem,
  PostItem,
} from "@/features/posts/schema/posts.schema";
import type {
  AiDailySectionRenderProps,
  ThemeAiDailyConfig,
} from "@/features/theme/ai-daily";
import { ThemeRecipeProvider } from "@/features/theme/components/theme-recipe";
import {
  DEFAULT_THEME_RECIPE,
  type ThemeRecipe,
} from "@/features/theme/theme-recipe";
import { AiDailySection } from "./ai-daily-section";
import { HomePage } from "./home-page";

beforeEach(() => {
  window.localStorage.clear();
  clearDailyVisitMemoryFallback();
});

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

function makePost(overrides: Partial<PostItem> = {}): PostItem {
  return {
    id: 1,
    title: "AI 日报 · 2026-12-25",
    slug: "ai-daily-2026-12-25",
    summary: "今日大模型与推理系统要闻速览。",
    status: "published",
    tags: [
      { id: 10, name: "AI日报", createdAt: new Date("2026-12-01T00:00:00Z") },
    ],
    category: { id: 1, name: "AI" },
    cover: null,
    publishedAt: new Date("2026-12-25T08:00:00Z"),
    updatedAt: new Date("2026-12-25T08:00:00Z"),
    createdAt: new Date("2026-12-25T08:00:00Z"),
    pinnedAt: null,
    readTimeInMinutes: 4,
    ...overrides,
  };
}

const SAMPLE_ARCHIVE: Array<ArchivePostItem> = [
  {
    id: 1,
    title: "Archive Node",
    slug: "archive-node",
    publishedAt: new Date("2026-12-25T08:00:00Z"),
    tags: [{ id: 10, name: "AI日报" }],
  },
];

async function renderWithRouter(
  element: ReactElement,
  {
    themeId = "zlu",
    recipe = {},
    aiDaily,
    strict = false,
  }: {
    themeId?: string | null;
    recipe?: Partial<ThemeRecipe>;
    aiDaily?: ThemeAiDailyConfig;
    strict?: boolean;
  } = {},
) {
  const client = new QueryClient();
  const root = createRootRoute({
    beforeLoad: () => ({
      siteConfig: resolveSiteConfig({}),
    }),
    component: () => {
      const tree = createElement(QueryClientProvider, {
        client,
        children: createElement(ThemeRecipeProvider, {
          themeId,
          recipe: { ...DEFAULT_THEME_RECIPE, ...recipe },
          aiDaily,
          children: element,
        }),
      });
      return strict ? createElement(StrictMode, null, tree) : tree;
    },
  });
  const router = createRouter({
    routeTree: root,
    history: createMemoryHistory({ initialEntries: ["/"] }),
  });
  let rendered!: ReturnType<typeof render>;
  await act(async () => {
    rendered = render(createElement(RouterProvider, { router }));
  });
  return rendered;
}

describe("AiDailySection daily first-visit expand & subsequent-visit collapse", () => {
  it("expands on the first visit of the day, collapses on subsequent visits that day, and expands again the next day", async () => {
    const posts = [
      makePost({ id: 1, title: "AI 日报 #1", slug: "ai-daily-1" }),
      makePost({ id: 2, title: "AI 日报 #2", slug: "ai-daily-2" }),
    ];

    // 1. First visit on 2026-12-25 -> expanded (even under React StrictMode)
    const firstVisit = await renderWithRouter(
      createElement(AiDailySection, {
        posts,
        now: () => new Date(2026, 11, 25, 9, 30, 0),
      }),
      { strict: true },
    );

    const firstSection =
      firstVisit.container.querySelector(".ai-daily-section")!;
    const firstTrigger = firstVisit.container.querySelector(
      ".ai-daily-trigger",
    ) as HTMLButtonElement;
    expect(firstSection.getAttribute("data-open")).toBe("true");
    expect(firstTrigger.getAttribute("aria-expanded")).toBe("true");
    expect(window.localStorage.getItem(AI_DAILY_VISIT_STORAGE_KEY)).toBe(
      "2026-12-25",
    );

    firstVisit.unmount();

    // 2. Subsequent visit on the same day (2026-12-25) -> starts collapsed
    const secondVisit = await renderWithRouter(
      createElement(AiDailySection, {
        posts,
        now: () => new Date(2026, 11, 25, 18, 0, 0),
      }),
    );

    const secondSection =
      secondVisit.container.querySelector(".ai-daily-section")!;
    const secondTrigger = secondVisit.container.querySelector(
      ".ai-daily-trigger",
    ) as HTMLButtonElement;
    expect(secondSection.getAttribute("data-open")).toBe("false");
    expect(secondTrigger.getAttribute("aria-expanded")).toBe("false");
    // Shows latest issue headline preview while collapsed
    expect(
      secondVisit.container.querySelector(".ai-daily-latest")?.textContent,
    ).toContain("AI 日报 #1");

    // Manual toggle still allows visitor to expand and collapse at will
    await act(async () => {
      fireEvent.click(secondTrigger);
    });
    expect(secondSection.getAttribute("data-open")).toBe("true");
    expect(secondTrigger.getAttribute("aria-expanded")).toBe("true");

    secondVisit.unmount();

    // 3. First visit on the next calendar day (2026-12-26) -> automatically expands again
    const nextDayVisit = await renderWithRouter(
      createElement(AiDailySection, {
        posts,
        now: () => new Date(2026, 11, 26, 8, 15, 0),
      }),
    );

    const nextDaySection =
      nextDayVisit.container.querySelector(".ai-daily-section")!;
    expect(nextDaySection.getAttribute("data-open")).toBe("true");
    expect(window.localStorage.getItem(AI_DAILY_VISIT_STORAGE_KEY)).toBe(
      "2026-12-26",
    );
  });
});

describe("HomePage AI日报 placement & tag filtering", () => {
  it("places AI日报 directly above 精选文章 on the ZLu homepage and shows all AI日报 posts", async () => {
    const aiPostA = makePost({
      id: 11,
      title: "AI 日报 · DeepSeek 更新",
      slug: "ai-daily-deepseek",
    });
    const aiPostB = makePost({
      id: 12,
      title: "AI 日报 · Agent 架构演进",
      slug: "ai-daily-agents",
    });
    const pinnedFeatured = makePost({
      id: 20,
      title: "Pinned Linux Post",
      slug: "pinned-linux",
      tags: [
        { id: 2, name: "VPS", createdAt: new Date("2026-12-01T00:00:00Z") },
      ],
      pinnedAt: new Date("2026-12-20T00:00:00Z"),
    });
    const unrelatedPost = makePost({
      id: 21,
      title: "Unrelated Algorithm Notes",
      slug: "algo-notes",
      tags: [
        { id: 3, name: "洛谷", createdAt: new Date("2026-12-01T00:00:00Z") },
      ],
    });

    const onLoadMore = vi.fn();
    const { container } = await renderWithRouter(
      createElement(HomePage, {
        posts: [pinnedFeatured, unrelatedPost],
        pinnedPosts: [pinnedFeatured],
        archivePosts: SAMPLE_ARCHIVE,
        aiDailyPosts: [aiPostA, aiPostB],
        aiDailyHasMore: true,
        onLoadMoreAiDaily: onLoadMore,
        page: 1,
        totalPages: 1,
      }),
      { themeId: "zlu" },
    );

    const aiSection = container.querySelector(".ai-daily-section")!;
    const featuredSection = container.querySelector(".zlu-featured-section")!;
    const archiveSection = container.querySelector(".zlu-archive-section")!;

    expect(aiSection).not.toBeNull();
    expect(featuredSection).not.toBeNull();
    expect(archiveSection).not.toBeNull();

    // Verify DOM order: AI日报 -> 精选文章 -> 文章归档
    expect(
      aiSection.compareDocumentPosition(featuredSection) &
        Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy();
    expect(
      featuredSection.compareDocumentPosition(archiveSection) &
        Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy();

    // Verify only AI日报 posts appear inside the AI日报 card
    expect(aiSection.textContent).toContain("AI 日报 · DeepSeek 更新");
    expect(aiSection.textContent).toContain("AI 日报 · Agent 架构演进");
    expect(aiSection.textContent).not.toContain("Unrelated Algorithm Notes");
    expect(aiSection.textContent).not.toContain("Pinned Linux Post");

    // Verify pagination trigger loads remaining batches when > 50 posts exist
    const moreBtn = aiSection.querySelector(
      ".ai-daily-more button",
    ) as HTMLButtonElement;
    expect(moreBtn).not.toBeNull();
    await act(async () => {
      fireEvent.click(moreBtn);
    });
    expect(onLoadMore).toHaveBeenCalledOnce();
  });
});

describe("Multi-Theme AI日报 adaptation interface (Theme.aiDaily)", () => {
  it("allows another Theme to opt into built-in variants (e.g. list or strip) or stay disabled by default", async () => {
    const aiPost = makePost({
      id: 31,
      title: "Cross-Theme AI Digest",
      slug: "cross-theme-ai",
    });

    // Disabled by default on classic
    const disabledRender = await renderWithRouter(
      createElement(HomePage, {
        posts: [aiPost],
        aiDailyPosts: [aiPost],
        page: 1,
        totalPages: 1,
      }),
      { themeId: "classic" },
    );
    expect(disabledRender.container.querySelector(".ai-daily-section")).toBe(
      null,
    );
    disabledRender.unmount();

    // Opted in on another Theme with `variant: "list"`
    window.localStorage.clear();
    clearDailyVisitMemoryFallback();
    const listThemeRender = await renderWithRouter(
      createElement(HomePage, {
        posts: [aiPost],
        aiDailyPosts: [aiPost],
        page: 1,
        totalPages: 1,
      }),
      {
        themeId: "klu",
        aiDaily: {
          enabled: true,
          variant: "list",
          placement: "above-featured",
        },
      },
    );

    const listBody = listThemeRender.container.querySelector(".ai-daily-body")!;
    expect(listBody).not.toBeNull();
    expect(listBody.getAttribute("data-variant")).toBe("list");
    expect(listBody.textContent).toContain("Cross-Theme AI Digest");
  });

  it("allows a Theme to inject a bespoke Component while reusing daily collapse state and tagged posts", async () => {
    const CustomThemeAiCard = ({
      posts,
      expanded,
      onToggle,
      tagName,
    }: AiDailySectionRenderProps) =>
      createElement(
        "section",
        {
          "data-testid": "custom-theme-ai-daily",
          "data-expanded": String(expanded),
          "data-tag": tagName,
        },
        createElement(
          "span",
          { onClick: onToggle, "data-testid": "custom-toggle" },
          posts.map((p) => p.title).join(", "),
        ),
      );

    const aiPost = makePost({
      id: 41,
      title: "Custom Renderer Issue",
      slug: "custom-renderer-issue",
    });

    const { container } = await renderWithRouter(
      createElement(HomePage, {
        posts: [aiPost],
        aiDailyPosts: [aiPost],
        page: 1,
        totalPages: 1,
      }),
      {
        themeId: "magic",
        recipe: { postCard: "tile" },
        aiDaily: {
          enabled: true,
          Component: CustomThemeAiCard,
        },
      },
    );

    const customNode = container.querySelector(
      '[data-testid="custom-theme-ai-daily"]',
    )!;
    expect(customNode).not.toBeNull();
    expect(customNode.getAttribute("data-expanded")).toBe("true");
    expect(customNode.getAttribute("data-tag")).toBe("AI日报");
    expect(customNode.textContent).toContain("Custom Renderer Issue");

    await act(async () => {
      fireEvent.click(
        container.querySelector('[data-testid="custom-toggle"]')!,
      );
    });
    expect(customNode.getAttribute("data-expanded")).toBe("false");
  });
});
