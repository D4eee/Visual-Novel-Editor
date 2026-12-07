# Getting started

This walk-through builds a tiny two-route story, previews it and exports it.

## 1. Install and launch

Download from the [releases page](https://github.com/D4eee/Visual-Novel-Editor/releases):

- **macOS (desktop)** – unzip `…-mac-arm64.zip` (Apple Silicon) or `…-mac-x64.zip` (Intel) and move *Visual Novel Editor.app* to Applications. The build is not notarized: before the first launch run once in Terminal `xattr -cr "/Applications/Visual Novel Editor.app" && codesign --force --deep --sign - "/Applications/Visual Novel Editor.app"`. Then open it like any app.
- **Windows (desktop)** – unzip `…-win-x64.zip` and run *Visual Novel Editor.exe*.
- **Web edition** – unzip `…-web.zip` and double-click *Start Visual Novel Editor.command* (macOS) or *start-windows.bat* (Windows); needs Node.js 20+. The editor opens in your browser.
- **From source** – `npm install`, then `npm start` (see the main README).

The desktop editions include the example games, the example modules and everything needed to export games, and work offline. Opening an example from the Home screen opens your own copy of it.

The interface follows your system language (English or Simplified Chinese). Switch any time with the language button in the top-right corner.

## 2. Create a project

On the Home screen choose **New project**, give it a name and pick a folder. The editor creates:

```
My Story/
  project.vne.json     ← the whole story (versioned JSON)
  assets/              ← imported images, audio, video, fonts
  modules/             ← modules installed into this project
  .vne/                ← autosave and backups (safe to ignore)
```

A new project already has one chapter, a **Start** node, a first scene and an ending. The first time you open a project, a short tour points out the main parts of the editor (replay it from the command palette, **Ctrl/⌘+K**).

Want to look around first? Under **Examples**, *Like Human* uses every feature. **Copy as new project** gives you your own copy.

## 3. Write the first scene

1. Double-click the scene node in the graph (or select it and press **Enter**). The scene opens in its own tab.
2. In **Assets** (left rail), drop a background image and a character image onto the panel to import them.
3. Drag the background asset onto the canvas — it becomes a background layer.
4. In **Variables & characters**, add a character, give it a name and color, and add a portrait using the character image. Back in the scene, **Add layer → Character** and pick the character.
5. **Add layer → Dialogue**, then type a line in the inspector. **Enter** adds the next line, **Tab** switches speaker. Or open the scene's **Script** tab and type the lines as text: `Mia: Hello!`.
6. **Add layer → Choice** twice and name the choices *“Go left”* and *“Go right”* (the text is in the inspector). Place them on the canvas where they should appear.

Each choice becomes its own output port on the scene node.

## 4. Branch the story

Go back to the chapter tab. Drag from the *Go left* port into empty space and pick **Scene** — a connected scene is created. Do the same for *Go right*. Finish both routes with an **Ending** node.

The status bar shows problems as you work, such as an output that leads nowhere. Click it to open the Problems list; clicking a problem takes you to it.

## 5. Preview

Press **Preview** (or **Ctrl/⌘+P**). The preview uses exactly the same runtime as exported games. The arrow next to Preview chooses where to start: the current scene, the start of the chapter, or the start of the game. The debug side panel shows variables (editable while playing), the path taken and events.

## 6. Export

Press **Export**. Pick platforms — macOS (Apple Silicon or Intel), Windows, or Web — and an output folder, then **Export**. The first export for a platform uses the bundled runtime (or downloads it once if your editor build did not include it). See [Exporting](export.md) for signing notes.

## 7. Try the new tools (1.3.1)

Three short exercises on the scene you just made. Each takes a couple of minutes.

### A dialogue box that plays step by step

1. **Add layer → Text boxes → Dialogue box (ADV).** It already has three sample steps.
2. In the inspector's **Steps** list, click a step to open it. Change its text, pick a speaker name and a **Text effect** (try *Wave*).
3. In the second step, set **Picture → Show**, pick your character image and **Side → Right**: the portrait appears beside the box from that step on.
4. In the third step, type `door_opens` under **Event**. In **Interactions**, add *When I receive [door_opens]* and give it an action (for example *Play sound*).
5. Press **Preview** and click the box: each click shows the next step; the first click on a step that is still typing finishes it.

### A tail that wags (bones)

1. **Add layer → Shapes → Rectangle**, and make it tall and thin (for example 60 × 300).
2. Right-click it → **Add bone**. The bone starts near the bottom and points up. Right-click the bone → **Add child bone**: the second bone starts at the first one's tip.
3. Drag the bones' joints and tips on the canvas so they run up the middle of the rectangle, then right-click the rectangle → **Bind bones**.
4. Select the upper bone, turn on record mode in the **Timeline**, and set its rotation at 0 s, 0.5 s and 1 s (for example 0°, 30°, 0°). Turn on **Loop**. The rectangle now bends back and forth.

### A ring of pulsing stars (geometry nodes)

1. **Add layer → Shapes**, make a small star or circle in the middle of the stage.
2. Right-click it → **Geometry nodes…** and pick **Pulsing ring**: ten copies appear in a circle, each pulsing a little after the one before.
3. In the graph, change *Count* and *Radius* on *Circle of copies*, or the *Amplitude* on *Wave*. Close the window: the ring keeps moving in the editor and the game.

More: [Bones and geometry nodes](geometry.md), [Text box steps](scenes.md#text-box-steps), and the effect presets and mods in the [community folder](../../community/README.md).

## 8. Work as a team (1.4)

Do this with a friend on the same network (or try it alone with a second browser window).

1. Click the **board icon** in the top bar to open **Team**. On **People**, add your friend with the role **Writer**.
2. Right-click a scene in the story graph → **Assign to** → your friend. The scene shows their initial and, on the **Board** tab, sits under *To do*.
3. Share the project (people icon → **Start sharing**). In **Team › People**, copy your friend's **personal code** link and send it. They open it in a browser or use **Join a room** in their editor: they join as themselves, as a writer.
4. Your friend opens the scene and changes a dialogue line. Moving an element is refused: writers change dialogue only. In another scene, assigned to no one, they can also write; in a scene assigned to someone else they see a lock and can **Request edit access**, which you approve in **Team › People**.
5. They right-click the dialogue line → **⋯ → Add comment** and ask a question. You see it on the scene's node and in **Team › Comments**; reply and **Resolve**.
6. Drag the scene's card to **In review** on the **Board**, and look at **Changes** to see what each of you did.

More: [Working together](collaboration.md#roles-assignments-and-comments-14).

## 9. Write first, then test every route (1.5)

1. Press **Ctrl/⌘+Shift+M** to show the manuscript beside the story graph, and click **Start from an example**.
2. Change Alice's name to your own character, and add a line under *## Breakfast*, for example `Alice: And coffee.`
3. Click **To the game › Make every scene not made yet**. The scenes appear in the graph, and each paragraph gets a thin line in the margin.
4. Rest the pointer on a scene node in the graph: the start of its passage appears. Open the scene, select the **Dialogue** element and change a line in the inspector. Back in the manuscript, that paragraph's line is dashed. Rest on it and choose **Use game** or **Use manuscript**.
5. Open **Preview ▾ › Route tester**. It plays every branch and lists anything a player can never reach, choices that never appear and places where the story stops, plus the shortest route to each ending.
6. To finish, open **Project settings › Extras menu**, turn it on, and try **Preview ▾ › From the title screen › Extras**.

Hide the manuscript again with the same shortcut, or turn it off in **Settings › Editor** if you do not need it.

More: [Manuscript](manuscript.md), [Route tester](route-tester.md), [Voice acting and the Extras menu](voice-and-extras.md).

## 10. Give the game its own look (1.6)

1. Click **🎮** in the top bar › **System screens**, and pick a style, for example **Classic**. Every screen — title, menu, save and load, settings, log — is designed at once.
2. Pick **Title** on the left. Drag the buttons somewhere else, select the game title and make it bigger in the inspector. With nothing selected, change the theme's **Accent** color: the whole game follows.
3. In **Variables & characters › Codex**, add an entry named after a character, with a few lines of text. In **Achievements**, add one and pick it on an Ending node (**Unlock achievement**).
4. **▶** plays from the title screen: the character's name is underlined in dialogue (click it), and reaching the ending shows the achievement card.
5. In **🎮 › Mixer**, turn on **Lower music while voices play**. In **Export › Size and compression**, try **Size report** and **Pictures as WebP**.

More: [System screens, codex and achievements](system-screens.md), [Mixer](mixer.md), [Size, itch.io and Steam](publishing.md).

## 11. Transitions, screen effects and global scripts (2.1)

1. In the story graph, right-click the connection between two pages and pick **Insert transition node**. Double-click the new **Transition** node: its graph opens. In the node's inspector pick **Iris** under *Ready-made graphs* instead, then ▶ — the next page opens in a growing circle. **Edit transition graph** shows how it is made: a *Coordinates* picture (from the center) feeds *Wipe by map*. Change the coordinates to *Around the center* for a clock wipe. (Right-click a connection › **Transition** sets a transition on the connection itself, without a node.)
2. Select a page with nothing selected on the canvas. In the inspector, **Screen effect › Add screen effect** and pick **Film**: grain and a vignette over the whole page. On the global page it would be on every page.
3. Give two characters on different pages the tag **person** (inspector › *Tags*). Open **Interactions** and switch to **Global**. Drag **When … is clicked**, pick *Every element tagged #person*, and add **Shake screen**. ▶ — clicking either character shakes the screen, on whichever page it is.
4. Optional: **Add layer › Media › Lottie animation** imports an After Effects animation exported with Bodymovin.

More: [Transitions](transitions.md), [Effects](effects.md), [Interactions](scripting.md#this-page-global-or-both-21).

## 12. Film a page with a camera (2.2)

1. Open a page with a background and a character. **Add layer › Camera › Camera**. A dashed yellow frame and a small camera monitor appear; nothing else changes yet.
2. Select the background and turn on **3D layer** in its inspector. Set **Depth (Z)** to 1200 and its scale to 1.7: it now sits far behind the page.
3. Select the camera. Set **Aperture** to 1.8, then **Focus on… › your character**: the background goes soft. Set **Focal length** to 70 mm and **Vignette** to 0.3.
4. Open **Presets › Camera moves** and click **Push in**, then ▶ on the timeline: the camera moves closer while the background drifts more slowly than the character (parallax).
5. Click **Look through the camera** on the canvas toolbar to see the finished picture. The guides button next to it hides the frame and the rule of thirds in one click.

More: [Cameras and 3D layers](cameras.md).

## 13. Cut a video inside its play block (2.3.1)

1. Add a video element to a page (Assets → drag a video onto the canvas). In **Interactions**, put *Play [your video]* under *When the page starts*.
2. Double-click the block: its **video editor** opens. Drag the video from Assets onto **V1** twice.
3. Press **C** (razor) and click the first clip at 2 s; press **V**, select the second part and press **⇧Delete** to ripple delete it.
4. Drag a sound onto the empty space at the bottom: it gets an audio track. Drag the squares at its top corners to fade it in and out; drag its yellow line to make it quieter.
5. Close the editor and preview the page: the block plays your cut. Drag the **Interactions** tab next to the canvas, or onto the middle of the canvas to float it; **Window → Reset layout** puts everything back.

More: [Video editing and windows](video-editing.md).

## 14. Tidy up and move the dialogue box (2.3.2)

1. In **Interactions**, drag a block you no longer need onto the small **red trash** in the top-right corner of the workspace: it is deleted. Drag a whole script by its top (yellow) block onto the trash to delete the script. **⌘/Ctrl+Z** brings it back.
2. Select the **Dialogue** element in **Layers**. Under its lines, **Transform** has **Y offset**: set it to −380 and the text box moves to the top of the page.
3. Click ◇ next to Y offset at 0 s with −380, move the playhead to 0.6 s and set it back to 0: the box slides down when the page starts.
4. Preview: the game shows the box where you put it.

More: [Scenes → Moving the dialogue box](scenes.md#moving-the-dialogue-box-232) and [Interactions](scripting.md).

## Next steps

- Add animation on the [Timeline](animation.md)
- Make things clickable with [Interactions](scripting.md)
- Try [Effects](effects.md) and [Modules](modules.md)
