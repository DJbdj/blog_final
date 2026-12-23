import { describe, expect, it } from "vitest";
import {
  extractFirstContentCover,
  mapSnapshotToPublicPost,
} from "./public-snapshot";

describe("extractFirstContentCover", () => {
  it("returns null when content has no inline images", () => {
    expect(
      extractFirstContentCover({
        type: "doc",
        content: [
          {
            type: "paragraph",
            content: [{ type: "text", text: "Hello world" }],
          },
        ],
      }),
    ).toBeNull();
  });

  it("extracts the first inline image from nested contentJson", () => {
    const cover = extractFirstContentCover({
      type: "doc",
      content: [
        {
          type: "blockquote",
          content: [
            {
              type: "image",
              attrs: {
                src: "/images/first-inline.webp",
                width: 1200,
                height: 675,
              },
            },
          ],
        },
        {
          type: "image",
          attrs: { src: "/images/second-inline.webp" },
        },
      ],
    });

    expect(cover).toEqual({
      key: "first-inline.webp",
      url: "/images/first-inline.webp",
      width: 1200,
      height: 675,
    });
  });

  it("uses explicit snapshot cover before inline fallback in mapSnapshotToPublicPost", () => {
    const withExplicit = mapSnapshotToPublicPost({
      id: 1,
      status: "published",
      createdAt: new Date("2026-04-01T00:00:00Z"),
      pinnedAt: null,
      publicSnapshotJson: {
        title: "Explicit Cover Post",
        summary: null,
        slug: "explicit-cover",
        publishedAt: "2026-04-01T00:00:00Z",
        tagIds: [],
        categoryId: null,
        cover: {
          mediaId: 1,
          key: "explicit.webp",
          url: "/images/explicit.webp",
          width: 800,
          height: 600,
        },
        contentJson: {
          type: "doc",
          content: [
            {
              type: "image",
              attrs: { src: "/images/inline.webp" },
            },
          ],
        },
      },
    });
    expect(withExplicit?.cover?.url).toBe("/images/explicit.webp");

    const withFallback = mapSnapshotToPublicPost({
      id: 2,
      status: "published",
      createdAt: new Date("2026-04-01T00:00:00Z"),
      pinnedAt: null,
      publicSnapshotJson: {
        title: "Fallback Cover Post",
        summary: null,
        slug: "fallback-cover",
        publishedAt: "2026-04-01T00:00:00Z",
        tagIds: [],
        categoryId: null,
        cover: null,
        contentJson: {
          type: "doc",
          content: [
            {
              type: "image",
              attrs: { src: "/images/inline.webp" },
            },
          ],
        },
      },
    });
    expect(withFallback?.cover?.url).toBe("/images/inline.webp");
  });
});
