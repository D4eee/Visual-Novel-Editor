# Timeline editing and windows

**English** · [简体中文](timeline.zh-CN.md)

Version 2.3 turns the page timeline into a **sequence**, like Premiere Pro. Every element is a track. Sound has its own audio tracks. The blocks of your scripts appear at the time they run. Clicking an element opens its keyframes in the **Keyframes** panel. The panels of the page editor can be docked anywhere, stacked as tabs, or floated as windows.

## The page editor's windows

The page editor (**Composition**) is made of panels: **Layers**, **Canvas**, **Timeline**, **Keyframes**, **Interactions**, and any panels added by modules.

- **Move a panel:** drag its tab.
  - Drop it on the **edge** of another panel to put it beside that panel. A blue outline shows where it will go.
  - Drop it on a panel's **middle or tab bar** to add it as a tab.
  - Drop it anywhere else, or on the middle of the canvas, to make it a **floating window**. Drag a floating window by its tab bar and resize it from its bottom-right corner. Drag its tab back onto a panel to dock it again.
- **Resize:** drag the lines between panels.
- **Maximize:** double-click a tab bar to show that group alone; double-click again to go back. ⌘/Ctrl+\ shows only the canvas.
- **Close and reopen:** × closes a panel (the canvas can't be closed). The **Window** button in the page header lists the panels: click one to open or close it. Closed panels come back where they were in the layout.
- **Layouts:** the Window menu has four layouts. **Reset layout** goes back to the current one. Your layout is saved on this computer.
  - **Default:** layers, canvas, timeline and keyframes.
  - **Editing:** a large timeline.
  - **Animation:** large keyframes.
  - **Interactions:** a large block workspace.
- The two buttons beside Window open and close the Layers and Timeline panels.

On narrower screens the default layout puts Keyframes in the same group as Timeline; clicking an element switches to it.

## Tracks

The **Timeline** panel shows the page's animation. Pick another one, or add one, at the top left. The **⋯** menu sets whether it plays with the page and whether it loops, and its length. The timeline grows to hold its last clip.

| Track | What it shows |
| --- | --- |
| **Blocks** | Scripts that run at a time but don't work on one element. ⚑ adds a time cue at the playhead |
| **An element** | Its **bar**: the time it is shown, with its keyframes as small diamonds. A video or sound element shows its **clips** instead. 👁 hides it, 🔒 locks it |
| **Audio track** | **Sound clips** with their waveform. The header has the name (double-click to rename), the **mixer bus** it plays through (Music, Effects, Voice, Ambience or your own), **M** mute, **S** solo, 🔒 lock and the track volume. Right-click the header to rename or delete the track |

**+ Audio track** at the bottom adds a track.

**Drag files from Assets** onto the timeline:

- a **sound** dropped on an audio track becomes a clip there; dropped anywhere else, it gets a new audio track (music tagged BGM goes to the Music bus);
- a **video** becomes a video element with its clip;
- a **picture** becomes an element shown for 3 seconds from where you drop it.

**Click an element** (its name or its bar) to select it and open its keyframes in the **Keyframes** panel. That panel works like the old timeline: property groups, stopwatches, keys, expressions, the graph editor ([Animation](animation.md)).

## Tools

The tools are in the timeline's header. Keys work while the timeline has focus.

| Tool | Key | What it does |
| --- | --- | --- |
| Selection | V | Click to select (Shift adds), drag a box on empty space; clicking empty space moves the playhead. Drag clips to move them; they snap to the playhead, edges, markers, keys and blocks (S turns snapping off; Shift moves freely). **Alt-drag** moves copies. Drag a sound clip up or down onto another audio track. Drag an edge to trim |
| Razor | C | Click a clip to cut it there; Shift-click cuts every track. On an element's bar, the element is duplicated and the copy takes over from the cut |
| Ripple edit | B | Drag an edge: the clip is trimmed and everything after it on the track moves to close or open the gap |
| Rolling edit | N | Drag the cut between two touching clips: one gets longer, the other shorter |
| Slip | Y | Drag a clip to show another part of its file, in the same place and length |
| Slide | U | Drag a clip between its neighbours; they give and take the time |

The **🔗 linked selection** button decides whether linked clips are selected, moved and cut together.

## Clips

- **Fades:** drag the small squares at the top corners of a clip. The darker triangle shows the fade.
- **Volume:** a sound clip's yellow line is its volume; drag it up or down (0–200%).
- **Right-click a clip** for more:
  - *Cut here*;
  - *Disable clip* (Shift+E): it stays but doesn't play;
  - *Speed…*: in percent; the clip gets shorter or longer so the same part plays;
  - *Fade in and out*;
  - *Crossfade* with the clip before or after: the second clip starts earlier and both fade;
  - *Reset volume and fades*;
  - *Link* / *Unlink*;
  - *Delete* and *Ripple delete*.
- **Right-click empty track space** for more:
  - *Run blocks at …*;
  - *Add marker*;
  - *Ripple delete gap*.
  
  On an element's track there are also: in / out point to the playhead, *Cross dissolve* (fades the element in and out), *Show keyframes*.
- An element's **bar** also has fade squares: the element fades in after its in point and out before its out point.

## Blocks on the timeline

Scripts appear on the timeline in two cases:

- A **time cue**, the event block **when [animation] reaches [seconds] s**, is an orange flag. Drag it to change the time.
- A script that starts **when the page starts** is a green flag at 0 s. It counts when the animation plays with the page.

The blocks of these scripts appear on the track of the element they work on (the Blocks track otherwise), at the time they run:

- A block that takes time (wait, glide, fade, tween, camera moves…) is a **bar** as long as its seconds. A dashed bar runs alongside: the script doesn't wait for it. A striped bar is a **wait**.
- A block that doesn't take time is a **dot**.
- **Drag a block** to run it earlier or later. The wait before it changes; a wait is added when there is none, and the first block of a time cue moves the cue.
- **Drag a bar's right end** to change its seconds.
- **Double-click** a flag or a block (or right-click → *Open in Interactions*) to edit the script.

The timeline follows a script while the length of each block is known. A loop, a condition, *wait until…*, or a block set to wait for something else ends what it can show; a fading mark shows that the script goes on.

To run blocks at a time, right-click a track → *Run blocks at …*, or use ⚑ on the Blocks track. This adds a time cue script and opens it in Interactions.

## Playing

| Key | Action |
| --- | --- |
| Space | Play / pause |
| J / K / L | Play backward / stop / play forward. Press J or L again to go 2×, 4×, 8×. Sound plays forward up to 4× |
| ← / → (Shift: 5 frames) | Previous / next frame |
| ↑ / ↓ | Previous / next cut |
| Home / End | Start / end |
| I / O, Alt+X | In / out points of the part the editor plays and loops; clear them |
| M | Marker |

While playing, the editor plays the sound of audio elements and of the audio tracks, with clip speed, volume, fades and mute / solo.

## Editing keys

| Key | Action |
| --- | --- |
| ⌘/Ctrl+K | Cut the selected clips' tracks at the playhead (every clip under it when nothing is selected) |
| ⇧⌘/Ctrl+K | Cut every track at the playhead |
| Q / W | Ripple trim: remove the part of the clip under the playhead before / after it; later clips move up |
| Delete / ⇧Delete | Delete / ripple delete the selected clips |
| Alt+← / → | Nudge the selected clips by a frame (Shift: 5) |
| Shift+E | Enable / disable the selected clips |
| ⌘/Ctrl+A, C, V | Select all clips, copy, paste at the playhead |
| \ , + / − | Zoom to fit, zoom in / out (also Ctrl/⌘ + wheel) |

## In the game

Everything plays in the game as on the timeline:

- clips start, stop, seek and change speed;
- sound clips play through their track's mixer bus, so the player's volume settings apply;
- fades and clip volume change the sound;
- an element's cross-dissolve fades its opacity;
- muted tracks stay silent;
- time cues fire when the animation reaches their time, and again each time a looping animation passes it.

## AI

The AI assistant can read the timeline (`get_timeline`) and edit it like a video editor (`edit_timeline`): audio tracks, sound and video clips, cuts, ripple delete, speed, volume, fades, crossfades, links, in / out points with cross-dissolves, and moving time cues and blocks. To run blocks at a time it adds a script with the trigger `core.atTime`. Try: *"Put the rain sound on a music track from 0 to 6 s with a 1-second fade-in, and make Mika glide in at 2 s."*
