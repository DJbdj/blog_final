import { ThumbnailSketch, type SketchBlock } from "./thumbnail-sketch";

const BLOCKS: ReadonlyArray<SketchBlock> = [
  // Left glass rail: brand, avatar, author, nav links, foot switches.
  [6, 6, 30, 96, "surface", 5],
  [10, 10, 4.5, 4.5, "accent", 1.5],
  [16.5, 11, 15, 2.5, "text", 1.25],
  [15.5, 19, 11, 11, "accent", 5.5],
  [13, 33, 16, 2.5, "text", 1.25],
  [10, 41, 22, 6, "banner", 2],
  [10, 50, 17, 2.5, "text", 1.25],
  [10, 57, 19, 2.5, "text", 1.25],
  [10, 64, 14, 2.5, "text", 1.25],
  [10, 92, 12, 2.5, "text", 1.25],
  [28, 91.5, 4, 3.5, "accent", 1.5],
  // Center column: banner + featured cards + post cards.
  [41, 6, 76, 20, "banner", 5],
  [41, 30, 76, 28, "surface", 5],
  [45, 34, 18, 2.5, "accent", 1.25],
  [45, 40, 32, 14, "banner", 3],
  [81, 40, 32, 14, "banner", 3],
  [41, 62, 76, 18, "surface", 5],
  [46, 67, 42, 3, "text", 1.5],
  [46, 73, 56, 2, "text", 1],
  [41, 84, 76, 18, "surface", 5],
  [46, 89, 36, 3, "text", 1.5],
  [46, 95, 50, 2, "text", 1],
  // Right glass sidebar cards.
  [122, 6, 32, 42, "surface", 5],
  [126, 11, 16, 2.5, "accent", 1.25],
  [126, 18, 24, 2, "text", 1],
  [126, 24, 20, 2, "text", 1],
  [126, 30, 22, 2, "text", 1],
  [122, 52, 32, 50, "surface", 5],
  [126, 57, 14, 2.5, "accent", 1.25],
  [126, 64, 11, 5, "banner", 2],
  [139, 64, 11, 5, "banner", 2],
  [126, 72, 15, 5, "banner", 2],
];

/** 「ZLu 玻璃态三栏」: left glass rail, center feed with featured strip, right glass cards. */
export function ZluThumbnail() {
  return <ThumbnailSketch blocks={BLOCKS} />;
}
