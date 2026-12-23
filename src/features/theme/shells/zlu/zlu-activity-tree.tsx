import { Link } from "@tanstack/react-router";
import { Archive } from "lucide-react";
import { useState } from "react";
import type { ArchivePostItem } from "@/features/posts/schema/posts.schema";
import { m } from "@/paraglide/messages";

const TAG_COLORS = [
  "blue",
  "red",
  "green",
  "purple",
  "orange",
  "teal",
  "pink",
  "yellow",
  "indigo",
] as const;

export type ArchiveTagColor = (typeof TAG_COLORS)[number] | "gray";

/** Deterministic color derived from a tag name hash. */
export function getArchiveTagColor(tagName: string): ArchiveTagColor {
  let hash = 0;
  for (let i = 0; i < tagName.length; i++) {
    hash = ((hash << 5) - hash + tagName.charCodeAt(i)) | 0;
  }
  return TAG_COLORS[Math.abs(hash) % TAG_COLORS.length]!;
}

/** Formats publication date as `MM.DD-YY` in UTC (matching SSR archive grouping). */
export function formatArchiveNodeDate(date: Date | string): string {
  const d = date instanceof Date ? date : new Date(date);
  const month = String(d.getUTCMonth() + 1).padStart(2, "0");
  const day = String(d.getUTCDate()).padStart(2, "0");
  const year = String(d.getUTCFullYear()).slice(-2);
  return `${month}.${day}-${year}`;
}

function getColumnDateKey(date: Date | string): string {
  const d = date instanceof Date ? date : new Date(date);
  return `${d.getUTCFullYear()}-${d.getUTCMonth() + 1}-${d.getUTCDate()}`;
}

export interface ActivityNodePosition {
  id: number;
  slug: string;
  title: string;
  x: number;
  y: number;
  column: number;
  dateLabel: string;
  color: ArchiveTagColor;
  tags: Array<{ id: number; name: string }>;
}

export interface ActivityConnection {
  from: ActivityNodePosition;
  to: ActivityNodePosition;
  color: ArchiveTagColor;
  isDashed: boolean;
}

const NODE_SIZE = 40;
const COLUMN_GAP = 84;
const NODE_GAP = 82;
const BASE_X = 60;
const BASE_Y = 58;
const CANVAS_PADDING = 18;

export function buildActivityTreeLayout(
  posts: ReadonlyArray<ArchivePostItem>,
): {
  nodes: Array<ActivityNodePosition>;
  connections: Array<ActivityConnection>;
  canvasWidth: number;
  canvasHeight: number;
} {
  if (posts.length === 0) {
    return { nodes: [], connections: [], canvasWidth: 0, canvasHeight: 0 };
  }

  const sorted = [...posts].sort((a, b) => {
    const timeDiff =
      new Date(b.publishedAt).getTime() - new Date(a.publishedAt).getTime();
    return timeDiff !== 0 ? timeDiff : b.id - a.id;
  });

  const columnMap = new Map<string, Array<ArchivePostItem>>();
  for (const post of sorted) {
    const key = getColumnDateKey(post.publishedAt);
    const list = columnMap.get(key);
    if (list) {
      list.push(post);
    } else {
      columnMap.set(key, [post]);
    }
  }

  const columns = Array.from(columnMap.values());
  const nodes: Array<ActivityNodePosition> = [];

  columns.forEach((colPosts, colIndex) => {
    colPosts.forEach((post, nodeIndex) => {
      // Deterministic pseudo-random offsets for an organic constellation polyline
      const offsetY = Math.sin(colIndex * 2.3 + nodeIndex * 1.7) * 14;
      const offsetX =
        colPosts.length > 1
          ? Math.cos(colIndex * 1.9 + nodeIndex * 2.1) * 8
          : 0;
      const x = BASE_X + colIndex * COLUMN_GAP + offsetX;
      const y = BASE_Y + nodeIndex * NODE_GAP + offsetY;
      const color: ArchiveTagColor =
        post.tags.length > 0 ? getArchiveTagColor(post.tags[0]!.name) : "gray";

      nodes.push({
        id: post.id,
        slug: post.slug,
        title: post.title,
        x,
        y,
        column: colIndex,
        dateLabel: formatArchiveNodeDate(post.publishedAt),
        color,
        tags: post.tags,
      });
    });
  });

  // Connect all adjacent article nodes sequentially with polylines:
  // solid colored line when sharing the same non-gray tag color, soft dashed line otherwise.
  const connections: Array<ActivityConnection> = [];
  for (let i = 0; i < nodes.length - 1; i++) {
    const from = nodes[i]!;
    const to = nodes[i + 1]!;
    const sameTagColor = from.color === to.color && from.color !== "gray";
    const lineColor: ArchiveTagColor = sameTagColor
      ? from.color
      : from.color !== "gray"
        ? from.color
        : to.color;

    connections.push({
      from,
      to,
      color: lineColor,
      isDashed: !sameTagColor,
    });
  }

  const canvasWidth = Math.max(
    BASE_X * 2 + Math.max(0, columns.length - 1) * COLUMN_GAP + NODE_SIZE,
    240,
  );
  const maxNodeBottom = Math.max(
    ...nodes.map((n) => n.y + NODE_SIZE / 2 + 44),
    150,
  );
  const canvasHeight = maxNodeBottom + CANVAS_PADDING + 36;

  return { nodes, connections, canvasWidth, canvasHeight };
}

export function ZluActivityTree({
  posts,
}: {
  posts: ReadonlyArray<ArchivePostItem>;
}) {
  const [activeId, setActiveId] = useState<number | null>(null);

  if (posts.length === 0) {
    return (
      <section
        className="zlu-archive-section fuwari-onload-animation"
        aria-label={m.zlu_archive_tree_title()}
      >
        <h2 className="zlu-archive-header">
          <Archive size={18} aria-hidden="true" />
          <span>{m.zlu_archive_tree_title()}</span>
        </h2>
        <div className="zlu-archive-empty">
          <Archive size={36} aria-hidden="true" />
          <p>{m.zlu_archive_empty()}</p>
        </div>
      </section>
    );
  }

  const { nodes, connections, canvasWidth, canvasHeight } =
    buildActivityTreeLayout(posts);
  const radius = NODE_SIZE / 2;

  return (
    <section
      className="zlu-archive-section fuwari-onload-animation"
      style={{ animationDelay: "calc(var(--fuwari-content-delay) + 60ms)" }}
      aria-label={m.zlu_archive_tree_title()}
    >
      <h2 className="zlu-archive-header">
        <Archive size={18} aria-hidden="true" />
        <span>{m.zlu_archive_tree_title()}</span>
      </h2>

      <div className="zlu-archive-scroll">
        <div
          className="zlu-archive-canvas"
          style={{
            width: `${canvasWidth}px`,
            minHeight: `${canvasHeight}px`,
          }}
        >
          <svg
            className="zlu-archive-connections-svg"
            width={canvasWidth}
            height={canvasHeight}
            aria-hidden="true"
          >
            {connections.map((conn) => {
              const fromY = conn.from.y + CANVAS_PADDING;
              const toY = conn.to.y + CANVAS_PADDING;
              const dx = conn.to.x - conn.from.x;
              const dy = toY - fromY;
              const dist = Math.hypot(dx, dy);
              if (dist < 1) return null;

              const trim = Math.min(radius, dist * 0.42);
              const offsetX = (dx / dist) * trim;
              const offsetY = (dy / dist) * trim;
              const startX = conn.from.x + offsetX;
              const startY = fromY + offsetY;
              const endX = conn.to.x - offsetX;
              const endY = toY - offsetY;

              return (
                <path
                  key={`${conn.from.id}-${conn.to.id}`}
                  className="zlu-archive-connection-line"
                  data-color={conn.color}
                  data-dashed={conn.isDashed || undefined}
                  d={`M ${startX.toFixed(1)} ${startY.toFixed(1)} L ${endX.toFixed(1)} ${endY.toFixed(1)}`}
                />
              );
            })}
          </svg>

          <div
            className="zlu-archive-nodes-layer"
            style={{
              width: `${canvasWidth}px`,
              height: `${canvasHeight}px`,
            }}
          >
            {nodes.map((node) => {
              const centerY = node.y + CANVAS_PADDING;
              const isActive = activeId === node.id;
              const alignRight =
                canvasWidth > 320 && node.x > canvasWidth - 150;
              const alignLeft = node.x < 120;

              return (
                <div
                  key={node.id}
                  className="zlu-archive-node-wrap"
                  style={{
                    left: `${node.x - radius}px`,
                    top: `${centerY - radius}px`,
                    width: `${NODE_SIZE}px`,
                  }}
                  onMouseEnter={() => setActiveId(node.id)}
                  onMouseLeave={() =>
                    setActiveId((prev) => (prev === node.id ? null : prev))
                  }
                >
                  <Link
                    to="/post/$slug"
                    params={{ slug: node.slug }}
                    className="zlu-archive-node"
                    data-tag-color={node.color}
                    aria-label={node.title}
                    onFocus={() => setActiveId(node.id)}
                    onBlur={() =>
                      setActiveId((prev) => (prev === node.id ? null : prev))
                    }
                  >
                    <span className="zlu-archive-node-inner" />
                  </Link>

                  <div className="zlu-archive-date">{node.dateLabel}</div>

                  <div
                    className="zlu-archive-tooltip"
                    data-open={isActive || undefined}
                    data-align={
                      alignLeft ? "left" : alignRight ? "right" : "center"
                    }
                    role="tooltip"
                  >
                    <p className="zlu-archive-tooltip-title">{node.title}</p>
                    {node.tags.length > 0 ? (
                      <div className="zlu-archive-tooltip-tags">
                        {node.tags.slice(0, 3).map((tag) => (
                          <span
                            key={tag.id}
                            className="zlu-archive-tooltip-tag"
                          >
                            #{tag.name}
                          </span>
                        ))}
                      </div>
                    ) : null}
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      </div>
    </section>
  );
}
