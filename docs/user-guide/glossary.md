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
| Manuscript | 剧本 | The whole story written as a script, kept in the project and linked to scenes, lines and choices |
| Link hint | 关联提示 | The thin margin line beside a linked paragraph (dashed when the texts differ) and the cards shown when the pointer rests on it, on a story node or on a line number |
| Use manuscript / Use game / Keep both | 用剧本覆盖 / 写回剧本 / 保留两边 | Settle a difference between a paragraph and its line: change the game, change the manuscript, or keep both |
| Stage direction (aside) | 舞台说明 | A manuscript paragraph in parentheses: for the writer, not made into game text |
| Route tester | 路线测试 | Plays every branch and reports unreachable scenes, never-offered choices, dead ends, endless loops and routes to endings |
| Extras menu | 鉴赏模式 | The title screen's gallery (CG), music room (BGM), scene replay, endings and route map |
| Unlock | 解锁 | An Extras entry becomes available once the player has seen, heard or reached it |
| Voice file name | 语音文件名 | The name a line's recording should have (`c1-s3-012`), used to match recordings to lines |
| Actor script | 台本 | A list of lines to record for one voice actor, with file names and notes |
| Lip sync / Blink | 口型 / 眨眼 | The mouth follows the voice's loudness; the eyes close for a moment every few seconds |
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
| System screens | 系统界面 | The title, menu, save, load, settings, log, confirm, Extras, codex, items and achievements screens; designed in the System screens tab or built in |
| Theme | 主题 | Font and colors shared by every system screen, built-in ones included |
| Screen preset | 界面预设 | A whole set of designed screens and a theme; built-in (Minimal, Classic, Sci-fi, Pixel) or saved by you (`.vneui` to share) |
| Codex | 百科 | The in-game encyclopedia; entries unlock when their name is said, by a block, or from the start |
| Achievement | 成就 | A goal players unlock with a block or by reaching an ending; can unlock on Steam too |
| Mixer / bus | 混音器 / 总线 | Volume, mute and effects per sound group (music, effects, voice, ambience, your own) |
| Ducking | 闪避（Ducking） | Music turns down while a voice plays |
| VST3 processing | VST3 处理 | Running VST3 plugins over a sound file in the editor (through Plugalyzer) and keeping the result |
| Compression | 压缩 | Exported games can ship pictures as WebP and audio as Opus; the project keeps its files |
| butler / SteamPipe | butler / SteamPipe | itch.io's uploader / Steam's upload system |
| Appearance | 外观 | The editor's look: solid or glass panels, a theme and an icon (Settings › Appearance); per computer, not per project |
| Glass | 玻璃 | See-through, blurred panels over the desktop (macOS app) or a wallpaper |
| Theme family | 色系 | Themes grouped as black, white and gray |
| Screen effect | 画面效果 | An effect graph over the whole frame of a page; on the global page, over every page (2.1) |
| Transition graph | 转场图 | A node graph that draws a transition from the last page, the next page and the progress (2.1) |
| Camera | 相机 | An element that films its page in 3D, with lens, focus, exposure and color settings; the topmost visible camera is used (2.2) |
| 3D layer | 3D 图层 | A top-level element placed at a depth (Z) and turned in 3D, filmed by the page's camera (2.2) |
| Depth of field | 景深 | The range of depths in focus; set by the camera's focus depth and aperture (2.2) |
| Framing guides | 构图参考线 | Camera frame, rule of thirds, safe areas and center drawn on the canvas; one button hides them (2.2) |
| Video edit | 视频剪辑 | The cut a *Play [video]* block plays: video clips on V1 and sounds on audio tracks, edited in the block's own timeline (2.3.1) |
| Audio track | 音频轨 | A track of sound clips in a video edit, played through a mixer bus; mute, solo, lock, volume (2.3.1) |
| Clip | 片段 | A piece of a video or sound file in a video edit: start, trim, length, speed, volume, fades (2.3.1) |
| Ripple edit | 波纹编辑 | An edit that moves everything after it on the track (ripple delete, ripple trim) (2.3.1) |
| Trash (Interactions) | 垃圾桶（交互） | The red corner of the block workspace: blocks or scripts dropped on it are deleted (2.3.2) |
| Offset (dialogue box) | 偏移（对白框） | How far the dialogue box is moved from where the text box style places it; with scale, rotation and opacity it is the dialogue element's transform (2.3.2) |
| Batch (AI) | 批量调用（AI） | Many assistant tool calls in one step, later ones using earlier results (`run_batch`, 2.3.2) |
| Time cue | 时间提示 | The event block “when [animation] reaches [seconds] s” (2.3) |
| Dock / floating window | 停靠 / 浮动窗口 | Panels of the page editor can be docked beside each other, stacked as tabs, or floated (2.3) |
| Transition node | 转场节点 | A story node between two pages: the next page opens with its transition; double-click it to edit its graph (2.1.1) |
| Connection transition | 连线转场 | A transition set on a story connection; it wins over the next page's own (2.1) |
| Wipe by map | 按贴图擦除 | Transition node: the next page appears where a grayscale picture is darker than the progress |
| Node group | 节点组 | Several nodes packed into one (⌘G); can be saved to My nodes for reuse |
| Reroute point / Frame | 转接点 / 框 | Graph helpers: a dot that tidies a connection / a titled box behind nodes |
| Shared value nodes | 共用数值节点 | Time, math, wave, noise… nodes used by both effect graphs and geometry nodes (val.*) |
| LUT (.cube) | 调色表（LUT） | A color table exported by Premiere, After Effects or DaVinci; applied by the Color table node |
| Lottie | Lottie | After Effects animation exported as JSON (Bodymovin); imported as a composition with keyframes |
| Tag | 标签 | A word on an element (#door) that global scripts can react to on any page |
| Element of the event | 触发事件的元素 | In an action, the element that started the script (e.g. the one clicked) |
| Keep running across pages | 跨页面持续运行 | A global script that does not start again on each page |
