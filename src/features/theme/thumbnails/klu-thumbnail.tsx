import { ThumbnailSketch, type SketchBlock } from "./thumbnail-sketch";

const BLOCKS: ReadonlyArray<SketchBlock> = [
  // Fixed full-height left Primer rail.
  [0, 0, 36, 108, "surface", 0],
  [6, 8, 6, 6, "accent", 2],
  [15, 9.5, 15, 3, "text", 1.5],
  [6, 19, 24, 12, "banner", 3],
  [6, 36, 24, 6, "banner", 2],
  [6, 47, 20, 2.5, "accent", 1.25],
  [6, 54, 18, 2.5, "text", 1.25],
  [6, 61, 21, 2.5, "text", 1.25],
  [6, 68, 15, 2.5, "text", 1.25],
  [6, 96, 24, 3, "text", 1.5],
  // Main content workspace + right cards.
  [44, 8, 74, 22, "banner", 4],
  [44, 35, 74, 21, "surface", 4],
  [48, 41, 2, 9, "accent", 1],
  [53, 41, 44, 3, "text", 1.5],
  [53, 48, 56, 2, "text", 1],
  [44, 60, 74, 21, "surface", 4],
  [48, 66, 2, 9, "accent", 1],
  [53, 66, 38, 3, "text", 1.5],
  [53, 73, 52, 2, "text", 1],
  [44, 85, 74, 16, "surface", 4],
  // Right sidebar column.
  [124, 8, 30, 44, "surface", 4],
  [128, 14, 16, 2.5, "accent", 1.25],
  [128, 21, 22, 2, "text", 1],
  [128, 27, 19, 2, "text", 1],
  [124, 56, 30, 45, "surface", 4],
  [128, 62, 14, 2.5, "accent", 1.25],
  [128, 69, 10, 5, "banner", 2],
  [140, 69, 10, 5, "banner", 2],
];

/** 「Klu 暗夜」: full-height left rail, bordered post cards with accent bar, right widgets. */
export function KluThumbnail() {
  return <ThumbnailSketch blocks={BLOCKS} />;
}
