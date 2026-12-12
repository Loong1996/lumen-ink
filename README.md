<div align="center">

# Loong · 龙小江的个人站

_心若有所向往，何惧道阻且长。_

游戏开发者 · Agent 工程师 · 创作者<br />
我开发游戏和 AI Agent，也把代码背后的故事写下来。<br />
基于 **Astro 5 SSR + Three.js WebGL2 + Tailwind CSS v4 + Node Native SQLite** 构建，零外部数据库依赖，开箱即用。

[Docker 快速启动](#docker-quickstart) · [个人资料和首批内容](#个人资料和首批内容) · [备份与恢复](#backup-and-restore)

<br />

<img src="./docs/screenshots/hero-light.png" width="100%" alt="Loong 的秋枫山坡首页" />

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

<a id="docker-quickstart"></a>

## Docker 快速启动

安装 Git 和带 Compose 的 Docker 即可。镜像内已包含 Node.js 和 SQLite。

```bash
git clone https://github.com/Loong1996/lumen-ink.git
cd lumen-ink
cp .env.example .env
```

首次启动前，在 `.env` 中选择初始内容。保留默认配置可预览 Loong 的完整站点。搭建自己的站点时，将 `SEED_PROFILE` 改为 `false`，保持 `SEED_DEMO=false`。**空内容库仍沿用 Loong 的个人资料**，公开前请在创作台修改昵称、简介、头像、邮箱和社交链接，并替换 `public/share.png`。已有数据库会保留原有设置和文章。

```bash
docker compose up -d --build --wait
docker compose exec site cat data/INITIAL_ADMIN_PASSWORD.txt
```

打开 [首页](http://127.0.0.1:4321/) 和 [创作台](http://127.0.0.1:4321/studio)，用初始口令登录后修改密码。已设置 `ADMIN_PASSWORD` 时直接使用该口令，跳过第二条命令。

默认仅限本机访问。端口冲突时修改 `.env` 中的 `PORT`。正式上线前设置 `SITE_URL` 并配置反向代理，再执行上面的构建启动命令。数据存储和升级方法见 [Docker Compose 部署说明](#4-docker-compose)。

---

## ✨ 设计与核心特性

### 1. 五幕滚动场景与宣纸模式

在首页沿页面向下滚动，也可用左侧的场景导航或页脚链接跳转。晴空模式首次打开时会显示花印和资源加载进度。当前标签页内再次访问、使用场景锚点直达或启用减少动态效果时，会跳过开场。

| 场景 | 入口 | 交互 |
| --- | --- | --- |
| 秋枫山坡 | `/#scene-hero` | 镜头对焦枫树，草叶随风摆动。点击搜索框或按 ⌘K 检索站内内容。 |
| 万里晴空 | `/#scene-sky` | 文字随叶面弯曲、转动。点击「座右铭」展开站主寄语。 |
| 碧水锦鲤 | `/#scene-pond` | 轻触或划过水面，波纹会带动标题变形，附近的锦鲤会游开。 |
| 岸边信笺 | `/#scene-shore` | 信笺列出最多五篇近期文章。点击「编辑信笺」可改写文字、切换粗斜体、调整行距和字距。点击「完成」后，字迹会留在三维纸面上。 |
| 桌面放映 | `/#scene-finale` | 点击中央屏幕打字，按 Esc 或点空白处退出。手机竖屏输入时镜头拉近。四块副屏可返回前四幕，鼠标悬停或键盘聚焦时按需播放短片。 |

信笺和显示器中的文字仅在当前页面预览，刷新或离开页面后会清除。公开内容由 `/studio` 管理。信笺超出纸面时只绘制第一页。

导航栏以两段内凹弧线连接三组按钮。经过阅读纸张时会调整字色，进入桌面终幕或滚到页脚时切换为黑底白字。手机端的菜单从底部展开。

导航栏和后台均可切换晴空与宣纸模式。直接打开宣纸模式时按需加载纸张背景，切入晴空后才会请求 Three.js 和场景模型。浏览器无法创建 WebGL2 上下文时会回退到宣纸模式。系统启用减少动态效果时会暂停环境动画和副屏短片。

### 2. 六大门户频道与沉浸阅读
- **首页 (`/`)**：满屏个人品牌封面 + 双栏笔墨/碎念/来信 + 开源项目 + 四季时间线与**年度笔耕热力图 (`WritingHeatmap`)**。
- **文稿 (`/posts` & `/posts/[slug]`)**：支持分类筛选、置顶推荐、草稿箱预览、**单篇访问暗语保护**、**✦ AI 核心导读提要卡**、**右侧悬浮高亮「目次」(TOC)**、**顶部 2px 墨迹阅读进度条**、**服务端双色语法高亮 + 语言顶栏一键复制**、**插图自动图注与点击灯箱放大 (Lightbox)**、**选中文字一键生成带离线二维码的高清宣纸金句分享卡**、**文末上一篇/下一篇导览**、**四维情绪印记**以及**微信 / 支付宝双码赞赏展台**。
- **手记 (`/notes`)**：记录日常状态与片刻思考的纵向时间流，支持心情、天气、地点标记、**仅自己可见私密手记**与无刷新点赞。
- **拾遗 (`/curations`)**：书影音（书籍 / 剧集 / 唱片）与生产力硬件软件装备橱窗，支持五点推荐度与短评。
- **开源项目 (`/projects`)** 展示项目介绍、技术栈、仓库和文档。
- **邻里 (`/friends`) & 时光 (`/timeline`) & 关于 (`/about`)**：支持**访客在线自助投递友链申请**、里程碑编年归档、站点统计面板与全站留言板。

### 3. 全栈动态能力与 `/studio` 在线创作台
- **免代码左侧栏 Web 创作后台 (`/studio`)**：采用左侧分组垂直导航布局，支持浏览器直接撰写/编辑 Markdown 文稿（含**左右分栏实时预览、本地防丢自动存稿恢复、✦ AI 一键提炼导读与英文别名、单篇阅读暗语、草稿箱、实时检索与自动分页**）、可视化头像双预览上传、发公开/私密手记、管拾遗、一键审核友链、直接以「作者」认证身份回复评论、配置 **ICP 备案号 / 公网安备号**，以及 **8 项全站交互模块开关**。
- **一键全站热备打包导出 (`/api/backup`)**：利用 SQLite `VACUUM INTO` 在线一致性快照技术，一键将 `lumen.db`、全量标准 YAML Frontmatter `.md` 文稿源文件、手记归档与 `uploads/` 图床打包为 `.tar.gz` 下载到本地。
- **剪贴板截图粘贴直传图床**：在后台编辑器中直接按 `⌘V` / `Ctrl+V` 粘贴截图，自动上传至本地持久化图床 (`/uploads/*`) 并插入 Markdown 图片语法。
- **多维访客统计与 IP 足迹审计**：精准统计 **独立访客 (UV)**、**总计阅览 (PV)**、**今日来访** 与 **实时在线人数**；后台专属「👣 访客 IP 与足迹」面板记录真实客户端 IP（兼容 Cloudflare / Nginx 反向代理头）、国家/网络归属、系统浏览器环境、访问路径与外部来源 (`Referer`)。
- **生产级后台与全站安全加固**：零默认硬编码口令（首次启动自动生成密码学随机口令写入本地受保护文件，修改后自动销毁），口令采用异步 `scrypt` 随机盐单向哈希 + `timingSafeEqual` 恒定时间比对；会话令牌经 `SHA-256` 二次哈希存储，Cookie 启用 `HttpOnly + SameSite=Strict`；内置受控代理链的**真实客户端 IP 连续输错 5 次自动封禁 15 分钟**防暴力破解保护、全局 CSP 安全头、Markdown HTML 白名单净化与上传图片二进制文件头（Magic Bytes）校验。
- **全局 `⌘K` 即时检索 + 站内知识库 AI 引用问答 (`/api/ai`) & `/rss.xml` 订阅源**（兼容 OpenAI / DeepSeek / Moonshot / 本地 Ollama，未配 Key 时自动启用内置本地摘录引擎）。

---

### 4. 阅读、搜索与分享

- 首页的「直接阅读」会跳到近期笔墨。窄屏设备优先加载小尺寸贴图，滑向天空时再加载翻转秋叶，接近水面时启动锦鲤和水波模拟。设备持续掉帧时，页面会自动降低渲染分辨率、景深和落叶数量。
- 公开长文的阅读进度保存在本机浏览器，最多保留 40 条。重新打开文章后可选择「继续阅读」或「清除」。读到文末自动清除进度，章节链接优先定位到对应标题。
- 文章末尾根据标签、分类和正文关键词推荐最多三篇公开文稿。搜索结果标出命中词，手记、拾遗、项目和友链可直接定位到相应条目。
- 首页、频道和公开文章包含规范链接、Open Graph、Twitter Card 和 JSON-LD。文章分享使用各自的标题与摘要，预览图共用 [1200 × 630 枫树封面](./public/share.png)。草稿、受保护文章和创作台不加入站点地图。
- 「记录访问足迹」和「前台公开访客统计条」可分别控制。关闭记录会停止写入新的访问明细、站点访问量和文稿阅读量，历史数据保留。详见站内 `/privacy`。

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
├── scripts/                  # 贴图生成、定时快照、校验与恢复
├── tests/                    # 生产构建集成测试与 Playwright 浏览器测试
├── Dockerfile
├── compose.yaml
└── .github/workflows/site.yml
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

### 1. 本地开发

```bash
npm ci
npm run dev
```

打开 [首页](http://localhost:4321/) 和 [创作台](http://localhost:4321/studio)。第一次访问时，服务会在 `data/` 中建库，未设置 `ADMIN_PASSWORD` 时会把初始口令写入 `data/INITIAL_ADMIN_PASSWORD.txt`。修改密码后临时文件会自动删除。

### 个人资料和首批内容

新库默认使用 [Loong 的公开资料](https://github.com/Loong1996) 和[旧主页](https://github.com/Loong1996/homepage/blob/main/pug/intro.pug)上的自我介绍。初始资料在 `src/lib/database/defaults.ts`，头像在 `public/profile/loong.jpg`。在创作台修改署名、中文昵称、个人身份、问候语、联系方式和站名后，首页、关于页、信笺、终幕主屏及订阅信息会读取保存的设置。分享封面是静态文件 `public/share.png`，更换身份时请同步更新。

首次建库时，`src/lib/database/portfolio.ts` 写入公开作品、开发文章、手记、工具与项目时间线。项目日期采用公开仓库的创建日期，文章和手记采用首次导入时间。日后直接在创作台维护，重启不会回填删除的内容。

- 需要空白内容库时，在首次启动前设置 `SEED_PROFILE=false`。该选项仅控制作品和内容，个人资料仍按默认值初始化。
- `SEED_DEMO=true` 优先采用旧版演示数据，供测试使用。
- 复用本仓库搭建其他站点时，请先替换公开资料、邮箱、头像、封面和作品，已有数据库中的资料以创作台保存的内容为准。

### 2. 检查和构建

```bash
npm run check
npm test
npx playwright install chromium
npm run test:e2e
```

`npm test` 会先构建生产版本。两组测试分别在临时目录启动独立的 SQLite 实例。已安装 Chrome 时也可使用 `PLAYWRIGHT_CHANNEL=chrome npm run test:e2e`。本地启动和生产构建会自动用 Sharp 生成窄屏贴图。

### 3. 生产环境

首次部署前，在后台填写正式站点地址，核对公开联系方式与项目链接。推荐在构建与启动时均设置同一个 `SITE_URL`，它优先于后台配置，也用于生产构建的域名校验。检查 `/sitemap.xml`、`/robots.txt` 和 `/rss.xml` 中的链接是否指向实际域名。

```bash
export SITE_URL=https://your-domain.com
npm run build
HOST=127.0.0.1 PORT=4321 npm start
```

反向代理需传递真实 Host 与协议。若使用 Nginx，请设置 `TRUST_PROXY=true` 并由可信代理覆盖 `X-Forwarded-For`、`X-Real-IP`、`X-Forwarded-Proto`。仅通过 Cloudflare 接入时可使用 `TRUST_PROXY=cloudflare`。在 HTTPS 下可配置 `COOKIE_SECURE=true`。Node 进程通过环境变量接收配置，Compose 可直接使用本地 `.env` 文件。

### 4. Docker Compose

```bash
# 如尚无 .env，按 .env.example 填写站点配置
docker compose up -d --build --wait
docker compose logs --tail 30 site
```

默认仅绑定宿主机 `127.0.0.1:4321`。通过 `BIND_IP` 和 `PORT` 调整。数据库和上传文件使用 `site-data` 卷，自动备份使用独立的 `site-backups` 卷。镜像以非 root 用户运行，构建上下文排除了本机数据及配置。新容器使用独立数据卷，不会自动导入开发目录的数据库。未设置管理口令时，首次访问后在本机终端执行 `docker compose exec site cat data/INITIAL_ADMIN_PASSWORD.txt` 查看。升级时保留卷，避免使用会删除卷的 `down -v`。

<a id="backup-and-restore"></a>

### 5. 备份、校验与恢复

`npm start` 与 Compose 默认在数据库可用后生成首次快照，此后每 24 小时执行一次，保留最近 14 份自动快照。可用 `BACKUP_INTERVAL_HOURS` 和 `BACKUP_KEEP` 调整，间隔为 0 时禁用。开发服务器不执行定时任务。每份快照包含 SQLite 在线备份、上传目录和 SHA-256 清单。仅校验成功后轮换历史版本。手动快照单独保留。

```bash
npm run backup
# 将路径替换为上一条命令打印的快照目录
npm run backup:verify -- backups/manual-YYYY-MM-DDTHH-MM-SS-sssZ
npm run backup:restore -- backups/manual-YYYY-MM-DDTHH-MM-SS-sssZ backups/recovered
```

恢复只写入尚不存在的新目录，校验数据库结构、SQLite 完整性与文件摘要，并清除恢复副本中的旧登录会话。确认内容后停服，保留旧目录，再将恢复副本作为新的 `data/` 启动。使用 Compose 时，在这些命令前加 `docker compose exec site`，可用 `docker compose cp site:/app/backups ./backup-export` 导出快照。使用独立目录或数据卷试运行恢复副本，再切换正式服务。

快照可能包含私密文章、密钥和访客信息。请限制访问并定期保留异机副本。初始密码文件不会打包，应单独保管管理凭证。创作台的 `/api/backup` 仍提供含 Markdown 的手动压缩包，解压后可单独迁移其中的 `data/`。命令行校验和恢复针对含 `manifest.json` 的目录快照。

### 6. GitHub Actions

推送到 `main` 或发起合并请求会运行类型检查、生产构建、集成测试、浏览器测试以及容器启动检查。手动运行 Site 工作流时，默认仅验证。只有从 `main` 选择 `publish` 或 `deploy` 才会发布通过测试的镜像到 GHCR，镜像标签是完整提交哈希。

生产发布前在仓库变量中设置 `SITE_URL`，并确认素材的使用范围。选择 `deploy` 时还会使用 `production` 环境和带 `lumen-deploy` 标签的专用 Linux x64 自托管运行器。主机需具备 Docker Compose，配置文件放在 `/srv/lumen-ink/.env`。部署使用固定项目名 `lumen-ink` 并等待健康检查。若此前使用其他 Compose 项目名，应先核对原数据卷。可以将 `LUMEN_IMAGE` 指向上次发布的镜像，使用同一配置执行 `docker compose -p lumen-ink up --no-build --wait` 回退应用版本。

---

## 📄 License

场景参考 [Lettra](https://lettra.dev/)。第三方模型、纹理、音效和预览短片的来源见 [素材说明](./public/lettra/LICENSE-JOYCO.txt)。演示素材的再分发授权尚未核实，公开发布前请确认使用范围或替换相关素材。

本项目基于 **[GNU Affero General Public License v3.0 (AGPL-3.0)](./LICENSE)** 开源。  
你可以自由学习、研究与修改源码；若将修改后的版本部署提供网络服务或分发，须同样以 AGPL-3.0 协议完整公开源码并保留原始版权声明。

Copyright © 2026 [Loong](https://github.com/Loong1996)
