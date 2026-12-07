# Using Visual Novel Editor — a guide for AI agents

> **中文说明：**本文写给要用这个软件制作作品的 AI（也适合人快速上手）。读完后应能独立完成：搭建剧情流程图、编排场景画面、写对白和选项、做动画、加音乐/音效/配音、做交互、翻译和导出。要修改程序本身，请看 [DEVELOPING.md](DEVELOPING.md)。

This document describes Visual Novel Editor **2.3.2**. It tells an AI agent (or a new user) how to make a visual novel with the editor: the story graph, scenes and visuals, dialogue and choices, animation, sound, interactions, translations, testing and export. Each section gives the quickest way first, then the details.

How you can operate the editor:

| You are… | Use |
| --- | --- |
| The **built-in AI assistant** (✦ AI, Ctrl/⌘+J) | Its tools (§12). Each reply is one undo step |
| An agent **driving the UI** (browser automation, computer use) | The controls described here. **Ctrl/⌘+K** (command palette) reaches almost everything by name |
| An agent **writing files** | Plain-text scripts for **Import a script** (§4), or `project.vne.json` (§13, with care) |

The full manual for humans is the [user guide](../user-guide/README.md).

---

## 1. The model in one minute

- A **project** is a folder: `project.vne.json`, `assets/` (images, audio, video, fonts) and `modules/`.
- The story is split into **chapters**. Each chapter is a **graph** of nodes joined by connections.
- **Scene** nodes are the pages players see. Other nodes are logic: **Start**, **Condition**, **Random**, **Event**, **Wait**, **Jump In/Out**, **Ending**, **Note**.
- A scene contains **elements** (layers): background, images, characters, text, text boxes, shapes, buttons, hotspots, audio, video, particles, sprites, groups, compositions. It also contains one **Dialogue** element with its lines, and one **Choice** element per choice.
- Each choice is an output of the scene node, labelled C1, C2…; connect each to where it leads. A scene without choices has one *Next* output.
- Scenes have **animations** (timeline clips with keyframes), **interactions** (Scratch-style block scripts), and per-element **effects** (shader graphs).
- **Variables** (number, text, true/false, list) drive conditions, choice availability and text (`{name}`). **Characters** have a name, a color and **portraits** (named images). They can also have a **skeleton** of image parts, with **motions** and **expressions** (see §6a).
- The **Global** page holds elements shown on every page, such as music and a HUD. Elements that keep running (looping music, looping animations, forever-scripts) carry over to the next scene automatically.

---

## 2. Screen map

| Area | Contents |
| --- | --- |
| Top bar | Project tabs, ✦ AI, undo / redo / 🕘 history, **Preview** (▾ for scope and language), 文A Translations, **Export**, modules, settings, language |
| Left rail | **Story** outline (chapters, scenes), **Assets**, **Data** (variables, characters, collectibles), module panels |
| Center | Tabs: the chapter **graph**, opened **scenes** (tabs *Composition* / *Script* / *Modules*), logic nodes |
| Scene → Composition | Panels: **Layers**, **Canvas**, **Timeline** (keyframes), **Interactions** (play blocks of videos open their video editor), module panels. Drag a tab to dock it beside another panel, stack it as a tab, or float it; **Window** menu: open/close panels, layouts *Default / Animation / Interactions*, reset |
| Inspector (right) | Properties of the selection; elements have *Options / Effects / Presets* tabs |
| Status bar | Save state, errors and warnings (click to open the problems list) |

The interface adapts to narrow windows. Panels tuck away and open over the work area from their buttons. In a scene, **Ctrl/⌘+\\** shows the canvas alone.

---

## 3. Start a project

1. Home → **New project** → name and folder → **Create**. You get chapter 1 with **Start → first scene → Ending**.
2. Or open the example **Like Human** (Home → Examples), which uses every feature, and copy what you need.
3. Import media: **Assets** panel → drop files, or **Import**. Assets are referenced by name in scripts (`[bg: name]`, `[voice: name]`).
4. Add characters: **Data** → *Characters* → **+**. Give each a name, a color and portraits, for example *smile*, *angry*, *sad*, each with an image.

---

## 4. Write the story fast: scripts

The quickest way to create many scenes is **Import a script** (story graph toolbar → 📄, or Ctrl/⌘+K → "Import a script"). Paste text in this format:

```text
# Chapter one                    ← optional: starts a new chapter
## Morning                       ← starts a scene named "Morning"
[bg: #2a3350]                    ← background color, or [bg: image asset name]
[music: bgm_city]                ← background music by asset name
The alarm rang for the third time.          ← narration
Mia: Five more minutes…                     ← dialogue by Mia (created if missing)
Mom (angry): You'll be late again!          ← with Mom's portrait "angry"
[voice: mom_03]                  ← voice clip for the NEXT line
> Note: narration that contains a colon
* Get up -> Kitchen              ← a choice leading to scene "Kitchen"
* Stay in bed -> Late

## Kitchen
Mom: Breakfast is ready.
-> END                           ← continue to an ending (or "-> Scene name")

## Late
// comments start with //
-> END
```

Rules:
- A scene without `*` choices and without `->` continues to the **next scene** in the same chapter.
- Choice and `->` targets are scene names, either in the script or already in the same chapter. `END` (or `结束`) adds an Ending node.
- Full-width colons and brackets work: `小美（开心）：早上好！`. `Narrator:` / `旁白：` lines are narration.
- The importer creates the scenes, dialogue elements, choice elements, characters and connections, lays the scenes out in the graph, and lists anything it could not resolve. The whole import is one undo step.

**Write the whole story first: the manuscript (1.5).** Ctrl/⌘+Shift+M (or the notebook button in the tab bar) shows a page beside the workspace that uses this same format, one paragraph per line (plus `(stage directions)` that are not made into game text). **To the game** makes a scene, a chapter or everything not made yet into scenes, each paragraph linked to the line, choice or scene it became; **Link to existing scenes** links a manuscript to scenes made before.
- Linked paragraphs show a thin margin line (dashed when the game's text differs). Resting the pointer on it, on a story node or on a dialogue line's number shows a small card with *Use manuscript* / *Use game* / *Keep both*; a scene heading's card has *Update the game* / *Update from the game*.
- It imports and exports .docx, .md, .txt and .fountain. Turn it off in Settings › Editor (the text stays in the project). Details: `docs/user-guide/manuscript.md`.

**Edit one scene as text:** open a scene → **Script** tab. It is the same format without `#`/`##`. Changes apply as you type and stay in sync with the dialogue list and the graph. Line breaks inside a line are written `\n`.

---

## 5. The story graph

| Do | How |
| --- | --- |
| Add a node | Toolbar buttons (scene, condition, event, jump in/out, ending, ⋯ more), double-click empty space, or **Tab** |
| Connect | Drag from an output (right) to an input (left); drag from an output into empty space to create a connected node |
| Disconnect | Drag the connection off its input and drop it on empty space |
| Open a scene | Double-click it (or Enter) |
| Move between chapters | Drag nodes onto a chapter in the Story outline |
| Overview | "All chapters" in the outline shows every chapter |

Node types:

| Node | Use |
| --- | --- |
| Start | Where the game begins (one per project) |
| Scene | A page: visuals, dialogue, choices, animation, scripts |
| Condition | Branch on an expression of variables: *True* / *False* outputs |
| Random | Weighted random branches |
| Event | Run actions while passing (set variables, play sounds…) |
| Wait | Pause while the current scene stays on screen |
| Jump In / Jump Out | Same number = teleport; links chapters and keeps big graphs tidy |
| Ending | Ending card; can unlock a persistent variable; then title / restart / quit |
| Note | Sticky note, never runs |

Expressions (conditions, choice conditions) are built in the expression editor: variables, numbers, text, `= ≠ < ≤ > ≥`, `and / or / not`, arithmetic, and the functions `random(a,b) min max abs round floor length item count upper lower has`. Examples: `has("Key")` (the player carries the collectible), `count(inventory, "Coin") ≥ 3`.

Branching recipe:
1. Add choices to a scene.
2. Give a choice **effects** (for example *trust +1*) in its inspector, or a **condition** so it shows only when the condition is true (or shows disabled).
3. Later, a **Condition** node routes on `trust ≥ 2`.

---

## 6. Build a scene (visuals)

Open a scene. An empty scene shows quick-start cards: **Background, Character, Dialogue, Text box, Write as text**. Otherwise use **Add layer** (below the canvas or **+** in the layers list).

| Element | How to use it |
| --- | --- |
| Background | Fills the stage with an image (cover / contain / stretch) or a color |
| Character | Pick a character; it shows the portrait of its latest dialogue line or, when the character has a skeleton or image-sequence motions, plays them. Props: height, flip, dim, **motion**, **expression**, motion speed, show (auto / portrait only) |
| Image | Any picture, positioned freely |
| Text | Rich text, optional wrap width, typing reveal |
| **Text box** | A box (size, padding, color, border, radius) whose text **wraps to the box**. Align left/center/right and top/middle/bottom. Overflow: cut off, shrink to fit, or run past. Drag its handles to resize (the text re-wraps); Alt-drag scales. **Add layer → Text boxes** has 11 kinds (ADV, NVL, speech/thought bubble, shout, caption, chat, note, ribbon, pop-up notice, plain). **Steps** (Options tab): each click shows the next step, with its own text, speaker, color, text effect, picture (inside, or standing left/right), sound and event message; *Next step on* click/auto/blocks-only, *New text* replaces/appends, *After the last step* stay/hide/loop |
| Shape | Rectangle, ellipse, triangle, line; gradients, stroke, radius |
| Button / Hotspot / Detection area | Clickable things for interactions |
| Video / Audio | Media (see §8) |
| Particles | Snow, rain, dust, sparkles, petals |
| Group / Composition | Organize; compositions are reusable (see §7) |
| Sprite, Inventory | From the Game module: frame animations, item lists |
| Free dialogue | A dialogue box you place yourself (speech bubbles, chat UIs) |
| **Camera** (2.2) | Films the page in 3D; the topmost visible camera is used. Lens (focal length, distortion, color fringes, vignette), focus and depth of field (focus depth, aperture, blur strength, bokeh shape), exposure (auto / manual with shutter and ISO, compensation, grain, motion blur), color (white balance, tint, contrast, saturation, LUT); all keyframable. Elements become **3D layers** (inspector › *3D layer*: depth Z, turn X / Y); text boxes, dialogue, choices and buttons stay on the screen. Presets › *Camera moves* (push in, orbit, dolly zoom, rack focus…); the camera's **Effects** tab works on its whole picture. Canvas toolbar: *Look through the camera* and *Guides* (frame, thirds, safe areas, center, monitor). See [Cameras](../user-guide/cameras.md). |

Canvas handling:
- Drag to move, corner handles to scale, the round handle to rotate.
- **Shift** keeps proportions, locks an axis, or snaps rotation to 15°.
- **Alt** disables snapping; arrow keys nudge (Shift ×10).
- **Double-click a text or text box to type in it.**
- **Ctrl/⌘+G** groups; Ctrl/⌘+C/V copies and pastes across scenes and projects; Ctrl/⌘+0 fits the view.

Bones and geometry nodes (any visible element; right-click it on the canvas or in the layers list):
- **Add bone** / **Add child bone**: drag a joint to move, the tip to turn, Alt+tip for length. **Bind bones** makes the pose the rest pose; then turning or moving bones (keyframes, or the *Turn bone* geometry node) bends the element.
- **Geometry nodes…**: a node graph that moves the element (*Move element*), makes copies (grid, circle, line, curve → *Change copies* → *Output*), bends it (wave, twist, bend, bulge, wobble, squash, taper → *Output*) and drives properties. Number inputs are evaluated per copy, so *Index* and *Random* make copies differ. Starting points: Float, Pulsing ring, Grid wave, Jelly, Flag, Swirl.

Inspector:
- The **Options** tab holds all properties; numbers can be dragged.
- **Effects** add shader effects (blur, glow, color grading, distortion…) from presets or a node graph.
- **Presets** apply ready animations (fade in, pop in, slide in, shake, pulse, float, fade out…) and saved looks.
- **Presets → Scenes** keeps a library of sets shared by every project:
  - **Save as scene…** ticks elements and saves them with their animation keys and interactions.
  - Clicking a card adds the set as one group above the backgrounds. Once a set is in the scene, clicking another card **switches** to it.
  - The ⋯ menu adds a set without replacing the current one.
- **Presets → Characters** saves characters (with skeleton, motions, expressions) to the library and adds them to any project.

### 6a. Characters that move (Character studio)

Open it with **Data → a character → Character studio**, with **Edit skeleton, motions and expressions…** on a character element, or with the command palette.

- **Skeleton tab.**
  - Start from the portrait, from an empty skeleton, or from imports.
  - Add bones (a child of the selected bone) and parts (images on bones).
  - Click a joint or part to select it. Drag to move it; Shift-drag rotates it.
  - A part can hold several images (eyes open / closed, mouths).
- **Motions tab.**
  - *Skeleton motions*: pick the motion and a bone or part, move the playhead, then drag the joint or type values. Keys are written at the playhead. Values add to the rest pose; scale multiplies.
  - *Image sequences*: frames plus frames per second.
  - Mark one motion as **idle**. One-shot motions go back to idle when they end.
- **Expressions tab.** Each expression sets an image and opacity per part and offsets for bones, or names a portrait for characters without a skeleton.
- **Import tab.**
  - **Spine 3.8 / 4.x:** choose `.json` + `.atlas` + page images together. Meshes come in flat, and constraints are dropped.
  - **Image sequences:** files sorted by name.
  - **Layered images:** same-size layers become parts.
- **Playing motions.**
  - Set the element's **Motion** in the inspector.
  - Or key **Motion** on the timeline; each key restarts the motion at that time.
  - Or use the blocks **Play motion** (optionally wait until it ends) and **Set expression**.

Draft images: Assets → **Generate images** (needs an image service key in *Settings → Image generation*). Choose *Background* (stage-shaped) or *Character sketch* (portrait), then **Add to assets** or **Use as background**.

---

## 7. Dialogue and choices

- Select the **Dialogue** element. The inspector lists the lines: **Enter** adds a line, **Tab** cycles the speaker, and each line has a speaker, a portrait, a voice clip and an auto-advance delay. Or use the **Script** tab (§4).
- Text markup: `{variable}`, `[b]…[/b]`, `[i]…[/i]`, `[u]…[/u]`, `[color=#ff6f9f]…[/color]`, `[size=1.4]…[/size]`, `[wave]…[/wave]`, `[shake]…[/shake]`, `[speed=2]…[/speed]`, `[wait=0.5]`.
- **Choices** are elements (**Add layer → Choice**). Position and style them on the canvas. In the inspector, set the text, condition, *when unavailable* (hide or disable), effects on variables, *hidden* (a script reveals it), and an animation to play when chosen.
- Each choice adds an output to the scene node (C1, C2… top to bottom). Connect them in the graph.
- **The dialogue box moves (2.3.2):** the Dialogue element has a Transform section — X / Y **offset** (from where the text box style puts the box), scale X / Y, rotation, anchor and opacity — all keyframable (it has a timeline row) and settable from blocks (*set / change [property]*, *glide by*, *turn*, *scale*, *fade in / out*). Defaults leave the box exactly where the style puts it. It is drawn over the page: no 3D, not filmed by cameras.
- Scene settings (select nothing): background color, **entrance transition** (fade, dissolve, slide; duration, color), *hide the text box*, hold time when there is no dialogue, scene variables.

---

## 8. Sound

| Goal | How |
| --- | --- |
| Background music | Add an **Audio** element: channel *Music* (bgm), autoplay on, loop on. With *Keep playing into the next scene* on (persist), it continues into following scenes until another track replaces it or a script stops it. For music everywhere, put it on the **Global** page |
| Ambience | Audio element, channel *Ambience*, loop |
| Sound effect at a moment | Script: `When [element] is clicked → Play sound [sfx]`; or sync an audio element with the timeline (below) |
| Voice acting | Per dialogue line: choose a **voice** clip (or `[voice: name]` in scripts). Players can replay voices from the log; auto mode waits for voices to finish |
| Sync sound with animation | Select the audio/video element → **Sync with timeline**. Its clip shows in the timeline with a **waveform**; drag to set the start, drag the edges to trim, and key motion to the beats |
| Volume / fades | Animate the element's volume on the timeline, or use script blocks |

Players set music, sound and voice volumes in the game's Settings.

**The editor's own look (2.0)** is in Settings › Appearance: solid or glass panels, themes in black, white and gray families, and the editor icon (six built-in ones or a picture of your own). It belongs to the computer, not the project, and AI tools do not change it.

**Mixer (1.6)** (🎮 › Mixer): buses (music, sound effects, voice, ambience and your own) with volume, mute, effects (EQ, compressor, reverb, echo, filter, limiter, module effects) and a player slider each; **ducking** lowers music while voices play. Audio elements pick their bus with *Category*. VST3 plugins can be baked into a new sound file (right-click audio › *Process with VST3…*, needs Plugalyzer set in Settings › Tools).

---

## 9. Animation

Open the **Timeline** panel.

1. **New animation** creates a clip. Set its *length*, *Loop* and *Autoplay* (autoplay clips start with the scene).
2. Select an element. In its row, open a property group (Transform, Size, Text, Style, Effect) and click a property's **stopwatch**: a keyframe is made at the playhead.
3. Move the playhead, then change the value (drag the number, use the inspector, or move the element on the canvas). The key is set. Turn **Record** on to key every change.
4. Right-click a key → **Interpolation**: linear, hold, ease in / out / in-out, back, elastic, bounce, or a **bezier** curve. **F9** applies an easy ease. **G** opens the graph editor.
5. **Layer bars** set when an element appears and disappears (in/out points). **Markers** (M) and the **work area** (B/N) help with timing.
6. **Parent link** (🔗 in a row): an element follows another one's movement, rotation and scale.
7. **Expressions:** click **=** on a property and type a formula:
   - `follow("Mika", 0.2)` follows Mika's value 0.2 s later;
   - `value + wiggle(2, 10)` wobbles around the keyed value;
   - `loop()` repeats the keys;
   - `value + sin(time * 3) * 20` swings.

   Available: `time`, `value`, `pi`, `follow`, `wiggle`, `loop`, `noise`, `sin`, `cos`, `abs`, `min`, `max`, `clamp`, `lerp`, `step`, `round`, `floor`, `ceil`, `sqrt`, `+ - * / % ^`, comparisons, `a ? b : c`.
8. **Precompose:** right-click elements → *Precompose* to turn them and their animation into a reusable **composition**. Instances have *Starts at*, *Speed* and *Playback* (once, loop, back and forth). Add compositions from **Add layer → Compositions**.

Animations can be played by scripts (*Play animation [and wait]*), by choices (an animation on pick), or by tweens (*Tween* blocks animate one property without a clip).

Keyboard (timeline focused):

| Key | Action |
| --- | --- |
| Space | Play / pause |
| ← / → | Move one frame |
| J / K | Previous / next keyframe |
| Home / End | Start / end |
| I / O | Element in / out point |
| M | Add a marker |
| U | Show only animated properties |
| G | Graph editor |
| F9 | Easy ease |

### 9a. Video editing in play blocks (2.3.1)

Cutting is done in the block that plays a video, not on the page timeline ([guide](../user-guide/video-editing.md)). In Interactions, double-click a *Play [video]* block (or its ✂ chip, or right-click → *Edit video…*): its own timeline opens with a preview monitor.

- **Tracks:** **V1** (video clips in order; each from any video file; M mutes their sound; a gap shows nothing) and **audio tracks** (sound clips; name, mixer bus, M, S, lock, volume). Drag videos and sounds from Assets onto it.
- **Tools:** V selection (Alt-drag copies; sound clips move between audio tracks), C razor (Shift: every track), B ripple, N rolling, Y slip, U slide; 🔗 linked selection; S snapping.
- **Clips:** fade squares, a volume line, right-click: cut here, disable (Shift+E), speed…, fade in and out, crossfade, reset volume, link / unlink, delete / ripple delete.
- **Keys:** Space, J/K/L, ←/→, ↑/↓ cuts, ⌘K (⇧⌘K every track), Q/W ripple trim, Delete / ⇧Delete, Alt+←/→, M.
- The edit is stored in the block (`args.edit`); without clips the block plays the element's whole file. In the game the video element plays the edit, *when … ends* fires at its end, Pause / Stop work on it.

The page **Timeline** stays the keyframe timeline; other elements are timed with their blocks and keyframes. *When [animation] reaches [seconds] s* (2.3) is an event block for timing scripts to an animation.

---

## 10. Interactions (scripts)

The **Interactions** panel holds Scratch-style block scripts for the scene. Blocks snap together, and the notch shapes show what fits. To delete, drop a block — or a whole script dragged by its hat — on the red **trash** in the workspace's top-right corner (2.3.2); a new palette block dropped there is not added.

- **Hat blocks** start scripts:
  - when the scene starts or ends;
  - when an element is clicked, or the mouse enters or leaves it;
  - when a key is pressed, an animation finishes, or a media clip ends;
  - when a variable changes, a line is shown, the dialogue ends, or a choice is selected;
  - when a message arrives; after *n* seconds or every *n* seconds.
- **Categories:**
  - Events, Control (wait, if, repeat, forever, stop, broadcast);
  - Looks (show, hide, set or change or tween a property, play animation, set text or image or portrait, **play motion**, **set expression**, shake or flash the screen, glide, rotate, scale, fade);
  - Sound, Sensing (mouse, touching, timer, keys), Operators, Variables (and lists);
  - Story (show or hide a choice, go to a line, advance, continue, go to a node; **text boxes:** show step *n*, next step, wait until finished, and the hats *when … shows step …* / *when … finishes*);
  - Game module (sprites, collectibles, inventory).
- Every element row lists the blocks for that element. **New element** creates elements from the Interactions side.
- **Test** runs the scene docked in the canvas and highlights blocks as they run.
- **This page / Global / Both** (2.1, the bar above the scripts): edit the global page's scripts (they run on every page) without leaving the page. Element slots also offer *The element of the event* (`@event`) and *Every element tagged #x* (`#tag:x`; tags are set in the inspector). Global scripts may pick elements of any page (labelled with the page); those blocks act only while that page is shown. Page blocks: *when page [any/page] starts*, *current page*, *the page is …*, *… has tag …*. A global script's ⋯ menu › *Keep running across pages* (`persist: true`) stops it from restarting on each page.

Example (hidden choice):

```
When [Mika] is clicked
  Play animation [Mika waves] and wait
  Change [trust] by 1
  Play sound [sfx_beep]
  Show choice [Take her hand.]
```

**Event** nodes in the graph run the same kinds of actions between scenes. **Reusable behaviors** (Data panel) are scripts shared by many scenes.

---

## 10a. Working together (collaboration)

- **Share.** Click the people icon in the top bar, enter a name and click **Start sharing**. The project is saved and a room opens on port 5280 (the next free port if it is taken). The dialog shows the room code, the addresses, **Copy invitation**, the members (remove), *Let new people join*, *New code* and the **Public address** (for tunnels or proxies).
- **Join.**
  - In an editor: **Join a room**, then the address (`192.168.1.20:5280` or the invitation link), the code and a name.
  - In a browser: open `http://<address>:5280/#code=<code>`, enter a name and click Join.
- **While joined.**
  - Edits sync live. Undo is per person.
  - Elements being dragged and lines being typed by others are locked.
  - Avatars on graph nodes and pointers and selections on the canvas show where people are.
  - Ctrl/⌘+S saves on the host's computer.
  - Export, modules and the preset library are host-only; the AI assistant is not available in browsers.
- **Across networks.** Use a virtual LAN or a tunnel and set its address as the public address. The protocol is in `docs/collab/PROTOCOL.md`.
- **Team (1.4).** The board icon in the top bar opens **Team** (Board, Comments, People, Changes):
  - **Roles:** owner (the person sharing: everything, and the only one managing the team), editor (everything else), writer (dialogue, choice texts, translations, the manuscript, comments, task status), viewer (nothing), custom (ticked permissions: story graph, scene content, dialogue, manuscript, assets, characters & settings, comments, task status). Refused changes show a message; the room checks again.
  - **Invitations:** team people (People tab) get personal codes (their name and role); editor / writer / viewer codes are for anyone else. The Share dialog's code is the editor code.
  - **Assignments:** right-click a scene → *Assign to*; chapters on the Board tab. Assigned scenes are read-only for others (lock, banner, *Request edit access*, approved by the owner).
  - **Board:** scenes by status (to do, in progress, in review, done); drag to change. **Comments:** right-click a node, an element or a line's ⋯ menu → *Add comment*; reply, resolve. **Changes:** who changed what, by person.

## 11. Translations, testing, export

- **Translations** (文A in the top bar):
  1. Choose the original language and the target languages.
  2. Translate in the table, or with **Translate with AI**, or export CSV, translate it, and import it.
  3. Choose a preview language with Preview ▾. Players switch language in the game's settings.
- **Preview** (Ctrl/⌘+P): the current scene, the chapter, or the whole game, played by the same engine as exported games.
  - The debug panel shows variables, the path taken, events and errors; fold it for a bigger picture.
  - Games include save and load, quick save (F5/F9), the log with voice replay, auto mode, and skip that stops at unread text.
- **Route tester** (Preview ▾ › Route tester): plays every branch with variables and lists scenes no route reaches, choices never offered, condition branches never taken, stops without an ending and endless loops, plus the shortest route to each ending. Variables changed by scene scripts count as unknown (both ways tried).
- **From the title screen** (Preview ▾): like the exported game, with the Extras menu unlocked.
- **Problems:** the status bar lists errors and warnings, such as unconnected outputs, unreachable nodes, missing assets and empty choices. Fix errors before exporting.
- **Export** (Ctrl/⌘+E):
  - Game name, version, author, icon, resolution and window mode.
  - Platforms: macOS (Apple silicon / Intel), Windows, and web (a folder for any web host).
  - Only used assets and modules are included.
- **Extras menu** (Project settings › Extras menu): a title-screen menu with a gallery (images tagged `CG`), music room (audio tagged `BGM`; right-click an asset to tag it), scene replay (scenes with *Replayable in Extras*), endings and a route map. Players unlock entries by seeing, hearing and reaching them.
- **System screens (1.6)** (🎮 › System screens): pick a preset (Minimal, Classic, Sci-fi, Pixel) to design the title, menu, save, load, settings, log, confirm, Extras, codex, items and achievements screens; move and resize elements; buttons have actions and hide when they cannot be used; a theme restyles every screen including built-in ones; save your own presets and share `.vneui` files.
- **Codex and achievements (1.6)** (Variables & characters panel): codex entries unlock when their name is said (underlined in dialogue, click to read), by the *Unlock codex entry* block, or from the start. Achievements unlock with the *Unlock achievement* block or on an Ending node, show a card, and reach Steam through steamworks.js.
- **Publish (1.6)** (🎮 › Publish): export and push to itch.io with butler; make a Steam upload folder (SteamPipe scripts, a folder per platform, achievements.csv). **Export › Size and compression**: a size report, WebP pictures, Opus audio.
- **Voice** (Ctrl/⌘+K → "Voice manager"): every line with a file name (`c1-s3-012`, fixed with *Assign file names*), its recording and an actor note; *Import recordings* matches audio files by name; *Actor script* exports CSV or text. **Lip sync and blinking:** Character studio › Expressions › Face (rig part images or portrait pairs).

---

## 12. The built-in AI assistant's tools

The assistant (✦ AI, Ctrl/⌘+J; set a Claude or OpenAI-compatible key in *Settings → AI assistant*) works through these tools. An agent connected to the assistant should prefer them over clicking.

| Tool | Does |
| --- | --- |
| `get_project_overview`, `get_scene` | Read the project and one scene in detail |
| `view_scene` | A picture of a scene's stage (vision models) |
| `list_element_types`, `list_blocks` | Available element types (and their properties) and blocks |
| `create_scene`, `connect_nodes`, `update_node`, `delete_nodes`, `create_chapter` | Story graph |
| `import_script` | Create many scenes from the script format (§4) |
| `add_character`, `add_dialogue_lines`, `edit_dialogue_line`, `add_choice` | Characters, lines, choices |
| `add_element`, `set_element_props`, `delete_elements`, `set_element_parent` | Elements |
| `get_manuscript`, `write_manuscript` | Read the manuscript (blocks with kind, link and whether it matches the game) and write in it (append, insert after, replace, delete) |
| `make_scenes_from_manuscript`, `sync_manuscript` | Make linked scenes from all / a section / a chapter; move changes from a scene heading's section to the game or back, or link to existing scenes (`link_all`) |
| `ui_presets`, `design_ui` | System screens: the screens, presets and theme; apply a preset to all screens or one, change the theme, a screen's background and its elements (add / update / remove, button actions) |
| `set_codex`, `set_achievements` | Codex entries (unlock: mention / manual / always); achievements, and the Ending nodes that unlock them |
| `set_mixer` | Bus volumes, mute, effect chains, new buses, player sliders, ducking |
| `export_size_report`, `set_export_compression`, `set_publishing` | Export size by kind, largest and unused files; WebP / Opus compression; itch.io and Steam settings |
| `test_routes`, `voice_status`, `set_extras` | Route tester report; lines to record; Extras menu, CG/BGM tags and replayable scenes |
| `team_overview`, `add_comment`, `set_task` | The team (people, roles, assignments, status, comments); comments on the project, a node, an element or a line; a scene's status and note, or who is assigned to a scene or chapter (names, or `owner`) |
| `add_text_box` | A ready-made text box (adv, nvl, bubble, thought, shout, caption, chat, note, ribbon, toast, basic) with optional steps: strings or `{ text, speaker, color, effect, speed, image: { asset, side }, event, sound }` |
| `add_bones` | Bones on any visible element (`{ name, x, y, rotation, length, parent }`, parents first), bound by default; then animate the bones with `set_element_props` / `add_keyframes` |
| `set_geometry_nodes` | Geometry nodes from a preset (`float`, `ring`, `gridWave`, `jelly`, `flag`, `swirl`) or a full `{ nodes, edges }` graph of `geo.*` and shared `val.*` nodes; `remove: true` deletes them |
| `list_effect_nodes`, `set_effect_graph` | (2.1) Effect node types and the graphs they fit; set an element effect, a screen effect (a page, or `"global"` for every page) or a transition graph from a preset or a full graph |
| `set_transition` | (2.1) Transition of a page, a story connection, a transition node (2.1.1, `target: "node"`) or the project default: built in, a transition graph, or a ready-made graph (copied into the project once). `as_node: true` on a connection inserts a transition node (A → transition → B) |
| `set_tags`, `import_lottie` | (2.1) Element tags for global scripts; import a Lottie JSON as a composition of elements with keyframes |
| `set_camera`, `set_element_3d` | (2.2) Add or change a camera (props, `focus_on`, `make_active`, a camera-move `preset`, `remove`); make an element a 3D layer (`z`, `rotation_x`, `rotation_y`, `space`). A camera's effect: `set_effect_graph` target "element" with the camera's id |
| `get_video_edit`, `edit_video` | (2.3.1) Read / edit the cut of a *Play [video]* block (by `block_id`, or `element_id` — `create: true` adds a page-start play script): ops add_video, add_sound, audio tracks, set_video_track, set_clip (start, trim, length, speed, gain, fades, enabled, track), delete_clip (ripple), cut, crossfade, link / unlink, clear |
| `add_keyframes`, `apply_animation_preset`, `apply_look` | Animation and styling |
| `add_script`, `set_variable` | Interactions (on a page, or `node_id: "global"`, `persist`) and variables |
| `set_project_settings` | Title, resolution, text speed, text box style |
| `generate_image` | Draft a background or character sketch (costs money; only when asked) |
| `open_in_editor` | Show the user a scene or node |
| `run_batch` | (2.3.2) Up to 100 calls `{ tool, input }` in one step, in order; `{"$ref": "N.path"}` (or the string `"$N.path"`) inserts a field of call N's result (`"1.bones[0]"`); stops at the first error unless `stop_on_error: false`; each result is shortened to 6,000 characters |

Tips for agents:
- **Read first.** Call `get_project_overview`, then `get_scene` for the scene you change.
- **Prefer `import_script`** for many lines or scenes, and **`run_batch`** for many element / keyframe / script calls (one round instead of dozens).
- **Keep each call moderate:** a reply cut off at the output limit is not run; split long screenplays and big batches.
- **Check visually** with `view_scene` after layout changes.
- **Coordinates:** stage pixels, origin top-left, size `settings.resolution` (default 1280×720). Elements are positioned by their anchor (default center, `anchorX/anchorY = 0.5`). Since 2.3.2 `x`, `y`, `width`, `height` (and keyframe values of those) may be strings like `"50%"` (of the stage width for x / width, height for y / height), `"10vw"` or `"5vh"`, so layouts fit any resolution.
- **Limits (2.3.2):** up to `aiMaxSteps` rounds per user message (default 60; the user can raise it, or say "continue"); long conversations have older tool results shortened — call a read tool again if you need old detail.
- The user can undo everything you do; in *Read-only* mode the assistant can only look.

---

## 13. Editing `project.vne.json` directly (advanced)

Prefer the editor, scripts or the assistant. If you must write JSON:

- **Layout (format 7 and later):** `project.vne.json` has everything except the story nodes and has `"nodeFiles": "nodes"`. Each node is `nodes/<id>.json`, the file name being the node id, and personal view state is in `.vne/editor.json`. A one-file project (with `nodes` inline) also opens; saving converts it.
- **Format:** `format: "vne.project"`, `formatVersion: 15`. Older files (formats 1–14, or none = 1) are upgraded step by step on opening. Close the project in the editor first, and keep a backup. The editor also keeps backups in `.vne/`.
- **Ids:** unique strings, conventionally prefixed (`nod_`, `lyr_`, `chr_`, `ast_`, `cmp_`, `trk_`…). Never reuse an id. Translations, connections and scripts point at ids.
- **Edges:** `{ id, from: { node, port }, to: { node, port } }`. A scene's outputs are `next`, or `c:<choiceLayerId>` per choice. Most inputs are `in`.
- **Scenes:**
  - Dialogue is the layer of type `core.dialogue` with `props.lines: [{ id, speakerId, portraitId?, text, voiceAssetId?, voiceKey?, voiceNote?, auto? }]` and (2.3.2, optional) the transform `x`, `y` (offsets), `scaleX`, `scaleY`, `rotation`, `anchorX`, `anchorY`, `opacity`.
  - `replay: true` offers the scene in the Extras menu's scene replay.
  - Each choice is a `core.choice` layer with `props.text` (plus `condition`, `effects`, `hidden`…).
- **Character rigs** (`characters[].rig`):
  - `bones` (`{ id, name, parent, x, y, rotation, scaleX, scaleY, length }`; y down, degrees clockwise) and `parts` (`{ id, name, bone, attachments: [{ name, assetId, x, y, rotation, scaleX, scaleY, width, height }], attachment, opacity }`, in drawing order).
  - `motions`: `{ id, name, kind: 'rig', duration, loop, tracks: [{ target: 'bone'|'part', id, prop, keys: [{ t, v, ease }] }] }` or `{ kind: 'frames', frames: [assetId…], fps }`.
  - `expressions`: `{ id, name, parts: { partId: { attachment?, opacity? } }, bones: { boneId: { x?, y?, rotation? } }, portraitId? }`; `defaultMotion` is the idle motion id.
  - `lipSync` / `blink`: `{ enabled, part?, attachment?, portraits?: { portraitId: swappedPortraitId }, whileTyping? (lip sync), every? (blink, seconds) }`.
- **Text box steps** (`core.textbox`): `props.steps: [{ id, text, speaker?, color?, effect?, speed?, image?: { assetId | null, side?: 'left'|'right' }, event?, sound? }]`, `props.step` (0-based, animatable), `advance` (`click`|`auto`|`none`), `autoDelay`, `stepMode` (`replace`|`append`), `endAction` (`stay`|`hide`|`loop`), `stepEffect`, `typeSpeed`, `imageMode` (`inside`|`outside`), `imageHeight`, `showNext`.
- **Bones:** layers `{ type: 'core.bone', parentId: <element or parent bone>, props: { x, y, rotation, scaleX, scaleY, length, boneColor } }`. A root bone's x/y are in the element's own box (0..width, 0..height, y down); a child's are in its parent bone's space (x = parent length is the tip). The element has `deform: { bind: { <boneId>: [a, b, c, d, e, f] }, grid, falloff, pad, showMesh }`: `bind` holds each bone's matrix in the element's box at bind time (the editor computes it; prefer the *Bind bones* command or the `add_bones` tool).
- **Geometry nodes:** `layer.geometry: { nodes: [{ id, type: 'geo.…' | 'val.…', x, y, values }], edges: [{ id, from: { node, port }, to: { node, port } }] }`. Sinks (`geo.output`, `geo.move`, `geo.bone`, `val.drive`) run without being connected.
- **Node graphs (2.1):** effect, screen-effect, transition and geometry graphs may contain `graph.group` (values: `{ name, nodes, edges, inputs: [{ id, label, type, targets: [{ node, port }] }], outputs: [{ id, label, type, source: { node, port } }] }`), `graph.reroute` (ports `in` / `out`) and `graph.frame` (`{ title, width, height }`). Value nodes are the shared `val.*` ids (format 12 converted the old `fx.time`, `geo.wave`…).
- **Transitions (2.1):** `TransitionRef = { type, duration, params?, graphId? }`; `type: 'graph'` uses `project.transitionGraphs[]` (effect graphs with `kind: 'transition'`, inputs `tr.from`, `tr.to`, `tr.progress`, output `fx.output`). Edges may have `transition`; it wins over the next page's `data.transition`, which wins over `settings.defaultTransition`.
- **Screen effects (2.1):** a page's `data.post` (`{ kind: 'inline', graph }` or `{ kind: 'ref', graphId, params }`), the global page's applies to every page. **Tags:** `layer.tags: string[]`. **Global scripts:** `nodes.global.data.scripts[]`, with `persist: true` to keep running across pages. **Path shapes:** `core.shape` with `shape: 'path'`, `path` (SVG path data in the shape's box; keys with the same commands morph) and `fillRule`.
- **Manuscript** (`project.manuscript`, editor only): `blocks: [{ id, text, link?: { chapterId } | { nodeId, item?: lineOrChoiceId, accepted?: keptGameText } }]`, one paragraph per block in the script format.
- **Extras** (`settings.extras`): `{ enabled, gallery, music, replay, endings, routeMap, locked: 'mystery'|'hide' }`.
- **Team** (`project.team`, editor only): `people: [{ id, name, role: editor|writer|viewer|custom, perms? }]`, `tasks: [{ id: nodeOrChapterId, kind: node|chapter, assignees: [personId | 'host'], status?: todo|doing|review|done, note? }]`, `comments: [{ id, target: { kind: project|node|layer|line|manuscript, nodeId?, id? }, author: { name, personId? }, text, time, resolved?, replies: [] }]`.
- **Assets** must exist under `assets/` and be listed in `project.assets` with `kind` and a relative `path`.
- **Validate** by opening the project: the editor migrates older formats, and the problems list reports broken references.

---

## 14. Shortcuts worth knowing

| Keys | Action |
| --- | --- |
| Ctrl/⌘+K | Command palette: go to anything, run commands (`>` for commands only) |
| Ctrl/⌘+Z / Shift+Z | Undo / redo |
| Ctrl/⌘+Shift+H | History: jump to any earlier step |
| Ctrl/⌘+S | Save (autosave also runs) |
| Ctrl/⌘+P | Preview |
| Ctrl/⌘+E | Export |
| Ctrl/⌘+J | AI assistant |
| Ctrl/⌘+Shift+M | Show or hide the manuscript |
| Ctrl/⌘+Enter (manuscript) | Make the scene you are writing in |
| Ctrl/⌘+\\ | Canvas only (hide layers and timeline) |
| Ctrl/⌘+, | Settings |
| F1 | All shortcuts |
| Tab (graph) | Add a node |
| F (graph/canvas) | Frame everything |

See also: [user guide](../user-guide/README.md) · [glossary](../user-guide/glossary.md) · [scripting](../user-guide/scripting.md) · [animation](../user-guide/animation.md) · [modules](../user-guide/modules.md)
