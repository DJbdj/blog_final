import { describe, expect, it } from "vitest";
import {
  isMomentTextFormat,
  MOMENT_TEXT_MAX_LENGTH,
  momentTextLength,
} from "./moment-rules";
import {
  appendXReplyContext,
  buildXLongPostFields,
  cleanXMultilineText,
  composeXMomentText,
  parseFxTwitterPayload,
  parseXStatusInput,
  X_REPLY_EXCERPT_MAX_GRAPHEMES,
  xPostSlug,
} from "./moment-x";

describe("parseXStatusInput", () => {
  it("parses x.com, twitter.com, i/web/status, proxy hosts and bare numeric IDs", () => {
    expect(
      parseXStatusInput(
        "https://x.com/alice_dev/status/1872123456789012345?s=20",
      ),
    ).toEqual({
      externalId: "1872123456789012345",
      canonicalUrl: "https://x.com/alice_dev/status/1872123456789012345",
    });

    expect(
      parseXStatusInput(
        "https://mobile.twitter.com/Bob/statuses/9876543210/photo/1",
      ),
    ).toEqual({
      externalId: "9876543210",
      canonicalUrl: "https://x.com/Bob/status/9876543210",
    });

    expect(parseXStatusInput("https://x.com/i/web/status/123456789")).toEqual({
      externalId: "123456789",
      canonicalUrl: "https://x.com/i/status/123456789",
    });

    expect(
      parseXStatusInput("https://fxtwitter.com/user_1/status/555666777"),
    ).toEqual({
      externalId: "555666777",
      canonicalUrl: "https://x.com/user_1/status/555666777",
    });

    expect(parseXStatusInput("  1872123456789012345  ")).toEqual({
      externalId: "1872123456789012345",
      canonicalUrl: "https://x.com/i/status/1872123456789012345",
    });
  });

  it("rejects non-X hosts and non-status paths", () => {
    expect(parseXStatusInput("")).toBeNull();
    expect(
      parseXStatusInput("https://example.com/alice/status/123"),
    ).toBeNull();
    expect(parseXStatusInput("https://x.com/alice")).toBeNull();
    expect(
      parseXStatusInput("https://x.com/alice/status/not-a-number"),
    ).toBeNull();
  });
});

describe("cleanXMultilineText & composeXMomentText", () => {
  it("strips X bidi isolates while keeping line breaks, tabs and emoji ZWJ sequences", () => {
    const raw = "Hello \u2066@world\u2069!\r\nSecond\tline 👩‍💻\u200B";
    const cleaned = cleanXMultilineText(raw);
    expect(cleaned).toBe("Hello @world!\nSecond\tline 👩‍💻");
    expect(isMomentTextFormat(cleaned)).toBe(true);
  });

  it("appends quoted post text cleanly", () => {
    const combined = composeXMomentText("My thoughts", {
      screenName: "someone",
      text: "Original line 1\nOriginal line 2",
      url: "https://x.com/someone/status/42",
    });
    expect(combined).toBe(
      "My thoughts\n\n> @someone\n> Original line 1\n> Original line 2\n> https://x.com/someone/status/42",
    );
  });

  it("appends replied-to parent context, caps long parent excerpts and stays within 1000 code points for short replies", () => {
    const withParent = appendXReplyContext("@taozi0929 @grok 什么意思", {
      screenName: "taozi0929",
      text: "第一行\n\n\n\n第二行",
      url: "https://x.com/taozi0929/status/2135604563550089473",
    });
    expect(withParent).toBe(
      "@taozi0929 @grok 什么意思\n\n> 回复 @taozi0929\n> 第一行\n>\n> 第二行\n> https://x.com/taozi0929/status/2135604563550089473",
    );

    // Deleted or inaccessible parent still keeps a compact reference link.
    const missingParent = appendXReplyContext("@ddj_nb666 除非人可以对折", {
      screenName: "ddj_nb666",
      text: null,
      url: "https://x.com/ddj_nb666/status/2133478303206146099",
    });
    expect(missingParent).toBe(
      "@ddj_nb666 除非人可以对折\n\n> 回复 @ddj_nb666\n> https://x.com/ddj_nb666/status/2133478303206146099",
    );

    // Long parent text is capped to X_REPLY_EXCERPT_MAX_GRAPHEMES graphemes.
    const longParent = "测".repeat(X_REPLY_EXCERPT_MAX_GRAPHEMES + 120);
    const capped = appendXReplyContext("@alice 同意", {
      screenName: "alice",
      text: longParent,
      url: "https://x.com/alice/status/100",
    });
    expect(capped).toContain("…\n> https://x.com/alice/status/100");
    expect(momentTextLength(capped)).toBeLessThan(400);

    // A reply close to 1000 code points never overflows past MOMENT_TEXT_MAX_LENGTH.
    const nearLimitReply = `@alice ${"字".repeat(920)}`;
    const clamped = appendXReplyContext(nearLimitReply, {
      screenName: "alice",
      text: "原帖正文".repeat(100),
      url: "https://x.com/alice/status/100",
    });
    expect(momentTextLength(clamped)).toBeLessThanOrEqual(
      MOMENT_TEXT_MAX_LENGTH,
    );
    expect(clamped).toContain("> 回复 @alice");
    expect(clamped).toContain("> https://x.com/alice/status/100");
  });
});

describe("buildXLongPostFields", () => {
  it("lifts an explicit Markdown heading as the Post title without repeating it in the body", () => {
    const body = "正文段落。".repeat(220);
    const fields = buildXLongPostFields(
      `# 深度长推标题\n\n${body}`,
      new Date("2026-12-26T00:00:00Z"),
    );
    expect(fields.title).toBe("深度长推标题");
    expect(fields.bodyMarkdown.startsWith("# 深度长推标题")).toBe(false);
    expect(fields.summary).toBeTruthy();
    expect((fields.summary ?? "").length).toBeLessThanOrEqual(140);
  });

  it("derives a concise title from plain long text and builds deterministic slug", () => {
    const longParagraph = `这是一段没有标题语法的超长推文开篇，后面紧跟着详细的技术细节分析。${"补充内容".repeat(280)}`;
    const fields = buildXLongPostFields(
      longParagraph,
      new Date("2026-12-26T00:00:00Z"),
    );
    expect(fields.title).toBe("这是一段没有标题语法的超长推文开篇");
    expect(fields.bodyMarkdown).toBe(longParagraph);
    expect(xPostSlug("1872001")).toBe("x-1872001");
  });
});

describe("parseFxTwitterPayload", () => {
  it("extracts text, timestamp, canonical URL, ordered photos and highest-bitrate MP4 videos", () => {
    const parsed = parseFxTwitterPayload(
      {
        code: 200,
        tweet: {
          id: "998877",
          text: "Check this out \u2066https://example.com\u2069",
          created_timestamp: 1766731500,
          author: { screen_name: "maker", name: "Maker" },
          media: {
            all: [
              { type: "photo", url: "https://pbs.twimg.com/media/one.jpg" },
              {
                type: "video",
                url: "https://video.twimg.com/low.mp4",
                thumbnail_url: "https://pbs.twimg.com/tweet_video_thumb/v.jpg",
                duration: 12.6,
                variants: [
                  {
                    content_type: "application/x-mpegURL",
                    url: "https://video.twimg.com/pl.m3u8",
                  },
                  {
                    content_type: "video/mp4",
                    bitrate: 832000,
                    url: "https://video.twimg.com/mid.mp4",
                  },
                  {
                    content_type: "video/mp4",
                    bitrate: 2176000,
                    url: "https://video.twimg.com/hd.mp4",
                  },
                ],
              },
            ],
          },
        },
      },
      "998877",
    );

    expect(parsed).toEqual({
      externalId: "998877",
      externalUrl: "https://x.com/maker/status/998877",
      text: "Check this out https://example.com",
      postedAt: new Date(1766731500 * 1000),
      authorScreenName: "maker",
      authorName: "Maker",
      media: [
        { type: "image", url: "https://pbs.twimg.com/media/one.jpg" },
        {
          type: "video",
          src: "https://video.twimg.com/hd.mp4",
          poster: "https://pbs.twimg.com/tweet_video_thumb/v.jpg",
          duration: 13,
        },
      ],
    });
  });

  it("extracts reply target metadata and keeps ownText separate from nested quotes", () => {
    const parsed = parseFxTwitterPayload(
      {
        code: 200,
        tweet: {
          id: "2136120999607497115",
          text: "@whyyoutouzhele 有怀疑你看完了全文吗",
          created_timestamp: 1798125908,
          author: { screen_name: "DJ_Budj", name: "不当讲" },
          replying_to: "whyyoutouzhele",
          replying_to_status: "2136107128595316776",
        },
      },
      "2136120999607497115",
    );

    expect(parsed).toMatchObject({
      externalId: "2136120999607497115",
      externalUrl: "https://x.com/DJ_Budj/status/2136120999607497115",
      authorScreenName: "DJ_Budj",
      authorName: "不当讲",
      replyTo: {
        statusId: "2136107128595316776",
        screenName: "whyyoutouzhele",
      },
    });
  });
});
