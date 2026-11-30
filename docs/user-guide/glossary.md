# Glossary · 术语表

| English | 简体中文 | Meaning |
| --- | --- | --- |
| Project | 项目 | A folder containing `project.vne.json`, assets and modules |
| Chapter | 章节 | A part of the story with its own graph |
| Story flow graph | 剧情流程图 | The node graph that defines the order of scenes and logic |
| Node | 节点 | A box in the graph |
| Port | 端口 | A connection point on a node (inputs left, outputs right) |
| Connection / edge | 连线 | A link from an output port to an input port |
| Start | 开始 | Where the game begins |
| Scene / Page | 场景 / 页面 | A playable page made of elements (layers), including its dialogue and choices |
| Element / Layer | 元素 / 图层 | Anything in a scene: picture, character, text, media, dialogue, choice; has properties, keyframes and effects |
| Event | 事件 | Runs actions when the story passes through |
| Condition | 条件 | Branches on an expression (True / False) |
| Jump In / Jump Out | 跳转入口 / 跳转出口 | A numbered pair that continues the story elsewhere, also across chapters |
| Ending | 结局 | Ends a route |
| Choice | 选项 | An option the player picks; each has its own output port |
| Layer | 图层 | One element of a scene: background, character, text… |
| Composition | 合成 | The arrangement of layers in a scene; a *reusable composition* can be placed in many scenes |
| Portrait | 立绘 | One image of a character (a pose or face) |
| Skeleton / Bone / Part | 骨骼 / 骨头 / 部件 | A character's tree of bones with image parts, built in the Character studio or imported from Spine |
| Motion | 动作 | A character animation: keyframes of the skeleton, or an image sequence; one motion is the idle motion |
| Expression | 表情 | Changes to a character's parts (images, opacity, small pose changes), or a portrait for characters without a skeleton |
| Scene preset | 场景（预设） | Elements saved to your library with their keys and interactions, added or switched as one group |
| Room / Share / Join | 房间 / 共享 / 加入 | Working together: the person sharing runs a room with a code; others join from an editor or a browser |
| Timeline | 时间轴 | Where animations are edited |
| Keyframe | 关键帧 | A value at a point in time |
| Interpolation / easing | 插值 / 缓动 | How a value moves between keyframes |
| Effect graph | 特效节点图 | A node graph that processes a layer's image |
| Text box step | 文本框流程 | One click's worth of text in a text box, with its own speaker, color, text effect, picture, sound and event |
| Element bone / Bind | 骨骼（元素）/ 绑定骨骼 | Bones added to any element (shown under it in the layers panel); binding makes their pose the rest pose, after which moving them bends the element |
| Geometry nodes | 几何节点 | A node graph on an element that moves, copies and bends it with math |
| Copies (instances) | 副本 | Repeats of one element made by geometry nodes (grid, circle, line, curve) |
| Bend (deformer) | 弯曲 | A geometry node that bends the element's mesh: wave, twist, bend, bulge, wobble, squash, taper |
| Role | 角色 | What a member of a shared project may change: owner, editor, writer, viewer or custom |
| Personal code | 个人邀请码 | A team person's invitation code: joining with it gives their name and role |
| Assignment / Assignee | 分工 / 负责人 | Scenes or chapters given to people; only they (and the owner) may change them |
| Request edit access | 申请编辑权限 | Ask the owner for an assigned scene or another role |
| Task board / Status | 任务看板 / 状态 | Scenes as cards by status: to do, in progress, in review, done |
| Comment / Resolve | 评论 / 标记已解决 | Notes on the project, nodes, elements or lines; resolved ones are hidden by default |
| Change log | 改动记录 | Who changed what in a shared room |
| Community | 社区 | The repository folder of shared mods (`.vnemod`) and effect presets (`.vnefx`) |
| Driver | 驱动 | An effect node that sets a layer property each frame |
| Interaction / script | 交互 / 脚本 | A stack of visual-scripting blocks |
| Block | 积木 | One step of a script |
| Trigger (hat block) | 触发积木 | The “When …” block that starts a script |
| Behavior | 行为 | A reusable script |
| Variable | 变量 | A value the story remembers (game, persistent or scene scope) |
| Module | 模块 | An extension that adds features to the editor and/or the game |
| Node module (component) | 节点模块 | Module settings attached to one node, edited in its Modules tab |
| Preview | 预览 | Playing the story inside the editor |
| Export | 导出 | Building the standalone game |
| Problems list | 问题列表 | Validation errors and warnings |
