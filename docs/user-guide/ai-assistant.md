# AI assistant

The AI assistant works on your project with you: ask it to write scenes, add elements and animations, build interactions or check your story, and it makes the changes in the editor while you watch. Every change can be undone.

Open it with the **✦ AI** button next to the **+** in the tab bar (⌘/Ctrl+J). It slides in from the right; drag its left edge to make it wider.

## Connect a model

The assistant uses a language model through **your own API key** (*Settings → AI assistant*):

- **Claude (Anthropic)** — paste an Anthropic API key and pick a model (for example `claude-sonnet-5-5`).
- **OpenAI-compatible** — any service with an OpenAI-style Chat Completions API: OpenAI, DeepSeek, Kimi (Moonshot), Qwen (DashScope), Zhipu GLM, OpenRouter, a local **Ollama**, or a custom address. Pick the service, paste its key and choose a model. To change the project, the model needs **tool (function) calling**.

Press **Test connection** to check it. Under *Advanced* you can change:

- the **API address** (for a proxy or gateway);
- the **longest reply** in tokens: 16,000 by default since 2.3.2 (it was 4,096; a saved 4,096 is raised automatically), up to 128,000. If the service allows less, the assistant reads the service's limit from its error message and tries again with it. Newer OpenAI models get `max_completion_tokens` automatically;
- the **most steps per reply** (2.3.2): how many rounds of tool calls the assistant may make for one message, 60 by default (5–300). When it reaches the limit it pauses; say "continue" to let it go on.

Your key is stored on this computer only — encrypted with the system keychain in the desktop app — and is sent only to the service it was saved for: each service address keeps its own key. Your messages and the parts of the project the assistant reads are sent to that service.

## Talking to it

- Type and press **Enter** (Shift+Enter for a new line). **Stop** ends a reply early.
- The assistant sees what you have open and selected: "this scene", "the selected element".
- Each action it takes shows as a line (✓ done, ⚠ error — it then corrects itself). Click a line to see the details.
- After a reply that changed the project, **Undo this reply** puts the project back as it was before the reply (itself undoable). Each single change is also in the normal undo history, labelled *AI · …*.
- **+** starts a new conversation. Each open project has its own conversation.
- **📷** next to the message box attaches a picture of the open scene's canvas, so a model that understands images can see the layout ("why does this look crowded?"). The assistant can also look by itself with its *view scene* tool, for example to check its own changes. Use a model with image input (Claude, GPT-4o and similar).

### Big jobs and long conversations (2.3.2)

- **Batches:** for a whole scene or story the assistant can run up to 100 tool calls in one step (`run_batch`). That is much faster than one round per call, and later calls can use the ids that earlier ones return.
- **Room:** when a conversation gets large, older tool results and pictures are shortened (newest messages stay whole), so long sessions keep working and small-context models are not overloaded. If a model says its context is full anyway, the assistant shrinks the conversation and tries again. To start fresh, press **+**.
- **Replies cut off at the length limit:** tool calls that were only half written are not run; the assistant is told to send smaller steps. A text reply that was cut off is continued automatically.
- **Any resolution:** the assistant can place and size things as shares of the stage (`"50%"`, `"10vw"`, `"5vh"`), so layouts it builds fit a 1280×720 or a 1920×1080 project alike.
- Requests can take up to 10 minutes before they time out.

The badge in the panel header switches between **Can edit** and **Read-only**: read-only, the assistant reads your project and answers, but does not change it.

## What it can do (editor tools)

The assistant works through the editor's tools, described in the Model Context Protocol (MCP) tool format — the list is under *Settings → AI assistant → Editor tools*:

| Area | Tools |
| --- | --- |
| Reading | project overview, one scene in detail, a picture of a scene, element types and their properties, interaction blocks |
| Story | create / edit / delete scenes and other nodes, connect nodes, chapters, [import a whole script](script-import.md) |
| Characters & variables | add characters, create or change variables |
| Scene content | dialogue lines (add, edit, delete), choices (and where they lead), elements (add, change, delete), parent links, ready-made text boxes with steps (portraits, effects, events per step); the dialogue box's position, scale, rotation and opacity (2.3.2) |
| Team | the team, assignments and task status (`team_overview`), comments (`add_comment`), status, notes and assignments (`set_task`); in a shared project it follows your role and assignments |
| Manuscript | read the [manuscript](manuscript.md) with each paragraph's link and whether it still matches (`get_manuscript`), write in it (`write_manuscript`), make linked scenes from it (`make_scenes_from_manuscript`), move changes between a scene and its section either way or link to existing scenes (`sync_manuscript`) |
| Testing and finishing | play every branch and report problems and routes to endings (`test_routes`, see [Route tester](route-tester.md)), list lines to record (`voice_status`), set up the Extras menu, CG and BGM tags and replayable scenes (`set_extras`, see [Voice acting and the Extras menu](voice-and-extras.md)) |
| Game systems | read and design the [system screens](system-screens.md) from presets, a theme and elements (`ui_presets`, `design_ui`), codex entries (`set_codex`), achievements and the endings that unlock them (`set_achievements`), the [mixer](mixer.md) (`set_mixer`), export size and compression (`export_size_report`, `set_export_compression`), itch.io and Steam settings (`set_publishing`, see [Publishing](publishing.md)) |
| Bones and geometry | add bones to an element and bind them (then animate the bones like any element), geometry nodes from a starting point or a full graph |
| Animation | keyframes on any animatable property, animation presets |
| Looks | built-in looks for text, shapes, buttons and free dialogue; picture effects (including the After Effects-style presets) |
| Effects and transitions (2.1) | the effect node types (`list_effect_nodes`); element effects, [screen effects](effects.md) and [transition graphs](transitions.md) from a preset or a full graph (`set_effect_graph`); transitions of pages, story connections, transition nodes and the project default, or a transition node put on a connection (`set_transition`); element tags (`set_tags`); [Lottie](assets.md#lottie-animations-after-effects) import (`import_lottie`) |
| Cameras (2.2) | add and set up [cameras](cameras.md) — lens, focus, exposure, color, the camera in use, camera moves (`set_camera`); make elements 3D layers at a depth (`set_element_3d`); a camera's effect with `set_effect_graph` |
| Video edits (2.3.1) | read and edit the cut of a *Play [video]* block ([video editing](video-editing.md)) — video and sound clips, audio tracks, cuts, ripple delete, speed, volume, fades, crossfades, links (`get_video_edit`, `edit_video`) |
| Interactions | scripts made of blocks (trigger + actions), on a page or on the global page (every page; can keep running across pages), with tags and the element of the event |
| Project | title, resolution, text speed, text box style |
| Images | generate a background or character sketch with the service from *Settings → Image generation* (only when you ask: images cost money) |
| Navigation | open a scene or select an element for you to see |
| Batches (2.3.2) | many of the above in one step, in order, with results passed on (`run_batch`) |

Things to ask for since 2.3.2: "build the whole first chapter from my outline in one go", "move the dialogue box to the top and let it slide down when the page starts", "lay out the title screen for 1920×1080".

Things to ask for since 2.3.1: "in Memory's play block, keep the first 3 seconds of the video, then 2 seconds from 4 s, with the rain sound underneath".

Things to ask for since 2.2: "add a camera with a shallow depth of field focused on Mika, put the background far behind her and push in slowly", "give the camera a film look and a warmer white balance".

Things to ask for since 2.1: "use the Burn transition from the prologue to the first page", "give every page film grain", "tag every door 'door' and make clicking any door play the door sound".

Things to ask for since 1.3.1: "add a speech bubble above Mia that says three lines, one per click, the last one waving", "give the selected flag two bones and make it wave", "put a pulsing ring of copies around the star".

It asks before deleting things unless you clearly asked for it.
