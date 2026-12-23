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
  buildActivityTreeLayout,
  formatArchiveNodeDate,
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
    tags: [{ id: 11, name: "TypeScript" }],
  },
  {
    id: 4,
    title: "Untagged Essay",
    slug: "untagged-essay",
    publishedAt: new Date("2026-05-15T10:00:00Z"),
    tags: [],
  },
];

async function renderTree(posts: Array<ArchivePostItem>) {
  const root = createRootRoute({
    component: () => createElement(ZluActivityTree, { posts }),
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
  it("sorts newest first, groups same-day posts into columns with offsets, and connects all adjacent nodes", () => {
    const { nodes, connections, canvasWidth, canvasHeight } =
      buildActivityTreeLayout(SAMPLE_POSTS);

    expect(nodes.map((n) => n.slug)).toEqual([
      "untagged-essay",
      "same-day-ts",
      "second-rust",
      "first-rust",
    ]);
    // Same-day posts ("same-day-ts" and "second-rust") share column 1
    expect(nodes[1]!.column).toBe(1);
    expect(nodes[2]!.column).toBe(1);
    expect(nodes[1]!.y).not.toBe(nodes[2]!.y);

    // Every adjacent pair is connected by a polyline segment (4 nodes -> 3 segments)
    expect(connections).toHaveLength(3);
    // "untagged-essay" -> "same-day-ts": dashed (gray -> colored)
    expect(connections[0]!.isDashed).toBe(true);
    // "second-rust" -> "first-rust": solid (both carry tag "Rust")
    expect(connections[2]!.isDashed).toBe(false);

    expect(canvasWidth).toBeGreaterThan(200);
    expect(canvasHeight).toBeGreaterThan(150);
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

  it("renders nodes, SVG polylines, and opens the title/tag tooltip on hover", async () => {
    await renderTree(SAMPLE_POSTS);

    const rustLink = screen.getByRole("link", { name: "First Rust Article" });
    expect(rustLink.getAttribute("href")).toBe("/post/first-rust");

    const paths = document.querySelectorAll(".zlu-archive-connection-line");
    expect(paths).toHaveLength(3);

    fireEvent.mouseEnter(rustLink.parentElement!);
    const openTooltip = document.querySelector(
      '.zlu-archive-tooltip[data-open="true"]',
    );
    expect(openTooltip?.textContent).toContain("First Rust Article");
    expect(openTooltip?.textContent).toContain("#Rust");
  });
});
