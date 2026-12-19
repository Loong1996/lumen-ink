<div align="center">

# Lumen Ink · 微明笔墨

_以微光探新知，留余白载笔墨。_

一套可以自己部署的个人网站。用 Markdown 写文章，记录近况，展示项目。默认主题「烟岚渡」带你走进七幕水墨山水。<br />
由 [Loong（龙小江）](https://github.com/Loong1996) 开发和自用。新站默认空库，图中展示的是作者预设。

[快速建站](#docker-quickstart) · [试用作者预设](#site-presets) · [创作台](./docs/studio.md) · [主题中心](./docs/themes.md) · [部署与升级](./docs/deployment.md) · [备份恢复](./docs/backup.md) · [English](./README.en.md)

<img src="./docs/screenshots/ink-home.webp" alt="默认主题烟岚渡，迎客松下有一叶渔舟，江对岸是石桥、山寺与远峰" width="100%" />

</div>

<a id="docker-quickstart"></a>

## 用 Docker 建站

安装 Git、Docker 和 Docker Compose 插件。在终端中运行以下命令。

```bash
git clone https://github.com/Loong1996/lumen-ink.git
cd lumen-ink
cp .env.example .env
docker compose up -d --build --wait
```

打开 [本机首页](http://127.0.0.1:4321/)，首次建站会进入安装向导。默认只监听本机，部署在服务器上时请参考[远程访问与反向代理](./docs/deployment.md#remote)。

**只想发布宣纸阅读版？** 在构建前将 `.env` 中的 `LUMEN_PAPER_ONLY` 设为 `true`。该版本保留创作台和内容功能，排除第三方演示素材。默认完整版的素材来源和待核实事项见[素材清单](./docs/assets.md)。

<a id="first-install"></a>

### 首次安装

1. 在项目目录运行 `docker compose exec site cat data/INITIAL_ADMIN_PASSWORD.txt`，将最后一行填入向导。若设置了 `ADMIN_PASSWORD`，直接使用该口令。
2. 填写昵称。头像、介绍和邮箱可选，**邮箱会公开展示**。
3. 填写站名，选择首页主题。完整版默认使用「烟岚渡」，也可选择「晴空」或「宣纸」。域名可以稍后设置。使用临时口令时请设置新口令，完成后打开[创作台](http://127.0.0.1:4321/studio)写第一篇文章。

新站默认关闭访客留言、点赞、友链申请、访客统计、公开问答和赞赏。可在「站点设置 → 功能开关」按需开启。升级已有站点时保留旧开关，请先看[升级提示](./CHANGELOG.md)。

<details>
<summary>查看安装向导和常见问题</summary>

![新站安装向导中的初始口令验证](./docs/screenshots/setup.webp)

- 找不到临时口令文件时，先访问首页，确认没有设置 `ADMIN_PASSWORD`。已改密的站点使用新口令。
- 验证后又回到第一步时，请允许 Cookie，全程使用同一域名。本地 HTTP 调试时请勿启用 `COOKIE_SECURE=true`。
- 刷新会丢失当前表单输入。验证会话仍有效时，从个人资料步骤继续。
- 已安装、从旧版升级或使用预设的站点会跳过向导。日常修改请用「站点设置」，无需重置数据卷。

</details>

<a id="site-presets"></a>

### 先试用作者预设

已克隆项目后，在项目目录运行下方命令。示例使用独立的项目名、镜像、端口和数据卷，适合在本机与正式站并行体验。请在没有导出生产凭据的终端运行。

```bash
PORT=4322 SEED_PROFILE=true SEED_DEMO=false LUMEN_IMAGE=lumen-ink:preview \
  docker compose -p lumen-preview --env-file .env.example up -d --build --wait
```

访问 [作者预设](http://127.0.0.1:4322/) 或 [直接阅读](http://127.0.0.1:4322/#ink-reading)。体验创作台时，用 `docker compose -p lumen-preview --env-file .env.example exec site cat data/INITIAL_ADMIN_PASSWORD.txt` 读取**预览站**的口令。结束时运行 `docker compose -p lumen-preview --env-file .env.example down`，预览数据卷会保留。

预设只在首次建库时生效。设置 `SEED_DEMO=true` 可加载功能演示数据，优先于 `SEED_PROFILE`。已有站点更改这两个值不会覆盖内容。

<a id="core-features"></a>

## 从阅读到写作

| 读者视角 | 站长视角 |
| --- | --- |
| ![宣纸首页将作者介绍和近期文章并排展示](./docs/screenshots/washi.webp) | ![创作台的编辑区和文稿列表](./docs/screenshots/studio.webp) |
| 宣纸首页直接列出近期文章。文章内页无需下载 3D 引擎。 | 桌面并排编辑和管理文稿。手机用顶部「列表」切换，正文就在首屏。 |

- **写作**　粘贴图片、实时预览、按文章自动存稿。保存草稿和公开发布分开操作，发生版本冲突时保留本地内容。详见[草稿与发布](./docs/studio.md#drafts)。
- **内容与互动**　管理文稿、手记、拾遗、项目和时光轴。访客留言先审核后展示，举报与申诉有独立入口。九类站点设置分开保存。
- **广告与代码**　支持自营图文、Google AdSense 和百度联盟。可在 13 个位置按页面、路径和时间插入 HTML 或脚本。统计与第三方广告分别征求同意。详见[广告和埋点手册](./docs/advertising.md)。
- **阅读**　支持目录、阅读进度、代码高亮、图片灯箱、金句卡片、站内搜索、相关推荐、RSS 和站点地图。AI 问答和文章提炼可选，未配置服务密钥时使用本地摘录。

<details>
<summary>展开「晴空」主题的五幕漫游、夜间模式和手机端预览</summary>

| 星夜首页 | 第二幕 · 叶面寄语 |
| --- | --- |
| ![星夜枫树](./docs/screenshots/hero-dark.webp) | ![旋转的秋叶](./docs/screenshots/sky-light.webp) |
| **第三幕 · 锦鲤池** | **第四幕 · 岸边信笺** |
| ![划过水面激起涟漪](./docs/screenshots/pond-light.webp) | ![信笺可临时编辑](./docs/screenshots/shore-light.webp) |
| **近期笔墨** | **第五幕 · 桌面放映** |
| ![岸边的阅读区](./docs/screenshots/portal-light.webp) | ![复古显示器可以输入文字或返回前几幕](./docs/screenshots/desk-light.webp) |

信笺和显示器里的输入仅在当前页面预览。正式内容由创作台发布。开启「减少动态效果」或省流量模式后，未明确选择过场景的访客默认进入宣纸阅读。也可以在加载时点击「跳过开场，直接阅读」。

[查看手机编辑、菜单和设置截图](./docs/studio.md#mobile)

</details>

<a id="themes"></a>

## 换一套主题

完整版默认使用「烟岚渡」，纯宣纸版默认使用「宣纸」。在「创作台 → 外观管理」预览和切换主题，文章、评论和网址保持不变。每个主题有独立的颜色、菜单与排版设置。

| 晴空 · 五幕漫游 | 宣纸 · 轻量阅读 |
| --- | --- |
| ![晴空首页](./docs/screenshots/hero-light.webp) | ![宣纸首页](./public/themes/washi.webp) |
| **山间集 · 双栏杂志** | **简素 · 时间目录** |
| ![山间集首页](./public/themes/folio.webp) | ![简素首页](./public/themes/minimal.webp) |

### 烟岚渡 · 三维水墨长卷

从松下出发，撑篙看荷，投饵观鱼。穿过细雨中的石桥，登上右岸钟亭撞钟，循瀑布升到峰顶，把心愿写上天灯。回到书斋，透过圆窗回望那棵峰顶松，亲手写画、钤印，保存为 PNG。七幕可自由切换，也可用约 84 秒自动游览。点「直接阅读」可随时跳到正文。[七幕操作与题字](./docs/themes.md#ink)

| 江上晨光 | 山寺夜灯 |
| --- | --- |
| ![烟岚渡首页，竖排题字、朱日与迎客松](./public/themes/ink.webp) | ![夜色下的烟岚渡，檐下亮起灯火](./docs/screenshots/ink-dark.webp) |

### 安装与开发

- **站长**　[下载潮汐手记 ZIP](./examples/themes/tidal-notes-1.0.0.zip)，在「安装主题」里上传，先预览再启用。支持更新、回退和设置导出。[使用与恢复](./docs/themes.md)
- **主题作者**　运行 `npm run theme:create -- my-theme` 制作免重建安装的主题包。需要自定义 Astro 组件时，用 `npm run theme:source -- dev-almanac` 创建源码主题。[主题包规范](./docs/theme-packages.md) · [源码接口](./docs/themes.md#source)

<a id="local-dev"></a>
<a id="architecture"></a>

## 本地开发

推荐 Node.js 24，支持 26。使用 22 系列时请至少安装 22.19.0。项目使用 Astro 5 SSR、Tailwind CSS v4、Three.js 与 Node 内置 SQLite，无需外部数据库。

```bash
npm ci
npm run dev
```

打开 [localhost:4321](http://localhost:4321/)。本地进程使用项目的 `data/`，与 Compose 数据卷独立。初始口令见 `data/INITIAL_ADMIN_PASSWORD.txt`。[开发指南](./docs/development.md)包含项目结构、两种构建、测试和贡献说明。

<a id="production"></a>
<a id="backup-and-restore"></a>

## 上线和维护

- [中国大陆上线核对](./docs/launch.md)　核对备案展示、可信身份网关、隐私请求、日志、公开问答与广告档案。
- [广告与自定义代码](./docs/advertising.md)　配置广告、插入代码、监听事件，或在脚本异常时[紧急停用](./docs/advertising.md#recovery)。跨站友链互推列在[待办](./docs/roadmap.md)。
- [部署、升级与回滚](./docs/deployment.md)　配置域名、HTTPS、反向代理、Node 服务或 GitHub Actions。
- [备份与恢复](./docs/backup.md)　默认每 24 小时生成自动快照，保留最近 14 份。请妥善保存 `site-data` 和 `site-backups` 卷，避免执行 `docker compose down -v`。
- [AI 密钥管理](./docs/backup.md#ai-keys)　升级前先备份，另存 `AI_SECRET_KEY` 或 `data/ai-secret.key`。**完整备份包未整体加密**，旧备份可能包含明文服务密钥。
- [更新记录](./CHANGELOG.md)　查看近期变更与升级注意事项。

## 许可与致谢

项目代码采用 [AGPL-3.0-only](./LICENSE)。晴空主题的三维场景参考 [JOYCO Studio 的 Lettra](https://lettra.dev/)。第三方素材、解码器与作者资料的使用说明见[素材清单](./docs/assets.md)。

Copyright © 2026 [Loong](https://github.com/Loong1996)
