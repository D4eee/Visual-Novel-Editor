# User guide

**English** · [简体中文](README.zh-CN.md) · [All documentation](../README.md)

Start with the [getting-started tutorial](getting-started.md), then explore the tools you need for your story.

## Guides

| Stage | Guide | What you will learn |
| --- | --- | --- |
| Start | [Getting started](getting-started.md) | Create a story with two routes, preview it, and export it |
| Plan | [Story flow](story-flow.md) | Chapters, nodes, choices, conditions, jumps, and endings |
| Write | [Manuscript](manuscript.md) | Write the whole story first, make scenes from it, and see which sentence became which line |
| Plan | [Importing a script](script-import.md) | Write scenes, dialogue and choices as plain text and import them |
| Compose | [Scenes and layers](scenes.md) | Layout, dialogue (the dialogue box can be moved, scaled, rotated and faded), characters, choices, and scene presets |
| Bring to life | [Characters](characters.md) | Skeletons, motions, expressions, Spine import, and the character library |
| Work together | [Working together](collaboration.md) | Share a project, join from an editor or a browser, roles and assignments, task board, comments, networks, Git-friendly files |
| Animate | [Animation](animation.md) | The After Effects-style timeline: layer bars, keyframes, graph editor, parent links, motion paths, markers, waveforms, expressions, and precomposing |
| Style | [Effects](effects.md) | Procedural effect graphs, screen effects, LUTs, node groups, and shaders |
| Style | [Transitions](transitions.md) | Transitions between pages and on story connections; transition graphs and GL Transitions code |
| Animate | [Video editing](video-editing.md) | Cut a video inside its play block (clips, audio tracks, editing tools, fades, speed) and the dockable windows of the page editor |
| Style | [Cameras](cameras.md) | Cameras and 3D layers: lens, focus and depth of field, exposure, color; several cameras, camera moves, camera effects, framing guides |
| Bend and copy | [Bones and geometry nodes](geometry.md) | Bend any element with bones; move, copy and bend it with node math |
| Interact | [Visual scripting](scripting.md) | Triggers, blocks, conditions, reusable behaviors; global scripts, tags and page blocks; the trash corner deletes blocks dropped on it |
| Build systems | [Game module](game-module.md) | Inheritance, global elements, sprites, lists, and collectibles |
| Organize | [Assets](assets.md) | Importing, previews, usage, relinking missing files, Lottie animations and .cube color tables |
| Track state | [Variables and characters](data.md) | Story data and character definitions |
| Extend | [Modules](modules.md) | Installing and using extensions |
| Test | [Preview and debugging](preview.md) | Preview scopes and debugging tools |
| Test | [Route tester](route-tester.md) | Play every branch: unreachable scenes, never-offered choices, dead ends, loops, routes to endings |
| Finish | [System screens, codex and achievements](system-screens.md) | Design the title, menu, save, settings and other screens from presets; an in-game encyclopedia; achievements (also on Steam) |
| Finish | [Mixer and VST3 processing](mixer.md) | Buses, effects, ducking, player volume sliders; bake VST3 plugins into sound files |
| Finish | [Voice acting and the Extras menu](voice-and-extras.md) | Voice file names, recordings and actor scripts; lip sync and blinking; gallery, music room, scene replay, endings, route map |
| Translate | [Translations](translations.md) | Ship one project in several languages; translate with AI or a spreadsheet |
| Publish | [Exporting your game](export.md) | Web, macOS, and Windows output |
| Publish | [Size, itch.io and Steam](publishing.md) | Size report, WebP and Opus compression, pushing to itch.io, a Steam upload folder and Steam achievements |
| Save | [Projects and recovery](projects.md) | Project files, saving, backups, and recovery |
| Get help from AI | [AI assistant](ai-assistant.md) | Connect Claude or an OpenAI-compatible model and let it edit your project; batches, step and length limits, long conversations |
| Personalize | [Settings](settings.md) | Language, [appearance](settings.md#appearance) (solid or glass, black / white / gray themes, the editor icon), font size, editing, AI and image generation settings |
| Reference | [Keyboard shortcuts](shortcuts.md) · [Glossary](glossary.md) | Controls and terminology |

## Find your way around

| Area | Purpose |
| --- | --- |
| **Top bar** | Project tabs, the ✦ AI assistant, undo/redo, preview scope and language, 🎮 game systems (system screens, codex, achievements, mixer, publishing), translations, export, modules, Settings, and interface language |
| **Left rail** | Story outline, assets, variables, characters, and module panels |
| **Center workspace** | Chapter graphs, scene composition, and node logic, opened in separate tabs. The manuscript (**Ctrl/⌘+Shift+M**) opens beside them or fills them |
| **Page panels** | Timeline (keyframes), Interactions (visual scripting with Test; play blocks open their video editor); dock, stack or float them (2.3) |
| **Inspector** | Properties of the selected node, element, or other object; elements have Options, Effects, and Presets tabs. The AI assistant panel opens to its right |
| **Status bar and console** | Save status, project location, and issues grouped by node, with severity and text filters |

Hover a control or field label briefly to see its help text. On canvases, use the mouse wheel to zoom and drag empty space to pan.

Use **Ctrl/⌘+Z** to undo and **Ctrl/⌘+Shift+Z** to redo. The 🕘 button next to them (**Ctrl/⌘+Shift+H**) lists every step, including the AI assistant's, and jumps back or forward to any of them.

**Ctrl/⌘+K** opens the command palette: type to jump to a scene, chapter, element, character or asset, or to run a command (new scene, preview, export, translations, settings…). Start with **>** to list only commands. **F1** lists the keyboard shortcuts.

In a narrow window (or with the AI assistant open) the left panel and then the inspector tuck away so the work area keeps its room; their buttons then open them over the work area (**Esc** closes). While a preview runs, the inspector makes room for the game, and the preview's debug panel can be folded away.

Chinese translations are available for [Getting started](getting-started.zh-CN.md), [Game module](game-module.zh-CN.md), [System screens](system-screens.zh-CN.md), [Mixer](mixer.zh-CN.md) and [Publishing](publishing.zh-CN.md). See the [Chinese index](README.zh-CN.md) for the current translation coverage.
