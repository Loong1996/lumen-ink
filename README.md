<div align="center">

# Lumen Ink · 微明笔墨

_以微光探新知，留余白载笔墨。_

一套融合 **Lettra 电影级四幕 3D 意境世界（秋枫山坡 · 万里晴空 · 碧水锦鲤池 · 池面浮笺）** 与 **手工宣纸余白美学** 的全栈动态个人网站系统。  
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
      <img src="./docs/screenshots/portal-light.png" width="100%" alt="碧水锦鲤池与池面漂浮信笺门户" />
      <p align="center"><sub>向下漫游潜入 3D 锦鲤池与池面漂浮纸页门户</sub></p>
    </td>
  </tr>
</table>

</div>

---

## ✨ 设计与核心特性

### 1. 四幕 3D 电影级滚屏世界与双意境切换
- **四幕连续 3D 镜头叙事 (`LettraSceneCanvas` + `lettra-engine.ts`)**：基于 Three.js WebGL2 还原 `lettra.dev`（MIT License © JOYCO）原版 3D 场景与着色器——第一幕**秋枫山坡**（3D 红枫树干与 8×7 彩绘叶簇图集、15 块 3D 岩石、三维高度场秋草坡与随风立体翻滚的红枫落叶），第二幕**万里晴空**（3D 巨幅曲率叶脉特写与百叶迎风掠过），第三幕**碧水锦鲤池**（GPU Ping-Pong 二维波动方程实时水波纹、Voronoi 青瓷水光焦散、5 尾骨骼动画游动 3D 锦鲤与漂浮白梅 + `sheet-paper.webp` 池面浮笺），第四幕**墨印巨字页脚**（`#111111` 曜石底、斜体 `Roboto Serif` 巨幅签名与四瓣木刻花印）。
- **液态桥接自适应胶囊顶栏 + 原版双轨自然白噪音**：居中悬浮三段式连接胶囊栏，在首屏晴空上呈现莹白折射毛玻璃态，滚入深处自动平滑切换为曜石黑胶囊；点击 `|||` 开启原版林间风声与环境配乐，轻点锦鲤池面即荡开真实涟漪与水滴声效。
- **「晴空 / 宣纸」双意境与白昼 / 星夜自适应**：顶栏与 `/studio` 后台均支持一键切换 **3D 晴空秋叶 (`sky`)** 与 **传统手工宣纸 (`washi`)** 两种气质。
- **移动端一体式变形胶囊导航**：窄屏底部常驻圆润胶囊栏，点击 `≡` 时卡片在按钮正上方丝滑展开完整导航抽屉。

### 2. 六大门户频道与沉浸阅读
- **首页 (`/`)**：满屏个人品牌封面 + 双栏笔墨/碎念/来信 + 造物实验矩阵 + 四季时间线与**年度笔耕热力图 (`WritingHeatmap`)**。
- **文稿 (`/posts` & `/posts/[slug]`)**：支持分类筛选、置顶推荐、草稿箱预览、**单篇访问暗语保护**、**✦ AI 核心导读提要卡**、**右侧悬浮高亮「目次」(TOC)**、**顶部 2px 墨迹阅读进度条**、**服务端双色语法高亮 + 语言顶栏一键复制**、**插图自动图注与点击灯箱放大 (Lightbox)**、**选中文字一键生成带离线二维码的高清宣纸金句分享卡**、**文末上一篇/下一篇导览**、**四维情绪印记**以及**微信 / 支付宝双码赞赏展台**。
- **手记 (`/notes`)**：记录日常状态与片刻思考的纵向时间流，支持心情、天气、地点标记、**仅自己可见私密手记**与无刷新点赞。
- **拾遗 (`/curations`)**：书影音（书籍 / 剧集 / 唱片）与生产力硬件软件装备橱窗，支持五点推荐度与短评。
- **造物 (`/projects`)**：展示独立开发作品与公开实验（`RUNNING` / `LAB` / `SHIPPED`）。
- **邻里 (`/friends`) & 时光 (`/timeline`) & 关于 (`/about`)**：支持**访客在线自助投递友链申请**、里程碑编年归档、站点统计面板与全站留言板。

### 3. 全栈动态能力与 `/studio` 在线创作台
- **免代码左侧栏 Web 创作后台 (`/studio`)**：采用左侧分组垂直导航布局，支持浏览器直接撰写/编辑 Markdown 文稿（含**左右分栏实时预览、本地防丢自动存稿恢复、✦ AI 一键提炼导读与英文别名、单篇阅读暗语、草稿箱、实时检索与自动分页**）、可视化头像双预览上传、发公开/私密手记、管拾遗、一键审核友链、直接以「作者」认证身份回复评论、配置 **ICP 备案号 / 公网安备号**，以及 **6 项全站交互模块一键总开关**。
- **一键全站热备打包导出 (`/api/backup`)**：利用 SQLite `VACUUM INTO` 在线一致性快照技术，一键将 `lumen.db`、全量标准 YAML Frontmatter `.md` 文稿源文件、手记归档与 `uploads/` 图床打包为 `.tar.gz` 下载到本地。
- **剪贴板截图粘贴直传图床**：在后台编辑器中直接按 `⌘V` / `Ctrl+V` 粘贴截图，自动上传至本地持久化图床 (`/uploads/*`) 并插入 Markdown 图片语法。
- **多维访客统计与 IP 足迹审计**：精准统计 **独立访客 (UV)**、**总计阅览 (PV)**、**今日来访** 与 **实时在线人数**；后台专属「👣 访客 IP 与足迹」面板记录真实客户端 IP（兼容 Cloudflare / Nginx 反向代理头）、国家/网络归属、系统浏览器环境、访问路径与外部来源 (`Referer`)。
- **生产级后台与全站安全加固**：零默认硬编码口令（首次启动自动生成密码学随机口令写入本地受保护文件，修改后自动销毁），口令采用异步 `scrypt` 随机盐单向哈希 + `timingSafeEqual` 恒定时间比对；会话令牌经 `SHA-256` 二次哈希存储，Cookie 启用 `HttpOnly + SameSite=Strict`；内置受控代理链的**真实客户端 IP 连续输错 5 次自动封禁 15 分钟**防暴力破解保护、全局 CSP 安全头、Markdown HTML 白名单净化与上传图片二进制文件头（Magic Bytes）校验。
- **全局 `⌘K` 即时检索 + 站内知识库 AI 引用问答 (`/api/ai`) & `/rss.xml` 订阅源**（兼容 OpenAI / DeepSeek / Moonshot / 本地 Ollama，未配 Key 时自动启用内置本地摘录引擎）。

---

## 🗂️ 项目架构

采用极简清爽的**全栈单体 SSR 架构**，无任何繁琐的第三方 ORM 或外部云数据库绑定：

```text
lumen-ink/
├── data/                        # [Git 忽略] 运行时自动生成的持久化数据目录（备份全站只需复制此目录）
│   ├── lumen.db                 # Node 原生 SQLite 单文件数据库
│   └── uploads/                 # 后台粘贴与上传的图片资源
├── public/
│   └── lettra/                  # 本地化 Lettra MIT 3D 模型(GLB/Draco)、彩绘贴图(WebP)与自然环境音效
├── src/
│   ├── middleware.ts            # 全局安全中间件（CSP、防点击劫持、Origin 防护、请求体积限制）
│   ├── lib/
│   │   ├── db.ts                # 数据库 Schema、Markdown 净化解析、受控 IP 提取、异步 scrypt 鉴权
│   │   ├── http.ts              # 流式请求体积上限读取与安全连接判定
│   │   ├── lettra-data.ts       # 三维山坡高度场、树冠剪影掩码、岩石坐标与图集元数据
│   │   └── lettra-engine.ts     # Three.js WebGL2 四幕场景引擎与 GPU 二维水波纹物理模拟
│   ├── styles/
│   │   └── lumen.css            # 液态玻璃胶囊折射阴影、Roboto Serif 字体与双色阶 Token
│   ├── layouts/
│   │   └── LumenLayout.astro    # 全局外壳（自适应连接胶囊顶栏、原版环境音效引擎、⌘K 问答、墨印巨字页脚）
│   ├── components/
│   │   ├── LettraSceneCanvas.astro # 三层 3D WebGL2 + 宣纸切换画布挂载组件
│   │   ├── WritingHeatmap.astro    # 年度笔耕热力图组件
│   │   └── CommentSection.astro    # 楼中楼评论、快捷表情与防刷点赞组件
│   └── pages/
│       ├── index.astro          # 门户首页
│       ├── posts/               # 文稿目录页与长文沉浸阅读页 ([slug].astro)
│       ├── notes.astro          # 手记与思考频道
│       ├── curations.astro      # 拾遗（书影音与器物）频道
│       ├── projects.astro       # 造物与公开实验室频道
│       ├── friends.astro        # 邻里友链与自助申请页
│       ├── timeline.astro       # 时光纪事与编年归档页
│       ├── about.astro          # 关于与全站留言板
│       ├── studio.astro         # 在线创作与系统管理后台
│       ├── rss.xml.ts           # RSS 2.0 动态订阅源
│       ├── uploads/[filename].ts# 上传图片静态分发路由
│       └── api/                 # 后端接口 (studio / stats / like / comments / search / upload / friends)
├── astro.config.mjs
├── .env.example
└── package.json
```

---

## 🚀 快速开始

### 环境要求
- **Node.js** `>= 22.5.0`（使用了 Node 官方原生内置的 `node:sqlite` 模块，无需编译任何 C++ 原生插件）

### 1. 安装依赖与本地启动

```bash
npm install
npm run dev
```

启动后访问：
- **门户前台**：`http://127.0.0.1:4321`
- **在线创作台**：`http://127.0.0.1:4321/studio`（首次启动无任何硬编码默认密码，系统会自动生成随机强口令并保存在本地 `data/INITIAL_ADMIN_PASSWORD.txt` 中；登录后前往「状态、备案与安全设置」底部修改为专属强口令，该临时文件即自动销毁）

### 2. 类型检查与生产环境部署

```bash
# 运行全量 Astro + TypeScript 静态类型检查
npm run check

# 构建服务端与客户端产物至 dist/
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

本项目基于 **[GNU Affero General Public License v3.0 (AGPL-3.0)](./LICENSE)** 开源。  
你可以自由学习、研究与修改源码；若将修改后的版本部署提供网络服务或分发，须同样以 AGPL-3.0 协议完整公开源码并保留原始版权声明。

Copyright © 2026 [Loong](https://github.com/Loong1996)
