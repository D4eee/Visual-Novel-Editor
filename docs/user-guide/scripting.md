# Interactions (visual scripting)

Interactions make scenes respond to the player. Open a scene's **Interactions** tab. Scripts are stacks of blocks: a yellow **trigger** ("When …") on top, then **actions** that run from top to bottom.

Scripts sit on a canvas: the mouse wheel zooms, dragging empty space pans, and dragging a script's trigger moves it. Drag blocks from the palette (or click one to add it to the selected script). Drop blocks inside C-shaped blocks (*if*, *repeat*). Inputs inside blocks pick elements, animations, variables, choices, sounds and so on from the project — or accept a typed value or formula.

**Deleting: the trash corner (2.3.2).** A small red trash area sits in the top-right corner of the block workspace. Drag a block onto it to delete the block (with the blocks inside it). Drag a script by its trigger onto it to delete the whole script. The trash lights up while something is over it. A new block dragged from the palette and dropped on the trash is not added. Undo (⌘Z / Ctrl+Z) brings back anything you deleted. The block's ⋯ menu and the script's ⋯ → *Delete script* still work too.

## Block shapes

Blocks fit together like puzzle pieces, as in Scratch: a **notch** on top takes the **bump** under the block above. The shape tells you where a block can go:

| Shape | What it is |
| --- | --- |
| Rounded top, bump below (yellow) | **Trigger** — starts a script; nothing goes above it |
| Notch on top, bump below | **Action** — runs in order |
| C shape | Wraps other actions (*if*, *repeat*…): the arm's bump takes the first inner block; the foot's bump continues the script |
| Notch on top, flat bottom | **Ends the script** — *Stop this script*, *Go to scene*, *Continue*; *Forever* is a C with a flat foot. Nothing can be attached below, and these blocks fit only at the end of a script |
| Round | **Value** (reporter): a number or text, e.g. *mouse x*, *( ) + ( )*, *x of [Mika]*, a variable — fits into slots |
| Pointed | **Condition**: true or false, e.g. *mouse inside [area]?*, *( ) > ( )*, *key [Space] pressed?* — fits into slots |

Drag a value or a condition into any slot of another block — number and text slots take both, condition slots (*if*, *wait until*, *repeat until*, *and*, *or*, *not*) take conditions. Values nest: *set [score] to ((score) + (random 1 to 6))*. Drag a value out of its slot to move it to another slot, or onto the canvas or the palette to remove it (the slot gets its typed value back).

## Elements and Interactions are bound together

- **Every element has its blocks.** The **Elements** category lists the scene's elements; open one (▸, or select the element in the scene) to see the blocks for it, already filled in: its triggers (*When clicked*, *When the mouse enters*, *When media ends* …), actions (*Start*, *Stop*, *Show*, *Move to*, *Glide to*, *Set text*, *Play* …) and values (*mouse inside?*, *x of*, *visible?* …). Which blocks appear depends on the element type — media get playback blocks, text gets *Set text*, a detection area gets *mouse inside?*. Modules add blocks for their own element types the same way.
- **The dialogue element (2.3.2)** is listed too, with the blocks that change its transform: *set / change [property]*, *glide by*, *turn*, *rotate to*, *scale by / to*, *set size*, *set opacity*, *fade in / out* and *[property] of [element]*. Its x / y are offsets from where the text box style places the box. See [Scenes → Moving the dialogue box](scenes.md#moving-the-dialogue-box-232).
- **Elements are like variables.** Drag an element's pill into any element slot (e.g. *Start ( )*, *mouse inside ( )?*), or onto the canvas to start a *When … is clicked* script. Clicking the pill selects the element in the scene.
- **New element** creates media (from the library or a new file), shapes, text, buttons, detection areas or choices without leaving Interactions. They are added to **Layers** at once and start hidden (media don't autoplay): use *Start ( )* to show and play them when the script decides.
- Selecting an element highlights the scripts that use it. In **Layers**, an element used by scripts shows a script badge with the count — click it to jump here.
- Deleting an element that scripts use asks first; scripts started by it are removed with it and other blocks lose the reference (undo restores everything).

## Detection areas

A **detection area** (*Add element → Interactive → Detection area*) is an invisible region: a rectangle, an ellipse or a polygon. Select a polygon area to edit it on the canvas: drag a corner, double-click an edge to add a corner, double-click a corner to remove it. Use it with *When the mouse enters [area]*, *When [area] is clicked*, or as a condition: *if mouse inside [area]? then …*. Clicks and hover follow the exact shape. Turn on **Highlight on hover** to show it in the game.

**Test.** **Test** plays the scene in place of the canvas while the scripts stay visible; each block — values and conditions too — lights up while it runs. **Stop** returns to editing.

## This page, global, or both (2.1)

The bar above the scripts switches between **This page** (the page's own scripts), **Global** (the [global page](game-module.md#the-global-page)'s scripts, which run on every page) and **Both** (the global ones faded, with 🌐). You can edit global scripts without leaving the page; variables are shared between them.

Global scripts can react to what happens on any page:

- **Tags**: give elements tags in the inspector (for example *#door* on every door of every page). In an element slot, *Every element tagged #door* makes a trigger fire for any of them (*When [every element tagged #door] is clicked*) and makes an action run once for each of them on the page shown.
- **The element of the event**: in an action, *The element of the event* is the element that started the script (the door that was clicked), so one script can open whichever door the player chose.
- **Pages**: *When page [any page / a page] starts*, *current page*, *the page is [page]*, *[element] has tag [tag]*.
- **Elements of other pages**: a global script may pick an element of any page; the picker names its page (*Door · Hall*). Blocks that act on it run only while that page is shown, and are skipped elsewhere: the preview lists each one as a warning, and the **Problems** panel lists every such element with its page (as information, not an error).

Global scripts start again on each page. **Keep running across pages** (in the script's ⋯ menu; 🔁 on the trigger) keeps one running from page to page — for timers and loops that watch the whole game.

## Block categories

| Category | Blocks |
| --- | --- |
| Elements | The scene's elements with their blocks; *Start* (show, play media and its timeline clips; optionally wait), *Stop* |
| Events | When scene starts / ends, when page *any / page* starts, when *element* is clicked, pointer enters / leaves, when the mouse enters *element* (any element, exact shape), key pressed, animation finished, **animation reaches *n* s** (a time cue, 2.3), media ended, variable changes, line shown, dialogue ends, choice selected, message received, after *n* seconds, every *n* seconds |
| Control | Wait, wait until, if, if / else, repeat, repeat until, forever, stop, broadcast message, run behavior, log |
| Game | Element transforms (turn, point, spin, move by, glide by, size, scale, opacity, fade in/out, flip, front/back); *when the page changes, remove / pause*, pause, resume; element parameters; labels; sprite frames; collectibles — see [Game module](game-module.md) |
| Looks | Show, hide, move to x y, glide to x y, set size, set opacity, set / change property, tween property, play / stop animation, set text, set image, set portrait, shake screen, flash screen, switch camera, camera focus on, camera look at (2.2, see [Cameras](cameras.md#blocks)) |
| Sound | Play / pause / stop media (a *Play* block of a video has its own **video editor**: double-click it, 2.3.1, see [Video editing](video-editing.md)), play sound, play music, stop music |
| Sensing | mouse inside *element*?, *element* touching *element*?, *element* visible?, *element* has tag *tag*?, current page, the page is *page*?, *property* of *element*, mouse x, mouse y, mouse down?, key pressed?, timer, reset timer |
| Operators | + − × ÷ mod, random *a* to *b*, > < =, and, or, not, join, letter *n* of, length of, contains?, round, abs / floor / ceiling / sqrt / sin / cos / tan / ln / log / e^ |
| Variables | Every variable as a value block; set, change, toggle variable; list blocks (add, insert, replace, delete, remove, delete all, item, position, length, contains) |
| Story | Show / hide choice, go to line, advance, show / hide text box, continue (leave the scene), go to node |

Modules can add blocks and categories. The *Extra Blocks* example adds *With N % chance*, *Show notification* and *When … reaches …*; *Relationships* adds *Change affection* and the value *affection of [character]*; *Speech Bubble* gives every bubble element *[bubble] says ( ) for ( ) s* and *text of [bubble]*.

## Example: a hidden choice

The *Boot sequence* scene of the *Like Human* example:

```
When [Mika] is clicked
  Play animation [Mika waves] and wait
  Change affection of [Mika] by 1
  Play sound [sfx_beep]
  Wait 0.4 s
  Show choice [Take her hand.]
```

The choice element is marked *hidden* in its inspector, so it only appears after the click.

## Reusable behaviors

*Variables & characters → Reusable behaviors* holds scripts you can run from anywhere with *Run behavior* (for example a "Glitch" effect used in several scenes). Event nodes in the story graph run the same kind of blocks when the story passes through.

## Scene variables and messages

Scene variables reset every time the scene starts — useful for counters inside one scene. *Broadcast* sends a message that *When I receive* triggers pick up, so scripts can talk to each other.

Scripts stop automatically when the scene ends. Blocks from a module that is not installed are kept and shown as missing; they are skipped when playing.
