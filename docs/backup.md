# 备份、恢复与 AI 密钥

[返回项目首页](../README.md) · [备份方式](#formats) · [密钥保管](#ai-keys) · [校验与恢复](#restore) · [Docker 换卷](#docker-restore)

**升级、换机或回滚前，先创建并校验一份新备份。** 恢复时保留原数据，确认新副本能登录、能读文章、图片正常后再切换。请勿运行 `docker compose down -v`，它会删除项目的数据卷。

<a id="formats"></a>

## 选哪种备份

| 使用场景 | 操作 | 结果 |
| --- | --- | --- |
| 日常自动备份 | 通过 `npm start` 或 Docker Compose 运行 | `backups/auto-…/`，默认每 24 小时一次，保留最近 14 份 |
| 升级前留档 | 执行 `npm run backup`，容器内使用 `docker compose exec site npm run backup` | `backups/manual-…/`，手动快照独立保留 |
| 下载到个人电脑 | 在创作台打开「站点设置 → 安全与备份 → 下载备份包」 | `.tar.gz` 归档，附 Markdown 文稿、手记和结构化元数据 |

三种方式共用一套 SQLite 在线备份和校验逻辑。快照包含 `lumen.db`、`uploads/` 与 `manifest.json`。新版创作台归档把这三项放在 `lumen-ink-backup/data/`，解压后即可使用同一套命令行工具校验和恢复。校验范围为数据库及上传文件，归档中的 Markdown 与 `metadata.json` 供阅读、迁移时参考。通过 Node 直接部署时，请确保系统的 `tar` 命令支持 gzip 压缩。

- 数据库就绪后，生产进程会检查最近一次自动快照，找不到清单文件或已过间隔时生成新快照。新快照通过校验后才轮换旧版本。开发服务器 `npm run dev` 和 `npm run preview` 不执行定时备份。
- `BACKUP_INTERVAL_HOURS=0` 关闭定时备份，`BACKUP_KEEP` 应为正整数。Node 直跑可通过 `BACKUP_DIR` 更改保存位置，路径须在 `data/` 之外。默认 Compose 将 `/app/data` 和 `/app/backups` 分别挂载到 `site-data`、`site-backups` 两个卷。
- 只有已提交到服务端的内容能进入备份。浏览器本地存稿、`.env`、初始管理口令文件、AI 主密钥和登录会话均不随新版备份导出。另行保存管理凭据、配置和密钥。
- SQLite 快照包含已安装的主题清单、图片、独立设置、启用状态和上一版回退数据。请另行保存源码主题与自定义的 `public/` 资源。目标环境缺少相应源码时将回到可用的内置主题。[外观恢复说明](./themes.md#recovery)
- **整个备份包未加密。** 私密手记、受暗语保护的文稿、访客及审核记录、反馈联系方式、广告档案与可执行的代码片段仍可从副本中读取。恢复来源不确定的备份前请隔离环境，并用 `LUMEN_DISABLE_EXTENSIONS=true` 暂停投放。将备份放入受限的加密存储，并定期保留异机副本和演练恢复。SHA-256 清单用于发现损坏，不能确认不可信文件的来源。可参考 [OWASP 的备份和恢复建议](https://cheatsheetseries.owasp.org/cheatsheets/Secrets_Management_Cheat_Sheet.html#29-downtime-break-glass-backup-and-restore)。

<a id="ai-keys"></a>

## AI 服务密钥怎样保管

不接外部模型时，留空服务密钥即可使用本地摘录。接入外部模型时，请先核对服务地址，再保存密钥。远程服务建议使用 HTTPS。点击文稿提炼会发送标题和部分正文，站内问答默认本地检索，对外调用需另行开启并经访客确认。

| 环境变量 | 作用 |
| --- | --- |
| `AI_API_KEY` | 模型服务凭据，运行时优先使用，不写入数据库。设置后无法在创作台覆盖它，但仍可移除数据库里以前保存的密钥。 |
| `AI_BASE_URL` | 兼容 Chat Completions 的服务地址，如 `https://api.openai.com/v1`，也支持以 `/chat/completions` 结尾的完整接口地址。请勿在地址中放账号、查询参数或片段。 |
| `AI_MODEL` | 模型名称。地址和模型分别优先使用对应环境变量，未设置时沿用创作台的值。更换服务商时请一并更新地址、模型和服务密钥。 |
| `AI_SECRET_KEY` | 用于加密和解密创作台保存的服务密钥。应为 32 字节随机值，写成 64 位十六进制字符串，可用 `openssl rand -hex 32` 生成。请把它保存在部署环境的密钥管理服务中。 |

Compose 读取项目 `.env` 或指定的 `--env-file`，更新配置后用 `docker compose up -d --wait` 重建受影响的容器。Node 直跑请在启动进程前注入环境变量。配置示例见 [环境变量模板](../.env.example)。

### 通过创作台保存

在「站点设置 → AI 服务」中填写服务密钥。服务器使用 [AES-256-GCM 认证加密](https://nodejs.org/docs/latest-v24.x/api/crypto.html#cryptocreatecipherivalgorithm-key-iv-options) 保存该值，页面不回显密钥。留空保留原值，勾选移除后保存会清空数据库里的密钥。

未设置 `AI_SECRET_KEY` 时，首次保存或旧站迁移会生成 `data/ai-secret.key`，在 Linux 和 macOS 上权限为 `600`。该文件默认与数据库同在数据卷中，应用生成的备份不复制它。**请把主密钥单独存入受保护的位置。** 如果直接复制整个数据卷，副本可能同时包含主密钥和密文。需要把主密钥与运行中的数据库分开放置时，优先使用外部注入的 `AI_SECRET_KEY`。

### 旧站升级、换机与丢钥

1. 旧站升级时，首次加载数据库会尝试把旧明文密钥迁移为密文。失败时保留原记录并提示检查配置或文件权限。新备份会排除尚未迁移的明文密钥。旧备份不受此改动影响，可能仍含明文，应按敏感文件处理。
2. 恢复加密密钥需提供原来的 `AI_SECRET_KEY`，或把原 `ai-secret.key` 放回新站的 `data/` 并保证运行用户可读、权限为 `600`。切换到环境变量托管时，可把原文件中的 64 位十六进制值作为 `AI_SECRET_KEY` 注入。
3. 若主密钥缺失、格式错误或不匹配，普通阅读和建站仍可使用。数据库密文会保留。没有可用的 `AI_API_KEY` 时，AI 功能回退至本地摘录。先恢复主密钥并重启，再检查「AI 服务」中的状态。
4. 如果原主密钥无法找回，可在提供正确格式的新主密钥后重新填写服务密钥并保存。重新保存会替换旧密文。新主密钥无法解密旧备份，轮换时请为仍要保留的旧备份单独保存对应的旧主密钥。

<a id="restore"></a>

## 校验和恢复到新目录

以下命令在项目根目录运行。把示例文件名替换为实际路径。选择一种来源即可。

**使用命令行快照**

```bash
npm run backup
# 复制上一步输出的快照路径
snapshot=backups/manual-YYYY-MM-DDTHH-MM-SS-sssZ
```

**使用从创作台下载的新版归档**

```bash
# 只解压自己保存、来源可信的归档
mkdir -p backups
unpacked=$(mktemp -d backups/import.XXXXXX)
tar -xzf /path/to/lumen-ink-backup-YYYY-MM-DDTHH-MM-SS-sssZ.tar.gz -C "$unpacked"
snapshot="$unpacked/lumen-ink-backup/data"
```

**执行校验和恢复**

```bash
npm run backup:verify -- "$snapshot"
npm run backup:restore -- "$snapshot" backups/recovered
```

工具检查文件哈希、必需表和 SQLite 完整性，复制后再次核验，并清理恢复副本的旧会话。目标目录必须尚不存在且位于当前 `data/` 外。校验失败时请保留原文件，重新获取一份完整备份。

- Node 直跑时，补齐主密钥、核对部署配置后停服。将原 `data/` 移到仓库外的私有目录保存，再把 `backups/recovered/` 移为 `data/` 并启动。若恢复的是新机器，先确认目标路径不存在。
- 旧版创作台归档可能缺少 `manifest.json`，无法进行上述哈希校验。优先从升级后的原站重新导出。只有旧包时，请在隔离目录检查 SQLite 完整性、清理旧会话、确认上传文件和凭据后再决定是否切换。不要直接解压到正在运行的站点。

<a id="docker-restore"></a>

## Docker Compose 换卷演练

以下示例保留原站数据卷，使用新卷试运行恢复副本。全程沿用原来的 Compose 项目名和环境文件。如果平时用 `-p lumen-ink --env-file /srv/lumen-ink/.env`，后续每条 Compose 命令都应沿用这两个参数。

### 1. 准备快照

选择其一。要在运行中的容器里创建快照并复制到宿主机的私有目录，可使用以下命令。

```bash
docker compose exec site npm run backup
snapshot=/app/backups/manual-YYYY-MM-DDTHH-MM-SS-sssZ
docker compose cp "site:$snapshot" /path/to/private-backup/
```

要改用自己从创作台下载的新版归档，可直接把数据库和上传文件导入备份卷。在下面的命令中替换归档路径。若此前已用过 `backups/imported` 目录，请换一个新名字。

```bash
docker compose exec -T site sh -ec '
  umask 077
  mkdir backups/imported
  tar -xzf - -C backups/imported lumen-ink-backup/data
' < /path/to/lumen-ink-backup-YYYY-MM-DDTHH-MM-SS-sssZ.tar.gz
snapshot=/app/backups/imported/lumen-ink-backup/data
```

接着校验所选快照并恢复到新目录。若旧服务已停，且快照仍在原备份卷中，可将下面的 `docker compose exec site` 换为 `docker compose run --rm --no-deps -T site`。

```bash
docker compose exec site npm run backup:verify -- "$snapshot"
docker compose exec site npm run backup:restore -- "$snapshot" backups/recovered
```

### 2. 准备独立数据卷

在项目根目录新建 `recovery.yaml`。若已有同名恢复卷，使用尚未使用的新卷名。Compose [按挂载目标合并配置](https://docs.docker.com/reference/compose-file/merge/#unique-resources)，这里仅切换 `/app/data`，备份卷保持不变。

```yaml
services:
  site:
    volumes:
      - site-recovered:/app/data
volumes:
  site-recovered:
```

以下命令通过[一次性容器](https://docs.docker.com/reference/cli/docker/compose/run/)把核验过的文件复制到新卷。若目标已有数据库，命令会停止。

```bash
docker compose -f compose.yaml -f recovery.yaml config --quiet
docker compose -f compose.yaml -f recovery.yaml run --rm --no-deps -T site sh -ec '
  test ! -e data/lumen.db
  mkdir -p data/uploads
  cp backups/recovered/lumen.db data/lumen.db
  cp -R backups/recovered/uploads/. data/uploads/
'
```

仅在使用文件主密钥时执行下面这一步。使用原 `AI_SECRET_KEY` 或从未保存服务密钥的站点可以跳过。

```bash
docker compose -f compose.yaml -f recovery.yaml run --rm --no-deps -T site sh -ec '
  umask 077
  test ! -e data/ai-secret.key
  cat > data/ai-secret.key
' < /path/to/private/ai-secret.key
```

### 3. 切换、验收与回退

先暂停写入。快照生成后的新文章、上传和评论不会自动合并到恢复副本。

```bash
docker compose stop site
docker compose -f compose.yaml -f recovery.yaml up -d --no-build --wait
```

检查首页、文章、图片和 RSS，重新登录创作台，确认 AI 密钥状态。若决定使用恢复卷，后续启动及部署也必须包含 `-f compose.yaml -f recovery.yaml`，或把新卷配置纳入正式部署文件。需要回退时，先备份恢复卷上的新增内容，再用原配置启动原卷。

```bash
docker compose -f compose.yaml up -d --no-build --wait
```
