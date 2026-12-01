# Voice acting and the Extras menu

[简体中文](voice-and-extras.zh-CN.md)

## Voice manager

Open it from the command palette (**Ctrl/⌘+K**, "voice"). It lists every dialogue line of the story in reading order (chapter, then scene number):

| Column | What it is |
| --- | --- |
| **File name** | The name the line's recording should have, like `c1-s3-012` (chapter 1, scene 3, line 12). Grey italic names are suggestions; **Assign file names** fixes them so they stay the same when lines move. You can type your own. |
| **Character** | Who says it (or narration) |
| **Line** | The text without markup. Click it to open the scene with the line selected. |
| **Recording** | The voice asset, with a play button |
| **Note for the actor** | How to say it (whispering, angry…). Goes into the actor script. |

Filter by character and by status (*not recorded* / *recorded*), or search.

**Recording workflow:**

1. **Assign file names**.
2. Export an **Actor script** for each voice actor (CSV for a spreadsheet, or text). It uses the current character and status filters, so *not recorded* gives a pickup list.
3. The actor records one file per line, named after its file name (`c1-s3-012.wav`, `.ogg`, `.mp3`…).
4. **Import recordings…**: pick the files. They are imported as assets and given to the lines with the same name.

**Match by name** does step 4 for audio that is already in the project.

## Lip sync and blinking

Set per character in the Character studio (**Expressions** tab › **Face: lip sync and blinking**).

- **Lip sync while this character's voice plays:** while a line's voice plays, the mouth opens and closes with the loudness of the recording.
- **Also move the mouth while text types:** for lines without a voice, the mouth moves while the text appears.
- **Blink:** the eyes close for a moment about every few seconds (set the interval). Each character blinks at its own moments.

**How the face changes:**
- **Characters with a rig:** choose the mouth (or eyes) part and the image it switches to (for example *mouth_open*, *eyes_closed*).
- **Characters with portraits:** pair each portrait with the one shown while talking (or blinking), for example *smile → smile_open*. Portraits without a pair do not change.

Lip sync and blinking play in the preview and in exported games, wherever the character is on stage.

## Extras menu

An **Extras** button on the title screen with what the player has unlocked. Turn it on in **Project settings › Extras menu**, and choose its parts:

| Part | What it shows | How to fill it | Unlocked when |
| --- | --- | --- | --- |
| **Gallery** | Images, full screen on click (click the left or right side to go back or on) | Tag images *CG*: right-click in Assets › **Show in gallery (CG)** | A scene showing the image is played |
| **Music room** | Tracks to play | Tag audio *BGM*: right-click › **Show in music room (BGM)** | The music has played |
| **Scene replay** | Scenes to watch again | Tick **Replayable in Extras** in a scene's settings (Progression) | The scene has been visited |
| **Endings** | Every ending, with the ones reached | Ending nodes | The ending is reached |
| **Route map** | The story's scenes, chapter by chapter, with the routes taken | The story graph | Scenes light up as they are visited |

- **Locked entries** show as **???** (or are hidden, if you choose).
- Unlocks are kept for the player across playthroughs and are separate from saves.
- During a scene replay nothing is saved, and **End replay** returns to the menu (it also returns when the scene ends).

**Preview ▾ › From the title screen** starts the preview like the exported game, with everything in the Extras menu unlocked, so you can check it.
