# 部署、升级与回滚

[返回首页](../README.md) · [首次安装](../README.md#first-install) · [远程访问](#remote) · [升级](#upgrade) · [备份恢复](./backup.md) · [GitHub Actions](#actions)

Lumen Ink 是单站点的 Node.js 服务，需要长期可写的本地存储。数据库和上传图片位于同一个数据目录。静态文件托管无法单独运行创作台、SQLite 和 API。

正式开放前请读[中国大陆上线清单](./launch.md)。如有外部代码或投放计划，请同时核对[广告与代码注入](./advertising.md)。`COMMENT_GATEWAY_TOKEN` 供已经部署的可信身份网关使用，`LUMEN_DISABLE_EXTENSIONS=true` 可紧急暂停投放。

## 先选构建版本

| 构建方式 | 适合的用途 | 如何选择 |
| --- | --- | --- |
| 完整版 | 默认展示烟岚渡七幕水墨长卷，也可选晴空五幕漫游或静态主题 | `LUMEN_PAPER_ONLY=false`，默认 |
| 纯宣纸版 | 只需要阅读、写作与互动，希望排除演示场景素材 | `LUMEN_PAPER_ONLY=true` |

这个选项在构建时生效。切换版本请重新构建镜像或重新执行 `npm run build`。在完整版中启用「宣纸」会切换前台主题，构建产物仍包含全部场景素材。两种构建共用数据库格式，详见[素材和分发说明](./assets.md)。

主题包在部署后通过创作台安装，随数据库持久化，无需额外挂载。源码主题从 `src/themes/developer/` 构建，请在构建镜像前加入审查过的组件和资源。主题异常时可用 `LUMEN_SAFE_THEME=true` 重新创建容器，详见[主题故障恢复](./themes.md#recovery)。此开关不改变广告或注入脚本的运行设置。

## Docker Compose

首次部署见[快速建站](../README.md#docker-quickstart)。已经有 `.env` 的站点请保留原配置，按需补充[配置模板](../.env.example)的新字段。

```bash
docker compose config --quiet
docker compose up -d --build --wait
docker compose ps
docker compose logs --tail 30 site
```

默认只将容器内的 4321 端口映射到宿主机的 `127.0.0.1:4321`。`BIND_IP` 和 `PORT` 调整宿主机上的监听地址与端口。镜像默认以非 root 用户启动，健康检查读取 `/rss.xml`，因此未完成安装时也能通过检查。

| 命名卷 | 容器路径 | 保存内容 |
| --- | --- | --- |
| `site-data` | `/app/data` | SQLite、上传图片，以及在本地生成的主密钥文件 |
| `site-backups` | `/app/backups` | 校验通过的自动和手动快照 |

卷的实际名称通常带有项目名前缀。移动目录或修改 `-p`、`COMPOSE_PROJECT_NAME` 前，请核对原项目和数据卷。新卷会显示空站安装向导。如果升级后意外回到安装页，先停下核对卷名，不要重复初始化。参见 [Compose 项目名](https://docs.docker.com/compose/how-tos/project-name/)和[环境变量优先级](https://docs.docker.com/compose/how-tos/environment-variables/variable-interpolation/)。

<a id="remote"></a>

## 远程访问与反向代理

仅需从个人电脑访问远程机器上的本地服务时，可以临时建立 SSH 端口转发。将下方主机名替换成自己的服务器，在个人电脑执行。

```bash
ssh -N -L 14321:127.0.0.1:4321 user@your-server
```

保持终端打开，在本机访问 [127.0.0.1:14321](http://127.0.0.1:14321/)。这种本地 HTTP 用法适合尚未启用安全 Cookie 的初装阶段。正式站点通过 HTTPS 登录。

### HTTPS 与 Nginx

下面假设 Nginx 与站点运行在同一台宿主机，Nginx 负责 TLS，且直接接收访客请求。配置 DNS 和证书后，在构建前将以下字段写入 `.env`，域名须替换为实际根地址。

```dotenv
SITE_URL=https://blog.example.org
BIND_IP=127.0.0.1
PORT=4321
TRUST_PROXY=true
COOKIE_SECURE=true
```

将下方片段放入该域名已有的 HTTPS `server` 块。代理应覆盖客户端传来的相关头。上传单张图片最多 10 MB，需要给表单边界留出空间。

```nginx
location / {
    client_max_body_size 11m;
    proxy_pass http://127.0.0.1:4321;
    proxy_set_header Host $host;
    proxy_set_header X-Real-IP $remote_addr;
    proxy_set_header X-Forwarded-For $remote_addr;
    proxy_set_header X-Forwarded-Proto $scheme;
}
```

使用 `nginx -t` 检查配置，按服务器的服务管理方式重新加载 Nginx。请勿让共享缓存覆盖应用返回的 `private, no-store`。公开 HTML 也会根据 Cookie 和隐私偏好返回不同的脚本、广告与安全策略。静态资源可以独立缓存。参考 [Nginx 代理头](https://nginx.org/en/docs/http/ngx_http_proxy_module.html#proxy_set_header)和[请求体大小](https://nginx.org/en/docs/http/ngx_http_core_module.html#client_max_body_size)。

- 无代理时留空 `TRUST_PROXY`。只有受信任的代理能连接源站并可靠覆盖相关请求头时，才启用代理识别。
- 仅接收来自已验证 Cloudflare 连接的源站，可使用 `TRUST_PROXY=cloudflare`。若还有其他中间代理，请按实际拓扑配置来源识别。参见 [Cloudflare 的请求头说明](https://developers.cloudflare.com/fundamentals/reference/http-headers/#cf-connecting-ip)。
- `SITE_URL` 同时提供构建阶段的域名配置和运行时的规范地址，优先于后台设置。正式改域名后请重新构建并启动。检查 `/sitemap.xml`、`/robots.txt`、`/rss.xml` 和网页分享图是否使用新域名。
- 初次建站可选 `ADMIN_PASSWORD`。设置后后台无法修改管理口令，需要在部署环境中更新并重新创建容器。未设置时使用向导生成的初始口令。

## 直接运行 Node.js

推荐 Node.js 24，部署机器需要可写目录以及支持 gzip 的 `tar` 命令。以下命令从项目根目录执行。若前方有 HTTPS 反代，请同时注入前一节对应的代理与 Cookie 配置。

```bash
npm ci
export SITE_URL=https://blog.example.org
export LUMEN_PAPER_ONLY=true
npm run build
HOST=127.0.0.1 PORT=4321 npm start
```

Node 服务请由进程管理器注入运行时环境变量并保持工作目录一致。`npm start` 会加载定时备份模块。`npm run preview` 仅供本地预览。若保留构建期的 `.env`，不要假定 `npm start` 自动加载其中的管理口令等运行时配置。

<a id="upgrade"></a>

## 升级与回滚

1. 先记下版本号、项目名、卷名和配置文件位置。执行[备份校验](./backup.md#restore)并保留异机副本。已有 AI 服务密钥的站点请先读[升级与丢钥说明](./backup.md#ai-keys)。
2. 拉取目标版本。直接跟踪 `main` 且工作区干净时，可运行 `git pull --ff-only`。有自定义修改时先合并并测试。
3. 保留原来的 `.env` 和数据卷。Compose 执行 `docker compose up -d --build --wait`，Node 重新安装依赖、构建并重启。首次加载会补齐新字段并尝试迁移旧版 AI 密钥。
4. 使用原口令登录，检查文章和上传图片，保存一篇测试草稿，确认它没有进入 RSS。检查 AI 服务状态，若新生成了 `data/ai-secret.key`，请立即单独保管该文件。
5. 旧版无法识别待审、已拒绝或撤回状态，不要直接用旧程序对外运行新版数据库。回滚时先限制访问，关闭留言和访问记录，优先在新卷恢复升级前的已验证快照，核对无误后再开放。早期版本无法读取新版 AI 密文。必要时按[新卷恢复](./backup.md#docker-restore)还原升级前的快照，保留当前卷，避免覆盖升级后的写作成果。

<a id="actions"></a>

## GitHub Actions 与镜像

[Site 工作流](../.github/workflows/site.yml)在向 `main` 推送或创建拉取请求时执行检查。自动验证不会推送镜像。手动运行时，默认操作是 `verify`。

| 操作 | 结果 |
| --- | --- |
| `verify` | 校验文档、类型、完整版构建和测试、纯宣纸构建和测试、Compose 配置以及容器启动 |
| `publish` | 在 `main` 分支将通过验证的镜像推送到 GHCR，使用完整提交哈希作为标签 |
| `deploy` | 在发布后，将相同的镜像部署到 `production` 环境并等待健康检查 |

仓库变量 `SITE_URL` 用于构建与部署。仓库变量 `LUMEN_PAPER_ONLY=true` 让镜像使用纯宣纸构建。未设置时制作完整版镜像，发布前请检查[素材清单](./assets.md)。已构建的镜像不能靠运行时参数切换版本。

部署需要有 `lumen-deploy` 标签的 Linux x64 自托管运行器、Docker Compose 和 `/srv/lumen-ink/.env`。工作流使用固定项目名 `lumen-ink`。已配置仓库认证且备有上一版镜像时，可在含有当前 Compose 文件的目录中切回上一版。

```bash
export LUMEN_IMAGE=ghcr.io/your-account/lumen-ink:previous-commit-sha
docker pull "$LUMEN_IMAGE"
docker compose -p lumen-ink --env-file /srv/lumen-ink/.env up -d --no-build --wait
```
