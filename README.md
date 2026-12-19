<div align="center">

# Lumen Ink · 微明笔墨

_以微光探新知，留余白载笔墨。_

一套可以自己部署的个人网站。用 Markdown 写文章，记录近况，展示项目，在枫树下或宣纸上阅读。<br />
由 [Loong（龙小江）](https://github.com/Loong1996) 开发和自用。新站默认空库，图中展示的是作者预设。

[快速建站](#docker-quickstart) · [试用作者预设](#site-presets) · [创作台](./docs/studio.md) · [部署与升级](./docs/deployment.md) · [备份恢复](./docs/backup.md) · [English](./README.en.md)

<img src="./docs/screenshots/hero-light.webp" alt="作者站点的晴空首页，左侧为秋枫山坡，右侧为介绍、项目和搜索入口" width="100%" />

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
3. 填写站名，选择首页样式。域名可以稍后设置。使用临时口令时请设置新口令，完成后打开[创作台](http://127.0.0.1:4321/studio)写第一篇文章。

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

访问 [作者预设](http://127.0.0.1:4322/) 或 [直接阅读](http://127.0.0.1:4322/#scene-sheet)。体验创作台时，用 `docker compose -p lumen-preview --env-file .env.example exec site cat data/INITIAL_ADMIN_PASSWORD.txt` 读取**预览站**的口令。结束时运行 `docker compose -p lumen-preview --env-file .env.example down`，预览数据卷会保留。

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
<summary>展开五幕漫游、夜间模式和手机端预览</summary>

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

项目代码采用 [AGPL-3.0-only](./LICENSE)。三维场景参考 [JOYCO Studio 的 Lettra](https://lettra.dev/)。第三方素材、解码器与作者资料的使用说明见[素材清单](./docs/assets.md)。

Copyright © 2026 [Loong](https://github.com/Loong1996)
