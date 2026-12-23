import { ThumbnailSketch, type SketchBlock } from "./thumbnail-sketch";

const BLOCKS: ReadonlyArray<SketchBlock> = [
  // Full-width top bar.
  [0, 0, 160, 14, "surface", 0],
  [8, 4.5, 5, 5, "accent", 1.5],
  [16, 5.5, 18, 3, "text", 1.5],
  [60, 5.5, 12, 2.5, "accent", 1.25],
  [76, 5.5, 12, 2.5, "text", 1.25],
  [92, 5.5, 12, 2.5, "text", 1.25],
  [136, 4.5, 16, 5, "banner", 2.5],
  // Centered Hero banner.
  [8, 20, 144, 26, "banner", 6],
  [54, 29, 52, 4, "surface", 2],
  [64, 36, 32, 2.5, "surface", 1.25],
  // 2-column tile grid + right sidebar.
  [8, 52, 50, 48, "surface", 5],
  [12, 56, 42, 22, "banner", 3],
  [12, 83, 34, 3, "text", 1.5],
  [12, 90, 40, 2, "text", 1],
  [62, 52, 50, 48, "surface", 5],
  [66, 56, 42, 22, "banner", 3],
  [66, 83, 30, 3, "text", 1.5],
  [66, 90, 38, 2, "text", 1],
  // Right sidebar cards.
  [118, 52, 34, 48, "surface", 5],
  [123, 58, 16, 2.5, "accent", 1.25],
  [123, 66, 24, 2, "text", 1],
  [123, 72, 20, 2, "text", 1],
  [123, 82, 11, 5, "banner", 2],
  [136, 82, 11, 5, "banner", 2],
];

/** 「Magic 极简」: sticky top bar, centered hero banner, 2-column tile cards + right sidebar. */
export function MagicThumbnail() {
  return <ThumbnailSketch blocks={BLOCKS} />;
}
