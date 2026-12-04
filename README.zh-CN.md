<p align="center">
  <img src="resources/icons/app.png" width="112" alt="Visual Novel Editor 应用图标">
</p>

<h1 align="center">Visual Novel Editor</h1>

<p align="center">
  梳理故事分支，编排每一幕，让笔下的世界成为可交互的体验。
</p>

<p align="center">
  <a href="README.md">English</a> · <strong>简体中文</strong>
</p>

<p align="center">
  <a href="https://github.com/D4eee/Visual-Novel-Editor/releases/latest">下载编辑器</a> ·
  <a href="docs/user-guide/README.zh-CN.md">使用指南</a> ·
  <a href="docs/mcp/README.md">MCP / AI 工具指南</a> ·
  <a href="docs/release-notes/v2.3.1.md#简体中文">更新说明</a> ·
  <a href="community/README.zh-CN.md">模组与预设</a> ·
  <a href="docs/modding/getting-started.zh-CN.md">模块开发入门</a>
</p>

---

Visual Novel Editor 是一款独立运行的视觉小说与互动叙事创作工具。你可以在同一工作区中规划剧情路线、用图层编排场景、通过时间轴制作动画，再用可视化积木实现交互逻辑。

编辑器支持 **macOS、Windows 和 Linux**，提供**简体中文与英文界面**。作品可导出为**网页版、macOS 应用或 Windows 程序**，玩家无需安装编辑器即可游玩。

## 从故事构思到可玩的作品

| 工作区 | 你可以完成的创作 |
| --- | --- |
| **剧本** | 在场景旁边的稿纸上先写完整个故事，使用输入时自动排版的纯文本剧本格式，可导入导出 Word、Markdown、纯文本和 Fountain；一步生成场景、对白和选项。已关联的段落在页边有一条细线，指针停在细线、剧情图节点或对白上，就能看到对应关系并处理两边的差异。一个快捷键即可隐藏，也可以关闭这个功能。 |
| **故事流程图** | 按章节组织剧情，连接场景与选项，设置条件判断、事件、加权随机分支、等待、跨章节跳转和结局；可查看单个章节或完整故事；还能导入纯文本剧本，一次生成场景、对白和选项。 |
| **场景编排** | 自由组合背景、角色立绘、图片、文字、按框大小自动换行的文本框、对白、形状、按钮、交互热区、音频和视频；在场景的剧本视图里用纯文本写对白和选项；通过分组与可复用组合管理场景。 |
| **多人协作** | 共享项目，和其他人实时一起编辑（对方可用编辑器或浏览器加入）：能看到每个人在哪、别人正在改的内容会锁定，撤销只撤回自己的修改。项目保存为多个小文件，方便用 Git 合并。还有角色（编辑、编剧、只读或自定义）、场景和章节分工、任务看板、评论，以及“谁改了什么”的记录。 |
| **角色** | 在角色工作室中为角色制作由图片部件组成的骨骼、动作和表情，或从 Spine 导入；可在时间轴或交互中播放动作，也支持序列帧。说话时自动对口型，还会自己眨眼。 |
| **对白设计** | 自由放置对白框，并从 11 种文本框中选择（ADV、NVL、对话气泡、思考气泡、喊叫、字幕、聊天、便签、缎带……）。文本框可以按流程播放：每点击一次显示下一段文字，每段都有自己的说话人、颜色、文字动效、左右两侧的立绘、音效和事件。还能调整文字和外观、导入字体、加入逐字显示效果。 |
| **时间轴动画** | 类似 After Effects 的时间轴：图层条与入点/出点、带秒表的属性分组、带贝塞尔手柄的图表编辑器、标记、工作区、父级链接、运动路径、表达式（跟随、抖动、循环），以及可复用的预合成；还能对照音频波形、视频和特效安排动作。可以导入 After Effects 导出的 Lottie 动画，转成带关键帧的元素，形状会平滑变形。 |
| **预设** | 在属性面板的“预设”标签中一键添加入场、强调、退场动画，套用文字、形状、按钮和对白框的外观，使用效果预设，并保存自己的预设；还可把场景和角色保存到所有项目共用的预设库，一键切换场景布景。 |
| **程序化特效** | 用节点图组合模糊、色阶与色彩平衡、渐变映射、湍流置换、故障、半调网点、光线、溶解等 After Effects 风格的节点；坐标、分形噪声、细胞、图案、图像运算、置换和 UV 贴图、辉光、胶片颗粒等材质类节点；.cube 调色表（LUT）；自定义 GLSL 着色器。每个节点都有实时预览，可以把节点打包成组并保存到“我的节点”。特效既能加在元素上，也能作用于整个画面；可保存为预设，并通过 `.vnefx` 文件复用和分享。 |
| **转场** | 给某个页面、剧情图里的某一条连线或整个项目选择转场：内置转场、20 个现成的转场图（燃烧、圆形开合、时钟擦除、墨水、碎片、像素化、漩涡、故障、推移……）、用“上一页 / 下一页 / 进度”自己搭的转场图，或者 GL Transitions 着色器代码。 |
| **骨骼与几何节点** | 给任意元素添加骨骼，像木偶一样弯曲它，并在时间轴上打关键帧。打开元素的几何节点，用数学来移动、复制和弯曲它：环形和网格副本、波浪、扭转、果冻晃动，还能驱动任意属性。 |
| **可视化脚本** | 用类似 Scratch 的拼图积木组合触发器、动作、数值和条件，积木形状对应实际的连接方式；设置点击区域、控制元素与媒体、创建可复用行为，并在测试时查看执行过程。在任何页面都能直接编辑全局脚本；借助标签和“触发事件的元素”，一个脚本就能作用于所有页面。 |
| **游戏系统** | 让音乐、循环动画和脚本跨页面延续；用全局元素构建状态界面与背包，播放精灵逐帧动画，管理参数与列表，并用收集物解锁选项和路线。 |
| **AI 助手** | 用你自己的 API Key 连接 Claude 或任意 OpenAI 兼容模型；助手通过 MCP 格式的编辑器工具写场景、加元素和动画、搭建交互，能看到画布画面，每次回复都能撤销。还能用 OpenAI 格式、Stability AI 或 Replicate 的图片服务生成背景和角色草图。 |
| **多语言作品** | 一个项目发布多种语言：对白、选项、角色名和文字的翻译表，AI 批量翻译，CSV 导出导入；玩家在游戏里切换语言。 |
| **测试** | 路线测试会走遍每条分支，列出到不了的场景、从不出现的选项、停住的地方和走不出去的循环，并给出到达每个结局的最短路线。 |
| **配音** | 每句台词都有文件名、录音和给配音演员的说明；按文件名批量导入录音，按角色导出台本。角色说话时会对口型，还会自动眨眼。 |
| **系统界面** | 像编辑页面一样设计标题、菜单、存读档、设置、回顾、百科、物品和成就界面，可以从四个预设或自己的预设开始。主题统一改变所有界面；用不了的按钮会自动隐藏。 |
| **百科与成就** | 游戏内百科：台词中的名词带下划线，出现时自动解锁；成就由积木或结局解锁，有提示卡、成就列表并支持 Steam。 |
| **混音器** | 总线音量、静音、效果和玩家音量滑块，语音时音乐自动闪避，还可以用 VST3 插件处理音频文件。 |
| **预览与导出** | 从当前场景、章节或完整故事（或标题画面）开始预览，查看变量与执行日志；预览和导出作品共用运行时，导出时仅包含作品使用的素材与运行时模块，还可以把图片转为 WebP、音频转为 Opus。可以直接推送到 itch.io，或生成 Steam 上传包。导出的游戏自带存档/读档、快速存档、可重播语音的对白回看、自动模式、在未读文字处停下的快进，还可以加入鉴赏模式：CG、音乐、场景回放、结局列表和路线图。 |

项目还支持**自动保存、异常恢复、备份、撤销与重做，以及版本化数据迁移**。编辑过程中的校验会提示断开的剧情路线、缺失素材等问题，帮助你在导出前定位并修复。

## 下载与启动

前往 [GitHub Releases](https://github.com/D4eee/Visual-Novel-Editor/releases/latest) 下载可直接运行的桌面版，无需另外安装 Node.js。

| 你的系统 | 下载文件 |
| --- | --- |
| macOS · Apple 芯片 | `Visual-Novel-Editor-<version>-mac-arm64.zip` |
| macOS · Intel 芯片 | `Visual-Novel-Editor-<version>-mac-x64.zip` |
| Windows · x64 | `Visual-Novel-Editor-<version>-win-x64.zip` |
| Linux · x64 | `Visual-Novel-Editor-<version>-linux-x64.zip` |
| 网页版编辑器 · Node.js 20+ | `Visual-Novel-Editor-<version>-web.zip`（1.0.0 起） |

**macOS：** 解压后，将 `Visual Novel Editor.app` 移入“应用程序”。分发版本尚未经过 Apple 公证；确认下载来源可信后，可按现有的首次启动流程在终端运行：

```bash
xattr -cr "/Applications/Visual Novel Editor.app"
codesign --force --deep --sign - "/Applications/Visual Novel Editor.app"
```

**Windows：** 解压后，运行 `Visual Novel Editor.exe`。

**Linux：** 解压后，运行 `visual-novel-editor`。

发布附件中的 `SHA256SUMS.txt` 可用于核对文件校验值。从 **v1.0.0** 起，发布附件还包含网页版编辑器压缩包，安装 Node.js 20 或更高版本即可在浏览器中使用；也可以[从源码启动](#开发与构建)。更早的 **v0.3.1** 只有桌面安装包。

> **编辑器运行平台与作品导出平台有所区别。** Linux 安装包用于运行编辑器；目前文档列出的作品导出目标为网页版、macOS 和 Windows。

## 开始你的第一个故事

1. **创建项目**，或复制一个内置示例进行尝试。
2. **编写并连接场景**，为每个选项连接独立的剧情出口。
3. **编排画面与声音**，加入图片、角色、对白和交互元素。
4. **添加动画与行为**，使用时间轴、特效节点和可视化脚本丰富表现。
5. **预览、修复校验错误并导出**，将作品交给玩家。

[快速上手教程](docs/user-guide/getting-started.zh-CN.md) 会带你完成一个拥有两条路线的小故事。

## 2.3 更新亮点

- **在播放积木里剪辑视频（2.3.1）：** 双击“播放 [视频]”积木（或积木上的 ✂ 标签），会打开它自己的时间轴，用法和 Premiere Pro 一样。
  - V1 上可以放来自任意视频文件的片段，音频轨上放声音；每条音频轨有混音总线、静音、独奏、锁定和音量。
  - 剃刀、波纹、滚动、外滑、内滑；在播放头切开（⌘K）、波纹删除、Q / W、J / K / L。
  - 淡入淡出、片段音量、速度、交叉淡化、链接，还有预览监视器。
- **页面时间轴仍是关键帧时间轴：** 其他元素继续通过各自的积木和关键帧控制时间。
- **窗口：** 页面编辑器的面板可以停靠、叠成标签或浮动；有“默认”“动画”“交互”三种布局。
- **时间提示：** 新事件积木“当 [动画] 播放到 [秒数] 秒时”。
- **AI：** `get_video_edit` 和 `edit_video` 可以读取和编辑播放积木的剪辑（共 57 个工具）。
- 项目以格式 15 打开（无需转换）；引擎 1.9.1、模组 API 1.14.1。

查看[更新说明](docs/release-notes/v2.3.1.md#简体中文)和[视频剪辑指南](docs/user-guide/video-editing.zh-CN.md)。

## 2.2 更新亮点

- **相机：** 在页面上添加相机（“添加图层 › 相机”），它会用 3D 方式拍摄页面。所有设置都能打关键帧：位置、俯仰、水平摇和翻滚；焦距、镜头畸变、色差和暗角；对焦、光圈、景深和焦外光斑形状；曝光（自动，或用光圈、快门和 ISO 手动曝光，带噪点和运动模糊）；白平衡、色调、对比度、饱和度和 LUT。
- **3D 图层：** 给元素打开“3D 图层”，设置深度和旋转，就有透视和视差。文本框、对话框、选项和按钮会固定在屏幕上；点击会穿过相机。
- **多台相机：** 最上面的可见相机负责拍摄。可以在时间轴上切换，也可以用“切换相机”积木直接切或平滑移动。
- **运镜和相机效果：** 12 种运镜（推镜、环绕、手持晃动、希区柯克变焦、焦点转移……）会写入关键帧。相机可以带上自己的效果节点图（胶片、泛光、调色、LUT……），随相机一起切换。
- **构图参考线：** 画布上有相机取景框、三分线、安全框、中心十字和相机监视器，一键全部隐藏；工具栏上可以切换到“通过相机看”。
- **积木和 AI：** 新积木可以切换相机、对焦到元素、看向元素；AI 可以设置相机（`set_camera`）和 3D 图层（`set_element_3d`）。
- 项目以格式 14 打开（无需转换）；引擎 1.8.0、模组 API 1.13。

查看 [2.2.0 更新说明](docs/release-notes/v2.2.0.md#简体中文)和[相机指南](docs/user-guide/cameras.zh-CN.md)。

## 2.1 更新亮点

- **用节点图做转场：** 用“上一页 / 下一页 / 进度”搭建转场，内置 20 个现成的转场图（燃烧、圆形开合、时钟擦除、墨水、碎片、像素化、漩涡、故障、推移……），还能粘贴 GL Transitions 着色器代码。剧情图里的每条连线都可以有自己的转场。
- **画面效果：** 作用于整个页面的特效节点图——胶片颗粒、辉光、调色、LUT；加在全局页面上则作用于所有页面。
- **更多节点，更好用的节点图：** 坐标、分形噪声、细胞、图案、图片、图像运算、置换和 UV 贴图、颜色渐变映射、LUT（Premiere、After Effects、DaVinci 导出的 .cube）、辉光、颗粒、抖动。每个节点都有实时预览；节点组（⌘G）和“我的节点”；转接点和框。特效节点图和几何节点现在共用一套数值节点。
- **在任何页面编辑全局脚本：** 交互面板可以切换“本页 / 全局 / 都显示”；借助标签、“触发事件的元素”和页面积木，一个全局脚本就能在所有页面起作用；全局脚本还可以跨页面持续运行。
- **导入 Lottie：** 用 Bodymovin 从 After Effects 导出的动画会转成由元素和关键帧组成的合成，形状是可以变形的自由路径。
- **2.1.1：** 剧情图里新增转场节点（放在两个页面之间，双击编辑它的转场图）；在全局页面的属性栏里就能添加作用于所有页面的画面效果；现成的和 AI 写的节点图自动排好、节点不再重叠；减少相似的节点（渐变映射并入颜色渐变映射，噪声和渐变并入分形噪声和“坐标与渐变”，名称更清楚）；问题面板会列出作用于其他页面的全局脚本；剧情大纲和连线右键菜单里可以找到转场图；Lottie 移到“添加图层 › 媒体”；子菜单不再被裁切；修复窄窗口和中文时间格式的问题。
- 项目以格式 13 打开（旧项目会自动转换）；引擎 1.7.1、模组 API 1.12。

查看 [2.1.1 更新说明](docs/release-notes/v2.1.1.md#简体中文)。首页介绍以当前源码为准；更新说明记录对应已发布版本的变化。之前的版本：[2.1.0](docs/release-notes/v2.1.0.md#简体中文)、[2.0.0](docs/release-notes/v2.0.0.md#简体中文)、[1.6.0](docs/release-notes/v1.6.0.md#简体中文)、[1.5.0](docs/release-notes/v1.5.0.md#简体中文)、[1.4.0](docs/release-notes/v1.4.0.md#简体中文)、[1.3.1](docs/release-notes/v1.3.1.md#简体中文)、[1.3.0](docs/release-notes/v1.3.0.md#简体中文)、[1.2.0](docs/release-notes/v1.2.0.md#简体中文)、[1.1.1](docs/release-notes/v1.1.1.md#简体中文)、[1.1.0](docs/release-notes/v1.1.0.md#简体中文)、[1.0.0](docs/release-notes/v1.0.0.md#简体中文)、[0.3.1](docs/release-notes/v0.3.1.md#简体中文)。

## 文档导航

| 你想要做什么 | 推荐入口 |
| --- | --- |
| 制作第一个故事 | [快速上手](docs/user-guide/getting-started.zh-CN.md) |
| 了解编辑器各个工作区 | [使用指南](docs/user-guide/README.zh-CN.md) |
| 查看 MCP / AI 工具指南 | [独立入口](docs/mcp/README.md) · [给人看](docs/mcp/HUMAN.md) · [给 AI 看（英文）](docs/mcp/AI.md) |
| 让 AI 帮我编辑项目 | [AI 助手（英文）](docs/user-guide/ai-assistant.md) |
| 修改颜色、字体等设置 | [设置（英文）](docs/user-guide/settings.md) |
| 学习跨页继承、背包与收集物 | [游戏模块指南](docs/user-guide/game-module.zh-CN.md) |
| 导出可游玩的作品 | [导出指南（英文）](docs/user-guide/export.md) |
| 先写完整个故事 | [剧本](docs/user-guide/manuscript.zh-CN.md) |
| 检查每条分支 | [路线测试](docs/user-guide/route-tester.zh-CN.md) |
| 配音、加入 CG 鉴赏 | [配音与鉴赏模式](docs/user-guide/voice-and-extras.zh-CN.md) |
| 设计标题、菜单和存档界面 | [系统界面、百科与成就](docs/user-guide/system-screens.zh-CN.md) |
| 调整声音混音 | [混音器与 VST3 处理](docs/user-guide/mixer.zh-CN.md) |
| 发布到 itch.io 或 Steam | [体积、itch.io 与 Steam](docs/user-guide/publishing.zh-CN.md) |
| 更换编辑器的主题、玻璃外观和图标 | [外观：主题、玻璃与图标](docs/user-guide/appearance.zh-CN.md) |
| 弯曲和复制元素 | [骨骼与几何节点](docs/user-guide/geometry.zh-CN.md) |
| 制作特效、画面效果和节点组 | [特效](docs/user-guide/effects.zh-CN.md) |
| 设计页面之间的转场 | [转场](docs/user-guide/transitions.zh-CN.md) |
| 用相机和 3D 图层拍摄页面 | [相机](docs/user-guide/cameras.zh-CN.md) |
| 在播放积木里剪辑视频；安排窗口 | [视频剪辑](docs/user-guide/video-editing.zh-CN.md) |
| 一个脚本作用于所有页面 | [在页面里编辑全局脚本](docs/user-guide/game-module.zh-CN.md#在页面里编辑全局脚本21) |
| 导入 After Effects 动画和 LUT | [Lottie 与 .cube 文件（英文）](docs/user-guide/assets.md#lottie-animations-after-effects) |
| 下载模组和预设 | [社区](community/README.zh-CN.md) |
| 开发扩展模块 | [模块开发入门](docs/modding/getting-started.zh-CN.md) |
| 查询 SDK 接口 | [API 参考（英文）](docs/api/README.md) |
| 了解代码结构与设计 | [架构说明（英文）](docs/architecture/README.md) |
| 构建与打包编辑器 | [构建与发布（英文）](docs/architecture/build-and-release.md) |

完整入口见[文档目录](docs/README.zh-CN.md)。尚未提供中文版本的详细文档已标明为英文。

## 扩展与模块开发

模块可以添加故事节点、场景元素、属性、特效、转场、脚本积木、系统、面板、工作区、导入器和导出器，也可以同时扩展编辑器与游戏运行时。

仓库提供**模块 SDK、入门模板、七个示例模块，以及收录模组和预设的[社区文件夹](community/README.zh-CN.md)**，任何人都可以通过 Pull Request 投稿。当某个模块未安装时，项目仍会保留该模块的数据，避免仅因缺少扩展而丢失原有内容。

## 开发与构建

需要 **Node.js 20 或更高版本**。

```bash
npm install
npm start
```

`npm start` 会构建并打开 Electron 桌面编辑器。如需使用浏览器版，运行：

```bash
npm run serve
```

随后访问 `http://127.0.0.1:5199`。

<details>
<summary><strong>检查命令、打包方式与仓库结构</strong></summary>

### 项目检查

```bash
npm run typecheck
npm run check-i18n
npm test
```

### 打包方式

| 命令 | 输出内容 |
| --- | --- |
| `npm run app:mac` | 适用于当前 Mac 的桌面应用 |
| `npm run app:win` | Windows x64 桌面版压缩包 |
| `npm run app:web` | 浏览器版编辑器压缩包，需要本地 Node.js 服务 |
| `npm run dist:mac` | 通过 electron-builder 生成 macOS 安装包 |
| `npm run dist:win` | Windows 安装程序与 ZIP 压缩包 |

打包时会下载作品导出所需的 Electron 运行时模板，核对校验值后随编辑器一起分发。跨平台打包和签名细节请参阅[构建与发布（英文）](docs/architecture/build-and-release.md)。

### 仓库结构

| 路径 | 用途 |
| --- | --- |
| `packages/core` | 数据模型、故事图规则、校验、迁移、表达式与本地化 |
| `packages/runtime` | 预览与导出作品共用的游戏运行时 |
| `packages/host` | 文件读写、项目管理、素材、模块与导出 |
| `packages/desktop` | 编辑器与导出游戏的 Electron 外壳 |
| `packages/editor` | React 编辑器界面 |
| `sdk` | 模块 SDK 类型定义与辅助工具 |
| `examples/games` | 可作为模板使用的示例项目 |
| `examples/extensions` | 七个示例模块 |
| `templates/extension` | 扩展模块入门模板 |
| `community` | 社区模组（`.vnemod`）和特效预设（`.vnefx`），按分类整理 |
| `docs` | 使用指南、更新说明、API 文档与架构说明 |

</details>

## 许可证

MIT
