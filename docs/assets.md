# 场景素材与分发说明

[返回首页](../README.md) · [部署指南](./deployment.md) · [原始来源记录](../public/lettra/LICENSE-JOYCO.txt)

项目代码使用 [GNU AGPL v3](../LICENSE)。项目在代码、第三方演示素材、解码器和个人资料之间分别记录来源。

## 选择要部署的内容

- **完整版** 默认展示「烟岚渡」的七幕水墨山水。「晴空」主题保留秋枫山坡、落叶、锦鲤池、岸边信笺与复古桌面。公开分发前，请确认下表中演示素材的具体使用范围，或换用自己的素材。
- **纯宣纸版** 构建使用独立的静态目录，跳过 `public/lettra/`、晴空预览图、烟岚渡的三维山石贴图和两张基于演示画面的封面。烟岚渡保留本地字体和静态画面。分享图和默认头像使用[项目内的矢量图形](../scripts/paper-assets.mjs)生成。安装向导和后台会隐藏 3D 与音效选项，浏览器也不会加载 Three.js 或 Draco 解码器。

在 Compose 的 `.env` 中设置 `LUMEN_PAPER_ONLY=true` 后运行 `docker compose up -d --build --wait`。Node 构建可运行 `LUMEN_PAPER_ONLY=true npm run build`。需要验证时参见[纯宣纸版测试](./development.md#paper-check)。

该选项只影响构建产物，仓库、构建上下文、已有数据库、用户上传和自定义静态资源仍由站长管理。如果还要重新分发源码或打包整个仓库，请单独检查这些内容。

## 来源清单

| 文件或目录 | 内容 | 来源与状态 |
| --- | --- | --- |
| [烟岚渡场景](../src/themes/ink/) | 山石、古松、渔舟、荷塘锦鲤、石桥、钟亭、山路、寺塔、云海、天灯及书斋 | 本项目用 Three.js 生成几何体和材质。昼夜及竖屏静态画面、主题库图与内页山景来自本地渲染 |
| [烟岚渡交互声](../src/themes/ink/sound.ts) | 风、水、雨、钟等音效 | 使用 Web Audio 在浏览器内合成，无需额外音频文件 |
| [山石材质](../public/themes/ink/cun.webp) | 岩壁上的皴擦笔触 | 为项目用图像生成工具制作的墨迹纹理。作为三维岩面材质的一部分，与程序化墨色、雾和岩面法线合成 |
| [题字子集](../public/themes/ink/inscription.woff2) 与 [补充字库](../public/themes/ink/calligraphy.woff2) | 本地行书题字 | 从 [Zhi Mang Xing](https://github.com/google/fonts/tree/main/ofl/zhimangxing) 转为 WOFF2 子集，保留 [SIL Open Font License 1.1](../public/themes/ink/OFL.txt)。默认题字与栏目标题使用小字集，只有缺字时才加载补充字库 |
| `public/lettra/models/` | 红枫、岩石、锦鲤、电视机模型 | JOYCO Studio 演示站，单独再分发条款待确认 |
| `public/lettra/textures/`、`ui/` | 叶片图集、云层、水面、纸张和花印 | 同上。窄屏 `compact/` 文件由原纹理缩放生成 |
| `public/lettra/audio/` | 背景音乐、环境音和交互音效 | 同上 |
| `public/lettra/posters/`、`loops/` | 终幕预览海报与视频 | 同上 |
| `public/share.png`、`public/profile/autumn.png` | 完整版分享图和安装预览背景 | 基于完整场景的画面，纯宣纸构建会在输出目录生成替代图 |
| `public/lettra/draco/` | glTF Draco 解码器 | 与锁定的 Three.js 包所附 glTF 解码文件一致，见 [Draco 的 Apache 2.0 许可](../public/lettra/draco/LICENSE.txt) |
| Three.js | WebGL 场景渲染 | [Three.js 的 MIT 许可](../public/lettra/LICENSE-THREE.txt) |
| `public/profile/loong.jpg`、作者预设及文档截图 | 头像、项目、示例文章和页面展示 | 用于演示作者站点。搭建自己的站点时请使用自己的身份和内容 |

[Lettra 软件仓库](https://github.com/joyco-studio/lettra#license)标注 MIT。演示站外部素材的来源已记录在 [LICENSE-JOYCO.txt](../public/lettra/LICENSE-JOYCO.txt)，未找到逐项明确的再分发说明。解码器使用独立的 [Google Draco 许可](https://github.com/google/draco/blob/main/LICENSE)。

## 替换完整版素材

1. 保留原模型的节点、骨骼、材质和坐标约定，并检查贴图图集的行列布局。调整时同步查看 [Three.js 场景入口](../src/lib/scene/engine.ts)和[场景数据](../src/lib/scene/data.ts)。
2. 原纹理更新后运行 `npm run build` 生成窄屏贴图。分享图建议使用 1200 × 630 的 PNG，更新后重建。
3. 记录来源、许可文本、获取日期和允许使用的范围。检查桌面、手机、深色、无 WebGL 和减少动态效果时的表现，再执行[回归测试](./development.md)。
