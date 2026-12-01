# Manuscript

[简体中文](manuscript.zh-CN.md)

The manuscript is a page where you write the whole story as a script, before or alongside building scenes. Paragraphs you turn into scenes stay linked to them, so you can always see which sentence became which line. The links stay out of sight until you ask for them.

## Show, hide and turn off

| What you want | How |
| --- | --- |
| Show or hide the manuscript | The notebook button at the right of the tab bar, or **Ctrl/⌘+Shift+M** |
| Write beside the story graph or a scene | The manuscript opens beside the workspace; drag its edge to resize it |
| Use the whole width | **Fill the workspace** in its toolbar (the button next to it brings it back beside the workspace) |
| Turn the feature off | **More (…) › Turn off the manuscript**, or **Settings › Editor › Manuscript** |
| Hide only the hints | **More (…) › Show link hints**, or **Settings › Editor** |

Turning the manuscript off hides the panel, its button, its shortcut and every hint. Your text stays in the project and is back when you turn it on again.

## Writing

Write one paragraph per line. The manuscript reads it like the [script format](script-import.md) and styles it as you type:

| You write | It is |
| --- | --- |
| `# Chapter name` | A chapter |
| `## Scene name` | A scene |
| `Alice: Hello.` or `林夏：你好。` | A line said by Alice |
| `Alice (smile): Hi!` | …with her "smile" portrait |
| `The rain stopped.` | Narration |
| `* Go left -> Left path` | A choice leading to the scene "Left path" |
| `-> Next scene` / `-> END` | Where the scene continues / an ending |
| `[bg: Street]`, `[music: Theme]`, `[voice: line01]` | Background, music, voice (as in script import) |
| `(She turns away.)` | A stage direction for you: it is not made into game text |
| `// note` | A note: ignored |

- **Enter** starts a new paragraph and **Shift+Enter** breaks a line inside one. **Backspace** at the start of a paragraph joins it to the one above.
- **Ctrl/⌘+B** and **Ctrl/⌘+I** make text bold and italic. They write `[b]…[/b]` and `[i]…[/i]`, which the game shows the same way.
- **Ctrl/⌘+Z** undoes, as everywhere in the editor.
- **Ctrl/⌘+F** finds and replaces.
- The outline (list button) lists chapters and scenes; click one to go there.
- The toolbar shows the word count, an estimate of reading time, and how much of the manuscript is in the game.
- The handle to the left of a paragraph (shown when the pointer is over it) has more: insert above or below, make the scene, link to…, comment, delete.

**Files:** the file button imports Word (.docx), Markdown, plain text and Fountain files, and exports the manuscript in the same formats. Importing into a manuscript that already has text asks whether to replace it or add to the end.

## From the manuscript to the game

**To the game** in the toolbar:

- **Make this scene** (**Ctrl/⌘+Enter**, or the *Make scene* button that appears beside a scene heading): the scene you are writing in.
- **Make this chapter's scenes:** every scene under the chapter heading you are in.
- **Make every scene not made yet.**
- **Link to existing scenes:** for scenes you built before writing the manuscript. It links headings to scenes of the same name and paragraphs to the most similar lines and choices.

Making scenes works like [script import](script-import.md): speakers become characters, choices become choice elements and connections, `->` connects scenes, and scenes without either continue to the next one. A chapter heading makes a chapter (or uses the one with that name). Every scene, line and choice made is linked to its paragraph, and new scenes are connected to the scenes around them in the manuscript when nothing else continues the story there.

Sections whose heading is already linked are not made again. To bring later changes over, use the hint card (below).

To go the other way, **More (…) › Rewrite from the scenes** writes the manuscript from the current scenes (lines and choices, linked). On an empty manuscript the button is **Write from the scenes**.

## Link hints

The hints are designed to stay out of the way:

| Where | Normally | When the pointer rests on it |
| --- | --- | --- |
| Manuscript margin | A thin line beside linked paragraphs, in the chapter's color; **dashed** when the game's text differs | What it is linked to (scene, line, choice or chapter), task status and assignees, and actions |
| Story graph node | Nothing | The first lines of its passage and **Open in manuscript** |
| Dialogue line number (scene inspector) | A small mark | The manuscript's sentence, the difference if any, and **Open in manuscript** |

When the manuscript and the game differ, the card shows both texts:

- **Use manuscript** changes the game to the manuscript's text.
- **Use game** changes the manuscript to the game's text.
- **Keep both** leaves both as they are and stops marking this difference.

A scene heading's card also offers:

- **Update the game:** writes changed paragraphs into the scene and adds paragraphs that are not in it yet, in manuscript order.
- **Update from the game:** writes the scene's current lines and choices back into the manuscript.

Nothing in the game changes until you use one of these actions.

## Teams

In a shared project the manuscript is edited together like the rest of the project.

- The **Manuscript** permission decides who may write it. Editors and writers have it; for custom roles, tick it in **Team › People**.
- Paragraphs under a chapter heading linked to a chapter that is assigned to someone can only be changed by the assignees (and the owner).
- Comments can be left on paragraphs (handle › **Add comment**); they appear in **Team › Comments**.

## In exported games

The manuscript is kept in the project file (`manuscript`) and is never included in exported games.
