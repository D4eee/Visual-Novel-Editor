# 文档目录

[English](README.md) · **简体中文** · [项目首页](../README.zh-CN.md)

按你的目标查找使用指南、扩展开发资料与架构文档。尚未完成中文翻译的页面均标明为英文。

## 创作故事

| 文档 | 内容 |
| --- | --- |
| [使用指南](user-guide/README.zh-CN.md) | 编辑器工作区介绍与完整指南目录 |
| [快速上手](user-guide/getting-started.zh-CN.md) | 创建、预览并导出一个拥有两条路线的故事 |
| [游戏模块指南](user-guide/game-module.zh-CN.md) | 跨页继承、全局元素、精灵、参数、列表与收集物 |
| [骨骼与几何节点](user-guide/geometry.zh-CN.md) | 用骨骼弯曲任意元素；用节点数学来移动、复制和弯曲元素 |
| [特效](user-guide/effects.zh-CN.md) | 元素特效和画面效果节点图；LUT；实时预览；节点组 |
| [转场](user-guide/transitions.zh-CN.md) | 页面和剧情连线的转场；转场图；GL Transitions 代码 |
| [相机](user-guide/cameras.zh-CN.md) | 相机与 3D 图层：镜头、对焦、曝光、色彩；多台相机；运镜、相机效果和构图参考线 |
| [视频剪辑](user-guide/video-editing.zh-CN.md) | 播放积木自己的视频时间轴：片段、音频轨、剃刀 / 波纹 / 滚动 / 外滑 / 内滑、淡入淡出、速度；可停靠和浮动的窗口 |
| [多人协作](user-guide/collaboration.zh-CN.md) | 共享项目、角色与分工、任务看板、评论、改动记录 |
| [剧本](user-guide/manuscript.zh-CN.md) | 先写完整个故事，并与场景关联 |
| [路线测试](user-guide/route-tester.zh-CN.md) | 走遍所有分支，找出玩家永远到不了的内容 |
| [系统界面、百科与成就](user-guide/system-screens.zh-CN.md) | 用预设设计标题、菜单、存档、设置等界面；游戏内百科；成就 |
| [混音器与 VST3 处理](user-guide/mixer.zh-CN.md) | 总线、效果、闪避；用 VST3 插件处理音频文件 |
| [体积、itch.io 与 Steam](user-guide/publishing.zh-CN.md) | 更小的导出、推送到 itch.io、Steam 上传包 |
| [配音与鉴赏模式](user-guide/voice-and-extras.zh-CN.md) | 录音与台本、口型，以及标题画面的鉴赏模式 |
| [导出指南（英文）](user-guide/export.md) | 网页与桌面作品导出、运行时要求和签名 |

## 扩展编辑器

| 文档 | 内容 |
| --- | --- |
| [模块开发入门](modding/getting-started.zh-CN.md) | 创建第一个扩展模块 |
| [模块开发指南（英文）](modding/README.md) | 运行时与编辑器扩展、清单、测试和兼容性 |
| [API 参考（英文）](api/README.md) | SDK 类型定义与扩展接口 |
| [协作协议（英文）](collab/PROTOCOL.md) | 房间如何通过 HTTP 工作：供内网穿透、虚拟局域网和代理工具参考 |
| [社区模组与预设](../community/README.zh-CN.md) | 下载模组和特效预设，或分享你自己的作品 |

## MCP / AI 编辑器工具

打开[独立指南入口](mcp/README.md)，选择[给人看的操作指南](mcp/HUMAN.md)或[给 AI 看的工具参考（英文）](mcp/AI.md)，含全部 58 个工具的参数。当前为内置助手工具，尚未提供外部可连接的独立 MCP 服务。

## 给 AI 阅读的文档

| 文档 | 内容 |
| --- | --- |
| [开发指南（AI 用，英文）](ai/DEVELOPING.md) | 代码结构、数据模型、修改与撤销机制、主机接口、扩展程序的做法、约定、构建和测试 |
| [使用指南（AI 用，英文）](ai/USING.md) | 用编辑器做游戏：流程图、场景、剧本格式、对白、声音、动画、交互、翻译、导出、AI 助手工具 |

## 开发与发布

- [架构说明（英文）](architecture/README.md)：各软件包的职责、数据流与设计决策。
- [构建与发布（英文）](architecture/build-and-release.md)：开发环境、打包与分发。
- [2.3.2 更新说明](release-notes/v2.3.2.md#简体中文)（之前的版本：[2.3.1](release-notes/v2.3.1.md#简体中文)、[2.3.0](release-notes/v2.3.0.md#简体中文)、[2.2.0](release-notes/v2.2.0.md#简体中文)、[2.1.1](release-notes/v2.1.1.md#简体中文)、[2.1.0](release-notes/v2.1.0.md#简体中文)、[2.0.0](release-notes/v2.0.0.md#简体中文)、[1.6.0](release-notes/v1.6.0.md#简体中文)、[1.5.0](release-notes/v1.5.0.md#简体中文)、[1.4.0](release-notes/v1.4.0.md#简体中文)、[1.3.1](release-notes/v1.3.1.md#简体中文)、[1.3.0](release-notes/v1.3.0.md#简体中文)、[1.2.0](release-notes/v1.2.0.md#简体中文)、[1.1.1](release-notes/v1.1.1.md#简体中文)、[1.1.0](release-notes/v1.1.0.md#简体中文)、[1.0.0](release-notes/v1.0.0.md#简体中文)、[0.3.1](release-notes/v0.3.1.md#简体中文)）：版本变化、下载与安装。

`main` 分支上的文档以当前源码为准。使用已发布的安装包时，请同时参考对应版本的更新说明与附件。
