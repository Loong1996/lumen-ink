<div align="center">

# Lumen Ink · 微明笔墨

A self-hosted personal site for essays, short notes, projects and reading lists.<br />
Explore a seven-scene Chinese ink landscape or jump straight to the writing.

[简体中文](./README.md) · [Quick start](#start) · [Try the demo](#demo) · [Studio](#studio) · [Deployment](#deployment) · [Changelog](./CHANGELOG.md)

<img src="./docs/screenshots/ink-home.webp" alt="The default Yanlan landscape with a fishing boat, a stone bridge and a mountain temple" width="100%" />

</div>

Created and used by [Loong](https://github.com/Loong1996). Screenshots show the optional author profile. **A new installation starts empty.** The interface and detailed guides are in Simplified Chinese.

<a id="start"></a>

## Quick start

Install Git and Docker with the Compose plugin. Run these commands from a terminal.

```bash
git clone https://github.com/Loong1996/lumen-ink.git
cd lumen-ink
cp .env.example .env
docker compose up -d --build --wait
```

Open [your local site](http://127.0.0.1:4321/). A fresh database redirects to `/setup`.

1. Run `docker compose exec site cat data/INITIAL_ADMIN_PASSWORD.txt` and copy the last line into the form. If you set `ADMIN_PASSWORD`, use it instead.
2. Enter your display name. The avatar, bio and email are optional. The site displays the email publicly.
3. Choose a site name and a theme. The full build starts with **烟岚渡** (Yanlan), and the paper-only build starts with **宣纸**. You can add a domain later. If you used a temporary password, set a new one before opening [Studio](http://127.0.0.1:4321/studio).

For a paper-only distribution, set `LUMEN_PAPER_ONLY=true` in `.env` before building. This keeps publishing and community features while omitting the 3D renderer and demonstration assets. Changing this build option requires a rebuild.

<a id="demo"></a>

## Try the author profile

From a fresh checkout, the following command starts a separate preview on port 4322. It uses its own project name, image and volumes. Use a shell without exported production credentials.

```bash
PORT=4322 SEED_PROFILE=true SEED_DEMO=false LUMEN_IMAGE=lumen-ink:preview \
  docker compose -p lumen-preview --env-file .env.example up -d --build --wait
```

Open the [tour](http://127.0.0.1:4322/) or [jump to the essays](http://127.0.0.1:4322/#ink-reading). To sign in, use `docker compose -p lumen-preview --env-file .env.example exec site cat data/INITIAL_ADMIN_PASSWORD.txt`. Stop the preview with `docker compose -p lumen-preview --env-file .env.example down`. Its volumes persist.

Seed flags apply only when a database is created. `SEED_DEMO=true` loads sample content for testing and takes precedence over `SEED_PROFILE`.

<a id="studio"></a>

## Publishing in Studio

![The desktop writing workspace with a Markdown editor and a searchable post list](./docs/screenshots/studio.webp)

- Select **文稿** for essays. On narrow screens, **列表** opens the post list and **编辑** loads a post. **分类与发布设置** contains the category, tags, URL slug, summaries and passcode.
- **保存草稿** saves a draft on the server. **发布文章** publishes it. **更新文章** updates a published post. Use `Ctrl+S` or `⌘S` to save. Updating a live post by keyboard requires confirmation.
- Local autosaves are browser-specific. If the site, post or revision no longer matches, Studio restores the text as a separate draft. Passcode-protected posts require manual saves.
- Review link applications under **友链审核**. New visitor comments require approval in **评论与留言**. Handle reports and privacy requests under **举报与申诉**. New installations leave optional interactions, analytics, tips and public Q&A off.
- Use **站点设置 → 合规与隐私** for operating details, privacy disclosures, retention and comment identity checks. See the [mainland China launch checklist](./docs/launch.md). External public AI calls require separate configuration and per-question confirmation.
- **广告管理** supports direct campaigns, Google AdSense and Baidu Union. **代码注入** provides 13 insertion points, scoped by page and schedule. Visitors opt into third-party advertising and analytics separately. Executable snippets have the page's privileges. Only run trusted code. Set `LUMEN_DISABLE_EXTENSIONS=true` and restart the service to pause all placements. See [ads, custom code and analytics events](./docs/advertising.md).

[Studio guide and mobile screenshots](./docs/studio.md) · [Paper homepage](./docs/screenshots/washi.webp) · [Split preview](./docs/screenshots/studio-preview.webp)

## Theme development

Open **外观管理** in Studio to preview, activate and customize a theme. The full build defaults to **烟岚渡** (a 3D Chinese ink landscape). It also includes the autumn tour, a dedicated paper theme, a magazine layout and a minimalist journal. Upgrading preserves an explicit theme selection. Sites without one use the build default.

![Lanterns rising above the mountains at night](./docs/screenshots/ink-lantern.webp)

Explore the seven scenes of [烟岚渡](./docs/themes.md#ink) at your own pace or choose **自动游览** for an 84-second tour. Steer a boat, feed the koi, call down rain, ring the temple bell and follow the waterfall up to the summit. Launch a lantern above the clouds, then look back at the same ridge through the study window. Draw in ink, add a seal and save the paper as a PNG. Select **直接阅读** to skip to the posts. The paper build shows a still landscape. The full build also starts with a still image when WebGL 2 is unavailable or reduced motion is requested.

- Try the [Tidal Notes ZIP](./examples/themes/tidal-notes-1.0.0.zip) using **安装主题**. Declarative ZIP packages use a versioned manifest and local images. They support live switching, updates and rollback without rebuilding. [Package format and commands](./docs/theme-packages.md)
- Run `npm run theme:create -- my-theme` for a portable theme or `npm run theme:source -- dev-almanac` for an Astro starter. Source components run as trusted server code and must be reviewed and built with the site. [Development guide](./docs/themes.md#source)
- Set `LUMEN_SAFE_THEME=true` at runtime and restart to force the built-in default without losing installed themes or overrides.

<a id="deployment"></a>

## Deployment and recovery

- The default listener is `127.0.0.1:4321`. Set `SITE_URL` to your public origin at build time and runtime. Use HTTPS and configure proxy trust only when a trusted proxy controls access to the origin. See the [deployment guide](./docs/deployment.md).
- Keep the `site-data` and `site-backups` volumes across upgrades. Avoid `docker compose down -v`. The service takes snapshots every 24 hours by default and keeps the latest 14 automatic snapshots.
- To create a manual snapshot, run `docker compose exec site npm run backup`. New Studio exports contain a verifiable database and uploads under `lumen-ink-backup/data/`. Restore into a fresh directory. Follow the [backup and recovery guide](./docs/backup.md) before moving a site.
- AI is optional. Without a service key, Studio uses local extracts. Set `AI_API_KEY`, `AI_BASE_URL` and `AI_MODEL` together when using a provider. Keys entered in Studio are encrypted. Back up the original `AI_SECRET_KEY` or `data/ai-secret.key` separately. The archive as a whole is **not encrypted**. Older archives may contain plaintext service keys.

## Development

Use Node.js 24 or 26. For Node 22, use 22.19.0 or later. The app uses Astro 5 SSR, Tailwind CSS v4, Three.js and Node's built-in SQLite. Run `npm ci` and `npm run dev` from the repository root. Local development uses `data/`, separate from Compose volumes.

```bash
npm run check:docs
npm run check
npm test
npx playwright install chromium
npm run test:e2e
LUMEN_PAPER_ONLY=true npm run build
npm run test:paper
```

The last two commands build and test the paper edition. Run `LUMEN_PAPER_ONLY=false npm run build` to restore the full build. See the [development guide](./docs/development.md) for the module map and test setup.

## License and credits

Code is licensed under [AGPL-3.0-only](./LICENSE). The 3D scenes draw on [JOYCO Studio's Lettra](https://lettra.dev/). Redistribution rights for the separate demo assets have not been verified. See [asset sources and distribution options](./docs/assets.md) before publishing a full build.
