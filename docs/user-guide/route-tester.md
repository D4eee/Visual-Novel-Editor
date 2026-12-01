# Route tester

[简体中文](route-tester.zh-CN.md)

The route tester plays every branch of your story without showing it. It starts at the Start node and follows every route through choices, conditions, random branches, jumps and variables. Then it tells you what a player could never see, and where the story could get stuck.

Open it from **Preview ▾ › Route tester** or the command palette (**Ctrl/⌘+K**, "route"). It runs when it opens; **Test again** runs it after you change something.

## What it reports

| Finding | What it means | What to do |
| --- | --- | --- |
| **No route reaches "…"** | The scene is connected, but the conditions and choices before it always lead elsewhere | Check the conditions on the way, or the variables they read |
| **"…" is not connected to the story** | Nothing leads to the node at all | Connect it, or delete it |
| **The choice "…" is never offered** | Wherever its scene is reached, the choice's condition (or required item) is false | Check the condition and when its variables change |
| **"…" never takes its "True/False" output** | The condition always gives the same answer there | Check the condition, or remove the branch |
| **The story stops at "…"** | An output (or a choice) is not connected, so the game ends without an ending | Connect it to a scene or an ending |
| **Sometimes no choice is available** | All of a scene's choices can be hidden or unavailable at once | Add a choice without a condition, or loosen one |
| **Routes that reach "…" can never end** | A loop with no way out | Add a way out of the loop |
| **No route reaches an ending** | — | Connect an ending |

Click **Show** to see the node in the story graph. **How to get there** lists a route from Start that leads to the problem: scenes, choices picked and condition branches taken.

## Endings and route lengths

For each ending, the tester shows whether a route reaches it and the shortest one, as scenes, dialogue lines and an estimate of minutes to read. **Show route** lists it. It also gives the longest route that does not repeat a scene.

## How it decides

- **Variables** start at their initial values and change as the story changes them:
  - choice effects;
  - "set", "change" and "toggle" blocks at the top level of an Event node;
  - items a choice uses up.
- **Changes it cannot follow exactly** make the variable *unknown*: scripts inside scenes, blocks inside "if", modules, random values. Conditions that read an unknown variable are tried both ways, and the report lists these variables at the bottom. So "never" findings are only made when they are certain.
- **Random branches** are all tried (except branches with weight 0).
- **Choices hidden at the start** (revealed by a script) count as possibly offered.
- **Big stories:** the tester stops after 20,000 different states. The report then says it covers part of the story, and leaves out the "never" findings.
