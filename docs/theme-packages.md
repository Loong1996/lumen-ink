# 制作可安装的主题包

[返回项目首页](../README.md) · [试装示例](#sample) · [创建与打包](#cli) · [清单规范](#manifest) · [图片与限制](#limits) · [发布与测试](#release)

用一份 `theme.json` 和几张本地图片，就可以为 Lumen Ink 制作主题。选 `folio` 做双栏杂志，或用 `minimal` 做单栏阅读页。两种模板都支持浅色和深色模式。安装、预览、切换主题无需重新构建站点。

<a id="sample"></a>

## 先试装「潮汐手记」

1. 下载 [tidal-notes-1.0.0.zip](../examples/themes/tidal-notes-1.0.0.zip)。在 GitHub 文件页可点 **Download raw file**。
2. 登录 `/studio`，打开「外观管理 → 安装主题」，选择下载的 ZIP。安装完成后，访客仍看到原来的主题。
3. 在主题卡片上点「预览」。确认文章、手记与手机布局后，点「启用」。

![潮汐手记在演示站的首页。海岸风帆位于刊头右侧，左侧为署名和简介，下方按两栏展示文章。](../examples/themes/tidal-notes/preview.webp)

[示例源码](../examples/themes/tidal-notes/)里有完整的[清单](../examples/themes/tidal-notes/theme.json)和[原创封面](../examples/themes/tidal-notes/assets/coast.webp)。预览图使用演示站的昵称和文章。主题包只提供外观和图片，安装时会保留你的资料、文章和登录设置。

<a id="cli"></a>

## 从空目录开始

在本地检出项目并安装依赖。已有开发环境可直接运行第二行。

```bash
npm ci
npm run theme:create -- my-theme
```

打开 `themes/my-theme/theme.json`，填写主题名和作者。可以先把 `engine` 改成 `minimal`，设置 `defaults.width` 为 `760`，把 `defaults.home` 改成 `["intro", "posts"]`，做一个只展示简介和文章的阅读页。

```bash
npm run theme:check -- themes/my-theme
npm run theme:pack -- themes/my-theme
npm run theme:check -- theme-dist/my-theme-1.0.0.zip
```

| 命令 | 用途 |
| --- | --- |
| `npm run theme:create -- <id> [目录]` | 在 `themes/<id>` 新建主题。可指定完整目标目录，如 `../my-theme`。目标应为空或尚不存在。 |
| `npm run theme:check -- <目录或 ZIP>` | 校验清单、引用和图片。目录检查还会试打包，不写出 ZIP。 |
| `npm run theme:pack -- <目录> [输出.zip] [--force]` | 默认输出到 `theme-dist/<id>-<version>.zip`。输出路径须位于主题目录外。若同名文件内容不同，需换名或明确加 `--force` 覆盖。 |

CLI 不启动站点，也不需要管理员凭据。可以把主题源码放在独立仓库里，打包时将其路径传给本项目的命令。

<a id="manifest"></a>

## 主题清单 v1

ZIP 根目录只需放下列文件。没有图片时只放 `theme.json` 即可。如用系统工具压缩，允许外面再套一层共同文件夹。请勿连同项目源码、`.DS_Store` 或 `__MACOSX` 一起压缩。使用主题 CLI 打包时会自动忽略普通的 `.DS_Store` 文件。

```text
tidal-notes/
├── theme.json
├── preview.webp
└── assets/
    └── coast.webp
```

下面是一份可独立打包的清单，保存为 UTF-8 JSON。可选项省略时沿用模板默认值。

```json
{
  "themeApi": 1,
  "id": "my-theme",
  "name": "海风书简",
  "version": "1.0.0",
  "author": "小满",
  "description": "留出页边空白，专注于长文和读书笔记。",
  "engine": "minimal",
  "defaults": {
    "accent": "#16576e",
    "darkAccent": "#99d8df",
    "background": "#f7faf9",
    "darkBackground": "#132733",
    "font": "serif",
    "width": 760,
    "radius": 8,
    "archive": "list",
    "home": ["intro", "posts", "notes"],
    "postLimit": 6,
    "showSummary": true,
    "showToc": true
  }
}
```

| 字段 | 必填 | 规则 |
| --- | --- | --- |
| `themeApi` | 是 | 数字 `1` |
| `id` | 是 | 2 到 40 位小写英文字母或数字。可用单个短横线分隔，不能以短横线开头或结尾。 |
| `name`、`author` | 是 | 主题名和作者各不超过 60 个字符，不能为空。 |
| `version` | 是 | [语义版本号](https://semver.org/lang/zh-CN/)，最长 64 个字符，如 `1.0.0`、`1.1.0-beta.1`。不加 `v` 前缀。 |
| `engine` | 是 | `folio` 或 `minimal` |
| `description` | 否 | 最多 300 个字符的主题说明。 |
| `preview` | 否 | 根目录文件名，如 `preview.webp`。若只有一张符合命名规则的预览图，工具会自动识别。 |
| `defaults` | 否 | 下表列出的默认外观选项，可只写其中几项。 |
| `styles` | 否 | 限定前台内容的样式映射，见下文。 |

主题 ID 不能以 `dev-` 开头。系统保留了 `lumen`、`ink`、`washi`、`folio`、`minimal`、`default`、`admin`、`studio`、`api`、`assets`、`setup`、`privacy`、`themes`、`constructor` 和 `prototype`。文本字段使用单行纯文本，不能包含尖括号和控制字符。清单不接收未列出的字段。

### defaults 字段

| 选项 | 格式与含义 |
| --- | --- |
| `accent`、`darkAccent` | 浅色和深色模式的强调色，格式为 `#rrggbb`。 |
| `background`、`darkBackground` | 两种模式的背景色，格式相同。 |
| `font` | `serif` 衬线、`sans` 无衬线或 `mono` 等宽。 |
| `width`、`radius` | 内容最大宽度 620 到 1280，圆角 0 到 32。都填整数，单位为像素。 |
| `archive` | 文章归档选 `list` 列表或 `grid` 网格。 |
| `home` | 按顺序填写要显示的首页栏目，至少保留一项且不可重复。可用 `intro` 简介、`posts` 文稿、`projects` 项目、`notes` 手记、`curations` 拾遗、`letter` 来信、`heatmap` 热力图。 |
| `heroTitle`、`heroSubtitle` | 首页标题最多 80 个字符，副标题最多 240 个字符。留空时使用站点资料。 |
| `cover` | 本地图片路径，如 `assets/coast.webp`。留空时使用模板默认效果。 |
| `postLimit` | 首页展示的文稿数，1 到 12 的整数。 |
| `showSummary`、`showToc` | 是否显示文章摘要和目录，使用布尔值 `true` 或 `false`。 |

### styles 字段

主题作者可以在清单顶层与 `defaults` 同级添加 `styles`。每条规则使用一个标签、类名或组合选择器，属性值使用字符串，以下为局部示例。

```json
{
  "styles": {
    ".reader-intro h1": { "letter-spacing": ".04em" },
    ".lumen-prose p": { "line-height": "1.95" },
    ".lumen-prose blockquote": { "border-left-color": "var(--lumen-accent)" }
  }
}
```

安装时检验并转换为此主题的默认样式。站长可以在「自定义 CSS」中修改或重置。属性和选择器与[站点样式规范](./themes.md#css)共用[同一套校验](../scripts/theme-styles.mjs)。不支持 URL、外部资源、定位、全局选择器或样式文件。主题 ZIP 不能设置 `menu`、`defaults.css`，也不能包含 JavaScript、HTML、Astro 组件或字体。需要自定义页面结构时，请使用[可信源码主题](./themes.md#source)。

<a id="limits"></a>

## 准备图片与检查限制

- 预览图用于创作台主题卡片，文件名为 `preview.webp`、`preview.png`、`preview.jpg` 或 `preview.jpeg`，最多一张。建议截取实际站点首页，避开登录信息、草稿和私人内容。
- 封面及其他备选图片放在 `assets/`。路径全部小写，用 `/` 分隔，最长 160 个字符。文件主名和各级目录名以字母或数字开头，可含短横线和下划线，最长 64 位。支持最多三级子目录，如 `assets/day/coast.webp`。
- 只接受可解码的静态 PNG、JPEG、WebP。文件内容须与扩展名一致。SVG 和动图不受支持。示例封面为 1500 × 1000，主体靠右，便于桌面和移动端分别裁切。
- 图片可能通过公开地址展示，发布前请确认素材授权并移除不愿公开的地点等元数据。主题包中不要放服务密钥或其他私密文件。

| 项目 | 上限 |
| --- | --- |
| ZIP 文件 | 8 MiB，支持常规存储或 Deflate 压缩，不能加密 |
| 解压后合计 | 12 MiB，文件和目录共 64 个条目 |
| `theme.json` | 64 KiB |
| 图片数量 | 32 张，含预览图 |
| 单张图片 | 4 MiB，长边不超过 4096 像素，总像素不超过 1600 万 |
| 全部图片 | 合计不超过 4800 万像素 |

服务端在内存中读取 ZIP，拒绝绝对路径、跨目录引用、重名、软链接、可执行文件、校验失败或超出限制的文件。安装后的清单和位图保存在站点数据库中，无需把压缩包解到服务器目录。

<a id="release"></a>

## 发布、更新与回退

1. 先运行 `theme:check`，再用 `theme:pack` 生成 ZIP。可在本地用 `node --test tests/theme-package.test.mjs` 运行打包工具和示例包的回归测试。
2. 在测试站点预览首页、归档和文章页，检查小屏、深色模式、空栏目和较长的昵称。正文与背景要有足够对比度。确认后再发布 ZIP。
3. 更新已安装的主题时，保留同一个 `id`，提高 `version`，例如从 `1.0.0` 升至 `1.0.1`。仅改变 `+build` 元数据不会提高版本优先级。通过主题卡片的「上传新版」安装。更新前建议[备份站点](./backup.md)。
4. 需要撤销更新时选择「回退版本」。站点只保留上一个主题包及其更新前的设置。若要卸载当前主题，先切换到其他主题。

**导出主题包**会得到可再次安装的 ZIP，包含当前发行版的清单与图片。**导出设置**则保存本站对该主题的外观调整。迁移到另一站点时先安装相同主题，再按需导入设置。整站迁移请使用[数据库与上传文件备份](./backup.md)。

维护主题规范时，可对照 [TypeScript 接口](../src/lib/themes/types.ts)、[清单校验](../scripts/theme-manifest.mjs)、[ZIP 读写](../scripts/theme-package.mjs) 和[测试用例](../tests/theme-package.test.mjs)。
