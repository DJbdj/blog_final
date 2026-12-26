import { beforeEach, describe, expect, it } from "vitest";
import {
  createAdminTestContext,
  createTestContext,
  seedUser,
  waitForBackgroundTasks,
} from "tests/test-utils";
import * as CategoryService from "@/features/categories/categories.service";
import * as TagService from "@/features/tags/tags.service";
import * as PostService from "@/features/posts/services/posts.service";
import { getPostPublisher } from "@/lib/do/post-publisher-binding";
import { unwrap } from "@/lib/errors";

describe("Category", () => {
  let adminContext: ReturnType<typeof createAdminTestContext>;

  beforeEach(async () => {
    adminContext = createAdminTestContext();
    await seedUser(adminContext.db, adminContext.session.user);
  });

  it("lists a published Post by its current Category", async () => {
    const category = unwrap(
      await CategoryService.createCategory(adminContext, { name: "技术" }),
    );
    const { id } = await PostService.createEmptyPost(adminContext);
    unwrap(
      await PostService.updatePost(adminContext, {
        id,
        data: {
          title: "分类帖",
          slug: "category-post",
          categoryId: category.id,
        },
      }),
    );
    unwrap(await PostService.publishPost(adminContext, { id }));

    const publicContext = createTestContext();
    const listed = await PostService.getPostsCursor(publicContext, {
      categoryName: "技术",
    });
    expect(listed.items.map((post) => post.slug)).toEqual(["category-post"]);
    expect(listed.items[0]?.category).toEqual({
      id: category.id,
      name: "技术",
    });

    const uncategorized = await PostService.getPostsCursor(publicContext, {
      uncategorized: true,
    });
    expect(uncategorized.items.map((post) => post.slug)).not.toContain(
      "category-post",
    );
  });

  it("counts Posts without a Category for the Admin list", async () => {
    unwrap(
      await CategoryService.createCategory(adminContext, { name: "技术" }),
    );
    await PostService.createEmptyPost(adminContext);
    const listed = await CategoryService.getCategories(adminContext);
    expect(listed.items).toHaveLength(1);
    expect(listed.uncategorizedPostCount).toBeGreaterThanOrEqual(1);
  });

  it("makes Published Posts uncategorized after the Category is deleted", async () => {
    const category = unwrap(
      await CategoryService.createCategory(adminContext, { name: "生活" }),
    );
    const { id } = await PostService.createEmptyPost(adminContext);
    unwrap(
      await PostService.updatePost(adminContext, {
        id,
        data: {
          title: "生活帖",
          slug: "life-post",
          categoryId: category.id,
        },
      }),
    );
    unwrap(await PostService.publishPost(adminContext, { id }));
    unwrap(
      await CategoryService.deleteCategory(adminContext, { id: category.id }),
    );
    await waitForBackgroundTasks(adminContext.executionCtx);

    const publicContext = createTestContext();
    const byName = await PostService.getPostsCursor(publicContext, {
      categoryName: "生活",
    });
    expect(byName.items).toHaveLength(0);

    const post = await PostService.findPostBySlug(publicContext, {
      slug: "life-post",
    });
    expect(post?.category).toBeNull();
  });
  it("keeps the published Category and Tags, cached or not, until the Post is published again", async () => {
    const category = unwrap(
      await CategoryService.createCategory(adminContext, {
        name: "New category",
      }),
    );
    const tag = unwrap(
      await TagService.createTag(adminContext, { name: "New tag" }),
    );
    const { id } = await PostService.createEmptyPost(adminContext);
    unwrap(
      await PostService.updatePost(adminContext, {
        id,
        data: { title: "Public title", slug: "published-assignments" },
      }),
    );
    unwrap(await PostService.publishPost(adminContext, { id }));
    const reader = createTestContext();
    await PostService.findPostBySlug(reader, { slug: "published-assignments" });
    await CategoryService.getPublicCategories(reader);
    await TagService.getPublicTags(reader);
    await waitForBackgroundTasks(reader.executionCtx);

    unwrap(
      await PostService.updatePost(adminContext, {
        id,
        data: { title: "Unpublished title", categoryId: category.id },
      }),
    );
    await TagService.setPostTags(adminContext, {
      postId: id,
      tagIds: [tag.id],
    });
    await waitForBackgroundTasks(adminContext.executionCtx);

    const before = await PostService.findPostBySlug(createTestContext(), {
      slug: "published-assignments",
    });
    expect(before?.title).toBe("Public title");
    expect(before?.category).toBeNull();
    expect(before?.tags).toEqual([]);
    expect(
      await CategoryService.getPublicCategories(createTestContext()),
    ).toEqual([]);
    expect(await TagService.getPublicTags(createTestContext())).toEqual([]);

    unwrap(await PostService.publishPost(adminContext, { id }));
    await waitForBackgroundTasks(adminContext.executionCtx);

    const after = await PostService.findPostBySlug(createTestContext(), {
      slug: "published-assignments",
    });
    expect(after?.title).toBe("Unpublished title");
    expect(after?.category).toEqual({ id: category.id, name: category.name });
    expect(after?.tags?.map((item) => item.id)).toEqual([tag.id]);
    expect(
      await CategoryService.getPublicCategories(createTestContext()),
    ).toEqual([expect.objectContaining({ id: category.id, postCount: 1 })]);
    expect(await TagService.getPublicTags(createTestContext())).toEqual([
      expect.objectContaining({ id: tag.id, postCount: 1 }),
    ]);
  });

  it("invalidates cached public Categories and Tags when publishing via PostPublisher DO and excludes AI日报 from archive tree", async () => {
    // Prime KV cache with empty public Category and Tag lists before any post is published.
    const initialReader = createTestContext();
    expect(await CategoryService.getPublicCategories(initialReader)).toEqual(
      [],
    );
    expect(await TagService.getPublicTags(initialReader)).toEqual([]);
    await waitForBackgroundTasks(initialReader.executionCtx);

    const aiCategory = unwrap(
      await CategoryService.createCategory(adminContext, { name: "AI日报" }),
    );
    const techCategory = unwrap(
      await CategoryService.createCategory(adminContext, { name: "技术" }),
    );
    const dailyTag = unwrap(
      await TagService.createTag(adminContext, { name: "日报" }),
    );

    const { id: aiPostId } = await PostService.createEmptyPost(adminContext);
    unwrap(
      await PostService.updatePost(adminContext, {
        id: aiPostId,
        data: {
          title: "[日报] 2026-12-26 每日汇总",
          slug: "ai-daily-2026-12-26",
          categoryId: aiCategory.id,
        },
      }),
    );
    await TagService.setPostTags(adminContext, {
      postId: aiPostId,
      tagIds: [dailyTag.id],
    });

    const { id: techPostId } = await PostService.createEmptyPost(adminContext);
    unwrap(
      await PostService.updatePost(adminContext, {
        id: techPostId,
        data: {
          title: "常规技术文章",
          slug: "normal-tech-post",
          categoryId: techCategory.id,
        },
      }),
    );

    // Publish through the PostPublisher Durable Object (matching production /api/admin/posts/{id}/publish).
    unwrap(await (await getPostPublisher(aiPostId)).publish(aiPostId));
    unwrap(await (await getPostPublisher(techPostId)).publish(techPostId));

    const reader = createTestContext();
    const publicCategories = await CategoryService.getPublicCategories(reader);
    expect(publicCategories.map((c) => c.name)).toEqual(["AI日报", "技术"]);

    const publicTags = await TagService.getPublicTags(reader);
    expect(publicTags.map((t) => t.name)).toEqual(["日报"]);

    // Archive tree must exclude "AI日报" posts while keeping regular posts.
    const archive = await PostService.getArchivePosts(reader);
    expect(archive.map((item) => item.slug)).toEqual(["normal-tech-post"]);
  });
});
