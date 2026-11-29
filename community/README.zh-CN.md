# 社区：模组与预设

[English](README.md) · **简体中文**

Visual Novel Editor 的现成扩展：**模组**（添加新节点、元素和特效的模块）和**预设**（保存好的特效外观）。这里的内容都可以免费用在你的游戏里（除非模组另有说明，均为 MIT 许可）。

- [模组](#模组)
- [预设](#预设)
- [分享你的作品](#分享你的作品)

## 模组

模组就是带有 `module.json` 的模块文件夹。下载它的 `.vnemod` 文件，然后在编辑器中打开**模块管理**（顶栏的拼图图标）→**从文件或文件夹安装…**，选择该文件即可。安装到项目里会随游戏一起导出；安装到资料库则所有项目都能使用。

### 几何节点

| 模组 | 内容 | 下载 | 需要 |
| --- | --- | --- | --- |
| **运动路径** | 让元素（或它的每个副本）沿环绕轨道、利萨如曲线、弹跳路径或蜂群移动的几何节点。把“偏移”连到**移动元素**或**变换副本**。 | [motion-paths.vnemod](mods/geometry/motion-paths.vnemod) · [源码](mods/geometry/motion-paths) | 1.3.1 及以上 |

### 特效

| 模组 | 内容 | 下载 | 需要 |
| --- | --- | --- | --- |
| **胶片质感** | 特效节点：胶片颗粒、漏光、遮幅黑边和画面抖动。 | [film-look.vnemod](mods/effects/film-look.vnemod) · [源码](mods/effects/film-look) | 1.0.0 及以上 |

更多示例模块（剧情节点、积木、元素、玩法系统）见 [examples/extensions](../examples/extensions)。

## 预设

特效预设是 `.vnefx` 文件。使用方法：下载后，在编辑器中选中一个元素 →**效果**标签 →**我的预设** →**管理预设…** →**从文件加载…**。带参数的预设（参数显示在效果标签里）可以在时间轴上打关键帧。

### 调色

| 预设 | 效果 | 参数 | 下载 |
| --- | --- | --- | --- |
| 青橙色调 | 冷色阴影、暖色高光 | 强度 | [teal-orange.vnefx](presets/effects/color-grading/teal-orange.vnefx) |
| 褪色回忆 | 柔和、发白的回忆色调 | — | [faded-memory.vnefx](presets/effects/color-grading/faded-memory.vnefx) |
| 月夜 | 把白天的场景变成蓝色夜晚 | 夜色 | [night-blue.vnefx](presets/effects/color-grading/night-blue.vnefx) |
| 黄金时刻 | 温暖的日落色调 | — | [sunset.vnefx](presets/effects/color-grading/sunset.vnefx) |

### 风格化

| 预设 | 效果 | 参数 | 下载 |
| --- | --- | --- | --- |
| 漫画墨线 | 色调分离、网点和黑色描边 | — | [comic-ink.vnefx](presets/effects/stylize/comic-ink.vnefx) |
| 霓虹灯 | 发光的彩色边缘 | — | [neon-sign.vnefx](presets/effects/stylize/neon-sign.vnefx) |
| 录像带 | 色彩溢出、扫描线和磁带故障 | 故障 | [vhs.vnefx](presets/effects/stylize/vhs.vnefx) |
| 铅笔素描 | 纸上的灰色线条 | — | [pencil.vnefx](presets/effects/stylize/pencil.vnefx) |

### 扭曲

| 预设 | 效果 | 参数 | 下载 |
| --- | --- | --- | --- |
| 水下 | 带蓝色调的水波晃动 | — | [underwater.vnefx](presets/effects/distortion/underwater.vnefx) |
| 眩晕 | 旋转模糊，表现晕倒或混乱 | 旋转 | [dizzy.vnefx](presets/effects/distortion/dizzy.vnefx) |
| 冲击 | 缩放模糊加色彩分离，表现受击 | 冲击 | [impact.vnefx](presets/effects/distortion/impact.vnefx) |

### 转场

把参数从 0 打关键帧到 1，元素就会消失（从 1 到 0 则出现）。

| 预设 | 效果 | 参数 | 下载 |
| --- | --- | --- | --- |
| 燃烧消散 | 带发光边缘的燃烧消失 | 燃烧 | [burn-away.vnefx](presets/effects/transitions/burn-away.vnefx) |
| 数字溶解 | 方块状、带故障感的溶解 | 溶解 | [digital-dissolve.vnefx](presets/effects/transitions/digital-dissolve.vnefx) |

（预设文件里的名字是英文；导入后可以在“我的预设”里重命名。）

## 分享你的作品

提交一个添加你的模组或预设的 Pull Request 即可。文件夹结构、要运行的检查以及如何把条目加入上面的表格，见 [CONTRIBUTING.md](CONTRIBUTING.md)。
