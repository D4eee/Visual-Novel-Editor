# Sharing a mod or preset

**English** · [简体中文](#简体中文)

Thanks for sharing! Add your work with a pull request to this repository.

## Folder layout

```
community/
  mods/<category>/<name>/          your module folder (module.json, runtime.js, locales/…)
  mods/<category>/<name>.vnemod    the package (made by the check script)
  presets/effects/<category>/<name>.vnefx
```

**Mod categories:** `geometry`, `effects`, `elements`, `blocks`, `story`, `gameplay`, `ui`. **Preset categories:** `color-grading`, `stylize`, `distortion`, `transitions`, `lighting`. Ask in your pull request if none fits.

## Mods

1. Start from [templates/extension](../templates/extension) and read [Module development](../docs/modding/README.md).
2. Give the module an id under `community.` (for example `community.rain-drops`), a version, `"license"`, `"engine"` and `"api"` ranges, and English and Simplified Chinese names, descriptions and `locales`.
3. Keep it self-contained: no network access, no build step, no minified code.
4. Try it: install the folder from the **Module manager** in a test project, then preview and export a game that uses it.

## Effect presets

1. Build the effect on an element, then in the **Effects** tab use **Save this effect as a preset…**. Open **Manage presets…**, pick the preset and use **Save to file…** to get the `.vnefx` file.
2. Name the file in lowercase with dashes, and write a one-line `description` in the preset.
3. Prefer built-in nodes. If the preset needs a mod's nodes, the mod must be in `community/mods` and listed in the preset's `requires`.
4. Add a parameter for the main strength, so people can keyframe it.

## Checks

```bash
npm install
node scripts/build.mjs
node scripts/build-community.mjs     # checks everything and packs the .vnemod files
npm test
```

Then add a row for your mod or preset to the tables in [README.md](README.md) and [README.zh-CN.md](README.zh-CN.md) (description, download link, and the editor version it needs).

By contributing you agree to publish your work under the MIT license (or the license named in your `module.json`).

---

## 简体中文

感谢分享！通过向本仓库提交 Pull Request 来添加你的作品。

### 文件夹结构

```
community/
  mods/<分类>/<名称>/             模块文件夹（module.json、runtime.js、locales/…）
  mods/<分类>/<名称>.vnemod       打包文件（由检查脚本生成）
  presets/effects/<分类>/<名称>.vnefx
```

**模组分类：**`geometry`（几何节点）、`effects`（特效）、`elements`（元素）、`blocks`（积木）、`story`（剧情节点）、`gameplay`（玩法）、`ui`（界面）。**预设分类：**`color-grading`（调色）、`stylize`（风格化）、`distortion`（扭曲）、`transitions`（转场）、`lighting`（光照）。都不合适的话请在 PR 里说明。

### 模组

1. 从 [templates/extension](../templates/extension) 开始，并阅读[模块开发](../docs/modding/getting-started.zh-CN.md)。
2. 模块 id 以 `community.` 开头（例如 `community.rain-drops`），写明版本、`"license"`、`"engine"` 和 `"api"` 版本范围，并提供英文和简体中文的名称、描述和 `locales`。
3. 保持独立：不联网、不需要构建步骤、不提交压缩混淆的代码。
4. 自测：在测试项目的**模块管理**里安装该文件夹，然后预览并导出一个用到它的游戏。

### 特效预设

1. 在元素上做好效果，然后在**效果**标签里用**把这个特效存为预设…**。打开**管理预设…**，选中该预设，再用**保存为文件…**得到 `.vnefx` 文件。
2. 文件名用小写字母和短横线，并在预设里写一句 `description`。
3. 尽量只用内置节点。如果预设需要某个模组的节点，该模组必须在 `community/mods` 中，并写进预设的 `requires`。
4. 给主要强度加一个参数，方便别人打关键帧。

### 检查

```bash
npm install
node scripts/build.mjs
node scripts/build-community.mjs     # 检查全部内容并打包 .vnemod 文件
npm test
```

然后在 [README.md](README.md) 和 [README.zh-CN.md](README.zh-CN.md) 的表格里为你的模组或预设加一行（说明、下载链接以及需要的编辑器版本）。

提交即表示你同意以 MIT 许可（或 `module.json` 中写明的许可）发布你的作品。
