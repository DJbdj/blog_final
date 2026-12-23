// @vitest-environment jsdom
import {
  createMemoryHistory,
  createRootRoute,
  createRouter,
  RouterProvider,
} from "@tanstack/react-router";
import {
  act,
  cleanup,
  fireEvent,
  render,
  screen,
} from "@testing-library/react";
import { createElement } from "react";
import { afterEach, describe, expect, it } from "vitest";
import type { ArchivePostItem } from "@/features/posts/schema/posts.schema";
import { m } from "@/paraglide/messages";
import {
  ARCHIVE_HEAT_COLORS,
  ARCHIVE_NODE_MAX_SIZE,
  ARCHIVE_NODE_MIN_SIZE,
  type ArchiveMetricsSource,
  buildActivityTreeLayout,
  DEFAULT_ARCHIVE_NODE_METRICS,
  formatArchiveNodeDate,
  getArchiveHeatColor,
  getArchiveNodeSize,
  resolveArchiveNodeMetrics,
  ZluActivityTree,
} from "./zlu-activity-tree";

afterEach(cleanup);

const SAMPLE_POSTS: Array<ArchivePostItem> = [
  {
    id: 1,
    title: "First Rust Article",
    slug: "first-rust",
    publishedAt: new Date("2026-03-10T08:00:00Z"),
    tags: [{ id: 10, name: "Rust" }],
  },
  {
    id: 2,
    title: "Second Rust Article",
    slug: "second-rust",
    publishedAt: new Date("2026-04-02T09:00:00Z"),
    tags: [{ id: 10, name: "Rust" }],
  },
  {
    id: 3,
    title: "Same Day TypeScript Note",
    slug: "same-day-ts",
    publishedAt: new Date("2026-04-02T16:00:00Z"),
    tags: [{ id: 11, name: "#洛谷" }],
  },
  {
    id: 4,
    title: "Untagged Essay",
    slug: "untagged-essay",
    publishedAt: new Date("2026-05-15T10:00:00Z"),
    tags: [],
  },
];

async function renderTree(
  posts: Array<ArchivePostItem>,
  metrics?: ArchiveMetricsSource,
) {
  const root = createRootRoute({
    component: () => createElement(ZluActivityTree, { posts, metrics }),
  });
  const router = createRouter({
    routeTree: root,
    history: createMemoryHistory({ initialEntries: ["/"] }),
  });
  await act(async () => {
    render(createElement(RouterProvider, { router }));
  });
}

describe("buildActivityTreeLayout", () => {
  it("sorts newest first, applies pronounced deterministic Y offsets across columns, and prevents same-day overlap", () => {
    const first = buildActivityTreeLayout(SAMPLE_POSTS);
    const second = buildActivityTreeLayout(SAMPLE_POSTS);

    // Deterministic across runs for SSR hydration consistency
    expect(first.nodes).toEqual(second.nodes);

    expect(first.nodes.map((n) => n.slug)).toEqual([
      "untagged-essay",
      "same-day-ts",
      "second-rust",
      "first-rust",
    ]);

    // Same-day posts ("same-day-ts" and "second-rust") share column 1 with full date clearance
    expect(first.nodes[1]!.column).toBe(1);
    expect(first.nodes[2]!.column).toBe(1);
    expect(first.nodes[2]!.y - first.nodes[1]!.y).toBeGreaterThanOrEqual(
      first.nodes[1]!.size / 2 + first.nodes[2]!.size / 2 + 34,
    );

    // Adjacent column top nodes always maintain pronounced vertical separation (>= 28px)
    const col0Top = first.nodes.find(
      (n) => n.column === 0 && n.slug === "untagged-essay",
    )!;
    const col1Top = first.nodes.find(
      (n) => n.column === 1 && n.slug === "same-day-ts",
    )!;
    const col2Top = first.nodes.find(
      (n) => n.column === 2 && n.slug === "first-rust",
    )!;
    expect(Math.abs(col1Top.y - col0Top.y)).toBeGreaterThanOrEqual(28);
    expect(Math.abs(col2Top.y - col1Top.y)).toBeGreaterThanOrEqual(28);

    //Uniform default baseline when analytics metrics are omitted
    for (const node of first.nodes) {
      expect(node.recentViews).toBe(DEFAULT_ARCHIVE_NODE_METRICS.recentViews);
      expect(node.totalViews).toBe(DEFAULT_ARCHIVE_NODE_METRICS.totalViews);
      expect(node.color).toBe("cool");
      expect(node.size).toBe(40);
    }

    expect(first.connections).toHaveLength(3);
    expect(first.connections.every((c) => !c.isDashed)).toBe(true);
    expect(first.canvasWidth).toBeGreaterThan(200);
    expect(first.canvasHeight).toBeGreaterThan(168);
  });

  it("maps recentViews to cold-to-warm colors and totalViews to node sizes via item fields or external metrics", () => {
    expect(ARCHIVE_HEAT_COLORS).toEqual([
      "cold",
      "cool",
      "teal",
      "warm",
      "hot",
    ]);
    expect(getArchiveHeatColor(0)).toBe("cold");
    expect(getArchiveHeatColor(25)).toBe("cool");
    expect(getArchiveHeatColor(80)).toBe("teal");
    expect(getArchiveHeatColor(240)).toBe("warm");
    expect(getArchiveHeatColor(800)).toBe("hot");

    expect(getArchiveNodeSize(0)).toBe(ARCHIVE_NODE_MIN_SIZE);
    expect(getArchiveNodeSize(DEFAULT_ARCHIVE_NODE_METRICS.totalViews)).toBe(
      40,
    );
    expect(getArchiveNodeSize(500)).toBeGreaterThan(40);
    expect(getArchiveNodeSize(10_000)).toBe(ARCHIVE_NODE_MAX_SIZE);

    const resolvedFromPost = resolveArchiveNodeMetrics({
      ...SAMPLE_POSTS[0]!,
      recentViews: 520,
      totalViews: 1200,
    });
    expect(resolvedFromPost).toEqual({ recentViews: 520, totalViews: 1200 });

    const externalMetrics: ArchiveMetricsSource = new Map([
      [4, { recentViews: 0, totalViews: 0 }],
      [3, { recentViews: 600, totalViews: 4000 }],
      [2, { recentViews: 600, totalViews: 600 }],
    ]);

    const { nodes, connections } = buildActivityTreeLayout(
      SAMPLE_POSTS,
      externalMetrics,
    );
    expect(nodes[0]!.color).toBe("cold");
    expect(nodes[0]!.size).toBe(ARCHIVE_NODE_MIN_SIZE);
    expect(nodes[1]!.color).toBe("hot");
    expect(nodes[1]!.size).toBe(ARCHIVE_NODE_MAX_SIZE);
    expect(nodes[2]!.color).toBe("hot");

    // cold -> hot transition is dashed; hot -> hot streak is solid
    expect(connections[0]!.isDashed).toBe(true);
    expect(connections[0]!.color).toBe("hot");
    expect(connections[1]!.isDashed).toBe(false);
    expect(connections[1]!.color).toBe("hot");
  });

  it("formats node dates as MM.DD-YY", () => {
    expect(formatArchiveNodeDate(new Date(Date.UTC(2026, 3, 5)))).toBe(
      "04.05-26",
    );
  });
});

describe("ZluActivityTree", () => {
  it("renders the empty state when there are no archived posts", async () => {
    await renderTree([]);
    expect(screen.getByText(m.zlu_archive_empty())).toBeDefined();
  });

  it("portals the tooltip outside overflow containers on hover, deduplicates # tag prefixes, and closes on Escape", async () => {
    await renderTree(SAMPLE_POSTS);

    const rustLink = screen.getByRole("link", { name: "First Rust Article" });
    expect(rustLink.getAttribute("href")).toBe("/post/first-rust");
    expect(rustLink.getAttribute("data-heat")).toBe("cool");

    const paths = document.querySelectorAll(".zlu-archive-connection-line");
    expect(paths).toHaveLength(3);

    fireEvent.mouseEnter(rustLink.parentElement!);
    const openTooltip = document.querySelector(
      '.zlu-archive-tooltip[data-open="true"]',
    );
    expect(openTooltip).not.toBeNull();
    // Portalled to document.body so .zlu-archive-scroll and .zlu-archive-section never clip it
    expect(openTooltip?.parentElement).toBe(document.body);
    expect(openTooltip?.textContent).toContain("First Rust Article");
    expect(openTooltip?.textContent).toContain("#Rust");

    // Tag already starting with '#' ("#洛谷") is not rendered as "##洛谷"
    const tsLink = screen.getByRole("link", {
      name: "Same Day TypeScript Note",
    });
    fireEvent.mouseEnter(tsLink.parentElement!);
    const tsTooltip = document.querySelector(
      '.zlu-archive-tooltip[data-open="true"]',
    );
    expect(tsTooltip?.textContent).toContain("#洛谷");
    expect(tsTooltip?.textContent).not.toContain("##洛谷");

    fireEvent.keyDown(document, { key: "Escape" });
    expect(
      document.querySelector('.zlu-archive-tooltip[data-open="true"]'),
    ).toBeNull();
  });
});
