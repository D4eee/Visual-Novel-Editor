<p align="center">
  <img src="resources/icons/app.png" width="112" alt="Visual Novel Editor">
</p>

<h1 align="center">Visual Novel Editor — Web edition</h1>

<p align="center">
  Build branching stories. Compose each scene. Bring your world to life.
</p>

<p align="center">
  <strong>English</strong> · <a href="README.zh-CN.md">简体中文</a>
</p>

<p align="center">
  <a href="https://github.com/D4eee/Visual-Novel-Editor/releases/latest">Download</a> ·
  <a href="docs/user-guide/README.md">User guide</a> ·
  <a href="docs/mcp/README.md">MCP / AI tools</a> ·
  <a href="docs/release-notes/v2.3.2.md">Release notes</a> ·
  <a href="community/README.md">Mods & presets</a> ·
  <a href="docs/modding/README.md">Module development</a>
</p>

> Branch `web`: the editor runs in your web browser, served by a small local Node.js server (no Electron). The desktop app is on the [`desktop`](https://github.com/D4eee/Visual-Novel-Editor/tree/desktop) branch; the full source and history are on [`main`](https://github.com/D4eee/Visual-Novel-Editor/tree/main).

---

Visual Novel Editor is a standalone authoring tool for visual novels and interactive stories. Plan routes in a story graph, compose scenes with layers, animate elements on a timeline, and build interactions with visual scripting—all in one workspace.

The editor is available for **macOS, Windows, and Linux**, with **English and Simplified Chinese** interfaces. Export your game for the **web, macOS, or Windows**, so players can run it without the editor.

## A complete storytelling workspace

| Workspace | What you can create |
| --- | --- |
| **Manuscript** | Write the whole story first on a page beside your scenes, in a plain script format styled as you type, and import or export Word, Markdown, text and Fountain. Make scenes, lines and choices from it in one step. Linked paragraphs keep a thin line in the margin; rest the pointer on it, on a story node or on a line to see what belongs together and settle any difference. Hide it with one shortcut, or turn it off. |
| **Story graph** | Organize chapters, connect scenes and choices, and build conditions, events, weighted random branches, waits, jumps, and endings. View one chapter or the whole story. Import a plain-text script to create scenes, dialogue, and choices at once. |
| **Scene composition** | Arrange backgrounds, character portraits, images, text, text boxes that wrap to their size, dialogue, shapes, buttons, hotspots, audio, and video. Write a scene's lines and choices as text in its Script view. Use groups and reusable compositions to organize scenes. |
| **Working together** | Share a project and edit it with others in real time, from their editor or a web browser: see who is where, locks on what others are changing, and undo that only takes back your own changes. Projects are saved as small files that merge well in Git. Roles (editor, writer, viewer or custom), scenes and chapters assigned to people, a task board, comments and a log of who changed what. |
| **Characters** | Give characters a skeleton of image parts with motions and expressions in the Character studio, or import one from Spine. Play motions from the timeline or from interactions; image sequences work too. Mouths move with voice lines and eyes blink on their own. |
| **Dialogue design** | Place dialogue boxes freely and pick from 11 kinds of text box (ADV, NVL, speech and thought bubbles, shout, caption, chat, note, ribbon…). Play a box step by step: each click shows the next text, with its own speaker, color, text effect, portrait on the left or right, sound, and event. Customize typography, import fonts, and add typewriter reveals. |
| **Timeline animation** | Animate in an After Effects-style timeline: layer bars with in and out points, grouped properties with stopwatches, a graph editor with bezier handles, markers, a work area, parent links, motion paths, expressions (follow, wiggle, loop), and precompositions you can reuse. Line motion up with audio waveforms, video, and effects. Import After Effects animations exported as Lottie: they become elements with keyframes and morphing shapes. |
| **Presets** | Apply entrance, emphasis, and exit animations; ready-made looks for text, shapes, buttons, and dialogue boxes; effect presets; and your own saved looks, from the inspector's Presets tab. Save scenes and characters to a library every project shares, and switch a scene's set with one click. |
| **Procedural effects** | Build effects with node graphs: blur, levels and color balance, gradient maps, turbulent displace, glitch, halftone, light rays, dissolve, and more After Effects-style nodes; material-style nodes (coordinates, fractal noise, cells, patterns, image math, displacement and UV maps, bloom, grain); .cube color tables (LUTs); custom GLSL shaders. Every node shows a live preview; group nodes and save them to My nodes. Effects work on elements and on the whole screen. Save, reuse, and share presets as `.vnefx` files. |
| **Transitions** | Pick a transition for a page, for a single connection in the story graph, or for the whole project: built-in ones, 20 ready-made transition graphs (burn, iris, clock wipe, ink, cells, pixelate, swirl, glitch, push…), your own graphs built from the last page, the next page and the progress, or GL Transitions shader code. |
| **Bones and geometry nodes** | Add bones to any element and bend it like a puppet, keyframed on the timeline. Open an element's geometry nodes to move, copy and bend it with math: rings and grids of copies, waves, twists, jelly wobble, and drivers for any property. |
| **Visual scripting** | Connect triggers, actions, values, and conditions with Scratch-style puzzle blocks whose shapes show how they connect. Add clickable regions, control elements and media, create reusable behaviors, and trace execution in Test mode. Edit global scripts from any page; with tags and "the element of the event", one script serves every page. |
| **Game systems** | Keep music, looping animations, and scripts running between pages. Use global elements for HUDs and inventories, animate sprites, track parameters and lists, and unlock choices with collected items. |
| **AI assistant** | Chat with Claude or any OpenAI-compatible model using your own API key. The assistant writes scenes, adds elements and animations, and builds interactions through MCP-style editor tools; it can look at the canvas, and every reply can be undone. Draft backgrounds and character sketches with OpenAI-format, Stability AI, or Replicate image services. |
| **Multi-language games** | Ship one project in several languages: a translation table for dialogue, choices, names, and texts, AI batch translation, and CSV round trips. Players switch language in the game. |
| **Testing** | The route tester plays every branch and lists scenes no route reaches, choices that never appear, dead ends and endless loops, with the shortest route to each ending. |
| **Voice acting** | Every line with a file name, its recording and a note for the actor; import a folder of recordings matched by name, and export actor scripts per character. |
| **System screens** | Design the title, menu, save and load, settings, log, codex, items and achievements screens like pages, from four presets or your own. A theme restyles every screen; buttons hide when they cannot be used. |
| **Codex and achievements** | An in-game encyclopedia whose terms are underlined in dialogue and unlock when said; achievements unlocked by blocks or endings, with a card, a list and Steam support. |
| **Mixer** | Buses with volume, mute, effects and player sliders, music ducking under voices, and VST3 plugins baked into sound files. |
| **Preview and export** | Preview a scene, chapter, or complete game (or start from the title screen) with the same runtime used in exported games. Inspect variables and execution logs, then export only the assets and runtime modules your game uses, optionally as WebP pictures and Opus audio. Push builds to itch.io or make a Steam upload folder. Games come with save and load, quick save, a log with voice replay, auto mode, skip that stops at unread text, and an optional Extras menu: gallery, music room, scene replay, endings and a route map. |

A **Settings** window sets the language, the look (solid or glass panels, themes in black, white and gray families, background and accent colors, the editor icon), font size, interface zoom, automatic saving, and timeline time format. Projects also support **autosave, recovery, backups, undo/redo, and versioned data migration**. Validation helps locate broken routes, missing assets, and other issues before export.

## Download and launch

Get the ready-to-run editor from [GitHub Releases](https://github.com/D4eee/Visual-Novel-Editor/releases/latest). Desktop builds do not require a separate Node.js installation.

| Your system | Download |
| --- | --- |
| macOS · Apple silicon | `Visual-Novel-Editor-<version>-mac-arm64.zip` |
| macOS · Intel | `Visual-Novel-Editor-<version>-mac-x64.zip` |
| Windows · x64 | `Visual-Novel-Editor-<version>-win-x64.zip` |
| Linux · x64 | `Visual-Novel-Editor-<version>-linux-x64.zip` |
| Web editor · Node.js 20+ | `Visual-Novel-Editor-<version>-web.zip` (from 1.0.0) |

**macOS:** Extract the archive and move `Visual Novel Editor.app` to Applications. The distributed app is not Apple-notarized. For a build you trust, the existing first-launch procedure is:

```bash
xattr -cr "/Applications/Visual Novel Editor.app"
codesign --force --deep --sign - "/Applications/Visual Novel Editor.app"
```

**Windows:** Extract the archive and open `Visual Novel Editor.exe`.

**Linux:** Extract the archive and run `visual-novel-editor`.

Release assets include `SHA256SUMS.txt` for verifying downloads. From **v1.0.0**, releases also include the web editor archive, which runs in your browser with Node.js 20 or later; you can also [run it from source](#development). The earlier **v0.3.1** release has desktop archives only.

> **Editor platforms and game export targets are different.** The Linux download runs the editor; the documented game export targets are web, macOS, and Windows.

## Your first story

1. **Create a project**, or open a copy of an included example.
2. **Write and connect scenes** in the story graph, with a separate output for each choice.
3. **Build each scene** with images, characters, dialogue, sound, and interactive elements.
4. **Add motion and behavior** using the timeline, effect graphs, and visual scripting.
5. **Preview, resolve validation errors, and export** your game.

Follow the [getting-started tutorial](docs/user-guide/getting-started.md) for a small story with two routes. For the Chinese tutorial, switch to the [Chinese README](README.zh-CN.md).

## What's new in 2.3

- **2.3.2: trash, dialogue transforms, older projects, bigger AI jobs.**
  - Drop a block, or a whole script by its top block, on the red trash corner of the Interactions canvas to delete it.
  - The dialogue box moves, scales, rotates and fades like other elements: it has a Transform section, keyframes and blocks.
  - Projects saved by every earlier version open and play, from format 1 (0.1) to 15. This is now tested, and a bug that kept 0.1–0.2 projects from upgrading fully is fixed.
  - AI: `run_batch` (up to 100 calls in one step), more steps per reply (setting, default 60), longer replies (16k by default, up to 128k, adapted to each service), long conversations kept within the model's room, positions as `"50%"` (58 tools).
- **Video editing in the play block (2.3.1):** double-click a *Play [video]* block (or its ✂ chip) to open its own timeline, like Premiere Pro.
  - Video clips from any video file on V1, and sounds on audio tracks with a mixer bus, mute, solo, lock and volume.
  - Razor, ripple, rolling, slip and slide; cut at the playhead (⌘K), ripple delete, Q / W, J / K / L.
  - Fades, clip volume, speed, crossfades, links, and a preview monitor.
- **The page timeline stays the keyframe timeline:** other elements keep their timing through their blocks and keyframes.
- **Windows:** dock the page editor's panels anywhere, stack them as tabs or float them; layouts *Default*, *Animation*, *Interactions*.
- **Time cues:** a new event block, *when [animation] reaches [seconds] s*.
- **AI:** `get_video_edit` and `edit_video` read and edit a play block's cut.
- Projects open as format 15 (nothing to convert); engine 1.9.2, module API 1.14.2.

Read the [2.3.2 release notes](docs/release-notes/v2.3.2.md) ([2.3.1](docs/release-notes/v2.3.1.md)) and the [Video editing guide](docs/user-guide/video-editing.md).

## What's new in 2.2

- **Cameras:** add a camera to a page (**Add layer › Camera**) and it films the page in 3D. Every setting can be keyframed: position, tilt, pan and roll; focal length, lens distortion, color fringes and vignette; focus, aperture, depth of field and bokeh shape; exposure (auto, or manual with aperture, shutter speed and ISO, with grain and motion blur); white balance, tint, contrast, saturation and a LUT.
- **3D layers:** turn on **3D layer** for an element and give it a depth and a turn, for perspective and parallax. Text boxes, dialogue, choices and buttons stay fixed on the screen; clicks go through the camera.
- **Several cameras:** the topmost visible camera films the page. Switch on the timeline, or with the **Switch camera** block as a cut or a smooth move.
- **Camera moves and effects:** 12 camera moves (push in, orbit, handheld, dolly zoom, rack focus…) write keyframes. A camera carries its own effect graph (film, bloom, color grade, LUT…) that switches with it.
- **Framing guides:** camera frame, rule of thirds, safe areas, center and a camera monitor on the canvas, all hidden with one click; look through the camera from the toolbar.
- **Blocks and AI:** blocks to switch cameras, focus on an element and look at one; the AI sets up cameras (`set_camera`) and 3D layers (`set_element_3d`).
- Projects open as format 14 (nothing to convert); engine 1.8.0, module API 1.13.

Read the [2.2.0 release notes](docs/release-notes/v2.2.0.md) and the [Cameras guide](docs/user-guide/cameras.md).

## What's new in 2.1

- **Transitions as node graphs:** build transitions from the last page, the next page and the progress, with 20 ready-made graphs (burn, iris, clock wipe, ink, cells, pixelate, swirl, glitch, push…) and GL Transitions shader code. A connection in the story graph can have its own transition.
- **Screen effects:** an effect graph over the whole page — film grain, bloom, color grade, a LUT — or, on the global page, over every page.
- **More nodes, better graphs:** coordinates, fractal noise, cells, patterns, pictures, image math, displacement and UV maps, color ramps, LUTs (.cube from Premiere, After Effects or DaVinci), bloom, grain and dither. Live previews on every node; node groups (⌘G) and My nodes; reroute points and frames. Effect graphs and geometry nodes now share one set of value nodes.
- **Global scripts from any page:** switch the Interactions panel between this page, global and both; tags, "the element of the event" and page blocks let one global script react on every page; global scripts can keep running across pages.
- **Lottie import:** After Effects animations exported with Bodymovin become a composition of elements with keyframes; shapes are free paths that morph.
- **2.1.1:** transition nodes in the story graph (put one between two pages, double-click to edit its graph); a screen effect for every page from the global page's inspector; ready-made and AI-written graphs are laid out without overlapping nodes; fewer look-alike nodes (Gradient map → Color ramp; Noise and Gradient folded into Fractal noise and Coordinates & gradients; clearer names); the Problems panel lists global scripts that act on another page; transition graphs in the story outline and on a connection's right-click menu; Lottie moved to Add layer › Media; submenus no longer cut off; fixes for the narrow window and Chinese time formats.
- Projects open as format 13 (older projects are converted); engine 1.7.1, module API 1.12.

Read the [2.1.1 release notes](docs/release-notes/v2.1.1.md). The README describes the current source; release notes describe changes in that published version. Earlier: [2.1.0](docs/release-notes/v2.1.0.md), [2.0.0](docs/release-notes/v2.0.0.md), [1.6.0](docs/release-notes/v1.6.0.md), [1.5.0](docs/release-notes/v1.5.0.md), [1.4.0](docs/release-notes/v1.4.0.md), [1.3.1](docs/release-notes/v1.3.1.md), [1.3.0](docs/release-notes/v1.3.0.md), [1.2.0](docs/release-notes/v1.2.0.md), [1.1.1](docs/release-notes/v1.1.1.md), [1.1.0](docs/release-notes/v1.1.0.md), [1.0.0](docs/release-notes/v1.0.0.md), [0.3.1](docs/release-notes/v0.3.1.md).

## Documentation

| I want to… | Start here |
| --- | --- |
| Make my first story | [Getting started](docs/user-guide/getting-started.md) |
| Learn the editor | [User guide](docs/user-guide/README.md) |
| Read the MCP / AI tool guides | [Guide hub](docs/mcp/README.md) · [Human guide / 中文](docs/mcp/HUMAN.md) · [AI reference](docs/mcp/AI.md) |
| Let AI work on my project | [AI assistant](docs/user-guide/ai-assistant.md) |
| Change colors, fonts, and other settings | [Settings](docs/user-guide/settings.md) |
| Export a playable game | [Export guide](docs/user-guide/export.md) |
| Write the whole story first | [Manuscript](docs/user-guide/manuscript.md) |
| Check every branch | [Route tester](docs/user-guide/route-tester.md) |
| Record voices, add a gallery | [Voice acting and the Extras menu](docs/user-guide/voice-and-extras.md) |
| Design the title, menu and save screens | [System screens, codex and achievements](docs/user-guide/system-screens.md) |
| Mix the sound | [Mixer and VST3 processing](docs/user-guide/mixer.md) |
| Publish on itch.io or Steam | [Size, itch.io and Steam](docs/user-guide/publishing.md) |
| Change the editor's theme, glass look and icon | [Appearance](docs/user-guide/settings.md#appearance) |
| Bend and copy elements | [Bones and geometry nodes](docs/user-guide/geometry.md) |
| Build effects, screen effects and node groups | [Effects](docs/user-guide/effects.md) |
| Design transitions between pages | [Transitions](docs/user-guide/transitions.md) |
| Film pages with cameras and 3D layers | [Cameras](docs/user-guide/cameras.md) |
| Cut videos inside their play block; arrange the windows | [Video editing](docs/user-guide/video-editing.md) |
| Script every page at once | [Global scripts, tags and page blocks](docs/user-guide/scripting.md#this-page-global-or-both-21) |
| Bring in After Effects animations and LUTs | [Lottie and .cube files](docs/user-guide/assets.md#lottie-animations-after-effects) |
| Download mods and presets | [Community](community/README.md) |
| Build a module | [Module development](docs/modding/README.md) |
| Look up SDK interfaces | [API reference](docs/api/README.md) |
| Understand the codebase | [Architecture](docs/architecture/README.md) |
| Build or package the editor | [Build and release](docs/architecture/build-and-release.md) |

See the [documentation index](docs/README.md) for an overview.

## Extend the editor

Modules can add story nodes, scene elements, properties, effects, transitions, scripting blocks, systems, panels, workspaces, importers, and exporters. A module can extend the runtime, the editor, or both.

The repository includes a **module SDK, a starter template, seven example modules, and a [community folder](community/README.md) of mods and presets** that anyone can add to with a pull request. Project data belonging to a missing module is preserved, so reopening a project without an extension does not discard that extension's data.

## Development

Requires **Node.js 20 or later**.

```bash
npm install
npm start
```

`npm start` builds and opens the Electron desktop editor. To run the browser editor instead:

```bash
npm run serve
```

Open `http://127.0.0.1:5199`.

<details>
<summary><strong>Checks, packaging, and repository layout</strong></summary>

### Checks

```bash
npm run typecheck
npm run check-i18n
npm test
```

### Packaging

| Command | Output |
| --- | --- |
| `npm run app:mac` | Desktop app for the current Mac |
| `npm run app:win` | Windows x64 desktop archive |
| `npm run app:web` | Browser editor package; requires a local Node.js server |
| `npm run dist:mac` | macOS installer packages with electron-builder |
| `npm run dist:win` | Windows installer and ZIP archive |

Packaging downloads the Electron runtime templates used for game exports, verifies their checksums, and bundles them with the editor. See [Build and release](docs/architecture/build-and-release.md) for cross-platform packaging and signing details.

### Repository layout

| Path | Purpose |
| --- | --- |
| `packages/core` | Data model, story graph rules, validation, migration, expressions, and localization |
| `packages/runtime` | Shared game runtime for preview and exported games |
| `packages/host` | File access, project management, assets, modules, and export |
| `packages/desktop` | Electron shells for the editor and exported games |
| `packages/editor` | React editor interface |
| `sdk` | Module SDK types and helpers |
| `examples/games` | Example projects available as editor templates |
| `examples/extensions` | Seven example modules |
| `templates/extension` | Starter module template |
| `community` | Community mods (`.vnemod`) and effect presets (`.vnefx`), by category |
| `docs` | Guides, release notes, API documentation, and architecture notes |

</details>

## License

MIT
