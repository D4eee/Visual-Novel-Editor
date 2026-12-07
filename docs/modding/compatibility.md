# Data, compatibility and safety

Creators trust modules with their stories. These rules keep projects safe when modules change, disappear or misbehave.

## Ids are forever

- Your module id and every local id you register (`nodes`, `layers`, `blocks`, ports, properties…) are written into projects. Never rename them; register a new id and keep the old one working instead.
- Port ids of nodes are stored in connections. Keep them stable even if labels change. Derive dynamic ports from stable data ids (as scenes do with `c:<choiceId>`).
- Data you store (`node.data`, layer `props`, component `data`, `project.extensions[id]`) is plain JSON. Add fields with defaults; do not repurpose old ones. Read defensively: `node.data.threshold ?? 6`.

## Missing modules preserve data

When a project references a module that is not installed, disabled, incompatible or failed to load:

- its nodes, layers, blocks, effect nodes and components stay in the project exactly as they were and are saved unchanged;
- the editor shows them as *not installed* (with the module's id) instead of hiding them;
- the Problems list reports every use, and export is blocked if the game would need the module's runtime;
- installing the module restores everything.

Unknown top-level fields in `project.vne.json` are preserved too, so projects survive round trips through older editors.

## Older projects keep working

Projects are upgraded when they are opened: each format step in `migrations` (`packages/core/src/migrate.ts`) runs in order, from the file's `formatVersion` to the current one (a file without one is format 1), and only adds or reshapes data. Since 2.3.2 the test suite opens the example game as every earlier version saved it — `tests/fixtures/compat/format-01` (0.1) to `format-15` (2.3.0) — checks the result, plays every route with the route tester and saves it again (`tests/v2_3_2.test.mjs`). When you add a project format, add its migration step (even an empty one) and a fixture saved by the new version (`node scripts/make-compat-fixture.mjs`).

## Engine and API versions

Declare `engine` (e.g. `">=0.1.0 <1.0.0"`) and `api` (e.g. `"^1.0.0"`). A module outside its range is not loaded, and the module manager explains why. The current versions are shown in the module manager and in `api.engineVersion` / `api.apiVersion`.

## Error isolation

- Every function you register is wrapped: an exception is caught, reported with your module id (module manager, the node's Modules tab, the preview's **Errors** tab), and the engine continues — a broken block is skipped, a broken layer is not drawn, a broken node stops that branch with a message.
- After repeated errors (50) a module is switched off for the session so it cannot flood the game.
- If `activate()` throws, everything the module had registered is rolled back and the module is marked *failed*.
- Mount functions for editor UI are isolated the same way.

Isolation protects against mistakes, not malice: modules run with the editor's privileges. Users should install modules only from sources they trust, and modules should not access the network or the file system unless that is their documented purpose.

## Exported games

Only the runtime entry (`runtime`), locales and declared assets are copied into exported games. Editor entries never are. Keep the runtime part self-contained: no imports from the editor, no Node APIs.

## Performance

- `draw()`, `evaluate()` and `frame()` run every frame: allocate nothing per frame, reuse canvases from `ctx.pool`, cache measurements.
- Prefer reading `project` once in `create()`/`sceneEnter()` over scanning it every frame.

## API history

| API | Engine | Added |
| --- | --- | --- |
| 1.9.0 | 1.4.0 | Teams: `Project.team` (people, tasks, comments). Collaboration protocol 2: `CollabTransportFactory.create()` returns `call(token, action, body)` too, and `join` sends `protocol: 2`. Project format 9 |
| 1.10.0 | 1.5.0 | Manuscript: `Project.manuscript` (blocks linked to chapters, scenes, lines and choices; editor only). `Character.lipSync` / `Character.blink` and, in playing games, `view.face` for element draw code. Comment targets can be `manuscript` blocks. Team permission `manuscript`. Project format 10 |
| 1.14.2 | 1.9.2 | Dialogue box transforms (app 2.3.2): `core.dialogue` has the animatable props `x`, `y` (offsets from where the text box style places the box), `scaleX`, `scaleY`, `rotation`, `anchorX`, `anchorY`, `opacity` — runtime exports `DIALOGUE_TRANSFORM_PROPS` and `dialogueTransformIsIdentity`; `NarrativeUI.setBoxTransform(props)` applies them to the text box (CSS variables `--vne-box-tf`, `--vne-box-origin`, `--vne-box-op`). Project upgrades run every step from the file's format in order (a step for format 2 → 3 had been unreachable since 0.3.0); files without `formatVersion` are format 1. Project format 15 (no conversion). |
| 1.14.1 | 1.9.1 | Video edits (app 2.3.1): `core.playMedia` has an optional argument `edit` of the new block argument type `mediaEdit` (`MediaEdit`: video clips on V1, audio tracks, sound clips), edited in the block's own timeline; `LayerInstance.playEdit(edit)` (the built-in video element implements it; a media type without it plays its whole file); runtime exports `editStateAt`, `editLength`, `hasEdit`, `emptyEdit`. The page timeline is the keyframe timeline again; the 2.3.0 page-level audio tracks and clip fields are still played but no longer edited. Project format 15. |
| 1.14.0 | 1.9.0 | Timeline editing (app 2.3): `AnimationClip.audioTracks` / `audio` (sound clips on audio tracks: start, trim, length, speed, gain, fades, enabled, link id), `MediaClip.speed` / `gain` / `fadeIn` / `fadeOut` / `enabled` / `linkId` (several clips per element), `ClipSpan.fadeIn` / `fadeOut` (cross-dissolve, the special prop `__fade`); the hat `core.atTime` (event `anim.time` with `animId`, `from`, `to`); `BlockDef.timing`; `LayerInstance.play(offset, rate)` and `clipGain(gain)`; runtime exports `clipStateAt`, `clipLength`, `fadeAt`, `scriptSchedule`, `moveScheduledBlock`. Media element types that ignore `rate` and `clipGain` still play at normal speed and volume. Project format 15 (no conversion). |
| 1.13.0 | 1.8.0 | Cameras (app 2.2): layer type `core.camera` (props `CAMERA_PROPS`, `visual: false`), `Layer.threeD` (props `z`, `rotationX`, `rotationY`) and `Layer.space` (`'screen'` / `'world'`), `LayerTypeDef.screenFixed`, `PropDef.assetKind: 'lut'`, `SceneView.camera` / `cameraSwitch` / `noCamera`; blocks `core.switchCamera`, `core.cameraFocus`, `core.cameraLookAt`; runtime exports the camera math (`resolveCamera`, `projectPoint`, `screenRay`, `placement`, `pointerOrder`, …). A layer type that draws in its own local space needs no change: the camera films it as a plane. Project format 14 (no conversion). |
| 1.12.0 | 1.7.1 | Engine 1.7.1 (app 2.1.1), no API change: project format 13 turns `fx.gradientMap` into `fx.colorRamp`; `fx.noise` and `fx.gradient` are `hidden` (still registered); `fx.colorRamp` gains `amount`, `fx.fractalNoise` and `fx.coords` gain `colorA` / `colorB`; `val.drive` / `val.driveColor` have `kinds: ['effect']` and `val.layerProp` `['effect', 'post']`. Modules that add nodes to these graphs are unaffected. |
| 1.12.0 | 1.7.0 | Node graphs: `EffectNodeDef.kinds` (`effect` / `post` / `transition`) and `hidden`, `GeoNodeDef.hidden`, effect port type `asset` (`assetKind` `image` / `lut`), effect context `connected`, `assets` (`image`, `text`), `transition` (`from`, `to`, `progress`, `duration`) and `drive(…, mode)`; `shaders.run(…, second, third)`. Shared value nodes `val.*` in effect and geometry graphs (the old `fx.*` / `geo.*` value nodes are hidden but still run). Graph helpers `graph.group` / `graph.reroute` / `graph.frame` (evaluators flatten them). Transition graphs (`Project.transitionGraphs`, `TransitionRef.type: 'graph'` + `graphId`), `StoryEdge.transition`, screen effects `SceneData.post`, `Layer.tags`, `ScriptStack.persist`, `PropDef.morph`, block argument type `page`, `scene.enter` events carry `nodeId`. Element slots accept `@event` and `#tag:<tag>`. Project format 12 |
| 1.11.0 | 1.6.0 | System screens: `Project.ui` (theme and designed screens; the runtime sets `--ui-*` CSS variables on the stage overlay). `Project.codex`, `Project.achievements`, `Project.mixer`. Mixer effects: `api.audio.register` (`AudioEffectDef`, `provides.audio`). Game API `achievements`, `codex`, `openScreen`. Block argument types `codex`, `achievement`, `screen`; blocks `core.unlockAchievement`, `core.unlockCodex`, `core.openScreen`, `core.achievementUnlocked`. Ending nodes may have `achievementId`. Project format 11 |
| 1.8.0 | 1.3.1 | Geometry nodes: `api.geometry.register` (`GeoNodeDef`, `GeoPortDef`, `GeoContext`, `GeoInstance`), `provides.geometry`, `Engine.geoNodes`. `LayerTypeDef.interactiveWhen`, `state` in the `pointer` context, prop types `textSteps` and `bones`. `Layer.deform` (bones: child elements of type `core.bone`) and `Layer.geometry`. Text box events `textbox.step` / `textbox.done`. Project format 8 |
| 1.7.0 | 1.3.0 | Collaboration: `globalThis.vneCollab.registerCollabTransport` (`CollabTransportFactory`, `CollabOp`); see [the protocol](../collab/PROTOCOL.md). Project format 7 (saved as `project.vne.json` + `nodes/<id>.json`; one-file projects still open) |
| 1.6.0 | 1.2.0 | Property types `motion` and `expression`, `PropDef.clock` (sampling a key also reports `<key>Since`), character rigs (`Character.rig`, `motions`, `expressions`, `defaultMotion`), `Layer.presetGroup`, the blocks `core.playMotion` / `core.setExpression`. Project format 6 |
| 1.5.0 | 1.1.1 | The `composition` property type (a picker of the project's compositions), the built-in `core.textbox` element, `History.steps()` / `History.go(n)` |
| 1.4.0 | 1.1.0 | `PropDef.translatable` and `BlockArgDef.translatable` (texts players read go into the translation table), `Project.localization` (translations; games play the localized copy, so modules read translated texts with no extra work), `Composition.animation` (compositions play their own animation; composition elements have `startAt`, `speed`, `playback`), `Track.expr` (track expressions). Project format 5 |
| 1.3.0 | 1.0.0 | `BlockDef.endsScript` (C blocks that end a script, drawn without a bottom connector), `Layer.link` (parent & link — `linkMatrix`, `parentSpace` in the runtime), animation in/out points (`AnimationClip.spans`; layers outside their span read `__span: false` and are not drawn), `AnimationClip.markers` / `workArea` (editor only). Project format 4 |
| 1.2.0 | 0.3.0 | Game module: `Layer.params` and `Layer.zone`, list variables (`VarValue` arrays), `Project.items` / `inventoryVarId`, `runtime.items`, block arg types `item` and `param`, `BlockArgDef.varType` / `paramOf` / `optional`, category `game`, `LayerTypeDef.step` / `pointer` / `interactive`, prop type `item`, scene `layers`, `layerOrigin`, `reorder`, `pauseElement` / `resumeElement`, `showLabel` / `hideLabel`, `pickUp`. The global page (node type `core.global`) and page-to-page inheritance. Project format 3 |
| 1.1.0 | 0.2.2 | Reporter and condition blocks (`shape: 'reporter' | 'boolean'`, `report()`), per-element blocks (`BlockDef.layerTypes`, `BlockArgDef.layerTypes`), `LayerTypeDef.hitTest`, scene sensing (`contains`, `touching`, `isVisible`, `bounds`, `timer`), `runtime.input` |
| 1.0.0 | 0.1.0 | First public API |

Additions are backwards compatible: modules written for `^1.0.0` keep working. A module that uses 1.1–1.14.2 features should declare the matching `"api"` range (`"^1.1.0"` … `"^1.14.2"`) so older editors refuse it with a clear message instead of failing.
