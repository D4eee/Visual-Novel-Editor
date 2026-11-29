# Community: mods and presets

**English** · [简体中文](README.zh-CN.md)

Ready-to-use extras for Visual Novel Editor: **mods** (modules that add new nodes, elements and effects) and **presets** (saved effect looks). Everything here is free to use in your games (MIT unless a mod says otherwise).

- [Mods](#mods)
- [Presets](#presets)
- [Share your own](#share-your-own)

## Mods

A mod is a module folder with a `module.json`. Download its `.vnemod` file, then in the editor open the **Module manager** (the puzzle icon in the top bar) → **Install from file or folder…** and pick the file. Install it into the project to ship it with your game, or into your library to use it in every project.

### Geometry nodes

| Mod | What it adds | Download | Needs |
| --- | --- | --- | --- |
| **Motion paths** | Geometry nodes that move an element, or each of its copies, along an orbit, a Lissajous figure, a bouncing path or a swarm. Connect *Offset* to **Move element** or **Change copies**. | [motion-paths.vnemod](mods/geometry/motion-paths.vnemod) · [source](mods/geometry/motion-paths) | 1.3.1 or later |

### Effects

| Mod | What it adds | Download | Needs |
| --- | --- | --- | --- |
| **Film look** | Effect nodes: film grain, light leak, letterbox bars and gate weave. | [film-look.vnemod](mods/effects/film-look.vnemod) · [source](mods/effects/film-look) | 1.0.0 or later |

More example modules (story nodes, blocks, elements, gameplay systems) live in [examples/extensions](../examples/extensions).

## Presets

Effect presets are `.vnefx` files. To use one, download it, then in the editor select an element → **Effects** tab → **My presets** → **Manage presets…** → **Load from file…**. Presets with a parameter (shown in the Effects tab) can be keyframed on the timeline.

### Color grading

| Preset | Look | Parameter | Download |
| --- | --- | --- | --- |
| Teal & orange | Cool shadows, warm highlights | Strength | [teal-orange.vnefx](presets/effects/color-grading/teal-orange.vnefx) |
| Faded memory | Soft, washed-out flashback colors | — | [faded-memory.vnefx](presets/effects/color-grading/faded-memory.vnefx) |
| Moonlit night | Turns a day scene into a blue night | Night | [night-blue.vnefx](presets/effects/color-grading/night-blue.vnefx) |
| Golden hour | Warm sunset colors | — | [sunset.vnefx](presets/effects/color-grading/sunset.vnefx) |

### Stylize

| Preset | Look | Parameter | Download |
| --- | --- | --- | --- |
| Comic ink | Posterized colors, halftone dots, black outline | — | [comic-ink.vnefx](presets/effects/stylize/comic-ink.vnefx) |
| Neon sign | Glowing colored edges | — | [neon-sign.vnefx](presets/effects/stylize/neon-sign.vnefx) |
| VHS tape | Color bleeding, scan lines, tape glitches | Glitch | [vhs.vnefx](presets/effects/stylize/vhs.vnefx) |
| Pencil sketch | Gray edges on paper | — | [pencil.vnefx](presets/effects/stylize/pencil.vnefx) |

### Distortion

| Preset | Look | Parameter | Download |
| --- | --- | --- | --- |
| Underwater | Wobbling water with a blue tint | — | [underwater.vnefx](presets/effects/distortion/underwater.vnefx) |
| Dizzy | Spinning blur for fainting or confusion | Spin | [dizzy.vnefx](presets/effects/distortion/dizzy.vnefx) |
| Impact | Zoom blur and color split for hits | Hit | [impact.vnefx](presets/effects/distortion/impact.vnefx) |

### Transitions

Keyframe the parameter from 0 to 1 to make the element leave (or from 1 to 0 to bring it in).

| Preset | Look | Parameter | Download |
| --- | --- | --- | --- |
| Burn away | Burns away with a glowing edge | Burn | [burn-away.vnefx](presets/effects/transitions/burn-away.vnefx) |
| Digital dissolve | Blocky, glitchy dissolve | Dissolve | [digital-dissolve.vnefx](presets/effects/transitions/digital-dissolve.vnefx) |

## Share your own

Send a pull request that adds your mod or preset. See [CONTRIBUTING.md](CONTRIBUTING.md) for the folder layout, the checks to run and how to add your entry to these tables.
