# MCP · AI 工具指南 / AI Tool Guides

[项目首页](../../README.zh-CN.md) · [Documentation](../README.md)

让 AI 读取剧情、编排场景、制作动画、设计系统界面，并检查故事分支。根据你的使用方式选择下面的指南。

| 给谁看 / Audience | 入口 / Guide | 内容 / Contents |
| --- | --- | --- |
| **使用软件的人** | [用户指南 · 中文](HUMAN.md) | 配置模型、开始创作、示例指令、撤销、常见问题 |
| **操作编辑器的 AI** | [AI agent reference · English](AI.md) | 工作流程、全部 58 个工具、参数、结果、限制与调用示例 |

> **当前支持范围 / Current support**
>
> 本软件目前提供的是**内置 AI 助手的 MCP 格式工具**，还没有供外部 MCP 客户端连接的独立服务。不能把编辑器网址当成 MCP server URL，也没有可直接使用的 `mcpServers` 启动配置。
>
> The editor currently exposes MCP-shaped tool definitions **inside its built-in assistant**, not a standalone MCP server. External MCP clients cannot connect directly with the current implementation.

## 从哪里开始 / Start here

- 想让 AI 帮你做游戏：打开[用户指南](HUMAN.md)，完成模型设置后，在编辑器的 **✦ AI** 面板中提出需求。
- 想让另一个 AI 理解工具：给它 [AI.md](AI.md)；文档只描述接口，不会自动给外部 AI 增加工具权限。
- 想修改软件或实现外部 MCP 接入：先读 [AI 开发指南](../ai/DEVELOPING.md)；本页没有添加新的运行时代码。

## 源码依据 / Source baseline

按 **2.3.2** 源码核对（[v2.3.2](https://github.com/D4eee/Visual-Novel-Editor/tree/v2.3.2)）。2.3.2 新增 `run_batch`（一步执行最多 100 次调用，可用 `{"$ref": "0.element_id"}` 引用前面的结果），每次回复的步骤上限改为可设置（默认 60），回复长度默认 16k、最高 128k 并自动适配服务上限，长对话会自动压缩，位置可以写成 `"50%"`，对白元素可以设置变换。2.3.1 把剪辑功能移进了播放视频的积木（`get_video_edit` / `edit_video`）。

| Source | Responsibility |
| --- | --- |
| [Editor tools](../../packages/editor/src/ai/tools.ts) | 58 个工具的定义、参数与执行 |
| [Agent helpers](../../packages/editor/src/ai/context.ts) | 对话压缩、`run_batch` 引用、画面比例单位（2.3.2） |
| [Agent loop](../../packages/editor/src/ai/agent.ts) | 上下文、模型循环（步骤上限、截断处理、上下文已满时重试）、只读模式、撤销 |
| [Model service](../../packages/host/src/ai.ts) | Anthropic / OpenAI-compatible 请求转换；回复长度上限的自动适配 |
| [Browser host](../../packages/host/src/server.ts) | 编辑器 HTTP 服务；不是 MCP transport |
| [Desktop shell](../../packages/desktop/src/main.ts) | Electron IPC；不是 MCP transport |

维护时请同时核对工具 schema、执行逻辑和只读标记；以正在运行的版本为准。
