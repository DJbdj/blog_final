import type { HighlighterCore, LanguageRegistration } from "shiki/core";
import { createHighlighterCore } from "shiki/core";
import { createJavaScriptRegexEngine } from "shiki/engine/javascript";
import viteDark from "shiki/themes/vitesse-dark.mjs";
import viteLight from "shiki/themes/vitesse-light.mjs";
import githubLight from "shiki/themes/github-light.mjs";
import oneDarkPro from "shiki/themes/one-dark-pro.mjs";

// Shiki language modules export `default` as an array of LanguageRegistration
type LanguageModule = { default: Array<LanguageRegistration> };

const languageLoaders: Record<
  string,
  (() => Promise<LanguageModule>) | undefined
> = {
  bash: () => import("shiki/langs/bash.mjs"),
  c: () => import("shiki/langs/c.mjs"),
  cpp: () => import("shiki/langs/cpp.mjs"),
  csharp: () => import("shiki/langs/csharp.mjs"),
  css: () => import("shiki/langs/css.mjs"),
  dockerfile: () => import("shiki/langs/dockerfile.mjs"),
  go: () => import("shiki/langs/go.mjs"),
  html: () => import("shiki/langs/html.mjs"),
  java: () => import("shiki/langs/java.mjs"),
  javascript: () => import("shiki/langs/javascript.mjs"),
  json: () => import("shiki/langs/json.mjs"),
  jsx: () => import("shiki/langs/jsx.mjs"),
  kotlin: () => import("shiki/langs/kotlin.mjs"),
  markdown: () => import("shiki/langs/markdown.mjs"),
  php: () => import("shiki/langs/php.mjs"),
  python: () => import("shiki/langs/python.mjs"),
  ruby: () => import("shiki/langs/ruby.mjs"),
  rust: () => import("shiki/langs/rust.mjs"),
  shell: () => import("shiki/langs/shell.mjs"),
  sql: () => import("shiki/langs/sql.mjs"),
  swift: () => import("shiki/langs/swift.mjs"),
  tsx: () => import("shiki/langs/tsx.mjs"),
  typescript: () => import("shiki/langs/typescript.mjs"),
  xml: () => import("shiki/langs/xml.mjs"),
  yaml: () => import("shiki/langs/yaml.mjs"),
};

export const themes = {
  light: "vitesse-light",
  dark: "vitesse-dark",
} as const;

let highlighterPromise: Promise<HighlighterCore> | null = null;

export async function getHighlighter() {
  if (!highlighterPromise) {
    // Customizing the background color of vitesse-dark to remove the greenish tint
    // using Zinc-900 (#18181b) to match the dark mode UI
    const customViteDark = {
      ...viteDark,
      bg: "#18181b",
      name: "vitesse-dark", // Ensure name matches
    };

    highlighterPromise = createHighlighterCore({
      themes: [customViteDark, viteLight],
      langs: [],
      engine: createJavaScriptRegexEngine(),
    });
  }
  return highlighterPromise;
}

// 第二个 core 高亮器：github-light / one-dark-pro（zlu 主题使用）。
// 使用 createHighlighterCore + 懒加载语言，避免引入全量 shiki 语法包导致 worker 超体积。
let themedHighlighterPromise: Promise<HighlighterCore> | null = null;

async function getThemedHighlighter() {
  if (!themedHighlighterPromise) {
    themedHighlighterPromise = createHighlighterCore({
      themes: [githubLight, oneDarkPro],
      langs: [],
      engine: createJavaScriptRegexEngine(),
    });
  }
  return themedHighlighterPromise;
}

async function loadThemedLanguage(lang: string) {
  const normalizedLang = aliases[lang] || lang;
  const highlighter = await getThemedHighlighter();
  if (highlighter.getLoadedLanguages().includes(normalizedLang)) return;
  const loader = languageLoaders[normalizedLang];
  if (loader) {
    const langModule = await loader();
    await highlighter.loadLanguage(...langModule.default);
  }
}

/**
 * 使用 github-light / one-dark-pro 主题高亮（单主题，内联颜色），
 * 供 zlu 主题的客户端代码块使用。
 */
export async function highlightWithGithubOneDark(
  code: string,
  lang: string,
  isLight: boolean,
) {
  const normalizedLang = aliases[lang] || lang;
  await loadThemedLanguage(normalizedLang);
  const highlighter = await getThemedHighlighter();
  const supported = highlighter.getLoadedLanguages();
  const safeLang = supported.includes(normalizedLang)
    ? normalizedLang
    : "text";

  try {
    return await highlighter.codeToHtml(code, {
      lang: safeLang,
      theme: isLight ? "github-light" : "one-dark-pro",
    });
  } catch {
    return null;
  }
}

const aliases: Record<string, string> = {
  ts: "typescript",
  js: "javascript",
  py: "python",
  sh: "shell",
  bash: "shell",
  zsh: "shell",
  yml: "yaml",
  md: "markdown",
};

export async function loadLanguage(lang: string) {
  const normalizedLang = aliases[lang] || lang;

  const highlighter = await getHighlighter();
  if (highlighter.getLoadedLanguages().includes(normalizedLang)) {
    return;
  }

  const loader = languageLoaders[normalizedLang];
  if (loader) {
    const langModule = await loader();
    await highlighter.loadLanguage(...langModule.default);
  }
}

export async function highlight(code: string, lang: string) {
  await loadLanguage(lang);
  const normalizedLang = aliases[lang] || lang;

  const highlighter = await getHighlighter();
  const supportedLangs = highlighter.getLoadedLanguages();

  // Use safe language fallback but let Shiki handle it
  const safeLang = supportedLangs.includes(normalizedLang)
    ? normalizedLang
    : "text";

  try {
    return highlighter.codeToHtml(code, {
      lang: safeLang,
      themes: {
        dark: themes.dark,
        light: themes.light,
      },
    });
  } catch (e) {
    console.warn(`Failed to highlight language: ${lang}`, e);
    return `<pre><code>${code}</code></pre>`;
  }
}

/**
 * Get tokens for ProseMirror decorations with dual-theme support.
 * Loads the language lazily if not already loaded.
 */
export async function codeToTokens(code: string, lang: string) {
  await loadLanguage(lang);
  const highlighter = await getHighlighter();

  const supportedLangs = highlighter.getLoadedLanguages();
  const safeLang = supportedLangs.includes(lang) ? lang : "plaintext";

  return highlighter.codeToTokens(code, {
    lang: safeLang,
    themes: {
      light: themes.light,
      dark: themes.dark,
    },
  });
}
