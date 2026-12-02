# System screens, codex and achievements

[简体中文](system-screens.zh-CN.md)

The **system screens** are the parts of a game that are not story: the title screen, the in-game menu, save and load, settings, the log, the confirm box, Extras, the codex, the item bag and the achievements. Version 1.6 lets you design them like pages, start from a preset, and keep your own presets for other projects.

Open everything here from the **🎮 Game systems** button in the top bar (or the command palette, **Ctrl/⌘+K**).

## Designing the screens

**🎮 › System screens** opens the designer as a tab.

1. **Pick a style.** The first time, four presets are shown: **Minimal**, **Classic**, **Sci-fi** and **Pixel**. One click designs every screen in that style. The title screen keeps your title picture and music.
2. **Pick a screen** in the list on the left. Designed screens have a dot. A screen you have not designed uses the built-in look in your theme's colors; **Design this screen** starts it from the current preset.
3. **Change it on the canvas.**
   - Drag to move; drag the handles to resize. Moving snaps to an 8 px grid and to the center lines; hold **Alt** to move freely.
   - **Shift**-click selects several elements. Arrow keys nudge (Shift: 10 px), **Delete** removes, **Ctrl/⌘+D** duplicates, **Esc** clears the selection.
   - The canvas shows sample data (save slots, settings, log lines, your items, codex entries and achievements), so you see the real layout.
4. **Change the details in the inspector.**
   - **Nothing selected:** the screen's background (color, picture, darkening, blur of the game behind; title music), the list of elements (order, show and hide), and the **Theme**.
   - **An element selected:** its position and size and its own settings.

### Elements

| Element | What it is |
| --- | --- |
| **Button** | A label and an **action**: start, continue, load, save, settings, log, extras, codex, items, achievements, menu, back to title, close this screen, resume, quit, quick save, quick load, yes, no. Buttons that cannot be used right now (no save yet, an empty codex, quit in a web game …) are hidden in the game, and the buttons below them in the same column close up. |
| **Text** | Any text. `{title}` shows the game title; `{message}` shows the question in a confirm box. |
| **Picture** and **Panel** | Images and framed boxes. A panel can have its own color, border, corner radius and picture. |
| **Save slots** | The slot grid of the save and load screens: columns, rows, pages, pictures. |
| **Settings list** | Text speed, auto delay, volumes (and your mixer buses), skip unread text, voice wait, language, fullscreen. Tick which ones show. |
| **Backlog** | The dialogue log, with voice replay buttons. |
| **Item grid** | The player's items with their icons; resting on one shows its description. |
| **Codex browser** | Entries grouped by category, and the open entry with its picture. |
| **Achievement list** | Achievements with their icons; locked ones are dimmed, hidden ones show "???". |
| **Extras tabs** | The gallery, music room, scene replay, endings and route map. |

### The theme

The theme (font, text and accent colors, panels, corner radius, button colors and size, heading size, the backdrop of built-in screens) applies to every screen, **including the ones you have not designed**. A whole new look can be just a theme change.

### Presets

**Presets** (above the canvas):

- **Use for all screens** or **Use for *this screen* only**, for each built-in preset and each of your own.
- **Save as my preset…** keeps the current screens and theme (with their pictures) in your preset library, for every project. Presets made at another resolution are scaled when applied.
- **Export as file…** writes a `.vneui` file to share; **Import preset file…** adds one.

**↺ Use built-in screen** removes the design of the current screen. **▶** plays the game from the title screen.

The game menu and confirm box appear while playing (**Esc** in exported games). In the preview, start **Preview ▾ › From the title screen** to try the title, save, load, settings, codex and achievements screens.

## Codex

The codex is an encyclopedia players read in the game: people, places, words of your world.

**Variables & characters › Codex › +** adds an entry: name, other names, category, picture, text (blank lines make paragraphs) and how it unlocks:

- **When first mentioned:** the first time its name (or another name) appears in a line, the entry unlocks.
- **Only by the "Unlock codex entry" block** (Story category).
- **From the start.**

In dialogue, known names are underlined with dots. Clicking one opens the entry without advancing the text; any click closes it. Latin names match whole words in any case; Chinese and Japanese names match anywhere. Turn **Underline terms in dialogue** off to keep the text plain (entries still unlock).

Players open the codex from the title screen and the game menu. The **Open screen** block opens it (or the items or achievements screen) from a script.

## Achievements

**Variables & characters › Achievements › +** adds one: name, description, icon, **Hidden until unlocked**, and the **Steam API name**.

An achievement unlocks:

- with the **Unlock achievement** block, or
- when players reach an **Ending** node that has it (**Unlock achievement** in the ending's settings).

The first time, a card slides in at the top right. Unlocks are kept across playthroughs. The **achievement unlocked?** block (Sensing) tells a script whether it is unlocked. Players see them all on the achievements screen.

When the game runs on Steam with the Steam bridge (see [Publishing](publishing.md)), each achievement is also unlocked on Steam by its API name.

## Modules

Modules read `project.ui`, `project.codex` and `project.achievements`, and in a game use `api.achievements.unlock(id)`, `api.codex.unlock(id)` / `open(id)` and `api.openScreen(kind)`. Theme colors are CSS variables `--ui-*` on the stage overlay, so HUDs made by modules can match. See the [module compatibility table](../modding/compatibility.md).
