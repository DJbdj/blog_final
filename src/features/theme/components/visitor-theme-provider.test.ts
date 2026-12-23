// @vitest-environment jsdom
import {
  act,
  cleanup,
  fireEvent,
  render,
  screen,
} from "@testing-library/react";
import { createElement } from "react";
import { findInPopover } from "tests/popover";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ThemeSwitcher } from "@/components/layout/theme-switcher";
import { extractFirstContentCover } from "@/features/posts/public-snapshot";
import { m } from "@/paraglide/messages";
import {
  useVisitorTheme,
  VISITOR_THEME_STORAGE_KEY,
  VisitorThemeProvider,
} from "./visitor-theme-provider";

beforeEach(() => {
  vi.stubGlobal("matchMedia", () => ({
    matches: false,
    addEventListener: vi.fn(),
    removeEventListener: vi.fn(),
  }));
  window.localStorage.clear();
  delete document.documentElement.dataset.theme;
});

afterEach(() => {
  cleanup();
  window.localStorage.clear();
  delete document.documentElement.dataset.theme;
  vi.unstubAllGlobals();
});

function Probe() {
  const { effectiveThemeId, visitorThemeId } = useVisitorTheme();
  return createElement(
    "div",
    null,
    createElement(
      "span",
      { "data-testid": "effective-theme" },
      effectiveThemeId,
    ),
    createElement(
      "span",
      { "data-testid": "visitor-theme" },
      visitorThemeId ?? "none",
    ),
    createElement(ThemeSwitcher, {
      className: "test-switcher",
      showLabel: true,
    }),
  );
}

describe("VisitorThemeProvider and ThemeSwitcher", () => {
  it("switches between preset themes on public routes and persists in localStorage", async () => {
    render(
      createElement(VisitorThemeProvider, {
        siteThemeId: "zlu",
        previewThemeId: undefined,
        isPublicRoute: true,
        children: createElement(Probe),
      }),
    );

    expect(screen.getByTestId("effective-theme").textContent).toBe("zlu");
    expect(document.documentElement.dataset.theme).toBe("zlu");

    fireEvent.click(
      screen.getByRole("button", { name: m.visitor_theme_switch_label() }),
    );
    const kluOption = await findInPopover("menuitemradio", {
      name: m.theme_klu_name(),
    });
    await act(async () => {
      fireEvent.click(kluOption);
      await new Promise((r) => setTimeout(r, 220));
    });

    expect(window.localStorage.getItem(VISITOR_THEME_STORAGE_KEY)).toBe("klu");
    expect(screen.getByTestId("effective-theme").textContent).toBe("klu");
    expect(document.documentElement.dataset.theme).toBe("klu");

    // Reset back to site default
    fireEvent.click(
      screen.getByRole("button", { name: m.visitor_theme_switch_label() }),
    );
    const defaultOption = await findInPopover("menuitemradio", {
      name: m.visitor_theme_site_default(),
    });
    await act(async () => {
      fireEvent.click(defaultOption);
      await new Promise((r) => setTimeout(r, 220));
    });

    expect(window.localStorage.getItem(VISITOR_THEME_STORAGE_KEY)).toBeNull();
    expect(screen.getByTestId("effective-theme").textContent).toBe("zlu");
  });

  it("never sets data-theme on /admin routes", () => {
    render(
      createElement(VisitorThemeProvider, {
        siteThemeId: "zlu",
        previewThemeId: undefined,
        isPublicRoute: false,
        children: createElement(Probe),
      }),
    );

    expect(document.documentElement.dataset.theme).toBeUndefined();
  });
});

describe("extractFirstContentCover", () => {
  it("extracts the first inline image from post contentJson when cover is unset", () => {
    const cover = extractFirstContentCover({
      type: "doc",
      content: [
        { type: "paragraph", content: [{ type: "text", text: "Intro" }] },
        {
          type: "image",
          attrs: {
            src: "/images/171000-hero.webp",
            width: 1200,
            height: 630,
          },
        },
      ],
    });

    expect(cover).toEqual({
      key: "171000-hero.webp",
      url: "/images/171000-hero.webp",
      width: 1200,
      height: 630,
    });
  });

  it("returns null when contentJson contains no image nodes", () => {
    expect(
      extractFirstContentCover({
        type: "doc",
        content: [{ type: "paragraph" }],
      }),
    ).toBeNull();
  });
});
