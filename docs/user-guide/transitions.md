# Transitions

**English** · [简体中文](transitions.zh-CN.md)

A transition is drawn when the story goes from one page to the next. Which one is used:

1. the transition of the **connection** the story went along (2.1), if it has one;
2. otherwise the **page's own** entrance transition (page inspector › *Entrance transition*);
3. otherwise the **project default** (Project settings › *Reading*).

Going to a page with a *Go to* block or a jump uses the page's own transition (there is no connection).

Transitions are not story nodes, so they are not in *Add node*. Where to find them:

- **Story outline › Transition graphs**: the project's transition graphs; click one to open it, **+** makes an empty or ready-made one.
- **Right-click a connection** in the story graph › **Transition**: pick its transition; **Edit transition graph** opens it.
- **Right-click the story graph** › **Transition graphs**: open one or make one.
- **Page inspector › Entrance transition** and **Project settings › Reading** for the page's and the default transition.

The transition nodes (*Last page*, *Next page*, *Progress*, *Wipe by map*, *GL Transitions code*) are in a transition graph's *Add node* menu.

## Choosing a transition

Every transition picker lists:

- **Built in**: Fade through color, Slide, Wipe, Zoom, Cut. Some have settings (color, direction, softness). Since 2.1.1 the built-in *Dissolve* and *Blinds* are listed only where a project already uses them (they still work): pick the ready-made *Cross-fade* and *Blinds* instead.
- **Transition graphs**: the project's own graphs.
- **Ready-made graphs**: Cross-fade, Noise dissolve, Burn, Linear wipe, Clock wipe, Iris, Diamond, Blinds, Cells, Blocks, Ink, Pixelate, Zoom blur, Swirl, Glitch, Heat haze, Push left, Push up, Cover from the right, Flash, GL Transitions code. Picking one copies it into the project as a transition graph you can change, named in the editor's language and laid out so no nodes overlap.
- **New transition graph…**: an empty graph (a cross-fade) that opens in its own tab.

**Duration** is in seconds. **Edit transition graph** opens the graph.

### A transition on a connection

In the story graph, click a connection to select it: the inspector shows **Connection** with its own transition. Connections with a transition carry a small ◐ mark. The page reached through the connection (also through condition or random nodes in between) plays it.

## Transition graphs

A transition graph is a [node graph](effects.md) with three inputs:

| Node | Output |
| --- | --- |
| **Last page** | The last frame of the page the story leaves |
| **Next page** | The page that is starting (it keeps playing during the transition) |
| **Progress** | 0 at the start, 1 at the end; *Eased* goes slow–fast–slow; *Seconds* counts the time |

Everything from the effect nodes can be used in between, and the result goes into **Output**. Two nodes are made for transitions:

- **Wipe by map** shows the next page where a grayscale **map** is darker than the progress. Any picture becomes a wipe: *Coordinates* (left to right, from the center, around the center, diamond, repeated stripes), *Fractal noise* (a dissolve; with an *edge color* it burns), *Cells* (shattered pieces), *Pattern*, a picture from Assets (*Image*, a luma wipe) or any mix of them with *Image math*. *Softness* blurs the border; *Invert* swaps the order. Without a map it cross-fades.
- **GL Transitions code**: paste a shader from [gl-transitions.com](https://gl-transitions.com) (or write one): `vec4 transition(vec2 uv)` with `getFromColor(uv)`, `getToColor(uv)`, `progress` and `ratio`. Uniforms with a default in a comment (`uniform float smoothness; // = 0.3`) take that value; **Values** overrides them (`smoothness = 0.5; direction = 1, 0`). Compile errors show under the preview.

A typical "through an effect" transition: run both pages through the same node (*Pixelate*, *Twirl*, *Radial blur*, *Glitch*…), drive its strength with **Progress → Curve (smooth peak) → Map range**, so it is strongest in the middle, and cross-fade the two with *Wipe by map*. The ready-made *Pixelate*, *Swirl*, *Zoom blur*, *Glitch* and *Heat haze* are built this way.

Moving pages: **Transform** moves a picture by a part of its width or height; *Push* moves both pages, *Cover* only the next one (with *Blend*, *Keep base shape* off).

### The transition tab

- **Preview**: the transition between two pages of your story (*From page*, *To page*) or two sample pictures, on a loop or at a fixed point (turn *Play on a loop* off and drag).
- Nodes show live previews while the tab is open.
- **Used by** lists the pages, connections and the project default that use the graph; click one to go there.
- **Delete transition graph** returns those places to their default.

## Screen effects and transitions

Screen effects (see [Effects](effects.md)) are part of the page's picture, so the transition carries them along.

## For module authors

Modules can still register drawn transitions (`api.transitions.register`, see the [module API](../api/README.md)); they appear under *Built in*. Effect nodes with `kinds: ['transition']` appear only in transition graphs and can read `ctx.transition` (`from`, `to`, `progress`, `duration`).
