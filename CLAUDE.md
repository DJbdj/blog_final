# CLAUDE.md

请同时阅读 `AGENTS.md` 了解 v3 仓库的工程规范、架构说明和开发约定。

## 项目概述（已同步至上游 v3.16.0）

一个运行在 **Cloudflare Workers** 上的全栈个人博客 CMS。基于 TanStack Start（React 19 SSR）、oRPC + OpenAPI（替代旧版 Hono + `createServerFn`）、Drizzle ORM（D1 SQLite + FTS5 全文搜索）、Better Auth（保留邮箱密码登录 + GitHub OAuth + 邮箱验证码登录）、`cloudflare.config.ts` + `cf` CLI 构建部署。

### 本地定制功能（在 v3.16.0 基础上保留）

1. **ZLu 玻璃态三栏主题（默认主题 `zlu`）**：`src/features/theme/shells/zlu/`
   - 原生接入 v3 运行时 `ThemeShell` 体系，支持后台「个性化」实时切换与预览
   - 桌面端左栏玻璃态导航 + 中栏正文（首页支持置顶文章「精选文章」横向滚动卡片）+ 右栏玻璃态卡片/文章目录
   - 浅色模式下支持 Pexels 风景背景轮换（`src/features/background/`，配置 `PEXELS_API_KEY` 机密后自动启用，KV 缓存 1 小时）
2. **保留邮箱 + 密码登录**：`migrations/0023_drop_password_credentials.sql` 已保留既有密码凭据，`src/lib/auth/` 与登录页支持密码登录 / 验证码登录切换及 GitHub OAuth
3. **文章编辑器「导入 Markdown」按钮**：`PostEditorHeader` 支持导入 `.md` / `.markdown` 文件并解析 Frontmatter（复用编辑器内置 Markdown 解析器）
4. **四语言国际化**：`zh`（简体中文）、`zh-TW`（繁體中文）、`en`（English）、`ja`（日本語）

## 常用命令（需要 Node >= 24）

```bash
bun dev                  # 开发服务器，端口 3000
bun run check            # 完整检查（oRPC 契约 + 类型生成 + oxlint + oxfmt + i18n + UI 原语 + tsc）
bun run build            # 生产构建（oRPC 契约 + cf build + SSR chunk 图检查）
bun run test             # 运行所有测试（Vitest 4 + @cloudflare/vitest-plugin）
bun run test:node        # 运行纯 Node / JSDOM 单元测试
bun run deploy           # 部署前检查 + 构建 + 应用 D1 迁移 + cf deploy
bun run i18n:compile     # 重新编译 Paraglide 翻译
bun run orpc:contract    # 重新生成 oRPC 契约
```

## 其他事项

- 除非我明确说明，任何情况不要执行 git 操作
- 为你配置了 MCP 服务器 chrome-devtools，你可以通过这个来获取页面效果
- 你可以访问 blog.djbdj.space 来获得上次更改后的效果。注意，只有在我手动 git 提交后才能应用更改，也就是说，你在下一次对话才能通过网址看到本次的更改
- 每次更新文件时使用skill:cachechange进入开发模式，如果过期则续期
- 有时我会给你一些文件（比如截图/源码更新包等）让你学习，这些文件会放在项目的 clearn 目录下
- 有时候我会给你一些资源（如背景图片、字体文件），这些文件会放在项目的 src_personal 目录下
- 你可以用测试管理员的账户。账号：yfanyuhan@189.cn 密码：lyh52000
- 你可以查看 README.md 和 docs/deployment.md 来学习该项目的开发与部署流程
- 如果要在本地构建，则调用对应的 agent 进行构建及后续测试
- 项目托管在 cloudflare 上，变量 CLOUDFLARE_API_TOKEN你可以随时问我。权限参考模板 Edit Cloudflare Workers

---

## Figma MCP 集成与 UI 规范

- 使用 Tailwind CSS v4 进行样式设计（`@tailwindcss/vite`）
- 复用组件优先从 `src/components/ui/` 导入（仓库启用 `bun run lint:ui`，禁止在 `src/components/ui/` 外新增原生 `<button>` / `<input>` / `<select>` / `<textarea>`）
- ZLu 主题样式位于 `src/features/theme/shells/zlu/zlu.css`，所有 `--theme-*` 与 `--shell-*` 变量必须仅声明在 `:root[data-theme="zlu"]` 下，深色模式覆盖 `--zlu-*` 变量并声明在 `:root[data-theme="zlu"].dark` 下
- 始终使用设计令牌（`var(--zlu-*)` / `var(--theme-*)`），不要硬编码颜色
- 使用 `lucide-react` 图标库
