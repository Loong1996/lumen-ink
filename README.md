<div align="center">

# Lumen Ink · 微明笔墨

_以微光探新知，留余白载笔墨。_

支持 **五幕 3D 滚动场景** 与 **宣纸阅读模式** 的全栈个人网站，内置首次安装向导与 `/studio` 在线创作台。<br />
基于 **Astro 5 SSR + Three.js WebGL2 + Tailwind CSS v4 + Node Native SQLite** 构建，零外部数据库依赖，开箱即用。<br />
<sub>由 <a href="https://github.com/Loong1996">Loong（龙小江）</a> 构建与自用 · 默认空库建站，也可设 <code>SEED_PROFILE=true</code> 预览作者站点预设</sub>

<br />

[Docker 快速部署](#docker-quickstart) · [首次安装向导](#first-install) · [核心特性](#core-features) · [本地开发与预设](#local-dev) · [生产与备份](#production)

<br />

<img src="./docs/screenshots/hero-light.png" width="100%" alt="Lumen Ink 秋枫山坡 3D 首屏预览（作者站点示例）" />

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

## Docker 快速部署

只需安装 Git 和带 Compose 的 Docker。容器内置 Node.js 与原生 SQLite，首次安装可直接使用默认配置：

```bash
git clone https://github.com/Loong1996/lumen-ink.git
cd lumen-ink
cp .env.example .env
docker compose up -d --build --wait
```

启动后打开 [http://127.0.0.1:4321/](http://127.0.0.1:4321/)，新站会自动跳转至 [首次安装向导](http://127.0.0.1:4321/setup)；已完成安装的站点则直接打开首页。日常查看运行日志可执行 `docker compose logs --tail 30 site`。

- **监听与反代**：默认仅绑定宿主机 `127.0.0.1:4321`，可通过 `.env` 中的 `BIND_IP` 和 `PORT` 调整。若需公网访问，请先配置域名、HTTPS 与反向代理，详见 [生产运维与备份](#production)。
- **数据卷与升级**：数据库与上传图床持久化在 `site-data` 卷，自动快照保存在独立的 `site-backups` 卷。镜像以非 root 用户运行，构建上下文自动排除宿主机本地数据与 `.env`。升级已有站点时保留 `.env` 与数据卷重新构建启动即可，切勿执行会删除数据卷的 `docker compose down -v`。

---

<a id="first-install"></a>

## 首次安装向导

![Lumen Ink 首次安装向导，左侧为枫树首页预览，右侧为口令验证表单](./docs/screenshots/setup.png)

### 第一步　验证站长身份

在部署机器的项目目录中运行以下命令，将输出的最后一行口令填入向导（请勿泄露或贴入公开日志）：

```bash
docker compose exec site cat data/INITIAL_ADMIN_PASSWORD.txt
```

直接使用 Node.js 启动时，打开项目目录下的 `data/INITIAL_ADMIN_PASSWORD.txt`。若已在环境变量中配置 `ADMIN_PASSWORD`，直接输入该口令即可，系统不会生成临时口令文件。

### 第二步　填写个人资料

输入昵称后，左侧预览区会实时更新首页署名。可按需上传头像（支持 JPG、PNG、WebP、GIF，最大 10 MB，留空使用默认枫叶图标）、填写一句话简介与公开联系邮箱。**邮箱会公开展示在前台联系入口**，不希望公开时请留空。所选头像在最后提交安装时才会上传至本站。

### 第三步　设置站点

设置站点名称，选择「晴空」3D 首页或「宣纸」轻量阅读首页。站点地址可填写 `https://example.com` 形式的根域名（若环境变量已指定 `SITE_URL`，向导会直接采用环境配置）；尚无域名可先留空。

使用初始临时口令时，需在此设置并确认新的管理口令（8 至 200 个字符），提交后初始口令立即失效且临时文件自动销毁；使用 `ADMIN_PASSWORD` 环境变量时跳过改密步骤。点击「完成安装」即可访问首页，或进入 [创作台](http://127.0.0.1:4321/studio) 发布第一篇文章。新站默认从空内容库起步，不会带入作者个人资料或示例文章，默认分享图使用无署名的秋枫封面（`public/profile/autumn.png`）。

<details>
<summary>常见问题</summary>

- **刷新后要重新填写吗？** 提交完成前，表单草稿仅保存在当前页面内存中。若已通过口令验证且会话有效，刷新后会直接从第二步（个人资料）继续。
- **为什么没有进入安装向导？** 已有历史数据库、已完成安装，或显式开启预设（`SEED_PROFILE=true` / `SEED_DEMO=true`）的站点会自动跳过向导。日常修改昵称、头像和联系方式可直接在 `/studio` 完成，无需清空数据库。
- **验证口令后又退回第一步？** 请确认浏览器允许本站写入 Cookie，并全程使用同一域名或地址访问。本地 HTTP 调试时请勿开启 `COOKIE_SECURE=true`；正式 HTTPS 站点建议开启。
- **容器已启动但找不到初始口令文件？** 请先访问一次首页触发初始化，并确认未设置 `ADMIN_PASSWORD`。若此前已完成改密，请使用新口令登录 `/studio`。
</details>

---

<a id="core-features"></a>

## 设计与核心特性

### 1. 五幕滚动场景与宣纸模式

首页支持沿页面滚动推进五幕 WebGL2 场景，也可通过左侧场景导航或页脚链接直接跳转。晴空模式首次访问时展示花印与加载进度；同一标签页再次访问、通过场景锚点直达或系统开启「减少动态效果」时会自动跳过开场。

| 场景 | 入口 | 交互方式 |
| --- | --- | --- |
| 秋枫山坡 | `/#scene-hero` | 镜头对焦红枫，草叶随风摆动；点击搜索框或按 `⌘K` 检索全站内容。 |
| 万里晴空 | `/#scene-sky` | 标题文字贴合秋叶曲面翻转；点击「座右铭」展开站主寄语。 |
| 碧水锦鲤 | `/#scene-pond` | 轻触或划过水面激起涟漪并带动标题形变，附近锦鲤随之游散。 |
| 岸边信笺 | `/#scene-shore` | 信笺列出最近五篇文章；点击「编辑信笺」可在三维纸面上即时改写与排版。 |
| 桌面放映 | `/#scene-finale` | 点击中央复古显示器直接打字（手机竖屏自动拉近镜头），四块副屏悬停播放预览并可跳回前四幕。 |

- **即时预览与公开内容分离**：岸边信笺与复古显示器中的输入仅在当前页面预览（信笺超出纸面时只渲染第一页），刷新后恢复；正式公开内容统一由 `/studio` 管理。
- **自适应性能与无障碍降级**：顶部导航随滚动位置与背景明暗自动切换配色，移动端收起为底部菜单。直接以「宣纸」模式打开时仅加载纸纹背景，切入「晴空」时才按需请求 Three.js 与模型；窄屏设备优先加载小尺寸贴图，滚近天空与池塘时再分阶段初始化落叶与水波模拟。持续掉帧时自动下调渲染分辨率、景深与落叶数量；不支持 WebGL2 的环境自动回退至宣纸模式，开启系统减少动态效果时暂停环境动画与副屏短片。

### 2. 内容频道与阅读体验

- **首页 (`/`)**：首屏场景下方承接近期文稿、手记、来信、开源项目、四季时间线与年度笔耕热力图；点击首屏「直接阅读」可越过 3D 场景直达正文区。
- **文稿 (`/posts`、`/posts/[slug]`)**：支持分类筛选、置顶推荐、草稿预览与单篇访问暗语保护。正文页提供悬浮高亮目录（TOC）、顶部阅读进度条、服务端双主题代码高亮与一键复制、插图自动图注与灯箱放大、AI 核心导读卡、选中文字生成离线二维码宣纸金句卡、四维情绪印记及微信 / 支付宝双码赞赏。公开长文的阅读进度保存在本地浏览器（最多保留 40 篇，读至文末自动清除），文末根据标签、分类与正文关键词推荐最多三篇相关文章。
- **手记 (`/notes`)**：纵向时间流短记录，支持心情、天气、地点标记、仅自己可见的私密手记与无刷新点赞。
- **拾遗 (`/curations`) 与项目 (`/projects`)**：分别展示书影音、软硬件器物短评（含五档推荐度）以及开源项目的技术栈、仓库与文档链接。
- **邻里 (`/friends`)、时光 (`/timeline`) 与关于 (`/about`)**：支持访客在线投递友链申请、里程碑编年归档、站点统计面板与全站留言板。

### 3. `/studio` 在线创作台、全站检索与安全机制

- **免代码创作后台 (`/studio`)**：左侧分组导航，内置左右分栏实时预览 Markdown 编辑器、本地自动存稿恢复、剪贴板截图粘贴直传本地图床（`⌘V` / `Ctrl+V` 上传至 `/uploads/*`）、AI 一键提炼导读与英文别名、双预览头像上传、友链审核、作者认证身份回复评论、ICP / 公网安备号配置，以及 8 项前台交互模块开关。
- **全局检索、知识库问答与 SEO**：支持 `⌘K` 即时检索（高亮命中词并直达文稿、手记、拾遗、项目或友链条目）、基于站内公开内容的 AI 引用问答（`/api/ai`，兼容 OpenAI / DeepSeek / Moonshot / 本地 Ollama，未配置密钥时自动切换内置本地摘录引擎）以及 `/rss.xml` 订阅源。公开页面输出规范链接、Open Graph、Twitter Card 与 JSON-LD；草稿、暗语保护文章与后台不进入站点地图。
- **访客统计与隐私开关**：统计独立访客（UV）、总阅览量（PV）、今日来访、实时在线与访问来源明细（兼容受信任的 Cloudflare / Nginx 代理头）。后台可独立控制「记录访问足迹」与「前台公开访客统计条」；关闭记录后停止写入新明细与阅读计数，历史数据保留，详见站内 `/privacy`。
- **安全加固与在线归档**：零默认硬编码密码；口令经异步 `scrypt` 随机盐哈希与 `timingSafeEqual` 恒定时间比对，会话令牌经 `SHA-256` 二次哈希存储并启用 `HttpOnly + SameSite=Strict` Cookie；内置真实客户端 IP 连续输错 5 次封禁 15 分钟保护、全局 CSP 响应头、Markdown HTML 白名单净化与上传图片文件头（Magic Bytes）校验。后台支持通过 `/api/backup` 利用 SQLite `VACUUM INTO` 在线导出包含 `lumen.db`、标准 Frontmatter `.md` 文稿、手记归档与 `uploads/` 图床的 `.tar.gz` 压缩包。

---

<a id="architecture"></a>

## 项目架构

Astro 在服务端动态渲染页面。文章、站点设置与访客数据存储在 `data/lumen.db`，上传图片存放在 `data/uploads/`。数据库访问、浏览器交互与 WebGL 场景渲染分层维护：

```text
lumen-ink/
├── data/                     # 本地持久化数据与上传图床，由 Git 忽略
├── public/lettra/            # 场景素材与来源记录 LICENSE-JOYCO.txt
├── src/
│   ├── components/
│   │   ├── SiteHeader.astro  # 顶部导航与移动端菜单
│   │   ├── SiteFooter.astro  # 页脚与场景跳转
│   │   ├── SiteDialogs.astro # 全站搜索与知识库问答弹窗
│   │   ├── SceneCanvas.astro # WebGL 画布、按需加载与资源释放
│   │   ├── SceneLoader.astro # 首访花印加载层
│   │   ├── FolioEditor.astro # 岸边信笺编辑区与排版工具
│   │   ├── ReadingSheet.astro # 首页近期文章、手记与项目
│   │   └── studio/           # 创作台各管理面板与设置表单
│   ├── layouts/SiteLayout.astro
│   ├── lib/
│   │   ├── database/         # SQLite 连接、初始化、查询、写入、鉴权与预设
│   │   ├── scene/            # 五幕 3D 场景引擎与宣纸模式
│   │   ├── studio/           # 编辑器、分页、上传与后台交互
│   │   ├── ui/               # 导航、环境音效、弹窗与前台交互
│   │   ├── markdown.ts       # Markdown 渲染、代码高亮与净化
│   │   ├── validation.ts     # 输入与展示字段校验
│   │   ├── time.ts           # 时间格式化
│   │   └── http.ts           # 请求读取与代理连接判断
│   ├── pages/                # 页面与 API 文件路由（含首次安装页 setup.astro）
│   ├── styles/               # 全站主题与独立安装页样式
│   └── middleware.ts         # 安装引导拦截、请求校验与安全响应头
├── scripts/                  # 窄屏贴图生成、定时快照、完整性校验与恢复
├── tests/                    # 生产构建集成测试与 Playwright 浏览器测试
├── Dockerfile
├── compose.yaml
└── .github/workflows/site.yml
```

场景主入口位于 `src/lib/scene/engine.ts`：`journey.ts` 按章节实际尺寸计算滚动进度，`camera.ts` 与 `chapters.ts` 同步更新镜头轨迹与页面叠层；红枫、落叶、池塘、岸边与桌面终幕分别由 `canopy.ts`、`leaves.ts`、`pond.ts`、`shore.ts` 和 `finale.ts` 驱动，信笺排版与主屏打字由 `folio.ts` 和 `terminal.ts` 处理。

### 文件命名约定

- 组件与布局采用 PascalCase，例如 `SocialLinks.astro`、`SiteLayout.astro`。
- 工具模块与场景脚本采用小写加短横线命名，例如 `post-list.ts`、`monitor-preview.ts`。
- `src/pages/` 下的文件名直接决定公开路由，请保留 `index.astro`、`posts/[slug].astro`、`uploads/[filename].ts` 与 `rss.xml.ts` 的路径语义；调整 API 路由时需同步检查前后台调用方。
- 第三方解码器保持上游文件名，本地重命名的场景资源均在 `public/lettra/LICENSE-JOYCO.txt` 中记录原始来源。

---

<a id="local-dev"></a>

## 本地开发与预设

### 环境要求

- **Node.js**：建议使用 **24** 或 **26**（使用 22 系列时需 `>= 22.19.0` 以满足当前锁定的 `undici` 依赖）。项目直接调用 Node 内置的 `node:sqlite`，无需编译任何 C++ 原生扩展。

### 1. 本地启动

```bash
npm ci
npm run dev
```

打开 [http://localhost:4321/](http://localhost:4321/)，按 [首次安装向导](#first-install) 完成初始化。本地开发进程直接读写项目目录下的 `data/`。

<a id="site-presets"></a>

### 2. 初始内容与可选预设

首次创建数据库时，系统按环境变量决定初始化模式（Docker Compose 读取 `.env`，Node 直跑请在启动前注入环境变量）：

| 启动方式 | 环境变量配置 | 首次访问行为 |
| --- | --- | --- |
| 新建自己的站点（默认） | `SEED_PROFILE` 与 `SEED_DEMO` 均未设置或为 `false` | 进入三步安装向导，使用自己的资料与空白内容库 |
| 预览作者站点预设 | `SEED_PROFILE=true`、`SEED_DEMO=false` | 跳过向导，载入 Loong 的公开个人资料、项目、文章与时间线 |
| 功能演示与测试 | `SEED_DEMO=true` | 优先载入演示数据并跳过向导 |

预设开关仅在**首次建库**时生效。旧版 `.env` 可能带有 `SEED_PROFILE=true`，用其搭建新站前请留意核对。升级已有站点会完整保留既有资料、文章、口令与访问记录；重启服务、删空文章或事后修改预设变量均不会重新触发向导，安装完成后访问 `/setup` 会自动跳回首页。

预设数据位于 `src/lib/database/defaults.ts` 与 `src/lib/database/portfolio.ts`。通过向导安装的新站默认使用 `public/profile/autumn.png` 作为分享封面，Loong 预设与历史旧站沿用 `public/share.png`；如需自定义，替换对应的 `1200 × 630` 图片后重新构建即可。

### 3. 类型检查与测试

```bash
npm run check
npm test
npx playwright install chromium
npm run test:e2e
```

`npm test` 会先执行生产构建，两组测试均在临时目录中启动隔离的 SQLite 实例。本机已安装 Chrome 时也可运行 `PLAYWRIGHT_CHANNEL=chrome npm run test:e2e`。启动开发服与生产构建前会自动通过 Sharp 生成窄屏贴图。

---

<a id="production"></a>

## 生产运维与备份

### 1. 域名、反向代理与 Node 部署

正式上线前请核对公开联系方式与站点根域名。推荐在构建与运行阶段传入相同的 `SITE_URL`（优先级高于后台配置，同时用于生产构建的域名校验），上线后检查 `/sitemap.xml`、`/robots.txt` 与 `/rss.xml` 中的链接是否指向正式域名：

```bash
export SITE_URL=https://your-domain.com
npm run build
HOST=127.0.0.1 PORT=4321 npm start
```

前置反向代理需透传真实 `Host` 与协议头：使用 Nginx 时设置 `TRUST_PROXY=true`，并由可信代理覆盖 `X-Forwarded-For`、`X-Real-IP` 与 `X-Forwarded-Proto`；仅通过 Cloudflare 接入时可设 `TRUST_PROXY=cloudflare`。HTTPS 环境下建议设置 `COOKIE_SECURE=true`。Docker Compose 部署方式见文首 [Docker 快速部署](#docker-quickstart)。

<a id="backup-and-restore"></a>

### 2. 定时快照、校验与恢复

`npm start` 与 Docker Compose 默认在数据库就绪后生成首份快照，此后每 24 小时自动备份一次并保留最近 14 份（可通过 `BACKUP_INTERVAL_HOURS` 与 `BACKUP_KEEP` 调整，间隔设为 `0` 则关闭；`npm run dev` 不运行定时快照）。每份快照包含 SQLite 在线备份、`uploads/` 目录与 SHA-256 校验清单，仅在新快照校验通过后才轮换旧版本，手动快照独立保留：

```bash
npm run backup
# 将路径替换为上一条命令输出的快照目录
npm run backup:verify -- backups/manual-YYYY-MM-DDTHH-MM-SS-sssZ
npm run backup:restore -- backups/manual-YYYY-MM-DDTHH-MM-SS-sssZ backups/recovered
```

恢复命令只会写入尚不存在的新目录，自动校验表结构、SQLite 完整性与文件哈希，并清空恢复副本中的旧登录会话。确认无误后停服、妥善保留原目录，再将恢复目录切换为新的 `data/` 启动。Docker Compose 环境下可在上述命令前加上 `docker compose exec site`，并通过 `docker compose cp site:/app/backups ./backup-export` 将快照拷出宿主机。

快照内可能包含私密手记、暗语文章、API 密钥与访客记录，请严格限制访问权限并定期留存异机副本。初始临时口令文件不会打入快照，请单独保管管理员凭证。后台 `/api/backup` 导出的 `.tar.gz` 额外附带 Markdown 导出一份以便迁移阅读；命令行校验与恢复工具则针对带 `manifest.json` 的目录快照。

### 3. GitHub Actions 与镜像发布

推送到 `main` 或发起 Pull Request 时会自动执行类型检查、生产构建、集成测试、Playwright 浏览器测试及容器健康检查。手动触发 `Site` 工作流默认仅执行 `verify`；仅当在 `main` 分支手动选择 `publish` 或 `deploy` 时，才会将通过测试的镜像推送至 GHCR（标签为完整提交哈希）。

发布生产环境前，请在仓库变量中配置 `SITE_URL` 并确认场景素材的使用范围。选择 `deploy` 时会调用 `production` 环境与带 `lumen-deploy` 标签的 Linux x64 自托管运行器：目标主机需安装 Docker Compose 并将配置置于 `/srv/lumen-ink/.env`，部署固定使用项目名 `lumen-ink` 并等待健康检查通过（若此前使用过其他 Compose 项目名，请先核对原数据卷名称）。如需回滚版本，可将 `LUMEN_IMAGE` 指向上一版镜像哈希后执行 `docker compose -p lumen-ink up --no-build --wait`。

---

## 开源协议与致谢

首页三维场景设计参考自 [Lettra](https://lettra.dev/)。第三方模型、纹理、音效与副屏短片的来源说明见 [LICENSE-JOYCO.txt](./public/lettra/LICENSE-JOYCO.txt)；演示素材的再分发授权尚未逐一核实，公开发布或商用前请自行确认使用范围或替换相关素材。

本项目代码基于 **[GNU Affero General Public License v3.0 (AGPL-3.0)](./LICENSE)** 开源。你可以自由学习、研究与修改源码；若将修改后的版本用于提供网络服务或再次分发，须同样以 AGPL-3.0 协议公开完整源码并保留原始版权声明。

Copyright © 2026 [Loong](https://github.com/Loong1996)
