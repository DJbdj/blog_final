// @vitest-environment jsdom
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import {
  createMemoryHistory,
  createRootRoute,
  createRouter,
  RouterProvider,
} from "@tanstack/react-router";
import { act, cleanup, fireEvent, render } from "@testing-library/react";
import { createElement, type ReactElement } from "react";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";
import { resolveSiteConfig } from "@/features/config/config.resolve";
import { CodeBlock } from "@/features/posts/components/content/code-block";
import { HomePage } from "@/features/posts/components/home-page";
import { PostCard } from "@/features/posts/components/post-card";
import { homePostsQuery, popularPostsQuery } from "@/features/posts/queries";
import type {
  ArchivePostItem,
  PostItem,
} from "@/features/posts/schema/posts.schema";
import { ThemeRecipeProvider } from "@/features/theme/components/theme-recipe";
import { KluRail } from "@/features/theme/shells/klu/klu-rail";
import {
  DEFAULT_THEME_RECIPE,
  type ThemeRecipe,
} from "@/features/theme/theme-recipe";
import { m } from "@/paraglide/messages";
import { ZluRail } from "./zlu-rail";
import { ZluNoticeCard, ZluPopularPostsCard } from "./zlu-sidebar-widgets";

vi.mock("@/components/common/colour-scheme-provider", () => ({
  useColourScheme: () => ({
    colourSchemePreference: "system",
    colourScheme: "light",
    setColourScheme: vi.fn(),
  }),
}));

afterEach(cleanup);

function makePost(overrides: Partial<PostItem> = {}): PostItem {
  return {
    id: 1,
    title: "Custom Theme Post",
    slug: "custom-theme-post",
    summary: "Summary text",
    status: "published",
    tags: [
      { id: 1, name: "Rust", createdAt: new Date("2026-01-01T00:00:00Z") },
    ],
    category: { id: 1, name: "Tech" },
    cover: null,
    publishedAt: new Date("2026-04-01T08:00:00Z"),
    updatedAt: new Date("2026-04-01T08:00:00Z"),
    createdAt: new Date("2026-04-01T08:00:00Z"),
    pinnedAt: null,
    readTimeInMinutes: 3,
    ...overrides,
  };
}

const SAMPLE_ARCHIVE: Array<ArchivePostItem> = [
  {
    id: 1,
    title: "Archive Tree Node",
    slug: "archive-tree-node",
    publishedAt: new Date("2026-04-01T08:00:00Z"),
    tags: [{ id: 1, name: "Rust" }],
  },
];

async function renderInShell(
  element: ReactElement,
  {
    themeId,
    recipe = {},
    queryClient,
  }: {
    themeId: string | null;
    recipe?: Partial<ThemeRecipe>;
    queryClient?: QueryClient;
  },
) {
  const client = queryClient ?? new QueryClient();
  const root = createRootRoute({
    beforeLoad: () => ({
      siteConfig: resolveSiteConfig({
        site: { description: "Welcome to ZLu custom blog!" },
      }),
    }),
    component: () =>
      createElement(QueryClientProvider, {
        client,
        children: createElement(ThemeRecipeProvider, {
          themeId,
          recipe: { ...DEFAULT_THEME_RECIPE, ...recipe },
          children: element,
        }),
      }),
  });
  const router = createRouter({
    routeTree: root,
    history: createMemoryHistory({ initialEntries: ["/"] }),
  });
  let container!: HTMLElement;
  await act(async () => {
    container = render(createElement(RouterProvider, { router })).container;
  });
  return container;
}

describe("Migrated custom components", () => {
  it("renders only ZluFeaturedSection and ZluActivityTree on HomePage when themeId is zlu", async () => {
    const pinned = makePost({
      id: 2,
      title: "Pinned Featured Article",
      slug: "pinned-featured",
      pinnedAt: new Date("2026-04-02T00:00:00Z"),
    });
    const unpinned = makePost({
      id: 3,
      title: "Regular Paginated Article",
      slug: "regular-paginated",
    });

    const host = await renderInShell(
      createElement(HomePage, {
        posts: [pinned, unpinned],
        pinnedPosts: [pinned],
        archivePosts: SAMPLE_ARCHIVE,
        page: 1,
        totalPages: 2,
      }),
      { themeId: "zlu" },
    );

    expect(host.querySelector(".zlu-featured-section")).not.toBeNull();
    expect(host.querySelector(".zlu-archive-section")).not.toBeNull();
    expect(host.textContent).toContain("Pinned Featured Article");
    expect(host.textContent).not.toContain("Regular Paginated Article");
    expect(host.querySelector("nav")).toBeNull();
  });

  it("renders ZluFeaturedSection above the tile grid on page 1 when themeId is magic", async () => {
    const pinned = makePost({
      id: 2,
      title: "Magic Featured Article",
      slug: "magic-featured",
      pinnedAt: new Date("2026-04-02T00:00:00Z"),
    });
    const host = await renderInShell(
      createElement(HomePage, {
        posts: [pinned],
        pinnedPosts: [pinned],
        page: 1,
        totalPages: 1,
      }),
      { themeId: "magic", recipe: { postCard: "tile" } },
    );

    expect(host.querySelector(".zlu-featured-section")).not.toBeNull();
    expect(host.querySelector(".fuwari-tile-grid")).not.toBeNull();
  });

  it("provides a Pexels fallback cover image for coverless PostCards in zlu, klu, and magic", async () => {
    for (const themeId of ["zlu", "klu"] as const) {
      const host = await renderInShell(
        createElement(PostCard, { post: makePost({ cover: null }) }),
        { themeId },
      );
      const img = host.querySelector("img");
      expect(img).not.toBeNull();
      expect(img?.getAttribute("src")).toContain("images.pexels.com");
      cleanup();
    }

    const magicHost = await renderInShell(
      createElement(PostCard, { post: makePost({ cover: null }) }),
      { themeId: "magic", recipe: { postCard: "tile" } },
    );
    expect(
      magicHost.querySelector(".fuwari-tile-lead")?.getAttribute("data-lead"),
    ).toBe("cover");
    expect(magicHost.querySelector("img")?.getAttribute("src")).toContain(
      "images.pexels.com",
    );
  });

  it("renders ZluNoticeCard and ZluPopularPostsCard in the ZLu right sidebar", async () => {
    const queryClient = new QueryClient();
    queryClient.setQueryData(popularPostsQuery(5).queryKey, [
      makePost({ title: "Top Popular Post", slug: "top-popular" }),
    ]);
    queryClient.setQueryData(homePostsQuery(1).queryKey, {
      items: [],
      page: 1,
      totalPages: 1,
    });

    const host = await renderInShell(
      createElement(
        "div",
        null,
        createElement(ZluNoticeCard),
        createElement(ZluPopularPostsCard),
      ),
      { themeId: "zlu", queryClient },
    );

    expect(host.textContent).toContain("Welcome to ZLu custom blog!");
    expect(host.textContent).toContain("Top Popular Post");
  });

  it("renders Mac-style traffic-light window chrome on CodeBlock", () => {
    const { container } = render(
      createElement(CodeBlock, {
        code: 'console.log("hello");',
        language: "ts",
      }),
    );

    expect(container.querySelector(".mac-code-frame")).not.toBeNull();
    expect(container.querySelector(".mac-code-titlebar")).not.toBeNull();
    expect(container.querySelectorAll(".mac-code-dot")).toHaveLength(3);
  });

  it("preserves the left rail column in zlu.css when StatusPage renders an error/404 state", () => {
    const css = readFileSync(resolve(__dirname, "zlu.css"), "utf8");
    expect(css).toContain(
      '.zlu-shell .zlu-frame:has(.site-status[data-kind="error"])',
    );
    expect(css).toContain(
      "grid-template-columns: var(--zlu-rail-w) minmax(0, 1fr);",
    );
  });

  it("hides the inline account nickname in ZluRail and KluRail triggers and keeps it in the popover menu", async () => {
    vi.stubGlobal("matchMedia", () => ({
      matches: false,
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
    }));
    try {
      const rails = [
        {
          themeId: "zlu",
          Component: ZluRail,
          buttonSelector: ".zlu-account-button",
          panelSelector: ".zlu-account-panel",
        },
        {
          themeId: "klu",
          Component: KluRail,
          buttonSelector: ".klu-account-button",
          panelSelector: ".klu-account-panel",
        },
      ] as const;

      for (const {
        themeId,
        Component,
        buttonSelector,
        panelSelector,
      } of rails) {
        const host = await renderInShell(
          createElement(Component, {
            navOptions: [],
            user: { name: "123456789", role: "user" },
            isLoading: false,
            logout: vi.fn(async () => {}),
          }),
          { themeId },
        );

        const trigger = host.querySelector<HTMLButtonElement>(buttonSelector);
        expect(trigger).not.toBeNull();
        expect(trigger?.textContent).toBe("");
        expect(trigger?.textContent).not.toContain("123456789");
        expect(trigger?.getAttribute("aria-label")).toBe(m.profile_title());

        fireEvent.click(trigger!);
        const panel = host.querySelector<HTMLElement>(panelSelector);
        expect(panel).not.toBeNull();
        expect(panel?.textContent).toContain("123456789");
        cleanup();
      }
    } finally {
      vi.unstubAllGlobals();
    }
  });
});
