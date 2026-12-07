# Developing Visual Novel Editor — a guide for AI agents

> **中文说明：**本文写给要修改或扩展本程序的 AI（以及开发者）。读完后应能知道代码在哪里、数据怎么流动、加一个新功能要改哪些文件，以及提交前必须跑哪些检查。使用软件制作作品，请看 [USING.md](USING.md)。

This document describes Visual Novel Editor **2.3.2** (engine 1.9.2, project format 15, module API 1.14.2, collaboration protocol 2). From 2.0 the application version and the engine version are separate: `package.json` holds the application version; `ENGINE_VERSION` in `core/src/defaults.ts` changes only when games, projects or modules see a difference. It is written so that an AI coding agent can start changing the program safely within one read: where things live, how data flows, the recipes for common changes, and the checks to run before committing.

For how to *use* the editor to make a game, read [USING.md](USING.md). Longer background: [architecture](../architecture/README.md), [build and release](../architecture/build-and-release.md), [modding guide](../modding/README.md), [API reference](../api/README.md).

---

## 1. What the program is

A desktop (Electron) and browser editor for branching visual novels, plus the game runtime that plays them.

- **Authoring:**
  - a story graph of chapters, scenes and logic nodes;
  - scene composition with layers;
  - an After Effects-style timeline (keyframes, expressions, precompositions);
  - Scratch-style block scripts;
  - effect graphs (shaders).
- **Game runtime:** one runtime renders the editor canvas, the preview, and exported games for macOS, Windows, Linux and the web.
- **Extensibility:** built-ins are registered through the same registries as third-party **modules**.
- **Extras:**
  - AI assistant (Claude or OpenAI-compatible, with MCP-style tools);
  - image generation;
  - translations;
  - script import;
  - English and Simplified Chinese UI.

Tech: TypeScript everywhere, React 19 editor, esbuild bundling, Canvas 2D rendering (WebGL only for shader effects), immutable copy-on-write project state, JSON project files.

---

## 2. Repository map

```
packages/
  core/       Pure TS (no DOM). Data model, registries, graph rules, validation, migrations,
              expressions, history (undo), i18n helpers, localization, script parser.
  runtime/    The game engine: rendering, animation, scenes, game loop, UI (save/load, log,
              settings), script engine, built-in node/layer/block/effect definitions.
              Used by the editor canvas + preview AND bundled into exported games as player.js.
  host/       Node side. File system, projects, assets, module store, exporter, AI and image
              service proxies. Exposed as an RPC "host API" (api.ts).
  desktop/    Electron main/preload for the editor, and the tiny player shell of exported games.
  editor/     React editor UI. Talks to the host only through the RPC API (host.ts `call`).
sdk/          Public typings (sdk/types/index.d.ts) and helpers for module authors.
templates/    New-module template (templates/extension).
examples/     games/like-human (uses every feature), extensions/* (example modules).
tests/        node:test suites; tests/lib.ts re-exports what tests need (bundled to dist/test/vne.mjs).
scripts/      build.mjs, package-desktop.mjs, package-web.mjs, check-i18n.mjs, gen-api-docs.mjs …
docs/         user-guide/, modding/, architecture/, api/ (generated), release-notes/, ai/ (this).
resources/    icons, runtime templates for export.
```

Path aliases: `@vne/core`, `@vne/runtime` (see `tsconfig.json`). Build output goes to `dist/` (`dist/editor`, `dist/player`, `dist/desktop`, `dist/server.js`, `dist/test/vne.mjs`).

### Key files

| Area | File | What it holds |
| --- | --- | --- |
| Data model | `core/src/types.ts` | `Project`, `StoryNode`, `SceneData`, `Layer`, `AnimationClip`, `Track`, `Keyframe`, `Character`, `Asset`, `Composition`, `ScriptStack`/`Block` … |
| Defaults / versions | `core/src/defaults.ts` | `ENGINE_VERSION`, `API_VERSION`, `createProject`, `createNode`, `createLayer`, `newId`, `GLOBAL_NODE_ID` |
| Format + migrations | `core/src/types.ts` (`PROJECT_FORMAT_VERSION`), `core/src/migrate.ts` | Every format bump adds a `{ from, describe, run }` step |
| Registries | `core/src/registry.ts` | `Engine` with `nodeTypes`, `layerTypes`, `blocks`, `interpolators`, `transitions`, `effectNodes`, `geoNodes`, … `PropDef`, `PropType`, `LayerTypeDef` (`interactiveWhen`, `pointer` gets `state`), `BlockDef`, `GeoNodeDef` |
| Graph rules | `core/src/graph.ts` | `nodePorts`, `connect`, `choicePort` (`c:<choiceId>`), `SCENE_DEFAULT_PORT` (`next`), `syncSceneChoiceEdges`, `startNode` |
| Elements helpers | `core/src/elements.ts` | `sceneLines`, `sceneChoices`, `choiceLayers`, `DIALOGUE_LAYER`, `CHOICE_LAYER` |
| Validation | `core/src/validate.ts` | Problems shown in the status bar / problems panel |
| Undo | `core/src/history.ts`, `core/src/syncedHistory.ts` | Snapshot `History<T>`: `update(label, recipe, {mergeKey})`, `undo`, `redo`, `steps()`, `go(n)`. `SyncedHistory` (shared projects) keeps operations instead and undoes only one's own changes |
| Teams (roles, assignments, comments) | `core/src/team.ts`, `editor/src/team/*` | `Perm`, `ROLE_PERMS`, `permsOf`, `Actor`, `classifyOp` (which permission an operation needs), `checkOps` (returns a `Denial` or null), `assigneesOf`, `mayWorkOn`, `teamOf`; editor: `teamOps.ts` (comments, tasks, people, `nodeTeamItems` menu items, `denialMessage`, `requestAccess`), `TeamWindow.tsx` (board, comments, people and invitations, change log; `NodeTeamBadges`, `SceneLockBanner`, `SceneCommentsButton`, `TeamButton`) |
| Manuscript | `core/src/manuscript.ts`, `editor/src/manuscript/*` | `Project.manuscript.blocks` (`MsBlock { id, text, link? }`, `MsLink { chapterId? | nodeId, item?, accepted? }`); `parseBlock` (same grammar as the script importer, plus `(asides)`), `sections`, `blocksToScript` (script line → block id), `resolveLink`, `linkState` (`none/ok/changed/broken`), `proposeMatches`, `manuscriptStats`, Fountain / Markdown / text conversions; editor: `msOps.ts` (editing, `generate` via `applyScriptDraft`, `pushBlock/pullBlock/acceptDifference`, `pushSection/pullSection`, `autoLink`, `manuscriptFromGame`), `ManuscriptPanel.tsx` (page, outline, find, files; `ManuscriptToggle`), `MsHints.tsx` (`LinkCard`, `PassageCard`, `LineLinkMark`, `useHints`), `docx.ts` (stored-ZIP writer, reader with `DecompressionStream`). Prefs `manuscript` / `manuscriptHints` turn it off; `session.ui.manuscript` is `null / 'split' / 'full'` |
| Hover cards | `editor/src/ui/HoverCard.tsx` | `hoverProps(render, { delay, side })` on any element; `GNode.hover` in `GraphCanvas` replaces the node tooltip |
| Route tester | `core/src/routes.ts`, `editor/src/routes/RouteTester.tsx` | `exploreRoutes(engine, project)`: breadth-first over (node, variables) states, three-valued conditions (`unknownVariables` makes script-written variables "maybe"), findings `neverReached/blocked/choiceNever/branchNever/deadEnd/loop/noEnding/capped`, shortest route per ending (0-1 BFS by scenes), longest simple route |
| Voice | `core/src/voice.ts`, `editor/src/voice/VoiceManager.tsx` | `voiceLines` (reading order), `suggestVoiceKey`, `assignVoiceKeys`, `matchVoiceAssets`, `actorScript`; `DialogueLine.voiceKey/voiceNote` |
| Lip sync, blinking | `runtime/src/face.ts`, `core.character` draw | `Faces` (`speak`, `mouthOpen`, `eyesClosed`; loudness read once with `decodeAudioData`, never through the playing element), `facePortrait`; `SceneView.face`; `Character.lipSync/blink` (`FaceSwap`) |
| Extras menu | `core/src/extras.ts`, `runtime/src/unlocks.ts`, `runtime/src/ui.ts` (`openExtras`, `routeMap`) | `extrasOf`, `galleryAssets` (tag CG), `musicAssets` (tag BGM), `replayScenes` (`SceneData.replay`), `endingNodes`; `Unlocks` (localStorage `<key>:unlocks`, memory in previews; `unlockAll`), `sceneLinks`; `GameRuntime.replayScene`, `GameOptions.titleScreen/unlockAll` (preview scope `title`) |
| Collaboration ops | `core/src/collab.ts` | `diff`, `applyOps`, `undoOps`, `isIdArray`, `touchedPaths`: changes as path operations (`set/del/ins/rm/ord`, id arrays addressed by element id) |
| Project files | `core/src/split.ts`, `host/src/projects.ts` | Format 7 layout: `project.vne.json` + `nodes/<id>.json` + `.vne/editor.json`; `readProjectJson`, `writeProjectFiles` (only changed files are written) |
| Immutable updates | `core/src/produce.ts` | `produce(state, draft => …)` (Immer-like, structural sharing) |
| Translations | `core/src/localize.ts` | `collectTexts`, `localizeProject`, keys like `line:<id>`, `choice:<id>`, `prop:<layer>:<key>` |
| Script format | `core/src/scriptImport.ts` | `parseScript`, `sceneToScript` |
| Page inheritance | `core/src/inherit.ts` | What continues from one scene ("page") to the next; global page |
| Built-in nodes | `runtime/src/builtins/nodes.ts` | `core.start/scene/event/condition/random/wait/jumpIn/jumpOut/ending/comment` |
| Built-in layers | `runtime/src/builtins/layers.ts` (+ `textbox.ts`, `freeDialogue.ts`, `game.ts`, `geonodes.ts`) | background, image, character, text, **textbox** (steps: `textbox.ts`), shape, button, dialogue, choice, hotspot, video, audio, group, composition, particles, sprite, inventory, freeDialogue, **bone** (`core.bone`, not drawn) |
| Geometry nodes and bones | `runtime/src/geometry.ts`, `runtime/src/builtins/geonodes.ts`, `editor/src/geometry/*` | `evaluateGeometry` (per-copy field evaluation), `deformPoint`, `skinning` / `boneMatrices` / `bonesOf`, `drawWarped` (textured triangle mesh), `instanceProps`; the `geo.*` nodes and `GEO_PRESETS`; editor: `GeoNodesPanel` (graph editor + `BonesBox`), `BoneOverlay` (canvas handles), `geoOps.ts` (add / bind / unbind bones, open geometry, right-click items) |
| Built-in blocks | `runtime/src/builtins/blocks.ts`, `game.ts` | ~150 Scratch-style blocks (events, control, looks, sound, sensing, operators, variables, story, lists, sprites, items) |
| Easing / transitions | `runtime/src/builtins/basics.ts` | interpolators `linear step easeIn easeOut easeInOut backOut elastic bounce bezier`; transitions `none fade dissolve slide wipe zoom blinds` (transition graphs: see Transitions and screen effects) |
| Animation | `runtime/src/animation.ts`, `runtime/src/trackExpr.ts` | `sampleClip`, `sampleTrack`, `clipEnd`, track expressions (safe parser, no JS eval). Props with `clock: true` also get `<key>Since` (seconds since the active key) |
| Character rigs | `runtime/src/rig.ts`, `core/src/spine.ts` | `rigPose`, `boneWorlds`, `drawRig`, `hitRigPart`, `characterFrame` (which pose / frame / portrait a character shows); `importSpine`, `parseSpineAtlas` |
| Rendering | `runtime/src/render.ts`, `runtime/src/stage.ts`, `runtime/src/editview.ts` | `drawScene`, `drawLayerList`, `hitTest`, `layerMatrix`, `createEditView` (editor canvas view). `computeDrives` evaluates effect drivers and geometry nodes once per frame (`view.geo`); `drawLayer` draws one element per geometry copy, and draws bent elements (bones / bend nodes) to a buffer and back through a mesh |
| Game loop | `runtime/src/game.ts`, `runtime/src/scene.ts` | `GameRuntime` (saves, settings, backlog, voice, skip), `ScenePlayer` (one scene: dialogue, choices, scripts, animation) |
| Player UI | `runtime/src/ui.ts`, `runtime/src/styles.ts`, `runtime/src/strings.ts` | Save/load, log, settings screens; runtime strings (en, zh-CN) |
| Host API | `host/src/api.ts` | All RPC methods (see §5) |
| Editor shell | `editor/src/App.tsx` | Top bar, session layout, global shortcuts, dialogs host |
| Editor state | `editor/src/state/store.ts`, `session.ts`, `prefs.ts` | Global store, one `ProjectSession` per open project, editor preferences |
| Scene editor | `editor/src/scene/*` | `SceneEditor` (tabs), `CompositionCanvas`, `LayersPanel`, `Timeline`, `ScriptView`, `sceneOps.ts` (all scene mutations) |
| Story graph | `editor/src/story/*`, `editor/src/graph/GraphCanvas.tsx` | Graph view, inspector, script import |
| Inspector fields | `editor/src/inspect/PropEditor.tsx` | Renders a `PropDef` by its `type` |
| Character studio | `editor/src/character/CharacterStudio.tsx` | Skeleton, motions, expressions, import (Spine, image sequences, layered images); opened with `store.openStudio({ characterId, tab })` |
| Collaboration | `host/src/collab/room.ts`, `host/src/collab/server.ts`, `editor/src/collab/*` | `Room` (shared state, change log, members, presence, long polling), `CollabServer` (HTTP, serves the editor to browsers), `CollabClient` (confirmed state + pending changes, rebase, reconnect), transports, `CollabUI.tsx` (share / join dialogs, members bar, presence on graph and canvas). Protocol: `docs/collab/PROTOCOL.md` |
| Preset library | `host/src/library.ts`, `editor/src/library/*` | User-folder library of scene, character and system-screen (`ui`, 1.6) presets (`library.ts` save/load/merge, `LibraryPanels.tsx` UI); `library.export` / `library.importFiles` share one entry as a file |
| Node graphs (2.1) | `core/src/nodeGraphs.ts`, `editor/src/graph/NodeGraphEditor.tsx`, `editor/src/graph/previews.tsx`, `editor/src/graph/myNodes.ts`, `runtime/src/builtins/valueNodes.ts` | `flattenGraph` (evaluators call it: groups expanded with ids `<group>/<node>`, reroutes bypassed, frames dropped; cached per graph object), `groupNodes` / `ungroupNode`, `GROUP_NODE` / `REROUTE_NODE` / `FRAME_NODE`, `layoutGraph(g, sizeOf)` (2.1.1: columns by longest path, stacked by real size; `editor/src/graph/layout.ts` `tidyNodeGraph(engine, g)` estimates sizes and is called wherever a ready-made or AI-written graph is added), `VALUE_NODE_MIGRATION` (entries may `rename` / `copy` inputs; connections follow) + `migrateValueNodes` (format 12: `fx.time`, `geo.wave`… → shared `val.*`; the old defs stay registered with `hidden: true`), `forEachNodeGraph`. `NodeGraphEditor` is the one graph editor for effect, screen-effect, transition and geometry graphs (group navigation path, `__gin` / `__gout` pseudo nodes inside groups, reroutes, frames via `GraphCanvas` `variant`, "My nodes" in localStorage `vne.myNodes.v1`). Live previews: the renderer calls `fxProbe(key)` (`runtime/src/effects.ts`) → `globalThis.__vneFxProbe = { key, node(id, outputs) }` set by `usePreviews`; keys are `<layerId>`, `post:<pageId>`, `transition:<graphId>`; `vne-redraw` asks the canvas for one frame |
| Effect nodes (2.1) | `runtime/src/builtins/effects21.ts`, `runtime/src/lut.ts`, `editor/src/effects/FxGraph.tsx` | Coordinates, fractal noise, Voronoi, pattern, image, LUT (`parseCube`, `lutAtlas`, `lutFromText`; `AssetLoader.text(id)`), color ramp, threshold, channel, bloom, grain, dither, displacement map, sample by UV, transform, twirl, image math, mix images; transition nodes `tr.from/to/progress/wipe/glsl` (`kinds: ['transition']`, read `ctx.transition`), `glTransitionSource`. `ShaderRunner.run(…, second, third)` binds `u_image2` / `u_image3`. Image space in shaders: `P = vec2(uv.x, 1.0 - uv.y)`. 2.1.1: `fx.gradientMap` → `fx.colorRamp` (format 13; ramp has `amount`), `fx.noise` / `fx.gradient` hidden (Fractal noise and Coordinates take `colorA` / `colorB`); `val.drive` / `val.driveColor` `kinds: ['effect']`, `val.layerProp` not in transitions |
| Transitions and screen effects (2.1) | `core/src/transitionPresets.ts`, `runtime/src/render.ts` (`screenEffectsOf`, `applyScreenEffects`, `drawTransitionGraph`), `runtime/src/game.ts` (`edgeTransition`), `editor/src/transitions/*`, `editor/src/effects/EffectsPanel.tsx` (`ScreenEffect`) | `TRANSITION_PRESETS`, `ensureTransitionPreset` (copied into `project.transitionGraphs` once, by `presetId`); `TransitionRef.type: 'graph'` + `graphId`; `StoryEdge.transition` wins over the page's; `SceneData.post` (page, then global page) is applied to the finished frame in the game, the editor canvas (`ui.hidePost` hides it) and page pictures (`pageCanvas` in `ai/snapshot.ts`). `TransitionField` is the picker; `TransitionWorkspace` (tab id `transition:<graphId>`) previews between two pages. 2.1.1: story node `core.transition` (`TransitionNodeData { transition }`; `createData` gives each node its own graph via `addTransitionGraph(project, presetId)`; `game.ts` sets the next page's transition as the story passes it, a later connection's transition still wins; `lastTransition` for tests); `insertTransitionNode(engine, draft, edgeId, name, transition?)` in `core/src/transitionNodes.ts`; double-click goes through `NODE_OPENERS` in `editor/src/state/session.ts` (`openTransitionNode`); `transitions/TransitionOutline.tsx` lists graphs in the outline |
| Global scripts on pages (2.1) | `editor/src/scene/SceneEditor.tsx` (`SceneScripts`: `ui.scriptScope` page / global / both), `editor/src/script/BlockEditor.tsx` (`BlockCtx.hostPage`, `projectTags`, element picker), `runtime/src/script.ts`, `runtime/src/globals.ts` | Element slots: `@event` (`ctx.event.layerId`) and `#tag:<tag>` (`layersWithTag`; actions run once per element, hats match the event's element); blocks naming an element not on the shown page are skipped with a warning (`absentLayers`, `pageOfLayer`, `ScenePlayer.skippedNotes`). `ScriptStack.persist` (global page): one `ScriptEngine` in `GlobalPage` (`startScripts`, `dispatch`; host `scene` is a getter for the current page), excluded from each page's stacks. Blocks `core.whenPageStarts` (`scene.enter` now carries `nodeId`), `core.currentPage`, `core.pageIs`, `core.hasTag`; arg type `page`. `Layer.tags` |
| Lottie import (2.1) | `core/src/lottie.ts`, `editor/src/lottie/importLottie.ts` | `lottieToComposition(json, { createLayer, newId })` → `{ composition, pictures, pictureLayers, warnings, duration }`: layer → outer group (p, s, r, o) + anchor group, shapes → `core.shape` `shape: 'path'` (`bezierToPath`, rect / ellipse / star paths, path keys morph via `lerpPath` in `runtime/src/animation.ts`, prop `morph: true`), parenting → `Layer.link` with the parent's anchor subtracted, keys keep `bez` / `step`, in/out → `clip.spans` |
| Cameras and 3D layers (2.2) | `runtime/src/builtins/camera.ts` (`CAMERA_PROPS`, layer type and blocks), `runtime/src/camera.ts`, `runtime/src/render.ts` (`drawScene` → `drawCameraScene`, camera-aware `hitTest` / `layerContains`), `editor/src/scene/CameraInspector.tsx`, `editor/src/scene/CameraOverlay.tsx`, `editor/src/scene/ElementTabs.tsx` (`CAMERA_PRESETS`) | World space: page pixels, z away from the viewer, page at z 0. `resolveCamera(view)` picks the camera (a block's `view.cameraSwitch` wins, else the topmost visible one inside its in/out points) and blends switches. `placement` puts a top-level element on its plane (`Layer.threeD`: `props.z`, `rotationX`, `rotationY`); `worldOrder` sorts far to near, `screenOrder` lists screen-fixed layers (`LayerTypeDef.screenFixed`, `Layer.space`). Parallel planes draw with an affine Canvas2D transform, turned planes with WebGL (`PlaneRenderer`). Then depth of field (thin-lens `circleOfConfusion`, bokeh shader), the `CAMERA_POST` shader (exposure, white balance, contrast, saturation, distortion, chromatic aberration, vignette, grain, motion blur), a LUT, and the camera's effect graph (`applyScreenEffects`, key `camera:<id>`). The editor shows the page (`view.noCamera`) or the camera picture (`ui.cameraView`). |
| Video edits and windows (2.3 / 2.3.1) | `runtime/src/mediaEdit.ts` (`MediaEdit`: `video` clips on V1, `audioTracks`, `audio`; `editStateAt`, `editLength`, `hasEdit`), `runtime/src/timelineMedia.ts` (`clipStateAt`, `clipLength`, `fadeAt`), `runtime/src/builtins/layers.ts` (video instance `playEdit`: switches source, seeks, speed, gain via `clipGain`, sound clips through `rt.audio.track`, gaps draw nothing, `media.ended` at the end), `runtime/src/builtins/blocks.ts` (`core.playMedia` arg `edit`, type `mediaEdit`), `runtime/src/scene.ts` (`media(id, 'play', edit)`), `editor/src/scene/VideoEditor.tsx` (modal; `findBlock`; the edit is mapped to an animation-shaped object so `sequenceOps.ts` works on it), `editor/src/script/BlockEditor.tsx` (✂ chip, double-click, `BlockCtx.openMediaEdit`), `editor/src/ui/dock/Dock.tsx`, `editor/src/scene/SceneEditor.tsx` (`scenePreset`, `SceneUI.videoEdit`, `SceneUI.reveal`), `runtime/src/builtins/timeline.ts` (`core.atTime`, `BlockDef.timing`) | The page timeline is the keyframe timeline (`Timeline.tsx`). Editing ops are pure functions (`sequenceOps.ts`) re-applied to the edit as it was when a drag started. 2.3.0's page-level `AnimationClip.audioTracks` / `audio`, `MediaClip` speed / gain / fades and `ClipSpan` fades are still played by `AnimationPlayer` for projects made with 2.3.0, but nothing edits them any more. The dock layout is saved in `localStorage['vne.dock.scene.v1']`. |
| Appearance (2.0) | `editor/src/state/prefs.ts`, `editor/src/settings/SettingsWindow.tsx` (`AppearancePrefs`, `GlassPrefs`, `IconPrefs`), `editor/src/ui/AppIcon.tsx`, `resources/icons/choices/` | Themes (`THEMES`, families, `themeVars` writes every color variable; light themes set `html.light`), glass (`html.glass`, panel variables become translucent, wallpapers `GLASS_BACKDROPS`, macOS `vneHost.setVibrancy`), icon (`BUILTIN_ICONS`, custom icons as data URLs, `vneHost.setAppIcon` → `vne:appIcon` saves `userData/app-icon.png` and sets the Dock / window icon). New CSS must use the variables (`--bg`, `--panel*`, `--line*`, `--text*`, `--fg-rgb`, `--accent-rgb`, `--on-accent`, `--popover`, `--float-bg`, `--graph-*`, `--node-bg`), never fixed dark colors. |
| Game systems (1.6) | `editor/src/systems/*`, `editor/src/export/compress.ts`, `host/src/tools.ts`, `host/src/publish.ts` | System screens designer, codex and achievements editors, mixer and VST3 dialog, Publish dialog, the 🎮 menu (`menu.ts`); export compression; Plugalyzer and butler; Steam folder and export cache |
| AI assistant | `editor/src/ai/*`, `host/src/ai.ts` | `tools.ts` (MCP-style tools; `run_batch` runs other tools in order and resolves `{"$ref": "N.path"}`; `stageUnits` turns `"50%"` / `"10vw"` into stage pixels in `cleanProps` and `add_keyframes`), `agent.ts` (loop: `prefs.aiMaxSteps` rounds, default 60; `stopReason: 'max_tokens'` → cut-off tool calls are answered with an error result instead of run, cut-off text is continued up to 3 times; `CONTEXT_TOO_LONG` from the host halves the size budget and retries), `context.ts` (pure, tested: `compactMessages(messages, budget)` shortens older tool results / pictures / long tool inputs, then drops the oldest exchanges at a user turn, keeping the newest messages as the same objects; `resolveRefs`; `stageUnit`), `ChatPanel.tsx`, `snapshot.ts` (scene picture). `host/src/ai.ts`: default `maxTokens` 16000 (a saved 4096 — the old default — is raised), ceiling `MAX_REPLY_TOKENS` 128000, 10-minute timeout; `outputCeiling(msg, requested)` reads a lower ceiling from a service error and the request is retried (remembered per model), `max_completion_tokens` is used after an OpenAI-compatible service asks for it, `isContextError` → `CONTEXT_TOO_LONG`; OpenAI `finish_reason: 'length'` is reported as `max_tokens` even with tool calls |
| i18n | `editor/src/i18n/en.ts`, `zh-CN.ts` | Every UI string, both languages |
| Styles | `editor/src/styles.css` | One stylesheet; CSS variables for theme |

---

## 3. Core concepts

**Project** (`project.vne.json` in a project folder, with `assets/` and `modules/`).
- `chapters[]`, plus `nodes` (a map of id → `StoryNode`) and `edges[]`.
- `characters`, `variables`, `assets`, `compositions`, `effectGraphs`, `behaviors`, `items`.
- `localization`, `settings` (with `extras`).
- `team` (1.4) and `manuscript` (1.5): editor-only, removed by `stripForExport`.
- 1.6: `ui` (theme and designed system screens, `core/src/uiScreens.ts`), `codex` (`core/src/codex.ts`), `mixer` (`core/src/mixer.ts`), `achievements` and `settings.publish` (`core/src/publish.ts`); Ending nodes may have `achievementId`. All four ship in games; `findReferences` walks them so their assets are exported.

**Story graph.**
- Every node belongs to a chapter. Edges connect `{node, port}` → `{node, port}`.
- Flow ports carry execution; data ports are pulled.
- A scene node has one output per choice (`c:<choiceLayerId>`) or, without choices, `next`.
- `core.jumpOut` / `core.jumpIn` with the same number link chapters.

**Scene** (`SceneData` in `node.data`).
- `layers[]`: flat, with `parentId` for groups and optional `link` for parent links.
- `animations[]`: clips with `tracks`, `media` clips, `spans` (in/out points), markers.
- `scripts[]`: block stacks.
- `localVariables`, `transition`, `hideTextbox`, `holdSeconds`, `background`.
- Dialogue is a `core.dialogue` layer (`props.lines: DialogueLine[]`). Each choice is a `core.choice` layer (`props.text`, condition, effects).

**Layer.**
- `props` are defined by the layer type's `PropDef[]` (`visual()` adds x, y, scaleX/Y, rotation, anchorX/Y, opacity…).
- `geometry` (optional): a geometry node graph (`{ nodes, edges }`, same shapes as effect graphs).
- `deform` (optional): bone bending, `{ bind: { boneId: matrix }, grid, falloff, pad, showMesh }`. Bones are `core.bone` layers whose `parentId` is the element (or another bone); their x/y/rotation are in the parent's space. Layers with children that are not groups are not drawn as groups: `childrenOf(null)` skips them and only groups draw children.
- Text boxes: `props.steps` (`TextStep[]`: text, speaker, color, effect, speed, image `{assetId, side}`, event, sound) and `props.step` (animatable, `clock`). Live state keys starting with `_` (`_stepT`, `_shown`, `_ended`, `_hide`) are per-play only.
- A track animates one prop: `Track { layerId, prop, keyframes, expr? }`.

**Global page.**
- The node `GLOBAL_NODE_ID` ("global") holds elements drawn on every page, such as HUD and music.
- Elements that keep running are inherited by the next page (`inherit.ts`).

**Characters.**
- `portraits` are images.
- Optional `rig` holds `bones`, which form a tree through `parent`; rotation is in degrees, clockwise, with y down. It also holds `parts` with `attachments`, which are images (an atlas `region` is optional), plus `origin`, `width` and `height`.
- `motions` are either `kind: 'rig'` (`tracks` of `{ target: 'bone'|'part', id, prop, keys }`) or `kind: 'frames'` (`frames`, `fps`). Bone motion values add to the rest pose (x/y/rotation) or multiply it (scale).
- `expressions` hold per-part `{ attachment, opacity }` and per-bone offsets, or a `portraitId`. `defaultMotion` is the idle motion.
- `core.character` layers have `motion` (type `motion`, `clock: true`), `expression`, `motionSpeed` and `display`.
- The time a motion plays from is `motionSince` when it comes from the timeline. Otherwise it is the time since a script set the motion; the layer instance stores `{ motion, start }`, and `restart()` starts the motion again.
- A one-shot motion falls back to `defaultMotion` when it ends (`characterFrame`).

**Compositions.** Reusable layer groups (`project.compositions`), optionally with their own `animation`. They are instanced by `core.composition` layers (`startAt`, `speed`, `playback`).

**Engine / registries.** `createEngine()` (runtime) registers all built-ins with owner `core`. Modules register under `<moduleId>/<localId>`. The editor builds its menus and inspectors from the registries, so a new type usually needs no editor code.

**Expressions.** There are two kinds:
- Conditions and values in nodes and choices use the AST `Expr` in `core/src/expr.ts`. Built-in functions: `random min max abs round floor length item count upper lower has`.
- Track expressions are text formulas (`follow("A", 0.2)`, `wiggle`, `loop()`…) parsed by `runtime/src/trackExpr.ts`.

---

**Collaboration.**
- The person sharing runs a `Room` in their host process: `collab.start` creates it and starts a `CollabServer` (default port 5280, all interfaces).
- Everyone talks to the room, the host's own editor too, through `HostTransport` → `collab.client` over IPC/API. Members use `HttpTransport` → `/collab/*`.
- **Session.** In a shared session, `session.history` is a `SyncedHistory`, and `session.collab` is the `CollabClient`.
- **Local edits.** Every `session.update` becomes operations (`diff(before, after)`) that are pushed. Remote changes are applied to the confirmed state, then pending local changes are replayed (`history.applyRemote`).
- **Guest calls.** A guest's project path is `collab:<room>:<member>`. `call()` routes project-scoped methods (those with a `path` argument) for that path to the room (`routeRemoteProject` in `editor/src/host.ts`).
- **Browser guests.** The page is served by the room and has `window.__VNE_COLLAB__` set (`guestPage`); all its host calls go to `/collab/api/*`.
- **Roles (1.4).** The room keeps a role and effective permissions per member (`Member.role/perms/personId`; team people follow `project.team.people`), invitation codes per role and per team person, access requests (delivered with presence in polls) and a change log (`Room.history`). `Room.push` runs `checkOps` and throws `RoomError(403, 'denied', detail)`. Other methods go through `Room.call(action, token, body)` (same names over HTTP and `collab.client`). In the editor, `SyncedHistory.check` runs `checkOps` for this member before a change is made (`onDenied` shows the reason); a change the room still refuses is dropped from the pending list (`CollabClient.flush`).
- **New project areas need a permission.** `classifyOp` maps top-level keys to permissions (unknown keys need `data`; `manuscript` needs `manuscript`, and blocks under a chapter heading linked to an assigned chapter follow that assignment). When you add a project field that writers or other roles should be able to change, extend `classifyOp` and its tests (`tests/v1_4.test.mjs`).
- **Rules for features.** Mutate through `session.update` and nothing else is needed. Do not replace the whole project state: `history.commit(label, wholeOldState)` would undo other people's work in a shared session (see `AiChat.undoTurn` for the safe way). Host-only features check `session.isGuest`.

## 4. How editing works (the one rule)

**All project changes go through `session.update(label, recipe, opts?)`**: it runs `produce` on the project, records one undo step (or merges into the previous one with the same `mergeKey` within 1.2 s), revalidates, and schedules autosave.

```ts
session.update(t('layer.move'), (d) => { /* mutate the draft d (a Project) */ }, { mergeKey: 'drag-123' });
```

- Use the helpers in `editor/src/scene/sceneOps.ts` for scene work:
  - `updateScene`, `addLayer`, `setLayerProps`, `deleteLayers`;
  - `setParent` (converts values and keyframes), `toggleKey`, `precompose`, `unlinkDeleted`.
- UI-only state (selection, open tabs, zoom, playhead) lives in `session.ui` / `session.sceneUI(nodeId)`, changed with `setUI` / `setSceneUI`. It is never saved into the project file, except `project.editor` view positions.
- Read with `session.project` (immutable); subscribe in React with `useSession(session)`.
- Labels are translated strings (they appear in the History panel, Ctrl/⌘+Shift+H).
- The AI assistant's tools call the same functions, so every AI change is undoable.

---

## 5. Host API (editor ↔ Node)

The editor calls `call('method', args)` (`editor/src/host.ts`). In Electron this is IPC; in browser mode it is `POST /api/<method>`, which only accepts `application/json` from local origins. Methods (`host/src/api.ts`):

| Group | Methods |
| --- | --- |
| Projects | `project.create`, `project.open`, `project.save`, `project.autosave`, `project.clearAutosave`, `project.trash`, `recent.list`, `recent.remove`, `examples.list`, `examples.workingCopy` |
| Files | `fs.listDir`, `fs.mkdir`, `dialog.pickFolder`, `dialog.pickFiles`, `shell.reveal` |
| Assets | `assets.import` (paths or `dataBase64`), `assets.missing`, `assets.relink` |
| Collaboration | `collab.start` (`{ path, json, hostName, port?, bind?, publicUrl? }`), `collab.stop`, `collab.status`, `collab.settings` (`allowJoin`, `newCode`, `publicUrl`), `collab.remove`, `collab.client` (the host's own editor: `push/poll/presence/save`), `fs.readBase64` (members send local files as data) |
| Presets | `elementPresets.list/save/delete`, `effectPresets.list/save/delete/import/export`, `library.list/save/load/rename/delete` (`kind: 'scene' \| 'character'`; `save` copies the given project assets into `<userData>/library/<kind>/<id>/files`, `load` imports them into a project and returns `{ entry, assets, map }`, where `map` maps old asset ids to new ones) |
| AI | `ai.config`, `ai.configure`, `ai.chat`, `ai.cancel` (keys stored per service origin, encrypted with safeStorage on desktop) |
| Images | `images.config`, `images.configure`, `images.generate` (OpenAI format, Stability, Replicate) |
| Modules | `modules.list`, `modules.install`, `modules.remove`, `modules.copyToProject` |
| Export | `export.templates`, `export.run` |

Adding a method: implement it in `api.ts` (and its service file). The desktop preload forwards generically; no extra wiring needed. API keys must never be returned to the page; return `hasKey` / `keyHint` like `ai.ts` and `images.ts` do.

---

## 6. Recipes

### Add a built-in layer (element) type

Example: `core.shape` in `runtime/src/builtins/layers.ts` (a bigger one: `core.textbox` in `runtime/src/builtins/textbox.ts`, registered from `layers.ts`).

1. Call `reg({ id: 'core.x', label: 'layer.x', icon, category, visual: true, props: visual([...]), size(l, p, rc), draw(rc, l, p) })`.
   - Optional hooks: `defaults`, `hitTest`, `createInstance` (media, DOM or interactive state), `step`.
   - Per-prop flags: `animatable`, `translatable`, `group`, `description`, `min` / `max` / `step` / `unit`.
2. Make it appear in **Add layer**: `addLayerMenu` in `editor/src/scene/CompositionCanvas.tsx` (add the item and add the id to the `shown` set). Types not listed there show automatically under their category.
3. Add an icon name to `editor/src/ui/Icon.tsx` (lucide icons via `react-icons/lu`) if it is new.
4. Add strings for `layer.x` and every new `prop.*` / option label in **both** `editor/src/i18n/en.ts` and `zh-CN.ts`.
5. If it shows text players read, mark the prop `translatable: true`. `text`-type props are translatable by default.
6. Mention it in `docs/user-guide/scenes.md`. Bump the module API minor version if modules can use something new.

### Add a property type to the inspector

Add the type to `PropType` in `core/src/registry.ts` **and** `sdk/types/index.d.ts`, then add a `case` in `editor/src/inspect/PropEditor.tsx` (example: `'composition'`).

### Add a story node type

`runtime/src/builtins/nodes.ts`: `engine.nodeTypes.register({ id, label, category, color, icon, creatable, createData(project), inputs(node, project), outputs(node, project), run?(node, ctx), evaluate?(node, port, ctx), validate?(node, project), summary?, workspace? })`. Add an editor form in `editor/src/logic/NodeForms.tsx` if it has data, validation rules in `core/src/validate.ts` if needed, and strings.

### Add a script block

`runtime/src/builtins/blocks.ts`: `{ id: 'core.x', category, shape: 'hat' | 'statement' | 'c' | 'c-else' | 'cap' | 'reporter' | 'boolean', label: 'block.x' /* template with {argId} */, args: [...], run?(ctx, args, block), report?(ctx, args, block), context?, endsScript? }`. The block editor renders it from the definition; blocks with a `layer` argument are offered under each element. Add `block.x` strings to both languages.

### Add a geometry node

`runtime/src/builtins/geonodes.ts`: `R({ id: 'geo.x', label: 'geo.x', category, inputs, outputs, evaluate(ctx, inputs, node), sink? })`.
- Number / vector / color / boolean inputs are evaluated per copy (`ctx.instance`); to change a list of copies, read each copy's value with `ctx.field(port, instance)` (see `geo.transform`).
- Outputs and drivers set `sink: true` and write to `ctx.result` (`instances`, `deformers`, `drives` with `mode: 'set' | 'add' | 'mul'`). A new bend kind also needs a `case` in `deformPoint` (`runtime/src/geometry.ts`).
- Add `geo.x`, its `geo.port.*` and `geo.opt.*` strings to both languages; the editor lists it under `geocat.<category>`.

### Add an effect, screen-effect or transition node (2.1)

`engine.effectNodes.register({ id, label, category, inputs, outputs, evaluate(ctx, inputs), animated?, kinds? })` (built-ins: `runtime/src/builtins/effects21.ts`).
- Image values are canvases; make a pass with `ctx.shaders.run(ctx.pool, FRAG, input, uniforms, ctx.time, second?, third?)`. Generators draw into `ctx.pool.acquire(ctx.width, ctx.height)`.
- `kinds: ['transition']` limits a node to transition graphs (it can read `ctx.transition`); value nodes shared with geometry go in `valueNodes.ts` (registered in both registries).
- Strings `fx.<name>`, `fx.port.*`, `fx.opt.*` (both languages); the editor lists it under `fxcat.<category>` in `FxGraph.tsx` (`CATS`).

### Add an AI assistant tool

`editor/src/ai/tools.ts`: append `{ name, description, readOnly?, inputSchema: S.obj({...}, [required]), run: (session, input, label) => result }`.
- `run(session, input, label, ctx)` may be async and may return `new WithImages(value, images)` to send pictures to vision models. `ctx` holds `readOnly` and the history label `prefix` (used by `run_batch`).
- Number props pass through `cleanProps`, which accepts stage-relative units (`"50%"`); reuse it for new property-setting tools.
- Mutations must use `session.update(label('…'), …)`.
- Add `ai.tool.<name>` strings for the chat log.
- In the browser, `__vneRunTool(name, input)` runs a tool on the open project (for Playwright tests).

### Add a UI string

Add the key to both `editor/src/i18n/en.ts` and `zh-CN.ts` (`'key': 'text'`, same order in both files), then run `node scripts/check-i18n.mjs`. It must report equal counts for `en` and `zh`. Use `t('key', { n })` with `{n}` placeholders. Runtime (in-game) strings live in `runtime/src/strings.ts`.

### Change the project format

Only when old editors would lose data:
1. Bump `PROJECT_FORMAT_VERSION`.
2. Add a migration step in `core/src/migrate.ts` (`{ from: <old version>, describe, run }`, appended in order — even an empty one). `loadProject` runs every step from the file's format up to the current one; `tests/v2_3_2.test.mjs` fails if the chain has a gap.
3. Add a fixture: the example project as the new version saves it, gzipped, as `tests/fixtures/compat/format-NN.json.gz` with `node scripts/make-compat-fixture.mjs` (or `… <commit>` for an older save). The compat test opens, checks, route-tests and re-saves every fixture.
4. Update `examples/games/like-human/project.vne.json` (`formatVersion`, `engineVersion`). The example stays one file; the loader accepts both layouts.
5. Add a row to `docs/modding/compatibility.md` and a note in the release notes.

### Add an editor dialog

Add the kind to the `dialog` union in `editor/src/state/store.ts`, render it in `App.tsx` (or `home/Dialogs.tsx` `DialogHost`), and open it with `store.open({ kind })`. `store.confirm` / `store.prompt` replace `store.dialog`, so a window that must stay open under them gets its own store field and host (like `store.studio` / `CharacterStudioHost`). `Modal` handles stacking: only the topmost answers Esc and Tab. Consider adding a command to the palette (`paletteCommands` in `home/Dialogs.tsx`).

---

## 7. Conventions (follow these)

- **CSS:** every `font-size` is `calc(Npx * var(--fs, 1))`, because of the font-size preference. Use theme variables: `--bg --bg-2 --panel --panel-2 --panel-3 --line --line-2 --text --text-2 --muted --accent --accent-soft --ok --warn --err --mono --radius-sm`.
- **Strings:** never hard-code UI text; every string exists in English and Chinese. Write UI copy plainly: say what happens, and avoid jargon.
- **Mutations:** only through `session.update` / `sceneOps`. Never mutate `session.project`.
- **IDs:** `newId('lyr' | 'chr' | 'nod' | 'cmp' | 'trk' …)`; ids are stable and referenced by translations, edges and scripts.
- **Security:**
  - no `eval` / `new Function` for user content (track expressions use their own parser);
  - host access is restricted to the open project, the module library and editor resources;
  - API keys stay in the host.
- **Exported games** load only bundled files; editor-only data (`project.editor`) is stripped.
- **Keep the runtime DOM-light:** the canvas draws layers; text boxes and menus of the *game UI* are DOM overlays (`narrative.ts`, `ui.ts`).

---

## 8. Build, test, check

```bash
npm install                 # once
node scripts/build.mjs      # or npm run build → dist/
node --test tests/*.test.mjs          # all tests (146 in 2.3.2)
npx tsc -p tsconfig.offline.json      # type check (no network type packages needed)
node scripts/check-i18n.mjs           # en/zh string parity
node scripts/gen-api-docs.mjs         # regenerate docs/api/README.md after SDK changes
node dist/server.js --port 5199       # browser editor at http://127.0.0.1:5199
```

- **Tests** import from `dist/test/vne.mjs`. Export anything new you want to test through `tests/lib.ts`, then rebuild.
- **UI checks:** drive the browser editor with Playwright, take screenshots in both languages and at a narrow window (1280×800). `globalThis.__vneStore` exposes the store for assertions.
- **Packaging:**
  - `node scripts/package-desktop.mjs --target mac-arm64 --zip` (also `mac-x64`, `win-x64`, `linux-x64`), or `npm run app:web`;
  - delete `examples/games/*/.vne/` before packaging.
- **Releases** run in GitHub Actions (`.github/workflows/release.yml`). The tag defaults to `v` + the `package.json` version.
- **Branches:** `main` has the full source; `desktop` and `web` are merged from `main` at release. When merging, keep each branch's `package.json` description and README title.
- **Versions** to bump together:
  - `package.json` `version`;
  - `ENGINE_VERSION` (and `API_VERSION` when the module API grows) in `core/src/defaults.ts`;
  - the example project's `engineVersion`;
  - `docs/release-notes/v<version>.md` in two sections, `## English` and `## 简体中文`.

---

## 9. Where to look when…

| Symptom / task | Start here |
| --- | --- |
| Canvas shows something wrong | `runtime/src/render.ts` (`drawLayerList`), the layer's `draw` in `builtins/layers.ts`, `editview.ts` |
| Dragging, handles, selection | `editor/src/scene/CompositionCanvas.tsx` (`onPointerDown`, gizmos), `sceneOps.setLayerProps` |
| Timeline UI | `editor/src/scene/Timeline.tsx`; sampling in `runtime/src/animation.ts` |
| Dialogue playback, skip, auto, voice | `runtime/src/scene.ts` (`runNarrative`), `runtime/src/game.ts` |
| Save/load/log/settings screens in games | `runtime/src/ui.ts` |
| A problem shown wrongly | `core/src/validate.ts` |
| Export output | `host/src/exporter.ts`, `host/src/templates.ts` |
| Module loading | `runtime/src/modules.ts`, `host/src/modules.ts`, `editor/src/modules/*` |
| Layout of the editor window | `editor/src/App.tsx` (`SessionView`: panels tuck away on narrow windows), `styles.css` |
| Translations | `core/src/localize.ts`, `editor/src/l10n/TranslationsDialog.tsx` |
| Script text ↔ scene | `core/src/scriptImport.ts`, `editor/src/scene/ScriptView.tsx`, `editor/src/story/ImportScript.tsx` (`applyScriptDraft` reports what each script line became) |
| Manuscript editing, links, hints | `editor/src/manuscript/*`, `core/src/manuscript.ts` (tests in `tests/v1_5.test.mjs`) |
| A route finding is wrong | `core/src/routes.ts` (`unknownVariables`, `tri`, the node `switch`) |
| Extras menu, unlocks, replay | `runtime/src/ui.ts` (`openExtras`), `runtime/src/unlocks.ts`, `GameRuntime.replayScene` |
| Designed system screens in games | `runtime/src/uiRender.ts` (`renderScreen`, widgets, `closeUp` for hidden buttons, `UI_CSS`), `SystemUI.open` / `openDesigned` / `ctx` / `available` / `act` in `runtime/src/ui.ts` |
| The System screens designer | `editor/src/systems/UIDesigner.tsx` (canvas draws with `renderScreen` and sample data; `UIInspector` replaces the inspector for the `ui` tab), presets in `core/src/uiScreens.ts` (`presetScreen`, `buildPreset`) |
| Codex terms in dialogue, achievements | `NarrativeUI.terms` / `markTerms` in `runtime/src/narrative.ts`, `GameRuntime.unlockAchievement` / `unlockCodex` / `openScreen`, `SystemUI.showCodexEntry` / `achievementToast`; editors in `editor/src/systems/GameData.tsx` |
| Mixer in games / editor | `runtime/src/mixer.ts` (`MixGraph`, `BUILTIN_EFFECTS`), `AudioManager.useMixer` / `route` in `runtime/src/assets.ts`; `editor/src/systems/Mixer.tsx` (dialog, audition, `VstDialog`) |
| VST3, butler, Steam folder | `host/src/tools.ts` (Plugalyzer, butler), `host/src/publish.ts` (`steamPackage`, `ExportCache`); `editor/src/systems/Publish.tsx`; Steam bridge in `desktop/src/player-main.ts` / `player-preload.ts` (`vneSteam`) |
| Export compression | `editor/src/export/compress.ts` (WebP, Opus via WebCodecs in `systems/audioCodec.ts` with an Ogg writer), `ExportOptions.overrides` in `host/src/exporter.ts` |
| Character skeletons, motions | `runtime/src/rig.ts` (pose and drawing), `core.character` in `builtins/layers.ts`, `editor/src/character/CharacterStudio.tsx` |
| Spine import | `core/src/spine.ts` (pure; tested in `tests/v1_2.test.mjs`), `ImportPanel` in `CharacterStudio.tsx` |
| Collaboration (sync, presence, locks) | `editor/src/collab/client.ts` (`receive`, `lockedBy`), `host/src/collab/room.ts`; two-browser test: share in one page (`session.startSharing`), open `http://127.0.0.1:5280/#code=…` in another |
| A transition or screen effect looks wrong | `drawTransitionGraph` / `applyScreenEffects` in `runtime/src/render.ts`, the node in `runtime/src/builtins/effects21.ts`; try it in the transition tab (previews on every node). Tests drive `__vneRT` / `__vneCore` (globals in `editor/src/main.tsx`) and `__vnePreviewRuntime` (the running preview) |
| A grouped graph does not run | `flattenGraph` in `core/src/nodeGraphs.ts` (tests in `tests/v2_1.test.mjs`) |
| Saving / project files | `host/src/projects.ts` (`readProjectJson`, `writeProjectFiles`, `saveProjectFile`), `core/src/split.ts` |
| Scene / character presets | `editor/src/library/library.ts` (id remapping, character merge by name, group insertion, switching), `host/src/library.ts` |
