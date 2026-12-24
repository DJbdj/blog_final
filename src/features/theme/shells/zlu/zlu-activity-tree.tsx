import { Link } from "@tanstack/react-router";
import { Archive } from "lucide-react";
import {
  useCallback,
  useEffect,
  useId,
  useLayoutEffect,
  useRef,
  useState,
} from "react";
import { createPortal } from "react-dom";
import type { ArchivePostItem } from "@/features/posts/schema/posts.schema";
import { m } from "@/paraglide/messages";

/**
 * Cold-to-warm popularity spectrum tiers:
 * slate (`cold`) -> sky blue (`cool`) -> teal (`teal`) -> amber (`warm`) -> coral (`hot`).
 */
export const ARCHIVE_HEAT_COLORS = [
  "cold",
  "cool",
  "teal",
  "warm",
  "hot",
] as const;

export type ArchiveHeatColor = (typeof ARCHIVE_HEAT_COLORS)[number];

const HEAT_RANK: Readonly<Record<ArchiveHeatColor, number>> = {
  cold: 0,
  cool: 1,
  teal: 2,
  warm: 3,
  hot: 4,
};

/**
 * Analytics metrics driving an archive node's visual encoding:
 * - `recentViews`: recent popularity / heat -> node color tier
 * - `totalViews`: historical cumulative pageviews -> node diameter
 */
export interface ArchiveNodeMetrics {
  recentViews: number;
  totalViews: number;
}

/**
 * External analytics adapter interface reserved for Umami integration.
 * Metrics can be supplied either directly on `ArchivePostItem` (`recentViews`,
 * `totalViews`) or via this lookup/callback prop on `ZluActivityTree`.
 */
export type ArchiveMetricsSource =
  | ReadonlyMap<number, Partial<ArchiveNodeMetrics>>
  | Readonly<Record<number, Partial<ArchiveNodeMetrics>>>
  | ((post: ArchivePostItem) => Partial<ArchiveNodeMetrics> | undefined);

/**
 * Uniform baseline metrics used when analytics is unconfigured or no popularity
 * snapshot is available yet: maps every node without real data to the calm
 * `"cool"` sky-blue tier and the standard 40px node diameter without
 * fabricating differences across posts.
 */
export const DEFAULT_ARCHIVE_NODE_METRICS: Readonly<ArchiveNodeMetrics> = {
  recentViews: 20,
  totalViews: 16,
};

export const ARCHIVE_NODE_MIN_SIZE = 32;
export const ARCHIVE_NODE_MAX_SIZE = 56;
const ARCHIVE_TOTAL_VIEWS_SCALE_MAX = 4000;

function isMetricsMap(
  source: ArchiveMetricsSource,
): source is ReadonlyMap<number, Partial<ArchiveNodeMetrics>> {
  return (
    source instanceof Map ||
    (typeof source === "object" &&
      "get" in source &&
      typeof source.get === "function")
  );
}

/** Resolves a post's recent and historical view metrics with baseline fallback. */
export function resolveArchiveNodeMetrics(
  post: ArchivePostItem,
  source?: ArchiveMetricsSource,
): ArchiveNodeMetrics {
  const external = !source
    ? undefined
    : typeof source === "function"
      ? source(post)
      : isMetricsMap(source)
        ? source.get(post.id)
        : source[post.id];

  const rawRecent = external?.recentViews ?? post.recentViews;
  const rawTotal = external?.totalViews ?? post.totalViews;

  const recentViews =
    typeof rawRecent === "number" &&
    Number.isFinite(rawRecent) &&
    rawRecent >= 0
      ? Math.floor(rawRecent)
      : DEFAULT_ARCHIVE_NODE_METRICS.recentViews;

  const totalViews =
    typeof rawTotal === "number" && Number.isFinite(rawTotal) && rawTotal >= 0
      ? Math.floor(rawTotal)
      : DEFAULT_ARCHIVE_NODE_METRICS.totalViews;

  return { recentViews, totalViews };
}

/** Maps recent pageviews to a 5-step cold-to-warm heat color tier. */
export function getArchiveHeatColor(recentViews: number): ArchiveHeatColor {
  const views = Number.isFinite(recentViews) ? Math.max(0, recentViews) : 0;
  if (views < 10) return "cold";
  if (views < 50) return "cool";
  if (views < 150) return "teal";
  if (views < 400) return "warm";
  return "hot";
}

/** Maps historical total pageviews logarithmically to node diameter in pixels. */
export function getArchiveNodeSize(totalViews: number): number {
  const views = Number.isFinite(totalViews) ? Math.max(0, totalViews) : 0;
  const ratio = Math.min(
    1,
    Math.log1p(views) / Math.log1p(ARCHIVE_TOTAL_VIEWS_SCALE_MAX),
  );
  return Math.round(
    ARCHIVE_NODE_MIN_SIZE +
      (ARCHIVE_NODE_MAX_SIZE - ARCHIVE_NODE_MIN_SIZE) * ratio,
  );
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

function formatTooltipTag(tagName: string): string {
  const trimmed = tagName.trim();
  return trimmed.startsWith("#") ? trimmed : `#${trimmed}`;
}

/** Deterministic 32-bit hash so SSR and client hydration produce identical offsets. */
function hashArchiveSeed(
  id: number,
  slug: string,
  colIndex: number,
  nodeIndex: number,
): number {
  let h =
    Math.imul(id, 2654435761) ^
    Math.imul(colIndex + 1, 374761393) ^
    Math.imul(nodeIndex + 1, 668265263);
  for (let i = 0; i < slug.length; i++) {
    h = Math.imul(h ^ slug.charCodeAt(i), 16777619);
  }
  h ^= h >>> 16;
  h = Math.imul(h, 2246822507);
  h ^= h >>> 13;
  h = Math.imul(h, 3266489909);
  h ^= h >>> 16;
  return h >>> 0;
}

export interface ActivityNodePosition {
  id: number;
  slug: string;
  title: string;
  x: number;
  y: number;
  size: number;
  column: number;
  dateLabel: string;
  color: ArchiveHeatColor;
  recentViews: number;
  totalViews: number;
  tags: Array<{ id: number; name: string }>;
}

export interface ActivityConnection {
  from: ActivityNodePosition;
  to: ActivityNodePosition;
  color: ArchiveHeatColor;
  isDashed: boolean;
}

const COLUMN_GAP = 92;
const NODE_GAP = 104;
const BASE_X = 64;
const BASE_Y = 74;
const CANVAS_PADDING = 18;
const VERTICAL_JITTER_AMPLITUDE = 46;
const MIN_COLUMN_DELTA_Y = 28;
const SAME_COLUMN_CLEARANCE = 34;

export function buildActivityTreeLayout(
  posts: ReadonlyArray<ArchivePostItem>,
  metricsSource?: ArchiveMetricsSource,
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
  let prevColumnTopOffsetY: number | null = null;

  columns.forEach((colPosts, colIndex) => {
    let prevNodeInColumn: ActivityNodePosition | null = null;

    colPosts.forEach((post, nodeIndex) => {
      const seed = hashArchiveSeed(post.id, post.slug, colIndex, nodeIndex);
      const u = (seed & 0xffff) / 0xffff;
      const v = ((seed >>> 16) & 0xffff) / 0xffff;

      const resolved = resolveArchiveNodeMetrics(post, metricsSource);
      const color = getArchiveHeatColor(resolved.recentViews);
      const size = getArchiveNodeSize(resolved.totalViews);

      const offsetX = colPosts.length > 1 ? (v * 2 - 1) * 9 : 0;
      const x = BASE_X + colIndex * COLUMN_GAP + offsetX;

      let y: number;
      if (nodeIndex === 0) {
        let offsetY = (u * 2 - 1) * VERTICAL_JITTER_AMPLITUDE;
        if (
          prevColumnTopOffsetY !== null &&
          Math.abs(offsetY - prevColumnTopOffsetY) < MIN_COLUMN_DELTA_Y
        ) {
          const step = MIN_COLUMN_DELTA_Y + v * 28;
          offsetY =
            prevColumnTopOffsetY >= 0
              ? Math.max(
                  -VERTICAL_JITTER_AMPLITUDE,
                  prevColumnTopOffsetY - step,
                )
              : Math.min(
                  VERTICAL_JITTER_AMPLITUDE,
                  prevColumnTopOffsetY + step,
                );
        }
        prevColumnTopOffsetY = offsetY;
        y = BASE_Y + offsetY;
      } else {
        const rawY = BASE_Y + nodeIndex * NODE_GAP + (u * 2 - 1) * 20;
        const minAllowedY = prevNodeInColumn
          ? prevNodeInColumn.y +
            prevNodeInColumn.size / 2 +
            size / 2 +
            SAME_COLUMN_CLEARANCE
          : rawY;
        y = Math.max(rawY, minAllowedY);
      }

      const positioned: ActivityNodePosition = {
        id: post.id,
        slug: post.slug,
        title: post.title,
        x,
        y,
        size,
        column: colIndex,
        dateLabel: formatArchiveNodeDate(post.publishedAt),
        color,
        recentViews: resolved.recentViews,
        totalViews: resolved.totalViews,
        tags: post.tags,
      };

      prevNodeInColumn = positioned;
      nodes.push(positioned);
    });
  });

  const connections: Array<ActivityConnection> = [];
  for (let i = 0; i < nodes.length - 1; i++) {
    const from = nodes[i]!;
    const to = nodes[i + 1]!;
    const sameActiveHeat = from.color === to.color && from.color !== "cold";
    const lineColor: ArchiveHeatColor =
      HEAT_RANK[from.color] >= HEAT_RANK[to.color] ? from.color : to.color;

    connections.push({
      from,
      to,
      color: lineColor,
      isDashed: !sameActiveHeat,
    });
  }

  const maxNodeSize = Math.max(...nodes.map((n) => n.size), 40);
  const canvasWidth = Math.max(
    BASE_X * 2 + Math.max(0, columns.length - 1) * COLUMN_GAP + maxNodeSize,
    240,
  );
  const maxNodeBottom = Math.max(
    ...nodes.map((n) => n.y + n.size / 2 + 38),
    168,
  );
  const canvasHeight = Math.ceil(maxNodeBottom + CANVAS_PADDING + 24);

  return { nodes, connections, canvasWidth, canvasHeight };
}

interface TooltipCoords {
  left: number;
  top: number;
  placement: "top" | "bottom";
}

const TOOLTIP_GAP = 10;
const VIEWPORT_EDGE_PADDING = 12;

function measureTooltipCoords(
  linkEl: HTMLElement | undefined,
  wrapEl: HTMLElement | undefined,
  tooltipEl: HTMLElement | null,
): TooltipCoords {
  if (!linkEl) {
    return { left: 0, top: 0, placement: "top" };
  }

  const linkRect = linkEl.getBoundingClientRect();
  const wrapRect = wrapEl?.getBoundingClientRect() ?? linkRect;
  const hasRealLayout = linkRect.width > 0 || linkRect.height > 0;
  const centerX = linkRect.left + linkRect.width / 2;

  if (!hasRealLayout) {
    return { left: centerX, top: linkRect.top - TOOLTIP_GAP, placement: "top" };
  }

  const viewportW =
    typeof window !== "undefined" && window.innerWidth > 0
      ? window.innerWidth
      : 1024;
  const tooltipW = tooltipEl?.offsetWidth || 192;
  const tooltipH = tooltipEl?.offsetHeight || 72;
  const halfW = tooltipW / 2;

  const clampedLeft =
    viewportW > tooltipW + VIEWPORT_EDGE_PADDING * 2
      ? Math.min(
          Math.max(centerX, VIEWPORT_EDGE_PADDING + halfW),
          viewportW - VIEWPORT_EDGE_PADDING - halfW,
        )
      : viewportW / 2;

  if (linkRect.top - TOOLTIP_GAP - tooltipH < VIEWPORT_EDGE_PADDING) {
    return {
      left: clampedLeft,
      top: wrapRect.bottom + 8,
      placement: "bottom",
    };
  }

  return {
    left: clampedLeft,
    top: linkRect.top - TOOLTIP_GAP,
    placement: "top",
  };
}

export function ZluActivityTree({
  posts,
  metrics,
}: {
  posts: ReadonlyArray<ArchivePostItem>;
  metrics?: ArchiveMetricsSource;
}) {
  const [activeId, setActiveId] = useState<number | null>(null);
  const [coords, setCoords] = useState<TooltipCoords>({
    left: 0,
    top: 0,
    placement: "top",
  });

  const tooltipId = `${useId()}-archive-tooltip`;
  const scrollRef = useRef<HTMLDivElement>(null);
  const tooltipRef = useRef<HTMLDivElement>(null);
  const wrapRefs = useRef(new Map<number, HTMLDivElement>());
  const linkRefs = useRef(new Map<number, HTMLAnchorElement>());

  const activateNode = useCallback((nodeId: number) => {
    setActiveId(nodeId);
    setCoords(
      measureTooltipCoords(
        linkRefs.current.get(nodeId),
        wrapRefs.current.get(nodeId),
        tooltipRef.current,
      ),
    );
  }, []);

  const deactivateNode = useCallback((nodeId: number) => {
    setActiveId((prev) => (prev === nodeId ? null : prev));
  }, []);

  useLayoutEffect(() => {
    if (activeId === null) return;
    setCoords(
      measureTooltipCoords(
        linkRefs.current.get(activeId),
        wrapRefs.current.get(activeId),
        tooltipRef.current,
      ),
    );
  }, [activeId, posts]);

  useEffect(() => {
    if (activeId === null) return;

    const syncOrDismiss = () => {
      const linkEl = linkRefs.current.get(activeId);
      if (!linkEl) return;

      const scrollEl = scrollRef.current;
      if (scrollEl) {
        const scrollRect = scrollEl.getBoundingClientRect();
        const linkRect = linkEl.getBoundingClientRect();
        if (scrollRect.width > 0 && linkRect.width > 0) {
          const centerX = linkRect.left + linkRect.width / 2;
          if (centerX < scrollRect.left || centerX > scrollRect.right) {
            setActiveId(null);
            return;
          }
        }
      }

      setCoords(
        measureTooltipCoords(
          linkEl,
          wrapRefs.current.get(activeId),
          tooltipRef.current,
        ),
      );
    };

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        setActiveId(null);
      }
    };

    window.addEventListener("resize", syncOrDismiss, { passive: true });
    document.addEventListener("scroll", syncOrDismiss, {
      capture: true,
      passive: true,
    });
    document.addEventListener("keydown", handleKeyDown);
    return () => {
      window.removeEventListener("resize", syncOrDismiss);
      document.removeEventListener("scroll", syncOrDismiss, true);
      document.removeEventListener("keydown", handleKeyDown);
    };
  }, [activeId]);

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
    buildActivityTreeLayout(posts, metrics);
  const activeNode =
    activeId !== null ? (nodes.find((n) => n.id === activeId) ?? null) : null;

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

      <div ref={scrollRef} className="zlu-archive-scroll">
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

              const ux = dx / dist;
              const uy = dy / dist;
              const startTrim = Math.min(conn.from.size / 2, dist * 0.42);
              const endTrim = Math.min(conn.to.size / 2, dist * 0.42);
              const startX = conn.from.x + ux * startTrim;
              const startY = fromY + uy * startTrim;
              const endX = conn.to.x - ux * endTrim;
              const endY = toY - uy * endTrim;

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
              const radius = node.size / 2;
              const centerY = node.y + CANVAS_PADDING;
              const isActive = activeNode?.id === node.id;

              return (
                <div
                  key={node.id}
                  ref={(el) => {
                    if (el) {
                      wrapRefs.current.set(node.id, el);
                    } else {
                      wrapRefs.current.delete(node.id);
                    }
                  }}
                  className="zlu-archive-node-wrap"
                  data-active={isActive || undefined}
                  style={{
                    left: `${node.x - radius}px`,
                    top: `${centerY - radius}px`,
                    width: `${node.size}px`,
                  }}
                  onMouseEnter={() => activateNode(node.id)}
                  onMouseLeave={() => deactivateNode(node.id)}
                >
                  <Link
                    ref={(el) => {
                      if (el) {
                        linkRefs.current.set(node.id, el);
                      } else {
                        linkRefs.current.delete(node.id);
                      }
                    }}
                    to="/post/$slug"
                    params={{ slug: node.slug }}
                    className="zlu-archive-node"
                    style={{
                      width: `${node.size}px`,
                      height: `${node.size}px`,
                    }}
                    data-heat={node.color}
                    aria-label={node.title}
                    aria-describedby={isActive ? tooltipId : undefined}
                    onFocus={() => activateNode(node.id)}
                    onBlur={() => deactivateNode(node.id)}
                  >
                    <span className="zlu-archive-node-inner" />
                  </Link>

                  <div className="zlu-archive-date">{node.dateLabel}</div>
                </div>
              );
            })}
          </div>
        </div>
      </div>

      {activeNode && typeof document !== "undefined"
        ? createPortal(
            <div
              ref={tooltipRef}
              id={tooltipId}
              className="zlu-archive-tooltip"
              data-open="true"
              data-placement={coords.placement}
              style={{
                left: `${coords.left}px`,
                top: `${coords.top}px`,
              }}
              role="tooltip"
            >
              <p className="zlu-archive-tooltip-title">{activeNode.title}</p>
              {activeNode.tags.length > 0 ? (
                <div className="zlu-archive-tooltip-tags">
                  {activeNode.tags.slice(0, 3).map((tag) => (
                    <span key={tag.id} className="zlu-archive-tooltip-tag">
                      {formatTooltipTag(tag.name)}
                    </span>
                  ))}
                </div>
              ) : null}
            </div>,
            document.body,
          )
        : null}
    </section>
  );
}
