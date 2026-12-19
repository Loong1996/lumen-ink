# 本地开发与测试

[返回首页](../README.md) · [构建和测试](#tests) · [纯宣纸版测试](#paper-check) · [主要模块](#modules) · [部署指南](./deployment.md)

推荐 Node.js 24。使用 Node.js 22 时至少需要 22.19.0，项目也支持 26。Node 内置的 `node:sqlite` 负责数据库读写，Sharp 处理构建时的图片。

## 开始开发

```bash
npm ci
npm run dev
```

打开 [本地站点](http://localhost:4321/)。Node 开发、生产预览和直接部署默认都读写**进程工作目录**下的 `data/`。测试不同预设时使用独立目录或独立的 Compose 项目，避免重用正式数据库。

| 需求 | 首次建库的环境变量 | 结果 |
| --- | --- | --- |
| 自己建站 | 默认 | 空白内容库，进入 `/setup` |
| 预览作者站点 | `SEED_PROFILE=true` | 导入公开个人资料、文章和项目等，跳过向导 |
| 体验各内容频道 | `SEED_DEMO=true` | 优先导入演示数据，跳过向导 |

预设由 [seed.ts](../src/lib/database/seed.ts) 一次性导入。已经安装的站点即使删除全部文章，也不会再次导入。生产配置和域名规则见[部署指南](./deployment.md)。

<a id="tests"></a>

## 构建和回归测试

首次跑浏览器测试需要安装 Chromium，也可使用本机 Chrome。在项目根目录按顺序运行以下命令。

```bash
npm run check:docs
npm run check
npm test
npx playwright install chromium
npm run test:e2e
```

- `npm run check:docs` 校验中英文首页、更新记录和文档中的本地链接、图片和锚点。
- `npm run check` 执行 Astro 类型检查。`npm test` 会先构建完整版，再运行 Node 集成测试。若设置过纯宣纸构建，请显式运行 `LUMEN_PAPER_ONLY=false npm test`。
- `npm run test:e2e` 使用刚生成的 `dist/`。安装了 Chrome 时，可以运行 `PLAYWRIGHT_CHANNEL=chrome npm run test:e2e`。只测后台可运行 `npm run test:e2e -- tests/e2e/editor.spec.mjs tests/e2e/studio.spec.mjs`。
- Linux 无显卡环境可用 Mesa 运行完整的 WebGL 浏览器测试。先安装 Chromium 与依赖，再安装 `libegl-mesa0 libgl1-mesa-dri libgles2 xauth xvfb`（Debian / Ubuntu），运行 `LIBGL_ALWAYS_SOFTWARE=1 xvfb-run -a npm run test:e2e`。这只影响测试浏览器。三项连续动画交互测试会保留桌面视口与真实 WebGL，将画布的像素密度设为 0.5。封面、石桥、钟亭和寺塔的画面对照仍按原分辨率运行。
- [测试夹具](../tests/fixture.mjs)为每个测试站点创建临时工作目录、随机端口和独立数据库，关闭后清理。测试使用虚构凭据，模型调用仅在本机模拟。
- 要手动查看生产构建，可运行 `npm run build` 和 `HOST=127.0.0.1 PORT=4321 npm run preview`。预览服务不运行自动快照。

如需用 WebKit 交叉检查安装和创作台，请使用刚生成的完整版。运行前确保没有设置 `PLAYWRIGHT_CHANNEL=chrome`。

```bash
npx playwright install webkit
npx playwright test --browser=webkit tests/e2e/setup.spec.mjs tests/e2e/editor.spec.mjs tests/e2e/studio.spec.mjs
```

<a id="paper-check"></a>

### 纯宣纸版测试

```bash
LUMEN_PAPER_ONLY=true npm run build
npm run test:paper
```

测试会检查输出目录，再以 Chromium 走完安装、文章阅读、搜索和后台修改流程。可用 `PLAYWRIGHT_CHANNEL=chrome npm run test:paper` 测试本机 Chrome。

两种构建都会替换本地 `dist/`。如需再次预览或测试完整版，请执行 `LUMEN_PAPER_ONLY=false npm run build`。构建不会删除 `public/` 中的原始素材。构建选项、替代封面与素材说明见[素材清单](./assets.md)。

<a id="modules"></a>

## 主要模块

开发便携主题见[包格式与开发命令](./theme-packages.md)。开发 Astro 组件见[源码主题接口](./themes.md#source)。`npm run test:theme-source` 会在临时目录内生成可信主题，验证构建期发现、组件覆盖和故障回退。
| 任务 | 首先查看 |
| --- | --- |
| 启动、构建与域名配置 | [astro.config.mjs](../astro.config.mjs)、[Compose](../compose.yaml)、[构建版本](../scripts/edition.mjs) |
| 首次安装 | [安装页面](../src/pages/setup.astro)、[交互](../src/lib/ui/setup.ts)、[安装事务](../src/lib/database/setup.ts)、[中间件](../src/middleware.ts) |
| 个人资料与预设 | [默认设置](../src/lib/database/defaults.ts)、[作者预设](../src/lib/database/portfolio.ts)、[配置读写](../src/lib/database/settings.ts) |
| 创作台布局和操作 | [创作台](../src/pages/studio.astro)、[组件](../src/components/studio/)、[浏览器模块](../src/lib/studio/)、[独立样式](../src/styles/studio.css) |
| 新增内容字段 | [共享表单定义](../src/lib/studio/content.ts)、[数据库结构](../src/lib/database/connection.ts)、[后台数据读取](../src/lib/database/studio.ts)、[条目写入](../src/lib/database/studio-entries.ts) |
| 文稿保存、恢复、预览 | [编辑器](../src/lib/studio/editor.ts)、[本地存稿](../src/lib/studio/drafts.ts)、[文章写入](../src/lib/database/studio-posts.ts)、[Markdown](../src/lib/markdown.ts) |
| 主题、预览和版本管理 | [公开类型](../src/lib/themes/types.ts)、[清单](../scripts/theme-manifest.mjs)、[注册表](../src/lib/themes/developer.ts)、[SQLite 与预览](../src/lib/themes/store.ts)、[主题接口](../src/pages/api/themes.ts)、[外观工作区](../src/components/studio/AppearancePanel.astro) |
| 烟岚渡 · 游览 | [画卷模板](../src/themes/ink/Scroll.astro)、[幕次与停留时间](../src/themes/ink/voyage.ts)、[镜头路径](../src/themes/ink/camera.ts)、[交互](../src/themes/ink/interaction.ts)、[滚动与节能](../src/themes/ink/scroll.ts)、[时间线与镜头测试](../tests/ink-journey.test.mjs)、[浏览器测试](../tests/e2e/theme-reader.spec.mjs) |
| 烟岚渡 · 绘制 | [场景与倒影](../src/themes/ink/scene.ts)、[地标位置](../src/themes/ink/landmarks.ts)、[主峰与圆窗坐标](../src/themes/ink/coordinates.ts)、[山间体积云](../src/themes/ink/clouds.ts)、[山石与林木](../src/themes/ink/cliffs.ts)、[纸墨着色](../src/themes/ink/pigment.ts)、[荷塘](../src/themes/ink/pond.ts)、[石桥](../src/themes/ink/bridge.ts)、[钟亭](../src/themes/ink/pavilion.ts)、[山路](../src/themes/ink/path.ts)、[天灯](../src/themes/ink/lanterns.ts)、[书斋](../src/themes/ink/study.ts)、[笔触与导出](../src/themes/ink/brush.ts) |
| 文章渲染 | [内容与权限](../src/lib/themes/article.ts)、[正文模板](../src/components/article/ArticleBody.astro)、[阅读交互](../src/lib/ui/article.ts)、[源码主题示例](../examples/developer/dev-almanac/) |
| 广告与代码 | [类型与位置](../src/lib/placements.ts)、[写入与归档](../src/lib/database/placements.ts)、[前台可见性与 CSP](../src/lib/public-extensions.ts)、[页面插入点](../src/components/PlacementSlot.astro)、[埋点事件](../src/lib/ui/events.ts) |
| 隐私与治理 | [偏好和身份网关](../src/lib/privacy.ts)、[日志和反馈](../src/lib/database/operations.ts)、[后台设置校验](../src/lib/database/studio-settings.ts)、[功能测试](../tests/operations.test.mjs)、[浏览器测试](../tests/e2e/operations.spec.mjs) |
| 评论、友链与互动 | [管理接口](../src/pages/api/studio.ts)、[回复与删除](../src/lib/database/studio-comments.ts)、[友链投递](../src/pages/api/friends.ts)、[互动目标](../src/lib/database/engagement.ts) |
| 首页与阅读 | [页面](../src/pages/index.astro)、[阅读区](../src/components/ReadingSheet.astro)、[宣纸布局](../src/styles/reading-home.css)、[文章页](../src/pages/posts/%5Bslug%5D.astro) |
| 场景加载与释放 | [画布](../src/components/SceneCanvas.astro)、[引擎](../src/lib/scene/engine.ts)、[章节进度](../src/lib/scene/journey.ts)、[镜头](../src/lib/scene/camera.ts) |
| 密钥、快照与恢复 | [AI 密钥](../src/lib/database/ai-key.ts)、[快照](../scripts/snapshot.mjs)、[命令行](../scripts/backup.mjs)、[调度](../scripts/schedule.mjs) |

### 修改时注意

1. 组件与布局文件使用 PascalCase，工具模块使用小写短横线命名。`src/pages/` 下的文件决定公开路由。修改路径或字段时同步核对链接、API、搜索、RSS 和站点地图。
2. 已有数据库需要可重复执行的增量迁移。扩展后台编辑表单时，确认详情加载与保存都含新字段，并保留创建时间、公开范围和原记录 ID。
3. 修改文章保存流程时，至少验证新稿恢复、两标签页同时更新、暗语文章、失败后重试和已删除文章的旧存稿。手记私密性要分别用站长和未登录访客验证。
4. 修改首页时，覆盖直接阅读、滚动漫游、锚点直达、减少动态效果和窄屏横竖切换。用「网络」面板确认纯宣纸页和内页无需 WebGL 下载。
5. 提交前运行两组构建与测试、`docker compose config --quiet` 和 `git diff --check`。请勿提交 `.env`、站点数据、测试跟踪文件或真实备份。
