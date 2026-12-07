# Visual Novel Editor — MCP-shaped tools for AI agents

[Guide hub](README.md) · [Human guide / 中文](HUMAN.md) · [Full authoring guide](../ai/USING.md)

## Scope and connection contract

Verified against application version **2.3.2** (engine 1.9.2, [v2.3.2](https://github.com/D4eee/Visual-Novel-Editor/tree/v2.3.2)). This is an operating reference for the **built-in assistant's 58 editor tools**.

**This repository does not currently expose a standalone MCP server.** Tool descriptions use MCP-shaped `name`, `description`, and JSON Schema `inputSchema`, but the built-in agent receives provider tool calls and executes them inside the editor. There is no documented MCP stdio launcher, initialization handshake, `tools/list` or `tools/call` transport, SSE/Streamable HTTP endpoint, or working external `mcpServers` configuration.

The browser host on `127.0.0.1:5199` implements its own `POST /api/<host-method>` API; it does not expose the editor tool table over MCP. Electron uses `vne:host` IPC. Neither is a direct MCP connection.

If you are an external agent, do not claim these tools are available just because you read this file. Use tools actually supplied by your host, UI automation, or prepare an importable script. Implementing an external bridge is separate development work; preserve the live session, undo history and collaboration permissions if doing that work.

## Operating rules

1. Read `get_project_overview({})` first, then `get_scene({node_id})` for each scene being changed. Reuse returned IDs; names can be ambiguous.
2. Query `list_element_types` before setting unfamiliar properties and `list_blocks` before constructing scripts. Module-provided types may vary by project.
3. Apply the user's requested edits in small, dependent steps. Inspect each result before issuing calls that depend on a new ID — or put dependent calls in one `run_batch` and pass IDs with `{"$ref": "N.field"}`.
4. For large stories, prefer `import_script`, or `write_manuscript` followed by `make_scenes_from_manuscript`. They are different routes; do not run both for the same text unless duplication is intended.
5. Use `view_scene` after visual edits when the model supports image input; read back structure and ask the user to preview when it does not.
6. Use `test_routes` after graph edits. A complete route report is not proof that visuals, audio, runtime scripts or every unknown-variable path are correct.
7. Respect read-only mode, roles and assignments. Request clarification for destructive changes only when they were not already clearly authorized.
8. Use `generate_image` only when the user requests image generation. It uses a separately configured provider and can cost money.
9. Report what changed and what remains unverified. Do not claim a project was saved, previewed or exported without evidence.

There are **no dedicated tools for saving, exporting, uploading to itch.io or Steam, importing arbitrary asset files, creating arbitrary logic-node types, or changing arbitrary node data** in this table. `update_node` only exposes name, graph position and scene background. Use supported authoring tools or the UI for other tasks.

## Execution, results and limits

- A project must be open. The agent supplies no tools without a project.
- `mcpTools(readOnly)` filters definitions. `runTool(session, name, input, labelPrefix, readOnly)` also rejects blocked writes. This is an internal TypeScript function, not a public endpoint.
- Tool results use `{text: string, isError?: boolean, images?: [{mediaType, data}]}`. Objects are JSON-encoded **inside text**; successful text may also be plain `"ok"`. Parse JSON only when present.
- `view_scene` and `generate_image` can include base64 image payloads. The host converts these into the provider's image-message format.
- Errors include `Unknown tool …`, missing IDs, unsupported properties, and the read-only rejection. Correct the call using fresh reads. Do not repeatedly retry a partially completed import or image generation.
- `run_batch` (2.3.2) runs up to **100** calls in order in one round. In an input, `{"$ref": "N.path"}` (or a whole string `"$N.path"`, which needs at least one path segment) is replaced by that field of call N's parsed result; paths use `.key` and `[index]`. A reference to a failed or later call is an error for that call. By default the batch stops at the first error (`stop_on_error: false` continues); calls that ran stay done, each as its own undo step. Each result inside the batch is shortened to 6,000 characters. `run_batch` cannot contain `run_batch`. It is marked read-only; in read-only mode the write calls inside it are refused one by one.
- Result text is cut after **60,000 characters** and ends with `…(truncated)`. Truncated JSON may not parse; narrow the read instead of treating it as malformed project data.
- Overview lists the first **400 assets** (was 80 before 2.3.2) and `assets_total`. Omission is not proof that an asset is absent.
- `get_scene` is a summary: object-valued properties are shortened to 60 characters; dialogue and script summaries omit some detail. Do not overwrite omitted fields by reconstructing whole objects from it.
- `get_manuscript` defaults to 400 blocks, supports `from`, and clamps `count` to 1–2000. Paginate.
- `voice_status` returns at most 1500 matching lines; its totals describe the matching set. It has no offset parameter.
- One user send runs up to **`aiMaxSteps` model rounds** (a setting, default **60**, 5–300; it was a fixed 24 before 2.3.2); a round may contain several tool calls. When the limit is reached the agent pauses and the user can say "continue". Model requests have a **10-minute timeout** (was 180 s). Stop/timeout does not undo completed edits.
- Reply length: default **16,000** output tokens, up to **128,000** (setting). A service error naming a lower ceiling makes the host retry with it (remembered per model); an OpenAI-compatible service that asks for `max_completion_tokens` gets it.
- A reply that stops at the output limit (`max_tokens`, or OpenAI `finish_reason: "length"`) is not executed: each tool call in it receives an error result saying it was cut off, so resend smaller calls. A text-only cut-off reply is continued automatically (up to 3 times).
- The conversation is kept within a size budget: older tool results, tool inputs and pictures are shortened (ending in `…(older result shortened …)`), then the oldest exchanges are dropped at a user turn; the newest messages stay whole. If the provider still reports a full context, the budget is halved and the request retried. Call a read tool again rather than relying on old shortened results.
- Ordinary changes use undoable editor updates. Per-change history is labelled `AI · …`; the agent also offers reply-level undo after a changed reply. This is not an atomic transaction.
- Verify writes by reading back: an `ok` result alone is not a guarantee that every permission-sensitive requested change took effect.

### Read-only mode

Only these 14 tools are marked read-only in the source:

`get_project_overview`, `get_scene`, `view_scene`, `get_video_edit`, `list_element_types`, `list_blocks`, `list_effect_nodes`, `get_manuscript`, `test_routes`, `voice_status`, `ui_presets`, `export_size_report`, `open_in_editor`, `run_batch` (its inner write calls are still refused).

`open_in_editor` can change the visible selection but not story content. **`team_overview` is not marked read-only**, despite being a query, so it is omitted and refused in read-only mode. Do not infer read-only availability from a tool name.

## Data and coordinate conventions

- Graph `x/y` place story nodes on the graph. Element `props.x/y` are **stage pixels**.
- Stage origin is top-left; positive y points down. Read the actual resolution from the overview (the default is 1280 × 720).
- Element x/y denote its anchor; default anchors are centered (0.5, 0.5).
- Since 2.3.2, number props `x`, `y`, `width`, `height` (and `add_keyframes` values for them) also accept stage-relative strings: `"50%"` (of the stage width for x / width, of the height for y / height), `"10vw"`, `"5vh"`. They are stored as pixels.
- Animation times are seconds. `keys` use **`time/value/ease`**, not the internal `t/v` keys.
- Choice output ports are `c:<choice element id>`; a scene without choices uses `next`. Read actual graph ports and use explicit ports when branching.
- `add_choice` creates a choice layer and can connect it to a target. Do not use `add_element` with `core.choice`.
- `add_element` with `core.dialogue` ensures the dialogue layer exists; use dialogue tools for its lines. Since 2.3.2 its `props` may set the dialogue box's transform: `x` / `y` are **offsets** from where the text box style places the box, plus `scaleX`, `scaleY`, `rotation`, `anchorX`, `anchorY`, `opacity`; `set_element_props` and `add_keyframes` work on it too (no 3D props).
- `set_element_props` changes base values; `add_keyframes` animates. Setting a base value may not change an animated value at the current time.
- `set_element_parent` creates a follow transform link while preserving placement; `parent_id: null` removes it.
- Bones are layers: roots use element-local coordinates, children use parent-bone coordinates. Put parent bones first, bind the rest pose, then animate returned bone IDs.
- Many schemas allow free-form `props`, graph or block objects; the runtime still validates property/type/block IDs. Do not invent arbitrary keys.

## Working examples

The JSON below shows **tool input objects**, not HTTP requests or MCP protocol envelopes. Replace placeholders with IDs from successful reads. Do not send literal placeholders.

### Read and add dialogue

Call `get_project_overview` with `{}`, then `get_scene`:

```json
{"node_id":"<scene ID from overview>"}
```

Call `add_character`:

```json
{"name":"Mia","color":"#c9b8ff"}
```

Read its `character_id`, then call `add_dialogue_lines`:

```json
{"node_id":"<scene ID>","lines":[{"speaker":"<returned character_id>","text":"The rain finally stopped."},{"speaker":"narrator","text":"Neither of us moved."}]}
```

### Create a two-route story

Call `import_script` once:

```json
{"script":"## Rain station\n[bg: #182334]\nMia: You came.\n* Stay -> Stay\n* Leave -> Leave\n\n## Stay\nMia: Then wait with me.\n-> END\n\n## Leave\nThe train doors closed.\n-> END","make_chapters":false}
```

Inspect `warnings` and returned IDs. Re-read the graph and ensure the new first scene is connected to the intended entry point; do not assume importing makes it reachable from Start. Where authorized, use `connect_nodes` with the actual source node/output and returned first scene. Then call `test_routes({})`.

### Add and animate a title

Query `list_element_types({"type":"core.text"})`, then `add_element`:

```json
{"node_id":"<scene ID>","type":"core.text","name":"Title","props":{"text":"After the rain","x":640,"y":110,"fontSize":48}}
```

These coordinates assume a 1280 × 720 stage; adjust to the actual resolution. Use the returned `element_id` in `add_keyframes`:

```json
{"node_id":"<scene ID>","element_id":"<returned element_id>","prop":"opacity","keys":[{"time":0,"value":0,"ease":"easeOut"},{"time":0.8,"value":1}],"replace":false}
```

Read the scene back and call `view_scene({"node_id":"<scene ID>","time":1})`. Verify motion in a real preview as well.

### Write a manuscript and build linked scenes

1. Read `get_manuscript({})`.
2. `write_manuscript({"action":"append","text":"## Arrival\nMia: You came.\n-> END"})`.
3. `make_scenes_from_manuscript({"scope":"all"})`.
4. Inspect warnings, links and graph reachability.
5. For subsequent edits use `sync_manuscript` on the **linked scene-heading block**. Choose `to_game` or `to_manuscript` according to the user's intent; `link_all` only matches existing content.

Writing manuscript text alone does not change playable scenes. Already-linked sections are skipped by generation. Replacing a block can preserve the first block's link; re-read links after multi-paragraph replacements.

### Build a page in one batch (2.3.2)

```json
{
  "calls": [
    { "tool": "create_scene", "input": { "name": "Rooftop" } },
    { "tool": "add_element", "input": { "node_id": { "$ref": "0.node_id" }, "type": "core.text", "name": "Title", "props": { "text": "Rooftop", "x": "50%", "y": "15%", "fontSize": 64 } } },
    { "tool": "add_keyframes", "input": { "node_id": { "$ref": "0.node_id" }, "element_id": { "$ref": "1.element_id" }, "prop": "opacity", "keys": [{ "time": 0, "value": 0 }, { "time": 0.8, "value": 1 }] } },
    { "tool": "add_dialogue_lines", "input": { "node_id": { "$ref": "0.node_id" }, "lines": [{ "speaker": "narrator", "text": "The wind is cold up here." }] } },
    { "tool": "add_element", "input": { "node_id": { "$ref": "0.node_id" }, "type": "core.dialogue", "props": { "y": -380 } } }
  ]
}
```

`create_scene` returns `{ node_id }` and `add_element` returns `{ element_id }`, so later calls reference them as `0.node_id` and `1.element_id`. The result lists each call with `ok` and its result or error. The last call moves the page's dialogue box 380 px up from where the text box style puts it.

## Tool index

“Read-only” below means the actual source flag. Required columns reflect JSON Schema; additional conditional requirements follow.

| Tool | Read-only | Required arguments | Optional arguments |
| --- | --- | --- | --- |
| [`get_project_overview`](#get_project_overview) | Yes | — | — |
| [`get_scene`](#get_scene) | Yes | `node_id` | — |
| [`view_scene`](#view_scene) | Yes | — | `node_id`, `time` |
| [`list_element_types`](#list_element_types) | Yes | — | `type` |
| [`list_blocks`](#list_blocks) | Yes | — | `category` |
| [`create_scene`](#create_scene) | No | `name` | `chapter_id`, `after_node_id`, `after_port`, `background`, `x`, `y` |
| [`connect_nodes`](#connect_nodes) | No | `from_node_id`, `to_node_id` | `from_port`, `to_port` |
| [`update_node`](#update_node) | No | `node_id` | `name`, `x`, `y`, `background` |
| [`delete_nodes`](#delete_nodes) | No | `node_ids` | — |
| [`create_chapter`](#create_chapter) | No | `name` | — |
| [`add_character`](#add_character) | No | `name` | `color`, `description` |
| [`add_dialogue_lines`](#add_dialogue_lines) | No | `node_id`, `lines` | `after_line_id` |
| [`edit_dialogue_line`](#edit_dialogue_line) | No | `node_id`, `line_id` | `text`, `speaker`, `delete` |
| [`add_choice`](#add_choice) | No | `node_id`, `text` | `target_node_id` |
| [`import_script`](#import_script) | No | `script` | `chapter_id`, `make_chapters` |
| [`generate_image`](#generate_image) | No | `prompt` | `kind`, `name`, `negative`, `use_as_background_of` |
| [`add_element`](#add_element) | No | `node_id`, `type` | `name`, `props` |
| [`set_element_props`](#set_element_props) | No | `node_id`, `element_id` | `props`, `name`, `visible` |
| [`delete_elements`](#delete_elements) | No | `node_id`, `element_ids` | — |
| [`set_element_parent`](#set_element_parent) | No | `node_id`, `element_id`, `parent_id` | — |
| [`add_keyframes`](#add_keyframes) | No | `node_id`, `element_id`, `prop`, `keys` | `animation_id`, `replace` |
| [`apply_animation_preset`](#apply_animation_preset) | No | `node_id`, `element_id`, `preset` | `start`, `duration` |
| [`apply_look`](#apply_look) | No | `node_id`, `element_id` | `look`, `effect` |
| [`add_text_box`](#add_text_box) | No | `node_id` | `kind`, `name`, `text`, `steps`, `props` |
| [`add_bones`](#add_bones) | No | `node_id`, `element_id`, `bones` | `bind` |
| [`set_geometry_nodes`](#set_geometry_nodes) | No | `node_id`, `element_id` | `preset`, `graph`, `remove` |
| [`list_effect_nodes`](#list_effect_nodes) | Yes | — | `kind` |
| [`set_effect_graph`](#set_effect_graph) | No | `target` | `node_id`, `element_id`, `graph_id`, `name`, `preset`, `graph`, `remove` |
| [`set_transition`](#set_transition) | No | `target` | `as_node`, `node_id`, `edge_id`, `from_node_id`, `to_node_id`, `type`, `graph_id`, `preset`, `duration`, `params`, `clear` |
| [`set_tags`](#set_tags) | No | `node_id`, `element_id`, `tags` | — |
| [`set_camera`](#set_camera) | No | `node_id` | `camera_id`, `add`, `name`, `props`, `make_active`, `focus_on`, `preset`, `preset_start`, `remove` |
| [`set_element_3d`](#set_element_3d) | No | `node_id`, `element_id` | `three_d`, `z`, `rotation_x`, `rotation_y`, `space` |
| [`get_video_edit`](#get_video_edit) | Yes | `node_id` | `block_id`, `element_id` |
| [`edit_video`](#edit_video) | No | `node_id`, `ops` | `block_id`, `element_id`, `create` |
| [`import_lottie`](#import_lottie) | No | `node_id`, `json` | `x`, `y` |
| [`team_overview`](#team_overview) | No | — | `include_resolved` |
| [`add_comment`](#add_comment) | No | `text` | `node_id`, `element_id`, `line_id` |
| [`set_task`](#set_task) | No | — | `node_id`, `chapter_id`, `status`, `note`, `assignees` |
| [`add_script`](#add_script) | No | `node_id`, `trigger`, `blocks` | `persist` |
| [`set_variable`](#set_variable) | No | `name` | `type`, `initial`, `description` |
| [`get_manuscript`](#get_manuscript) | Yes | — | `from`, `count` |
| [`write_manuscript`](#write_manuscript) | No | `action` | `block_id`, `text` |
| [`make_scenes_from_manuscript`](#make_scenes_from_manuscript) | No | `scope` | `block_id` |
| [`sync_manuscript`](#sync_manuscript) | No | `direction` | `block_id` |
| [`test_routes`](#test_routes) | Yes | — | — |
| [`voice_status`](#voice_status) | Yes | — | `character`, `missing_only` |
| [`set_extras`](#set_extras) | No | — | `enabled`, `gallery`, `music`, `replay`, `endings`, `route_map`, `locked`, `cg_asset_ids`, `bgm_asset_ids`, `replay_node_ids` |
| [`ui_presets`](#ui_presets) | Yes | — | `screen` |
| [`design_ui`](#design_ui) | No | — | `preset`, `preset_screen`, `theme`, `screen`, `background`, `title_music_asset_id`, `add`, `update`, `remove`, `use_builtin` |
| [`set_codex`](#set_codex) | No | — | `entries`, `remove`, `underline` |
| [`set_achievements`](#set_achievements) | No | — | `achievements`, `remove` |
| [`set_mixer`](#set_mixer) | No | — | `buses`, `remove_buses`, `duck` |
| [`export_size_report`](#export_size_report) | Yes | — | — |
| [`set_export_compression`](#set_export_compression) | No | — | `images`, `quality`, `max_size`, `audio`, `bitrate`, `keep_original_asset_ids` |
| [`set_publishing`](#set_publishing) | No | — | `itch_target`, `itch_channels`, `steam_app_id`, `steam_depots`, `steam_description` |
| [`set_project_settings`](#set_project_settings) | No | — | `title`, `width`, `height`, `text_speed`, `auto_delay`, `textbox` |
| [`open_in_editor`](#open_in_editor) | Yes | — | `node_id`, `element_id` |
| [`run_batch`](#run_batch) | Yes | `calls` | `stop_on_error` |

### Conditional requirements and caveats

- `write_manuscript`: `block_id` is required for `insert_after`, `replace`, and `delete`; non-delete actions need text that produces blocks.
- `make_scenes_from_manuscript`: `section` and `chapter` need `block_id`; use a chapter heading for chapter scope.
- `sync_manuscript`: `to_game` / `to_manuscript` need a linked `##` scene-heading `block_id`; `link_all` needs none.
- `set_task`: provide `node_id` or `chapter_id`. Status applies to nodes; notes and assignees can apply to either in the implementation. Assignees replace the list, and only the owner may change them.
- `set_geometry_nodes`: provide `preset`, `graph`, or `remove: true`; it replaces the existing graph. Since 2.1 value and math nodes are the shared `val.*` nodes (old `geo.*` value ids are converted).
- `set_effect_graph`: `target` element (needs `node_id`, `element_id`), screen (needs `node_id`, or `"global"` for every page) or transition (returns `graph_id`; `graph_id` replaces an existing graph). Give `preset`, `graph` or `remove: true`; node types and the graphs they fit come from `list_effect_nodes`. Every graph needs an `fx.output`.
- `set_transition`: `target` page (needs `node_id`), connection (`edge_id`, or `from_node_id` + `to_node_id`; `as_node: true` puts a transition node on it and returns `node_id`), node (a transition node, `node_id`) or default. A ready-made `preset` is copied into the project once. A connection's transition wins over the next page's own.
- `set_camera` (2.2): without `camera_id` it changes the page's camera in use (the topmost visible one) and fails if the page has none; `add: true` adds one first. Unknown `props` keys are refused with the list of known ones. `focus_on` sets `focusZ` to the element's depth. `preset` writes keyframes like `apply_animation_preset`, starting at `preset_start`. A camera has no picture of its own: give it an effect with `set_effect_graph` target "element" and the camera's id (the graph works on the whole picture).
- `set_element_3d` (2.2): only top-level elements (not inside a group); setting `z` or a rotation turns `three_d` on. Depth 0 is the page, larger = farther. `space` matters only on pages with a camera.
- `get_video_edit` / `edit_video` (2.3.1): the edit lives in a `core.playMedia` block's `args.edit` (`video` clips on track V1, `audioTracks`, `audio`). Find the block by `block_id` (blocks inside C-blocks too) or by `element_id` (the first play block of that element in the page's scripts; `create: true` adds "when the page starts → play" when there is none). Each op is its own undo step; a failing op stops the rest. `add_video` without `start` goes after the last video clip. Without clips the block plays the element's whole file. Other elements are timed with blocks and keyframes; `core.atTime` ("when [animation] reaches [seconds] s") is an ordinary event block for `add_script`.
- `add_script`: `node_id: "global"` adds a global script (every page); `persist: true` keeps it running across pages. Element arguments also accept `"@event"` and `"#tag:<tag>"`.
- `import_lottie`: `json` is the Lottie text itself; pictures referenced by file name are not found from a tool call (embedded pictures are imported).
- `apply_look`: provide a meaningful `look` or `effect` ID suitable for the element. Available IDs are defined in [ElementTabs.tsx](../../packages/editor/src/scene/ElementTabs.tsx) and [effect presets](../../packages/editor/src/effects/presets.ts).
- `run_batch` (2.3.2): `calls` is a list of `{ tool, input }`; see *Execution, results and limits* for references and results. Prefer it for building many elements, keyframes or scripts at once; keep each batch small enough to be written within the reply limit.
- `add_script`: trigger must be a hat block. Body blocks cannot be hats. Nested blocks use `{type,args,body?,else?}`; use IDs returned by `list_blocks`.
- `add_keyframes`: `replace: true` clears other keys for that property track. Built-in animation presets also replace affected property keys in their time interval.
- `add_dialogue_lines`: absent or narrator speaker means narration. A named speaker must exist first; `import_script` can create missing characters.
- `set_extras`: CG/BGM inputs add tags; replay inputs mark scenes replayable. These are not replacement lists and do not remove existing tags or replay flags.
- `design_ui`: `preset` without `preset_screen` replaces **every** designed screen and the theme. Editing a screen that is not designed first creates it from the current preset. `screen` names: title, menu, save, load, settings, log, confirm, extras, codex, inventory, achievements; read `ui_presets({screen})` for element ids, types and allowed button actions. Element positions are stage pixels.
- `set_codex` / `set_achievements`: entries without `id` are added (a `name` is needed); entries with `id` are changed field by field; `remove` deletes. `ending_node_id` must be an Ending node and sets its `achievementId`.
- `set_mixer`: `effects` replaces a bus's effect chain; volumes are linear 0–2; the four default buses cannot be removed. Use `master` as the bus id for the master bus.
- `set_export_compression` and `set_publishing` only store settings; compression happens during an export started by the user, and uploads happen in the Publish dialog.
- `generate_image`: only on explicit image requests. Setting a generated image as a background changes the project; generation also creates an asset file and can incur a provider charge. Undo does not refund charges.
- No tool here directly implements character rig authoring, translation-table edits, VST3 processing, uploads or game export; do not infer unsupported features from the general authoring manual.

## Input schema reference

These JSON Schemas are a snapshot of the tool definitions. Live definitions take precedence. Top-level schema objects use `additionalProperties: false`; free-form nested fields are intentionally unrestricted where the source uses `S.any`.

### get_project_overview

Read the open project: chapters, story nodes (scenes and logic) with their ids and connections, characters, variables, items, assets and what the user has open or selected. Call this first.

Available in read-only mode: **yes**.

```json
{
  "type": "object",
  "properties": {},
  "required": [],
  "additionalProperties": false
}
```

### get_scene

Read one scene: its elements (id, type, name, main properties, parent link), dialogue lines, choices, animations with their keyframed properties, and interaction scripts.

Available in read-only mode: **yes**.

```json
{
  "type": "object",
  "properties": {
    "node_id": {
      "type": "string",
      "description": "Scene node id (or exact name)"
    }
  },
  "required": [
    "node_id"
  ],
  "additionalProperties": false
}
```

### view_scene

Look at a scene: returns a picture of its stage (what players see, with the text box sketched in). Use it to check layout, overlaps, colors and readability after changes. Needs a model that accepts images.

Available in read-only mode: **yes**.

```json
{
  "type": "object",
  "properties": {
    "node_id": {
      "type": "string",
      "description": "Scene (default: the scene open in the editor)"
    },
    "time": {
      "type": "number",
      "description": "Seconds into the scene's first animation (default 0)"
    }
  },
  "required": [],
  "additionalProperties": false
}
```

### list_element_types

Element (layer) types that can be added to scenes, or the full property list of one type (key, type, default, options) when "type" is given.

Available in read-only mode: **yes**.

```json
{
  "type": "object",
  "properties": {
    "type": {
      "type": "string",
      "description": "Optional element type id, e.g. core.text"
    }
  },
  "required": [],
  "additionalProperties": false
}
```

### list_blocks

Interaction blocks (Scratch-style) for add_script: id, category, shape (hat = trigger, statement, c = has a body, cap = ends the script, reporter/boolean = values) and arguments.

Available in read-only mode: **yes**.

```json
{
  "type": "object",
  "properties": {
    "category": {
      "type": "string",
      "description": "Optional category: events, control, looks, sound, sensing, variables, story, operators, game, elements"
    }
  },
  "required": [],
  "additionalProperties": false
}
```

### create_scene

Add a scene to the story. Optionally connect it after another node (from that node's first free output, or the given port). Returns the new node id.

Available in read-only mode: **no**.

```json
{
  "type": "object",
  "properties": {
    "name": {
      "type": "string",
      "description": "Scene name"
    },
    "chapter_id": {
      "type": "string",
      "description": "Chapter id or name (default: the chapter shown)"
    },
    "after_node_id": {
      "type": "string",
      "description": "Connect this node to the new scene"
    },
    "after_port": {
      "type": "string",
      "description": "Output port of after_node_id (default: its first output)"
    },
    "background": {
      "type": "string",
      "description": "Background color, e.g. #1b1d2a"
    },
    "x": {
      "type": "number",
      "description": "Graph x"
    },
    "y": {
      "type": "number",
      "description": "Graph y"
    }
  },
  "required": [
    "name"
  ],
  "additionalProperties": false
}
```

### connect_nodes

Connect an output of one story node to an input of another (choices are outputs of their scene, "c:<choice element id>").

Available in read-only mode: **no**.

```json
{
  "type": "object",
  "properties": {
    "from_node_id": {
      "type": "string",
      "description": "From node"
    },
    "to_node_id": {
      "type": "string",
      "description": "To node"
    },
    "from_port": {
      "type": "string",
      "description": "Output port id (default: first output)"
    },
    "to_port": {
      "type": "string",
      "description": "Input port id (default: first input)"
    }
  },
  "required": [
    "from_node_id",
    "to_node_id"
  ],
  "additionalProperties": false
}
```

### update_node

Rename or move a story node, or change a scene's background color.

Available in read-only mode: **no**.

```json
{
  "type": "object",
  "properties": {
    "node_id": {
      "type": "string",
      "description": "Node"
    },
    "name": {
      "type": "string",
      "description": "New name"
    },
    "x": {
      "type": "number",
      "description": "Graph x"
    },
    "y": {
      "type": "number",
      "description": "Graph y"
    },
    "background": {
      "type": "string",
      "description": "Scene background color"
    }
  },
  "required": [
    "node_id"
  ],
  "additionalProperties": false
}
```

### delete_nodes

Delete story nodes (and their connections). Use only when the user asked to remove them.

Available in read-only mode: **no**.

```json
{
  "type": "object",
  "properties": {
    "node_ids": {
      "type": "array",
      "items": {
        "type": "string"
      },
      "description": "Node ids"
    }
  },
  "required": [
    "node_ids"
  ],
  "additionalProperties": false
}
```

### create_chapter

Add a chapter (a separate story graph page). Returns its id.

Available in read-only mode: **no**.

```json
{
  "type": "object",
  "properties": {
    "name": {
      "type": "string",
      "description": "Chapter name"
    }
  },
  "required": [
    "name"
  ],
  "additionalProperties": false
}
```

### add_character

Add a character who can speak dialogue lines. Returns its id.

Available in read-only mode: **no**.

```json
{
  "type": "object",
  "properties": {
    "name": {
      "type": "string",
      "description": "Name"
    },
    "color": {
      "type": "string",
      "description": "Name color, e.g. #f0a0c0"
    },
    "description": {
      "type": "string",
      "description": "Optional notes"
    }
  },
  "required": [
    "name"
  ],
  "additionalProperties": false
}
```

### add_dialogue_lines

Add dialogue lines to a scene (creates its dialogue element if needed). speaker is a character name or id, or "narrator".

Available in read-only mode: **no**.

```json
{
  "type": "object",
  "properties": {
    "node_id": {
      "type": "string",
      "description": "Scene"
    },
    "lines": {
      "type": "array",
      "items": {
        "type": "object",
        "properties": {
          "speaker": {
            "type": "string",
            "description": "Character name/id or narrator"
          },
          "text": {
            "type": "string",
            "description": "Line text"
          }
        },
        "required": [
          "text"
        ],
        "additionalProperties": false
      },
      "description": "Lines in order"
    },
    "after_line_id": {
      "type": "string",
      "description": "Insert after this line (default: at the end)"
    }
  },
  "required": [
    "node_id",
    "lines"
  ],
  "additionalProperties": false
}
```

### edit_dialogue_line

Change or delete one dialogue line.

Available in read-only mode: **no**.

```json
{
  "type": "object",
  "properties": {
    "node_id": {
      "type": "string",
      "description": "Scene"
    },
    "line_id": {
      "type": "string",
      "description": "Line id"
    },
    "text": {
      "type": "string",
      "description": "New text"
    },
    "speaker": {
      "type": "string",
      "description": "New speaker"
    },
    "delete": {
      "type": "boolean",
      "description": "Delete the line"
    }
  },
  "required": [
    "node_id",
    "line_id"
  ],
  "additionalProperties": false
}
```

### add_choice

Add a choice button to a scene; it becomes one of the scene's outputs. Optionally connect it to a target node.

Available in read-only mode: **no**.

```json
{
  "type": "object",
  "properties": {
    "node_id": {
      "type": "string",
      "description": "Scene"
    },
    "text": {
      "type": "string",
      "description": "Choice text"
    },
    "target_node_id": {
      "type": "string",
      "description": "Node this choice leads to"
    }
  },
  "required": [
    "node_id",
    "text"
  ],
  "additionalProperties": false
}
```

### import_script

Create scenes, dialogue and choices from a screenplay in one step (faster than many add_* calls for a whole story). Format, one item per line: "## Scene name" starts a scene; "# Chapter" starts a chapter; "Name: text" or "Name (portrait): text" is a line; other lines (or "> text") are narration; "* Choice text -> Scene name" adds a choice; "-> Scene name" or "-> END" says where the scene continues; "[bg: #hex or image asset name]", "[music: asset]", "[voice: asset]" (next line); "//" comments. Scenes without choices or "->" continue to the next scene. Missing characters are created.

Available in read-only mode: **no**.

```json
{
  "type": "object",
  "properties": {
    "script": {
      "type": "string",
      "description": "The screenplay text"
    },
    "chapter_id": {
      "type": "string",
      "description": "Chapter for scenes outside a \"#\" chapter (default: the one shown)"
    },
    "make_chapters": {
      "type": "boolean",
      "description": "Create chapters for \"#\" headings (default true)"
    }
  },
  "required": [
    "script"
  ],
  "additionalProperties": false
}
```

### generate_image

Draft an image with the image service set up in Settings → Image generation and add it to the assets. kind "background" makes a stage-sized scene background (set use_as_background_of to put it behind a scene); "character" makes a full-body sprite sketch (add portraits to a character in the Characters panel). Generating can cost money: only do it when the user asked for images. Returns the asset id.

Available in read-only mode: **no**.

```json
{
  "type": "object",
  "properties": {
    "prompt": {
      "type": "string",
      "description": "What to draw (subject, setting, style, light, mood)"
    },
    "kind": {
      "type": "string",
      "enum": [
        "background",
        "character",
        "other"
      ],
      "description": "background (default), character or other"
    },
    "name": {
      "type": "string",
      "description": "Asset name (default: from the prompt)"
    },
    "negative": {
      "type": "string",
      "description": "Things to avoid"
    },
    "use_as_background_of": {
      "type": "string",
      "description": "Scene to use the image as background"
    }
  },
  "required": [
    "prompt"
  ],
  "additionalProperties": false
}
```

### add_element

Add an element (layer) to a scene: text, image, shape, button, character sprite, free dialogue box, audio… props uses the type's property keys (see list_element_types). Position x/y is the anchor point in stage pixels, or a share of the stage like "50%" (x / width of the width, y / height of the height). core.dialogue is the page's dialogue box: its props x / y are offsets from where the text box style places it, plus scaleX / scaleY / rotation / opacity / anchorX / anchorY. Returns the element id.

Available in read-only mode: **no**.

```json
{
  "type": "object",
  "properties": {
    "node_id": {
      "type": "string",
      "description": "Scene"
    },
    "type": {
      "type": "string",
      "description": "Element type, e.g. core.text, core.shape, core.image, core.freeDialogue"
    },
    "name": {
      "type": "string",
      "description": "Element name"
    },
    "props": {
      "description": "Property values, e.g. {\"text\":\"Hello\",\"x\":640,\"y\":120,\"fontSize\":48}"
    }
  },
  "required": [
    "node_id",
    "type"
  ],
  "additionalProperties": false
}
```

### set_element_props

Change an element's properties (base values), visibility or name. To animate, use add_keyframes instead.

Available in read-only mode: **no**.

```json
{
  "type": "object",
  "properties": {
    "node_id": {
      "type": "string",
      "description": "Scene"
    },
    "element_id": {
      "type": "string",
      "description": "Element id or name"
    },
    "props": {
      "description": "Property values to set"
    },
    "name": {
      "type": "string",
      "description": "New name"
    },
    "visible": {
      "type": "boolean",
      "description": "Visible at the start of the scene"
    }
  },
  "required": [
    "node_id",
    "element_id"
  ],
  "additionalProperties": false
}
```

### delete_elements

Remove elements from a scene (with their keyframes). Use only when the user asked.

Available in read-only mode: **no**.

```json
{
  "type": "object",
  "properties": {
    "node_id": {
      "type": "string",
      "description": "Scene"
    },
    "element_ids": {
      "type": "array",
      "items": {
        "type": "string"
      },
      "description": "Element ids"
    }
  },
  "required": [
    "node_id",
    "element_ids"
  ],
  "additionalProperties": false
}
```

### set_element_parent

Make an element follow another element's position, rotation and scale (After Effects-style parent). parent_id null removes the link. The element stays where it is.

Available in read-only mode: **no**.

```json
{
  "type": "object",
  "properties": {
    "node_id": {
      "type": "string",
      "description": "Scene"
    },
    "element_id": {
      "type": "string",
      "description": "Child element"
    },
    "parent_id": {
      "type": [
        "string",
        "null"
      ],
      "description": "Parent element id, or null"
    }
  },
  "required": [
    "node_id",
    "element_id",
    "parent_id"
  ],
  "additionalProperties": false
}
```

### add_keyframes

Animate a property of an element with keyframes (time in seconds from the animation start). Eases: linear, easeIn, easeOut, easeInOut, backOut, bounce, elastic, step. Creates the scene's animation if needed.

Available in read-only mode: **no**.

```json
{
  "type": "object",
  "properties": {
    "node_id": {
      "type": "string",
      "description": "Scene"
    },
    "element_id": {
      "type": "string",
      "description": "Element"
    },
    "prop": {
      "type": "string",
      "description": "Animatable property, e.g. x, y, opacity, scaleX, rotation (x / y values may be \"50%\" of the stage)"
    },
    "keys": {
      "type": "array",
      "items": {
        "type": "object",
        "properties": {
          "time": {
            "type": "number",
            "description": "Seconds"
          },
          "value": {
            "description": "Value"
          },
          "ease": {
            "type": "string",
            "description": "Ease to the next key"
          }
        },
        "required": [
          "time",
          "value"
        ],
        "additionalProperties": false
      },
      "description": "Keyframes"
    },
    "animation_id": {
      "type": "string",
      "description": "Animation (default: the first one)"
    },
    "replace": {
      "type": "boolean",
      "description": "Remove the property's other keys first"
    }
  },
  "required": [
    "node_id",
    "element_id",
    "prop",
    "keys"
  ],
  "additionalProperties": false
}
```

### apply_animation_preset

Add a ready-made animation to an element at a time: fadeIn, slideInLeft, slideInRight, slideInUp, popIn, zoomIn, dropIn, pulse, shake, bounce, float, wobble, spin, flash, fadeOut, slideOutLeft, slideOutRight, shrinkOut.

Available in read-only mode: **no**.

```json
{
  "type": "object",
  "properties": {
    "node_id": {
      "type": "string",
      "description": "Scene"
    },
    "element_id": {
      "type": "string",
      "description": "Element"
    },
    "preset": {
      "type": "string",
      "enum": [
        "fadeIn",
        "slideInLeft",
        "slideInRight",
        "slideInUp",
        "popIn",
        "zoomIn",
        "dropIn",
        "pulse",
        "shake",
        "bounce",
        "float",
        "wobble",
        "spin",
        "flash",
        "fadeOut",
        "slideOutLeft",
        "slideOutRight",
        "shrinkOut"
      ]
    },
    "start": {
      "type": "number",
      "description": "Start time in seconds (default 0)"
    },
    "duration": {
      "type": "number",
      "description": "Length in seconds (default 0.6)"
    }
  },
  "required": [
    "node_id",
    "element_id",
    "preset"
  ],
  "additionalProperties": false
}
```

### apply_look

Apply a built-in look to an element: text (title, subtitle, caption, outline, neon, warm), shape (card, glass, outlineShape, accent, shade), button (primary, ghost, pill, light, danger), free dialogue (classic, speech, thought, neonBox, paper, bare); or a picture effect: glow, blur, dream, oldfilm, wave, ripple, pulse, spin, mood, glitch, comic, neon, crt, heat, dissolve, rays, cinematic, speed, kaleido.

Available in read-only mode: **no**.

```json
{
  "type": "object",
  "properties": {
    "node_id": {
      "type": "string",
      "description": "Scene"
    },
    "element_id": {
      "type": "string",
      "description": "Element"
    },
    "look": {
      "type": "string",
      "description": "Look id"
    },
    "effect": {
      "type": "string",
      "description": "Effect id"
    }
  },
  "required": [
    "node_id",
    "element_id"
  ],
  "additionalProperties": false
}
```

### add_text_box

Add a ready-made text box: basic, adv, nvl, bubble, thought, shout, caption, chat, note, ribbon, toast (adv = bottom dialogue box with name and portrait, nvl = full-screen text, bubble/thought = comic bubbles, shout, caption, chat, note, ribbon = title banner, toast = pop-up notice). Optional steps make it play one click at a time: each step is a string or { text, speaker, color, effect (none|typewriter|fade|slide|pop|wave|shake), speed, image: { asset: assetId, side: left|right } or null, event (message sent when the step shows), sound (assetId) }. props overrides any text box property (e.g. x, y, width, height, advance: click|auto|none, stepMode: replace|append, endAction: stay|hide|loop, imageMode: inside|outside). Returns the element id.

Available in read-only mode: **no**.

```json
{
  "type": "object",
  "properties": {
    "node_id": {
      "type": "string",
      "description": "Scene"
    },
    "kind": {
      "type": "string",
      "enum": [
        "basic",
        "adv",
        "nvl",
        "bubble",
        "thought",
        "shout",
        "caption",
        "chat",
        "note",
        "ribbon",
        "toast"
      ]
    },
    "name": {
      "type": "string",
      "description": "Element name"
    },
    "text": {
      "type": "string",
      "description": "Text when there are no steps"
    },
    "steps": {
      "type": "array",
      "items": {
        "description": "A step"
      },
      "description": "Steps, in order"
    },
    "props": {
      "description": "Other text box properties"
    }
  },
  "required": [
    "node_id"
  ],
  "additionalProperties": false
}
```

### add_bones

Give any visible element bones so it bends like a puppet. Each bone: { name, x, y (start point; for a root bone in the element's own box, 0..width × 0..height, y down; for a child bone in its parent bone's space, where x = parent length is the parent's tip), rotation (degrees, clockwise, 0 = pointing right, -90 = up), length, parent (name of an earlier bone in this list, or of an existing bone) }. bind: true (default) makes this pose the rest pose; then turning a bone (set_element_props or add_keyframes on the bone's rotation / x / y / scaleX) bends the element. Returns the bone ids.

Available in read-only mode: **no**.

```json
{
  "type": "object",
  "properties": {
    "node_id": {
      "type": "string",
      "description": "Scene"
    },
    "element_id": {
      "type": "string",
      "description": "Element to bend"
    },
    "bones": {
      "type": "array",
      "items": {
        "type": "object",
        "properties": {
          "name": {
            "type": "string",
            "description": "Bone name"
          },
          "x": {
            "type": "number",
            "description": "Start x"
          },
          "y": {
            "type": "number",
            "description": "Start y"
          },
          "rotation": {
            "type": "number",
            "description": "Degrees"
          },
          "length": {
            "type": "number",
            "description": "Length in px"
          },
          "parent": {
            "type": "string",
            "description": "Parent bone name"
          }
        },
        "required": [
          "x",
          "y"
        ],
        "additionalProperties": false
      },
      "description": "Bones, parents first"
    },
    "bind": {
      "type": "boolean",
      "description": "Bind after adding (default true)"
    }
  },
  "required": [
    "node_id",
    "element_id",
    "bones"
  ],
  "additionalProperties": false
}
```

### set_geometry_nodes

Give an element geometry nodes (math that moves, copies and bends it every frame). Either a starting point preset (empty, float, ring, gridWave, jelly, flag, swirl: float = bob and sway, ring = pulsing circle of copies, gridWave = grid of copies with a wave, jelly = squash and wobble, flag = waving bend, swirl = twisting) or a full graph { nodes: [{ id, type, x, y, values }], edges: [{ from: { node, port }, to: { node, port } }] } using geo.* node types and the shared value nodes val.* (time, number, random, math, mapRange, mix, curve, wave, noise, spring, variable, layerProp, drive…; also used by effect graphs). Outputs: geo.output takes geometry / deform; geo.move, geo.bone, val.drive drive properties. graph.group / graph.reroute / graph.frame are allowed. remove: true deletes them.

Available in read-only mode: **no**.

```json
{
  "type": "object",
  "properties": {
    "node_id": {
      "type": "string",
      "description": "Scene"
    },
    "element_id": {
      "type": "string",
      "description": "Element"
    },
    "preset": {
      "type": "string",
      "enum": [
        "empty",
        "float",
        "ring",
        "gridWave",
        "jelly",
        "flag",
        "swirl"
      ]
    },
    "graph": {
      "description": "A geometry graph"
    },
    "remove": {
      "type": "boolean",
      "description": "Remove the geometry nodes"
    }
  },
  "required": [
    "node_id",
    "element_id"
  ],
  "additionalProperties": false
}
```

### list_effect_nodes

Node types for effect graphs (element effects, screen effects, transition graphs): id, category, which graphs they fit (effect / post / transition), inputs and outputs with types. Shared value nodes (val.*) are also used by geometry nodes.

Available in read-only mode: **yes**.

```json
{
  "type": "object",
  "properties": {
    "kind": {
      "type": "string",
      "enum": [
        "effect",
        "post",
        "transition"
      ]
    }
  },
  "required": [],
  "additionalProperties": false
}
```

### set_effect_graph

Set a node graph: target "element" (an element's effect; input fx.input = the element), "screen" (the screen effect of a page, or of every page with node_id "global"; fx.input = the whole frame) or "transition" (a transition graph: tr.from, tr.to, tr.progress feed it; returns graph_id; use set_transition to use it). Give a preset (element: glow, blur, dream, oldfilm, wave, ripple, pulse, spin, mood, glitch, comic, neon, crt, heat, dissolve, rays, cinematic, speed, kaleido; screen: empty, film, bloom, grade, lut, mono, retro, dream; transition: crossfade, noise, burn, linear, clock, iris, diamond, blinds, cells, blocks, ink, pixelate, zoomBlur, swirl, glitch, haze, pushLeft, pushUp, coverLeft, flash, code) or a graph { nodes: [{ id, type, x, y, values }], edges: [{ from: { node, port }, to: { node, port } }] }. Every graph ends in fx.output. Node types: list_effect_nodes. remove: true removes an element or screen effect, or deletes a transition graph.

Available in read-only mode: **no**.

```json
{
  "type": "object",
  "properties": {
    "target": {
      "type": "string",
      "enum": [
        "element",
        "screen",
        "transition"
      ]
    },
    "node_id": {
      "type": "string",
      "description": "Scene (element / screen) or \"global\""
    },
    "element_id": {
      "type": "string",
      "description": "Element (target element)"
    },
    "graph_id": {
      "type": "string",
      "description": "Transition graph to replace (default: a new one)"
    },
    "name": {
      "type": "string",
      "description": "Name"
    },
    "preset": {
      "type": "string",
      "description": "Preset id"
    },
    "graph": {
      "description": "A graph"
    },
    "remove": {
      "type": "boolean",
      "description": "Remove"
    }
  },
  "required": [
    "target"
  ],
  "additionalProperties": false
}
```

### set_transition

Choose a transition for a page's entrance (target "page"), a story connection (target "connection": edge_id, or from_node_id + to_node_id), a transition node in the story graph (target "node": node_id) or the project default ("default"). With target "connection" and as_node: true, a transition node is put on the connection (A → transition → B; returns node_id); the user double-clicks it to edit its graph. type: a built-in transition (fade, dissolve, slide, wipe, zoom, blinds, none), or "graph" with graph_id (see set_effect_graph) or preset (a ready-made transition graph, added to the project once: crossfade, noise, burn, linear, clock, iris, diamond, blinds, cells, blocks, ink, pixelate, zoomBlur, swirl, glitch, haze, pushLeft, pushUp, coverLeft, flash, code). clear: true removes a page's or connection's own transition.

Available in read-only mode: **no**.

```json
{
  "type": "object",
  "properties": {
    "target": {
      "type": "string",
      "enum": [
        "page",
        "connection",
        "node",
        "default"
      ]
    },
    "as_node": {
      "type": "boolean",
      "description": "Connection: insert a transition node"
    },
    "node_id": {
      "type": "string",
      "description": "Page (target page)"
    },
    "edge_id": {
      "type": "string",
      "description": "Connection"
    },
    "from_node_id": {
      "type": "string",
      "description": "Connection start"
    },
    "to_node_id": {
      "type": "string",
      "description": "Connection end"
    },
    "type": {
      "type": "string",
      "description": "Built-in transition id or \"graph\""
    },
    "graph_id": {
      "type": "string",
      "description": "Transition graph"
    },
    "preset": {
      "type": "string",
      "description": "Ready-made transition graph"
    },
    "duration": {
      "type": "number",
      "description": "Seconds (default 0.8)"
    },
    "params": {
      "description": "Built-in transition settings"
    },
    "clear": {
      "type": "boolean",
      "description": "Remove"
    }
  },
  "required": [
    "target"
  ],
  "additionalProperties": false
}
```

### set_tags

Set the tags of an element (e.g. ["door"]). Global scripts react to every element with a tag on any page: element argument "#tag:door".

Available in read-only mode: **no**.

```json
{
  "type": "object",
  "properties": {
    "node_id": {
      "type": "string",
      "description": "Scene"
    },
    "element_id": {
      "type": "string",
      "description": "Element"
    },
    "tags": {
      "type": "array",
      "items": {
        "type": "string",
        "description": "Tag"
      },
      "description": "Tags (empty: none)"
    }
  },
  "required": [
    "node_id",
    "element_id",
    "tags"
  ],
  "additionalProperties": false
}
```

### set_camera

Cameras (2.2): film a page in 3D. Add a camera (add: true, returns camera_id) or change one (camera_id; default: the page's current camera). props: x, y (the page point it looks at), z (camera depth; −1778 frames a 1280-wide page at 50 mm), rotationX (tilt), rotationY (pan), rotation (roll), focalLength (mm), focusZ (the depth in focus), aperture (f-number), dof, dofScale, blades (0 or 5–9), exposureMode ("auto" | "manual"), shutter (1/s), iso, exposureComp (EV), isoNoise, motionBlur, whiteBalance (K), tint, contrast, saturation, lut (a .cube asset id), lutAmount, distortion, chromatic, vignette, vignetteSoftness. make_active: true makes it the camera used (the topmost visible camera films the page). focus_on: an element id to focus on. preset: a camera move written as keyframes at preset_start seconds (pushIn, pullOut, truckLeft, truckRight, craneUp, panTurn, orbit, handheld, cameraShake, zoomLens, dollyZoom, rackFocus). Elements become 3D with set_element_3d. remove: true deletes the camera.

Available in read-only mode: **no**.

```json
{
  "type": "object",
  "properties": {
    "node_id": {
      "type": "string",
      "description": "Page"
    },
    "camera_id": {
      "type": "string",
      "description": "Camera element (default: the current camera)"
    },
    "add": {
      "type": "boolean",
      "description": "Add a new camera"
    },
    "name": {
      "type": "string",
      "description": "Name of a new camera"
    },
    "props": {
      "description": "Camera properties"
    },
    "make_active": {
      "type": "boolean",
      "description": "Make it the camera in use"
    },
    "focus_on": {
      "type": "string",
      "description": "Element to focus on"
    },
    "preset": {
      "type": "string",
      "enum": [
        "pushIn",
        "pullOut",
        "truckLeft",
        "truckRight",
        "craneUp",
        "panTurn",
        "orbit",
        "handheld",
        "cameraShake",
        "zoomLens",
        "dollyZoom",
        "rackFocus"
      ]
    },
    "preset_start": {
      "type": "number",
      "description": "Preset start (s, default 0)"
    },
    "remove": {
      "type": "boolean",
      "description": "Delete the camera"
    }
  },
  "required": [
    "node_id"
  ],
  "additionalProperties": false
}
```

### set_element_3d

Make an element a 3D layer (2.2) and place it: z (depth; larger = farther; the page is 0), rotation_x and rotation_y (degrees). three_d: false makes it flat again. space: "world" (filmed by the camera), "screen" (stays fixed on the screen above the camera picture), or "" for the element type's default (text boxes, buttons, choices stay on the screen).

Available in read-only mode: **no**.

```json
{
  "type": "object",
  "properties": {
    "node_id": {
      "type": "string",
      "description": "Page"
    },
    "element_id": {
      "type": "string",
      "description": "Element (top level)"
    },
    "three_d": {
      "type": "boolean",
      "description": "3D layer"
    },
    "z": {
      "type": "number",
      "description": "Depth"
    },
    "rotation_x": {
      "type": "number",
      "description": "Turn around X (°)"
    },
    "rotation_y": {
      "type": "number",
      "description": "Turn around Y (°)"
    },
    "space": {
      "type": "string",
      "enum": [
        "",
        "world",
        "screen"
      ]
    }
  },
  "required": [
    "node_id",
    "element_id"
  ],
  "additionalProperties": false
}
```

### get_video_edit

The cut of a "play [video]" block (2.3.1): video clips on track V1 (each from any video file) and sound clips on audio tracks, with start, trim, length, speed, volume, fades. Find the block by block_id, or by element_id (the first "play" block of that video element on the page). Times are seconds. A play block without an edit plays the element's whole file.

Available in read-only mode: **yes**.

```json
{
  "type": "object",
  "properties": {
    "node_id": {
      "type": "string",
      "description": "Page whose scripts hold the block (\"global\" for global scripts)"
    },
    "block_id": {
      "type": "string",
      "description": "The core.playMedia block"
    },
    "element_id": {
      "type": "string",
      "description": "Or: a video element — its first play block"
    }
  },
  "required": [
    "node_id"
  ],
  "additionalProperties": false
}
```

### edit_video

Edit the cut of a "play [video]" block like a video editor (2.3.1). Find the block by block_id, or by element_id (its first play block on the page; with create: true a script "when the page starts → play [element]" is added when there is none). ops run in order, each {op, …}: add_video {asset_id, start? (default: after the last video clip), trim_in?, duration?} → clip_id; add_audio_track {name?, bus? (bgm|sfx|voice|ambient)} → track_id; set_audio_track {track_id, name?, bus?, volume? (0–2), mute?, solo?, lock?}; delete_audio_track {track_id}; set_video_track {mute?, lock?, volume?}; add_sound {asset_id, start, track_id? (default: the first unlocked audio track, or a new one), trim_in?, duration?} → clip_id; set_clip {clip_id, start?, trim_in?, duration?, speed?, gain? (0–2), fade_in?, fade_out?, enabled?, track_id? (sounds)}; delete_clip {clip_id, ripple?}; cut {time, clip_id? (default: every clip under time)}; crossfade {from_clip, to_clip, seconds}; link {clip_ids}; unlink {clip_id}; clear {}. Other elements are animated with their own blocks and keyframes, not here.

Available in read-only mode: **no**.

```json
{
  "type": "object",
  "properties": {
    "node_id": {
      "type": "string",
      "description": "Page whose scripts hold the block (\"global\" for global scripts)"
    },
    "block_id": {
      "type": "string",
      "description": "The core.playMedia block"
    },
    "element_id": {
      "type": "string",
      "description": "Or: a video element"
    },
    "create": {
      "type": "boolean",
      "description": "Add a \"when the page starts → play\" script if the element has no play block"
    },
    "ops": {
      "type": "array",
      "items": {
        "description": "{ \"op\": \"add_video\", \"asset_id\": \"…\" }"
      },
      "description": "Edits in order"
    }
  },
  "required": [
    "node_id",
    "ops"
  ],
  "additionalProperties": false
}
```

### import_lottie

Import a Lottie animation (Bodymovin JSON text, exported from After Effects) into a page: it becomes a composition of elements with keyframes, placed as a looping composition element. Returns the element id and what could not be converted.

Available in read-only mode: **no**.

```json
{
  "type": "object",
  "properties": {
    "node_id": {
      "type": "string",
      "description": "Scene"
    },
    "json": {
      "type": "string",
      "description": "The Lottie JSON text"
    },
    "x": {
      "type": "number",
      "description": "Position x"
    },
    "y": {
      "type": "number",
      "description": "Position y"
    }
  },
  "required": [
    "node_id",
    "json"
  ],
  "additionalProperties": false
}
```

### team_overview

The team (1.4): people and roles, who is assigned to each chapter and scene, task status (todo, doing, review, done) and open comments. In a shared project, changes outside your role or assignments are refused.

Available in read-only mode: **no**.

```json
{
  "type": "object",
  "properties": {
    "include_resolved": {
      "type": "boolean",
      "description": "Also list resolved comments"
    }
  },
  "required": [],
  "additionalProperties": false
}
```

### add_comment

Leave a comment for the team on the project, a story node, an element or a dialogue line (give node_id, plus element_id or line_id). Comments are notes for people, not part of the game.

Available in read-only mode: **no**.

```json
{
  "type": "object",
  "properties": {
    "text": {
      "type": "string",
      "description": "The comment"
    },
    "node_id": {
      "type": "string",
      "description": "Story node"
    },
    "element_id": {
      "type": "string",
      "description": "Element in that scene"
    },
    "line_id": {
      "type": "string",
      "description": "Dialogue line in that scene"
    }
  },
  "required": [
    "text"
  ],
  "additionalProperties": false
}
```

### set_task

Set a scene's task status (todo, doing, review, done) and note, or who is assigned to a scene or chapter (assignees: names of team people, or "owner"; only the project owner may change assignments).

Available in read-only mode: **no**.

```json
{
  "type": "object",
  "properties": {
    "node_id": {
      "type": "string",
      "description": "Scene (story node)"
    },
    "chapter_id": {
      "type": "string",
      "description": "Chapter (assignees only)"
    },
    "status": {
      "type": "string",
      "enum": [
        "todo",
        "doing",
        "review",
        "done"
      ]
    },
    "note": {
      "type": "string",
      "description": "Task note"
    },
    "assignees": {
      "type": "array",
      "items": {
        "type": "string",
        "description": "Name"
      },
      "description": "People to assign (replaces the list)"
    }
  },
  "required": [],
  "additionalProperties": false
}
```

### add_script

Add an interaction script to a scene, or to the global page (node_id "global": it runs on every page): a trigger block and the blocks it runs, as JSON ({type, args, body?, else?}). Element arguments take element ids; also "@event" (the element of the event that started the script) and "#tag:<tag>" (every element with that tag on the page shown: actions run once per element, triggers fire for any of them). Global scripts may name elements of any page; those blocks act only while that page is shown. persist: true (global page only) keeps the script running from page to page. Check ids with list_blocks.

Available in read-only mode: **no**.

```json
{
  "type": "object",
  "properties": {
    "node_id": {
      "type": "string",
      "description": "Scene, or \"global\""
    },
    "persist": {
      "type": "boolean",
      "description": "Global page only: keep running across pages"
    },
    "trigger": {
      "type": "object",
      "properties": {
        "type": {
          "type": "string",
          "description": "Hat block id, e.g. core.whenSceneStarts, core.whenLayerClicked"
        },
        "args": {
          "description": "Arguments"
        }
      },
      "required": [
        "type"
      ],
      "additionalProperties": false
    },
    "blocks": {
      "type": "array",
      "items": {
        "description": "{ \"type\": \"core.wait\", \"args\": { \"seconds\": 1 } }"
      },
      "description": "Blocks in order"
    }
  },
  "required": [
    "node_id",
    "trigger",
    "blocks"
  ],
  "additionalProperties": false
}
```

### set_variable

Create or change a story variable (number, boolean or string).

Available in read-only mode: **no**.

```json
{
  "type": "object",
  "properties": {
    "name": {
      "type": "string",
      "description": "Variable name"
    },
    "type": {
      "type": "string",
      "enum": [
        "number",
        "boolean",
        "string"
      ]
    },
    "initial": {
      "description": "Starting value"
    },
    "description": {
      "type": "string",
      "description": "Notes"
    }
  },
  "required": [
    "name"
  ],
  "additionalProperties": false
}
```

### get_manuscript

Read the manuscript (1.5): the whole story written as a script, one paragraph per block (## scene headings, "Name: line", "* Choice -> Scene", "-> Scene", (asides), // notes). Each block says what it is and whether it is linked to a scene, line or choice and still matches the game ("ok"), differs ("changed") or is not linked ("none").

Available in read-only mode: **yes**.

```json
{
  "type": "object",
  "properties": {
    "from": {
      "type": "number",
      "description": "First block index (default 0)"
    },
    "count": {
      "type": "number",
      "description": "How many blocks (default 400)"
    }
  },
  "required": [],
  "additionalProperties": false
}
```

### write_manuscript

Write in the manuscript. action "append" adds text at the end; "insert_after" adds it after block_id; "replace" replaces block_id's text (several lines become several blocks); "delete" removes block_id. Text uses the script format: "# Chapter", "## Scene", "Name: line", "Name (portrait): line", narration as plain text, "* Choice -> Scene", "-> Scene" or "-> END", "(stage direction)", "// note". The game does not change until make_scenes_from_manuscript or sync_manuscript.

Available in read-only mode: **no**.

```json
{
  "type": "object",
  "properties": {
    "action": {
      "type": "string",
      "enum": [
        "append",
        "insert_after",
        "replace",
        "delete"
      ]
    },
    "block_id": {
      "type": "string",
      "description": "Block to insert after, replace or delete"
    },
    "text": {
      "type": "string",
      "description": "Text (one paragraph per line)"
    }
  },
  "required": [
    "action"
  ],
  "additionalProperties": false
}
```

### make_scenes_from_manuscript

Turn manuscript text into scenes, dialogue lines and choices, linked to the paragraphs they came from. scope "all" makes every scene section not made yet; "section" the scene section containing block_id; "chapter" every section under the chapter heading block_id. Sections already linked are skipped (use sync_manuscript).

Available in read-only mode: **no**.

```json
{
  "type": "object",
  "properties": {
    "scope": {
      "type": "string",
      "enum": [
        "all",
        "section",
        "chapter"
      ]
    },
    "block_id": {
      "type": "string",
      "description": "A block of the section, or the chapter heading"
    }
  },
  "required": [
    "scope"
  ],
  "additionalProperties": false
}
```

### sync_manuscript

For a scene heading block that is linked to a scene: "to_game" writes changed paragraphs into the scene and adds paragraphs that are not in it yet; "to_manuscript" writes the scene's current lines and choices back into the manuscript. "link_all" (no block_id) links unlinked paragraphs to matching existing scenes and lines.

Available in read-only mode: **no**.

```json
{
  "type": "object",
  "properties": {
    "direction": {
      "type": "string",
      "enum": [
        "to_game",
        "to_manuscript",
        "link_all"
      ]
    },
    "block_id": {
      "type": "string",
      "description": "Scene heading block"
    }
  },
  "required": [
    "direction"
  ],
  "additionalProperties": false
}
```

### test_routes

Route tester (1.5): play every branch of the story from Start, following choices, conditions and variables, and report scenes no route reaches, choices never offered, condition branches never taken, places where the story stops without an ending, endless loops, and the shortest route to each ending.

Available in read-only mode: **yes**.

```json
{
  "type": "object",
  "properties": {},
  "required": [],
  "additionalProperties": false
}
```

### voice_status

Voice manager (1.5): every dialogue line with its voice file name, speaker, text, whether it has a recording, and the note for the actor. Lines match recordings whose file name is their file name.

Available in read-only mode: **yes**.

```json
{
  "type": "object",
  "properties": {
    "character": {
      "type": "string",
      "description": "Only this character (name)"
    },
    "missing_only": {
      "type": "boolean",
      "description": "Only lines without a recording"
    }
  },
  "required": [],
  "additionalProperties": false
}
```

### set_extras

The Extras menu on the title screen (1.5): turn it and its parts on or off (gallery of images tagged "CG", music room of audio tagged "BGM", replay of scenes marked replayable, endings, route map), tag assets, and mark scenes replayable.

Available in read-only mode: **no**.

```json
{
  "type": "object",
  "properties": {
    "enabled": {
      "type": "boolean",
      "description": "Show Extras on the title screen"
    },
    "gallery": {
      "type": "boolean",
      "description": "Gallery"
    },
    "music": {
      "type": "boolean",
      "description": "Music room"
    },
    "replay": {
      "type": "boolean",
      "description": "Scene replay"
    },
    "endings": {
      "type": "boolean",
      "description": "Endings list"
    },
    "route_map": {
      "type": "boolean",
      "description": "Route map"
    },
    "locked": {
      "type": "string",
      "enum": [
        "mystery",
        "hide"
      ]
    },
    "cg_asset_ids": {
      "type": "array",
      "items": {
        "type": "string",
        "description": "Image asset id"
      },
      "description": "Images to tag \"CG\""
    },
    "bgm_asset_ids": {
      "type": "array",
      "items": {
        "type": "string",
        "description": "Audio asset id"
      },
      "description": "Audio to tag \"BGM\""
    },
    "replay_node_ids": {
      "type": "array",
      "items": {
        "type": "string",
        "description": "Scene node id"
      },
      "description": "Scenes to mark replayable"
    }
  },
  "required": [],
  "additionalProperties": false
}
```

### ui_presets

System screens (1.6): the screens that can be designed (title, menu, save, load, settings, log, confirm, extras, codex, inventory, achievements), which are designed now, the theme, and the built-in presets.

Available in read-only mode: **yes**.

```json
{
  "type": "object",
  "properties": {
    "screen": {
      "type": "string",
      "description": "Also list the elements of this screen"
    }
  },
  "required": [],
  "additionalProperties": false
}
```

### design_ui

System screens (1.6): apply a preset (minimal, classic, scifi, pixel) to all screens or one screen, change the theme (font, colors, corner radius, button colors and size), change a screen's background, and add, change or remove its elements (panel, text, image, button with an action, and the screen's widget: saveSlots, settings, backlog, inventory, extras, codex, achievements). Positions are stage pixels. Text may use {title}. Screens that are not designed use the built-in look in the theme.

Available in read-only mode: **no**.

```json
{
  "type": "object",
  "properties": {
    "preset": {
      "type": "string",
      "enum": [
        "minimal",
        "classic",
        "scifi",
        "pixel"
      ]
    },
    "preset_screen": {
      "type": "string",
      "description": "Apply the preset to this screen only (default: all screens)"
    },
    "theme": {
      "type": "object",
      "properties": {
        "font": {
          "type": "string",
          "description": "CSS font family"
        },
        "text": {
          "type": "string",
          "description": "Color"
        },
        "muted": {
          "type": "string",
          "description": "Color"
        },
        "accent": {
          "type": "string",
          "description": "Color"
        },
        "panel": {
          "type": "string",
          "description": "Color"
        },
        "panelBorder": {
          "type": "string",
          "description": "Color"
        },
        "radius": {
          "type": "number",
          "description": "px"
        },
        "overlay": {
          "type": "string",
          "description": "Color"
        },
        "heading": {
          "type": "number",
          "description": "px"
        },
        "button": {
          "type": "object",
          "properties": {
            "bg": {
              "type": "string",
              "description": "Color"
            },
            "text": {
              "type": "string",
              "description": "Color"
            },
            "border": {
              "type": "string",
              "description": "Color"
            },
            "hover": {
              "type": "string",
              "description": "Color"
            },
            "radius": {
              "type": "number",
              "description": "px"
            },
            "size": {
              "type": "number",
              "description": "px"
            }
          },
          "required": [],
          "additionalProperties": false
        }
      },
      "required": [],
      "additionalProperties": false
    },
    "screen": {
      "type": "string",
      "description": "The screen to edit (title, menu, save, load, settings, log, confirm, extras, codex, inventory, achievements)"
    },
    "background": {
      "type": "object",
      "properties": {
        "color": {
          "type": "string",
          "description": "Color"
        },
        "asset_id": {
          "type": "string",
          "description": "Image asset id (empty: none)"
        },
        "dim": {
          "type": "number",
          "description": "0–1"
        },
        "blur": {
          "type": "boolean",
          "description": "Blur the game behind"
        }
      },
      "required": [],
      "additionalProperties": false
    },
    "title_music_asset_id": {
      "type": "string",
      "description": "Title screen music"
    },
    "add": {
      "type": "array",
      "items": {
        "type": "object",
        "properties": {
          "type": {
            "type": "string",
            "description": "Element type"
          },
          "name": {
            "type": "string",
            "description": "Name"
          },
          "x": {
            "type": "number",
            "description": "px"
          },
          "y": {
            "type": "number",
            "description": "px"
          },
          "w": {
            "type": "number",
            "description": "px"
          },
          "h": {
            "type": "number",
            "description": "px"
          },
          "props": {
            "type": "object",
            "description": "Properties (button: label, action, style; text: text, size, color, align …)"
          }
        },
        "required": [],
        "additionalProperties": false
      },
      "description": "Elements to add"
    },
    "update": {
      "type": "array",
      "items": {
        "type": "object",
        "properties": {
          "id": {
            "type": "string",
            "description": "Element id"
          },
          "name": {
            "type": "string",
            "description": "Name"
          },
          "x": {
            "type": "number",
            "description": "px"
          },
          "y": {
            "type": "number",
            "description": "px"
          },
          "w": {
            "type": "number",
            "description": "px"
          },
          "h": {
            "type": "number",
            "description": "px"
          },
          "hidden": {
            "type": "boolean",
            "description": "Hidden"
          },
          "props": {
            "type": "object"
          }
        },
        "required": [],
        "additionalProperties": false
      },
      "description": "Elements to change"
    },
    "remove": {
      "type": "array",
      "items": {
        "type": "string",
        "description": "Element id"
      },
      "description": "Elements to remove"
    },
    "use_builtin": {
      "type": "boolean",
      "description": "Remove the design of this screen (the built-in screen is used)"
    }
  },
  "required": [],
  "additionalProperties": false
}
```

### set_codex

Codex (1.6): add, change or remove encyclopedia entries players can read in the game. Names and aliases found in dialogue are underlined (click to read) and unlock the entry when said (unlock "mention"); "manual" entries unlock only with the "Unlock codex entry" block (core.unlockCodex); "always" are open from the start.

Available in read-only mode: **no**.

```json
{
  "type": "object",
  "properties": {
    "entries": {
      "type": "array",
      "items": {
        "type": "object",
        "properties": {
          "id": {
            "type": "string",
            "description": "Existing entry id (omit to add)"
          },
          "name": {
            "type": "string",
            "description": "Name"
          },
          "aliases": {
            "type": "array",
            "items": {
              "type": "string",
              "description": "Other name"
            },
            "description": "Other names"
          },
          "category": {
            "type": "string",
            "description": "Category"
          },
          "text": {
            "type": "string",
            "description": "Text (blank lines make paragraphs)"
          },
          "image_asset_id": {
            "type": "string",
            "description": "Picture"
          },
          "unlock": {
            "type": "string",
            "enum": [
              "mention",
              "manual",
              "always"
            ]
          }
        },
        "required": [],
        "additionalProperties": false
      },
      "description": "Entries to add or change"
    },
    "remove": {
      "type": "array",
      "items": {
        "type": "string",
        "description": "Entry id"
      },
      "description": "Entries to remove"
    },
    "underline": {
      "type": "boolean",
      "description": "Underline terms in dialogue"
    }
  },
  "required": [],
  "additionalProperties": false
}
```

### set_achievements

Achievements (1.6): add, change or remove achievements. They unlock with the "Unlock achievement" block (core.unlockAchievement) or when an Ending node with that achievement is reached (ending_node_id). Players see a card and a list; on Steam they unlock by their API name.

Available in read-only mode: **no**.

```json
{
  "type": "object",
  "properties": {
    "achievements": {
      "type": "array",
      "items": {
        "type": "object",
        "properties": {
          "id": {
            "type": "string",
            "description": "Existing id (omit to add)"
          },
          "name": {
            "type": "string",
            "description": "Name"
          },
          "description": {
            "type": "string",
            "description": "Description"
          },
          "icon_asset_id": {
            "type": "string",
            "description": "Icon"
          },
          "hidden": {
            "type": "boolean",
            "description": "Hidden until unlocked"
          },
          "steam_name": {
            "type": "string",
            "description": "Steam API name"
          },
          "ending_node_id": {
            "type": "string",
            "description": "Unlock when this ending is reached"
          }
        },
        "required": [],
        "additionalProperties": false
      },
      "description": "Achievements to add or change"
    },
    "remove": {
      "type": "array",
      "items": {
        "type": "string",
        "description": "Achievement id"
      },
      "description": "Achievements to remove"
    }
  },
  "required": [],
  "additionalProperties": false
}
```

### set_mixer

Mixer (1.6): bus volumes (linear 0–2, 1 = unchanged), mute, effects per bus or on the master (eq, compressor, reverb, delay, filter, limiter, or module effects), new buses, the player volume slider per bus, and ducking (music lowers while voices play). Returns the mix.

Available in read-only mode: **no**.

```json
{
  "type": "object",
  "properties": {
    "buses": {
      "type": "array",
      "items": {
        "type": "object",
        "properties": {
          "id": {
            "type": "string",
            "description": "bgm, sfx, voice, ambient, master, or a new id"
          },
          "name": {
            "type": "string",
            "description": "Name (new buses)"
          },
          "volume": {
            "type": "number",
            "description": "0–2"
          },
          "muted": {
            "type": "boolean",
            "description": "Muted"
          },
          "player": {
            "type": "boolean",
            "description": "Players get a slider"
          },
          "effects": {
            "type": "array",
            "items": {
              "type": "object",
              "properties": {
                "type": {
                  "type": "string",
                  "description": "Effect type"
                },
                "enabled": {
                  "type": "boolean",
                  "description": "On"
                },
                "params": {
                  "type": "object"
                }
              },
              "required": [],
              "additionalProperties": false
            },
            "description": "Replaces the effect chain"
          }
        },
        "required": [],
        "additionalProperties": false
      },
      "description": "Buses to change or add"
    },
    "remove_buses": {
      "type": "array",
      "items": {
        "type": "string",
        "description": "Bus id"
      },
      "description": "Buses of your own to remove"
    },
    "duck": {
      "type": "object",
      "properties": {
        "enabled": {
          "type": "boolean",
          "description": "On"
        },
        "amount": {
          "type": "number",
          "description": "dB (negative)"
        },
        "release": {
          "type": "number",
          "description": "Seconds"
        }
      },
      "required": [],
      "additionalProperties": false
    }
  },
  "required": [],
  "additionalProperties": false
}
```

### export_size_report

Export size (1.6): how big the exported game is by kind, the largest files, unused files, and the compression settings (WebP pictures, Opus audio).

Available in read-only mode: **yes**.

```json
{
  "type": "object",
  "properties": {},
  "required": [],
  "additionalProperties": false
}
```

### set_export_compression

Export compression (1.6): ship pictures as WebP (quality 0.3–1, optional largest side in px) and audio as Opus (bitrate in bits per second). The project keeps its files; assets tagged "original" are never compressed.

Available in read-only mode: **no**.

```json
{
  "type": "object",
  "properties": {
    "images": {
      "type": "boolean",
      "description": "WebP pictures"
    },
    "quality": {
      "type": "number",
      "description": "0.3–1"
    },
    "max_size": {
      "type": "number",
      "description": "Largest side, px (0 = keep)"
    },
    "audio": {
      "type": "boolean",
      "description": "Opus audio"
    },
    "bitrate": {
      "type": "number",
      "description": "Bits per second, e.g. 96000"
    },
    "keep_original_asset_ids": {
      "type": "array",
      "items": {
        "type": "string",
        "description": "Asset id"
      },
      "description": "Never compress these"
    }
  },
  "required": [],
  "additionalProperties": false
}
```

### set_publishing

Publishing (1.6): the itch.io page ("user/game") and channel names per platform (web, mac, win), and the Steam app id, depot ids per platform and build description. Uploading itself is done by the user from the Publish dialog.

Available in read-only mode: **no**.

```json
{
  "type": "object",
  "properties": {
    "itch_target": {
      "type": "string",
      "description": "user/game"
    },
    "itch_channels": {
      "type": "object",
      "properties": {
        "web": {
          "type": "string",
          "description": "Channel"
        },
        "mac": {
          "type": "string",
          "description": "Channel"
        },
        "win": {
          "type": "string",
          "description": "Channel"
        }
      },
      "required": [],
      "additionalProperties": false
    },
    "steam_app_id": {
      "type": "string",
      "description": "App id"
    },
    "steam_depots": {
      "type": "object",
      "properties": {
        "mac": {
          "type": "string",
          "description": "Depot id"
        },
        "win": {
          "type": "string",
          "description": "Depot id"
        }
      },
      "required": [],
      "additionalProperties": false
    },
    "steam_description": {
      "type": "string",
      "description": "Build description"
    }
  },
  "required": [],
  "additionalProperties": false
}
```

### set_project_settings

Change project settings: title, resolution, text speed (characters per second), auto-advance delay, text box colors and font size.

Available in read-only mode: **no**.

```json
{
  "type": "object",
  "properties": {
    "title": {
      "type": "string",
      "description": "Game title"
    },
    "width": {
      "type": "number",
      "description": "Stage width"
    },
    "height": {
      "type": "number",
      "description": "Stage height"
    },
    "text_speed": {
      "type": "number",
      "description": "Characters per second (0 = instant)"
    },
    "auto_delay": {
      "type": "number",
      "description": "Seconds"
    },
    "textbox": {
      "type": "object",
      "properties": {
        "background": {
          "type": "string",
          "description": "Color"
        },
        "textColor": {
          "type": "string",
          "description": "Color"
        },
        "nameColor": {
          "type": "string",
          "description": "Color"
        },
        "fontSize": {
          "type": "number",
          "description": "px"
        },
        "position": {
          "type": "string",
          "enum": [
            "bottom",
            "top",
            "center"
          ]
        }
      },
      "required": [],
      "additionalProperties": false
    }
  },
  "required": [],
  "additionalProperties": false
}
```

### run_batch

Run many tool calls in one step, in order (up to 100) — much faster than one call per round for building whole scenes or stories. Each call is { tool, input }. A later input can use an earlier result: {"$ref": "0.element_id"} (or the string "$0.element_id") is replaced by that field of call 0's result; paths may go deeper ("2.bones[0]"). Stops at the first error unless stop_on_error is false; calls that ran stay done (each is its own undo step). In read-only mode only read tools run.

Available in read-only mode: **yes**.

```json
{
  "type": "object",
  "properties": {
    "calls": {
      "type": "array",
      "items": {
        "type": "object",
        "properties": {
          "tool": {
            "type": "string",
            "description": "Tool name"
          },
          "input": {
            "description": "The tool's input object"
          }
        },
        "required": [
          "tool"
        ],
        "additionalProperties": false
      },
      "description": "Calls, in order"
    },
    "stop_on_error": {
      "type": "boolean",
      "description": "Stop at the first failed call (default true)"
    }
  },
  "required": [
    "calls"
  ],
  "additionalProperties": false
}
```

### open_in_editor

Show a node to the user: opens a scene in the scene editor (optionally selecting an element), or the story graph.

Available in read-only mode: **yes**.

```json
{
  "type": "object",
  "properties": {
    "node_id": {
      "type": "string",
      "description": "Node to open (omit for the story graph)"
    },
    "element_id": {
      "type": "string",
      "description": "Element to select"
    }
  },
  "required": [],
  "additionalProperties": false
}
```

## Implementation sources

- [tools.ts](../../packages/editor/src/ai/tools.ts): definitions, lookups, execution, read-only filtering, truncation.
- [agent.ts](../../packages/editor/src/ai/agent.ts): system context, rounds (`aiMaxSteps`), cut-off replies, context-full retry, cancellation, transcript and undo.
- [context.ts](../../packages/editor/src/ai/context.ts): conversation shortening (`compactMessages`), `run_batch` references (`resolveRefs`), stage-relative units (`stageUnit`).
- [snapshot.ts](../../packages/editor/src/ai/snapshot.ts): scene screenshots.
- [host ai.ts](../../packages/host/src/ai.ts): provider requests, message conversion, timeout, configuration, output-ceiling and context-error handling (`outputCeiling`, `isContextError`).
- [server.ts](../../packages/host/src/server.ts): browser host transport.
- [desktop main.ts](../../packages/desktop/src/main.ts): desktop host transport.
- [Developing](../ai/DEVELOPING.md): repository development.
- [Using](../ai/USING.md): full authoring workflow and data model.

When tools change, update this reference, its schema snapshot, read-only inventory and the human guide together.
