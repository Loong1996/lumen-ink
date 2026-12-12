<div align="center">

# Lumen Ink · 微明笔墨

_以微光探新知，留余白载笔墨。_

支持 **五幕 3D 滚动场景** 和 **宣纸阅读模式** 的个人网站。<br />
基于 **Astro 5 SSR + Three.js WebGL2 + Tailwind CSS v4 + Node Native SQLite** 构建，零外部数据库依赖，开箱即用。

<br />

<img src="./docs/screenshots/hero-light.png" width="100%" alt="Lumen Ink 3D 红枫坡与晴空首屏预览" />

<table>
  <tr>
    <td width="50%">
      <img src="./docs/screenshots/hero-dark.png" width="100%" alt="星夜深蓝 3D 首屏模式" />
      <p align="center"><sub>晴空 / 星夜双色与「晴空 / 宣纸」双意境一键切换</sub></p>
    </td>
    <td width="50%">
      <img src="./docs/screenshots/portal-light.png" width="100%" alt="岸边的近期笔墨与手记" />
      <p align="center"><sub>向下滚动，阅读近期笔墨、手记与项目</sub></p>
    </td>
  </tr>
  <tr>
    <td width="50%">
      <img src="./docs/screenshots/sky-light.png" width="100%" alt="文字随秋叶转动" />
      <p align="center"><sub>第二幕的标题贴合叶面</sub></p>
    </td>
    <td width="50%">
      <img src="./docs/screenshots/pond-light.png" width="100%" alt="锦鲤池与水面标题" />
      <p align="center"><sub>划过水面，涟漪带动文字</sub></p>
    </td>
  </tr>
  <tr>
    <td width="50%">
      <img src="./docs/screenshots/shore-light.png" width="100%" alt="锦鲤池岸边的落叶、岩石与信笺" />
      <p align="center"><sub>岸边的信笺可直接编辑和排版</sub></p>
    </td>
    <td width="50%">
      <img src="./docs/screenshots/desk-light.png" width="100%" alt="木桌上的五台复古显示器" />
      <p align="center"><sub>屏幕可输入文字，副屏可返回前四幕</sub></p>
    </td>
  </tr>
</table>

</div>

---

## ✨ 设计与核心特性

### 1. 五幕滚动场景与宣纸模式

在首页沿页面向下滚动，也可用左侧的场景导航或页脚链接跳转。晴空模式首次打开时会显示花印和资源加载进度。当前标签页内再次访问、使用场景锚点直达或启用减少动态效果时，会跳过开场。

| 场景 | 入口 | 交互 |
| --- | --- | --- |
| 秋枫山坡 | `/#scene-hero` | 镜头对焦枫树，草叶随风摆动。点击搜索框或按 ⌘K 检索站内内容。 |
| 万里晴空 | `/#scene-sky` | 文字随叶面弯曲、转动。点击「读一句」展开站主寄语。 |
| 碧水锦鲤 | `/#scene-pond` | 轻触或划过水面，波纹会带动标题变形，附近的锦鲤会游开。 |
| 岸边信笺 | `/#scene-shore` | 信笺列出最多五篇近期文章。点击「编辑信笺」可改写文字、切换粗斜体、调整行距和字距。点击「完成」后，字迹会留在三维纸面上。 |
| 桌面放映 | `/#scene-finale` | 点击中央屏幕打字，按 Esc 或点空白处退出。手机竖屏输入时镜头拉近。四块副屏可返回前四幕，鼠标悬停或键盘聚焦时按需播放短片。 |

信笺和显示器中的文字仅在当前页面预览，刷新或离开页面后会清除。公开内容由 `/studio` 管理。信笺超出纸面时只绘制第一页。

导航栏以两段内凹弧线连接三组按钮。经过阅读纸张时会调整字色，进入桌面终幕或滚到页脚时切换为黑底白字。手机端的菜单从底部展开。

导航栏和后台均可切换晴空与宣纸模式。直接打开宣纸模式时按需加载纸张背景，切入晴空后才会请求 Three.js 和场景模型。浏览器无法创建 WebGL2 上下文时会回退到宣纸模式。系统启用减少动态效果时会暂停环境动画和副屏短片。

### 2. 六大门户频道与沉浸阅读
- **首页 (`/`)**：满屏个人品牌封面 + 双栏笔墨/碎念/来信 + 造物实验矩阵 + 四季时间线与**年度笔耕热力图 (`WritingHeatmap`)**。
- **文稿 (`/posts` & `/posts/[slug]`)**：支持分类筛选、置顶推荐、草稿箱预览、**单篇访问暗语保护**、**✦ AI 核心导读提要卡**、**右侧悬浮高亮「目次」(TOC)**、**顶部 2px 墨迹阅读进度条**、**服务端双色语法高亮 + 语言顶栏一键复制**、**插图自动图注与点击灯箱放大 (Lightbox)**、**选中文字一键生成带离线二维码的高清宣纸金句分享卡**、**文末上一篇/下一篇导览**、**四维情绪印记**以及**微信 / 支付宝双码赞赏展台**。
- **手记 (`/notes`)**：记录日常状态与片刻思考的纵向时间流，支持心情、天气、地点标记、**仅自己可见私密手记**与无刷新点赞。
- **拾遗 (`/curations`)**：书影音（书籍 / 剧集 / 唱片）与生产力硬件软件装备橱窗，支持五点推荐度与短评。
- **造物 (`/projects`)**：展示独立开发作品与公开实验（`RUNNING` / `LAB` / `SHIPPED`）。
- **邻里 (`/friends`) & 时光 (`/timeline`) & 关于 (`/about`)**：支持**访客在线自助投递友链申请**、里程碑编年归档、站点统计面板与全站留言板。

### 3. 全栈动态能力与 `/studio` 在线创作台
- **免代码左侧栏 Web 创作后台 (`/studio`)**：采用左侧分组垂直导航布局，支持浏览器直接撰写/编辑 Markdown 文稿（含**左右分栏实时预览、本地防丢自动存稿恢复、✦ AI 一键提炼导读与英文别名、单篇阅读暗语、草稿箱、实时检索与自动分页**）、可视化头像双预览上传、发公开/私密手记、管拾遗、一键审核友链、直接以「作者」认证身份回复评论、配置 **ICP 备案号 / 公网安备号**，以及 **7 项全站交互模块开关**。
- **一键全站热备打包导出 (`/api/backup`)**：利用 SQLite `VACUUM INTO` 在线一致性快照技术，一键将 `lumen.db`、全量标准 YAML Frontmatter `.md` 文稿源文件、手记归档与 `uploads/` 图床打包为 `.tar.gz` 下载到本地。
- **剪贴板截图粘贴直传图床**：在后台编辑器中直接按 `⌘V` / `Ctrl+V` 粘贴截图，自动上传至本地持久化图床 (`/uploads/*`) 并插入 Markdown 图片语法。
- **多维访客统计与 IP 足迹审计**：精准统计 **独立访客 (UV)**、**总计阅览 (PV)**、**今日来访** 与 **实时在线人数**；后台专属「👣 访客 IP 与足迹」面板记录真实客户端 IP（兼容 Cloudflare / Nginx 反向代理头）、国家/网络归属、系统浏览器环境、访问路径与外部来源 (`Referer`)。
- **生产级后台与全站安全加固**：零默认硬编码口令（首次启动自动生成密码学随机口令写入本地受保护文件，修改后自动销毁），口令采用异步 `scrypt` 随机盐单向哈希 + `timingSafeEqual` 恒定时间比对；会话令牌经 `SHA-256` 二次哈希存储，Cookie 启用 `HttpOnly + SameSite=Strict`；内置受控代理链的**真实客户端 IP 连续输错 5 次自动封禁 15 分钟**防暴力破解保护、全局 CSP 安全头、Markdown HTML 白名单净化与上传图片二进制文件头（Magic Bytes）校验。
- **全局 `⌘K` 即时检索 + 站内知识库 AI 引用问答 (`/api/ai`) & `/rss.xml` 订阅源**（兼容 OpenAI / DeepSeek / Moonshot / 本地 Ollama，未配 Key 时自动启用内置本地摘录引擎）。

---

## 🗂️ 项目架构

Astro 在服务端渲染页面。文章、站点设置和访客数据沿用 `data/lumen.db`，上传文件沿用 `data/uploads/`。数据库访问、浏览器交互和 WebGL 渲染分开维护。

```text
lumen-ink/
├── data/                     # 本地持久化数据，由 Git 忽略
├── public/lettra/            # 场景素材和来源记录 LICENSE-JOYCO.txt
├── src/
│   ├── components/
│   │   ├── SiteHeader.astro  # 导航与手机菜单
│   │   ├── SiteFooter.astro  # 页脚和场景跳转
│   │   ├── SiteDialogs.astro # 全站搜索与问答
│   │   ├── SceneCanvas.astro # 画布、按需加载和资源释放
│   │   ├── SceneLoader.astro # 首访花印
│   │   ├── FolioEditor.astro # 信笺编辑区和排版工具
│   │   ├── ReadingSheet.astro # 首页文章、手记和项目
│   │   └── studio/           # 管理面板与设置表单
│   ├── layouts/SiteLayout.astro
│   ├── lib/
│   │   ├── database/         # SQLite 连接、初始化、查询、写入和鉴权
│   │   ├── scene/            # 3D 场景与宣纸模式
│   │   ├── studio/           # 编辑器、分页、上传和配置
│   │   ├── ui/               # 导航、音频、弹窗与站点交互
│   │   ├── markdown.ts       # Markdown 渲染与净化
│   │   ├── validation.ts     # 输入与显示值校验
│   │   ├── time.ts           # 时间格式化
│   │   └── http.ts           # 请求读取与连接判断
│   ├── pages/                # 页面和 API 文件路由
│   ├── styles/global.css     # 通用样式和主题
│   └── middleware.ts         # 请求检查与响应头
└── tests/site.test.mjs       # 生产构建的集成测试
```

场景入口是 `src/lib/scene/engine.ts`。`journey.ts` 根据章节的实际位置计算进度，`camera.ts` 和 `chapters.ts` 分别更新镜头与页面元素。枫树、落叶、池塘、岸边和桌面的入口依次是 `canopy.ts`、`leaves.ts`、`pond.ts`、`shore.ts` 和 `finale.ts`。信笺排版与主屏打字分别由 `folio.ts` 和 `terminal.ts` 处理。

### 文件命名约定

- 组件和布局使用 PascalCase，例如 `SocialLinks.astro`、`SiteLayout.astro`。
- 工具和场景模块使用小写文件名，多词用短横线连接，例如 `post-list.ts`、`monitor-preview.ts`。
- `src/pages/` 下的文件名决定公开路径。保留 `index.astro`、`posts/[slug].astro`、`uploads/[filename].ts` 和 `rss.xml.ts` 的路由语义。修改接口名时需要同步检查调用方。
- 第三方解码器沿用上游文件名。本地改名的场景资源在 `public/lettra/LICENSE-JOYCO.txt` 中记录来源。

---

## 🚀 快速开始

### 环境要求
- **Node.js** 建议使用 24 或 26。使用 22 系列时请选 22.19.0 及以上版本，以满足当前锁定的 `undici` 依赖。项目直接使用 Node 内置的 `node:sqlite`。

### 1. 安装依赖与本地启动

```bash
npm install
npm run dev
```

启动后访问：
- **门户前台**：`http://127.0.0.1:4321`
- **在线创作台**：`http://127.0.0.1:4321/studio`（首次启动无任何硬编码默认密码，系统会自动生成随机强口令并保存在本地 `data/INITIAL_ADMIN_PASSWORD.txt` 中；登录后前往「状态、备案与安全设置」底部修改为专属强口令，该临时文件即自动销毁）

### 2. 类型检查、集成测试与生产环境部署

```bash
# 运行全量 Astro + TypeScript 静态类型检查
npm run check

# 构建并在临时目录中启动测试站，覆盖公开路由、后台面板与暗语文章
npm test

# 仅需构建时可使用以下命令
npm run build

# 启动生产服务器（默认监听 4321 端口）
SITE_URL=https://your-domain.com HOST=0.0.0.0 PORT=4321 npm run start
```

> **Nginx / Cloudflare 反向代理安全提示**：默认情况下系统忽略所有客户端请求头中的 `X-Forwarded-For` 以防伪造绕过限流。
> - 若前置 **Nginx** 反代：请启动时设置 `TRUST_PROXY=true`，并在 Nginx 配置覆盖可信跳：`proxy_set_header X-Forwarded-For $remote_addr;`、`proxy_set_header X-Real-IP $remote_addr;` 与 `proxy_set_header X-Forwarded-Proto $scheme;`。
> - 若前置 **Cloudflare**：请启动时设置 `TRUST_PROXY=cloudflare`。

### 3. 数据备份与迁移

全站所有文章、手记、友链、站点配置、访客记录与上传插图均收纳在项目根目录下的 **`data/`** 文件夹中。迁移服务器时，只需将 `data/` 文件夹完整拷贝过去即可 100% 无损恢复。

---

## 📄 License

场景参考 [Lettra](https://lettra.dev/)。第三方模型、纹理、音效和预览短片的来源见 [素材说明](./public/lettra/LICENSE-JOYCO.txt)。演示素材的再分发授权尚未核实，公开发布前请确认使用范围或替换相关素材。

本项目基于 **[GNU Affero General Public License v3.0 (AGPL-3.0)](./LICENSE)** 开源。  
你可以自由学习、研究与修改源码；若将修改后的版本部署提供网络服务或分发，须同样以 AGPL-3.0 协议完整公开源码并保留原始版权声明。

Copyright © 2026 [Loong](https://github.com/Loong1996)
