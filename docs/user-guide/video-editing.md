# Video editing and windows

**English** · [简体中文](video-editing.zh-CN.md)

Since 2.3.1, cutting and editing happen **inside the block that plays a video**. Each **Play [video]** block has its own timeline, like Premiere Pro: video clips on a video track and sounds on audio tracks. The page's own timeline stays a keyframe timeline: other elements keep their own timing through their blocks and keyframes ([Animation](animation.md)).

The page editor's panels can be docked anywhere, stacked as tabs, or floated as windows (2.3).

## The video editor of a play block

In **Interactions**, a **Play [element]** block whose element is a video shows an **✂ edit** chip. Open its editor by:

- double-clicking the block;
- clicking the chip;
- right-clicking the block → *Edit video…*.

What the editor holds is what this block plays. Without clips the block plays the element's whole file, as before. Another play block of the same video can have a different cut.

The window has a **monitor** at the top: the frame at the playhead, and the time.

| Track | What it holds |
| --- | --- |
| **V1 · Video** | Video clips in order. Each clip can come from **any video file**: + adds one after the last clip, or drag a video from **Assets**. **M** mutes the videos' own sound, 🔒 locks the track. A gap shows nothing |
| **Audio tracks** | Sound clips (music, effects, voices) with their waveform. The header has the name (double-click to rename), the **mixer bus** (Music, Effects, Voice, Ambience or your own), **M** mute, **S** solo, 🔒 lock and the track volume. Right-click it to rename or delete it |

**+ Audio track** adds a track. Drag a sound from Assets onto a track to place it there, or onto empty space for a new track (music tagged BGM goes to the Music bus).

The edit lasts until its last clip. In the game, the block starts it, the video element shows it, and *when [element] ends* fires at its end. *Pause* and *Stop* blocks pause and stop it. Playing the block again starts the edit over.

## Tools

| Tool | Key | What it does |
| --- | --- | --- |
| Selection | V | Click to select (Shift adds), drag a box on empty space; clicking empty space moves the playhead. Drag clips to move them (they snap to the playhead, edges and markers; S turns snapping off, Shift moves freely). **Alt-drag** moves copies. Drag a sound clip up or down onto another audio track. Drag an edge to trim |
| Razor | C | Click a clip to cut it there; Shift-click cuts every track |
| Ripple edit | B | Drag an edge: the clip is trimmed and everything after it on the track moves to close or open the gap |
| Rolling edit | N | Drag the cut between two touching clips: one gets longer, the other shorter |
| Slip | Y | Drag a clip to show another part of its file, in the same place and length |
| Slide | U | Drag a clip between its neighbours; they give and take the time |

**🔗 Linked selection** decides whether linked clips are selected, moved and cut together.

## Clips

- **Fades:** drag the small squares at the top corners of a clip.
- **Volume:** the yellow line of a clip is its volume; drag it up or down (0–200%).
- **Right-click a clip** for more:
  - *Cut here*;
  - *Disable clip* (Shift+E);
  - *Speed…*: in percent; the clip gets shorter or longer so the same part plays;
  - *Fade in and out*;
  - *Crossfade* with the clip before or after;
  - *Reset volume and fades*;
  - *Link* / *Unlink*;
  - *Delete* / *Ripple delete*.
- **Right-click empty track space** for more:
  - *Add a video here…* / *Add a sound here…*;
  - *Add marker*;
  - *Ripple delete gap*.
- Selecting a clip shows its start, length, trim, speed, volume and fades beside the monitor.

## Keys

| Key | Action |
| --- | --- |
| Space | Play / pause |
| J / K / L | Play backward / stop / play forward (press J or L again: 2×, 4×, 8×; sound plays forward up to 4×) |
| ← / → (Shift: 5 frames) | Previous / next frame |
| ↑ / ↓ | Previous / next cut |
| Home / End | Start / end |
| ⌘/Ctrl+K | Cut the selected clips' tracks at the playhead (every clip under it when nothing is selected) |
| ⇧⌘/Ctrl+K | Cut every track at the playhead |
| Q / W | Ripple trim: remove the part of the clip under the playhead before / after it |
| Delete / ⇧Delete | Delete / ripple delete the selected clips |
| Alt+← / → | Nudge the selected clips by a frame (Shift: 5) |
| Shift+E | Enable / disable the selected clips |
| ⌘/Ctrl+A | Select all clips |
| M | Marker |
| \ , + / − | Zoom to fit, zoom in / out |

Undo and redo work as everywhere else (⌘/Ctrl+Z).

## The page editor's windows

The page editor (**Composition**) is made of panels: **Layers**, **Canvas**, **Timeline**, **Interactions**, and any panels added by modules.

- **Move a panel:** drag its tab.
  - Drop it on the **edge** of another panel to put it beside that panel; a blue outline shows where.
  - Drop it on a panel's **middle or tab bar** to add it as a tab.
  - Drop it anywhere else, or on the middle of the canvas, to **float** it. Drag a floating window by its tab bar and resize it from its bottom-right corner.
- **Resize** with the lines between panels.
- **Maximize:** double-click a tab bar shows that group alone; double-click again to go back. ⌘/Ctrl+\ shows only the canvas.
- **Close and reopen:** × closes a panel (not the canvas). The **Window** button in the page header lists the panels and has three layouts, plus *Reset layout*. Your layout is saved on this computer.
  - **Default**;
  - **Animation**: a large timeline;
  - **Interactions**: large blocks.
- The two buttons beside Window open and close the Layers and Timeline panels.

## Time cues

The event block **when [animation] reaches [seconds] s** (2.3) runs blocks at a time of an animation, every time the animation passes it, on every loop too. It is an ordinary event block in Interactions.

## AI

The AI assistant reads and edits a play block's cut:

- `get_video_edit` and `edit_video` find the block by its id, or by the video element (with `create: true` they add a "when the page starts → play" script if there is none);
- the ops cover video and sound clips, audio tracks, cuts, ripple delete, speed, volume, fades, crossfades and links.

Try: *"In Memory's play block, put the first 3 seconds of memory_lights, then 2 seconds from 4 s, and the rain sound under both with a fade-in."*
