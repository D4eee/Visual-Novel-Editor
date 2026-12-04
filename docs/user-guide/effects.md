# Effects

**English** · [简体中文](effects.zh-CN.md)

Effects are **node graphs**. The same kind of graph is used in four places:

| Graph | What flows in | Where |
| --- | --- | --- |
| **Element effect** | The element's picture (**Layer image**) | ✦ on the element's row in the Timeline, the inspector's *Effects* tab, or the element's right-click menu |
| **Screen effect** (2.1) | The whole frame of a page (**Layer image** = the frame) | Page inspector › **Screen effect**, or **Screen** at the top of the effect editor. For every page: open **Global (every page)** › inspector › **Screen effect (every page)**; it applies after each page's own, and each page's inspector names it |
| **Camera effect** (2.2) | Everything a camera films (**Layer image** = the camera's picture) | Select the camera › inspector › *Effects*. It switches with the camera; elements fixed on the screen are not affected. See [Cameras](cameras.md#camera-effects) |
| **Transition graph** (2.1) | The last page, the next page and the progress | See [Transitions](transitions.md) |

The picture flows from the input through filters into **Output**. With several elements selected, a preset goes on all of them. Opened without an element selected, the effect editor lists the page's elements to pick from.

A ready-made graph (and a graph the AI writes) is laid out left to right when it is added, so nodes with previews never overlap; the view fits the whole graph when it opens.

## Start from a preset

Every preset is an editable graph.

- **Element effects**: *Glow*, *Blur*, *Dreamy bloom*, *Old film*, *Heat wave*, *Ripple*, *Pulse (scale)* and *Spin* (drivers), *Mood from variable*, *Glitch*, *Comic print*, *Neon edges*, *Old monitor*, *Heat haze*, *Burn away*, *Light rays*, *Cinematic grade*, *Speed lines*, *Kaleidoscope*, or an empty graph.
- **Screen effects**: *Film* (grain and vignette), *Bloom*, *Color grade*, *LUT (.cube)*, *Black & white*, *Retro screen*, *Dream*, or an empty graph.

More presets to download are in the repository's [community folder](../../community/README.md).

## Nodes

| Category | Nodes |
| --- | --- |
| Generate | Coordinates & gradients (UV, polar, straight / round / angle / diamond gradients in two colors, with repeat, offset and rotation), Fractal noise (basic, turbulent, ridged; in two colors), Cells (Voronoi: distance, edges, cells, colors), Pattern (checker, stripes, dots, rings, grid), Image (a picture from Assets as a texture), Light rays |
| Color | Color adjust, Levels, Color balance, Color table (LUT), Color ramp (four stops, with an amount), Threshold, Channel, Posterize, Halftone, Grayscale, Sepia, Invert, Tint, Opacity |
| Filter | Blur, Radial blur (zoom or spin), Directional blur, Sharpen, Find edges, Emboss, Stroke (outline), Shadow, Glow, Bloom, Film grain, Dither, Vignette, CRT screen, Shader (custom GLSL) |
| Distort | Turbulent displace, Displacement map, Sample by UV, Transform (move, scale, turn, repeat or mirror, pan over time), Twirl, Digital glitch, Kaleidoscope, Pixelate, Wave distort, Ripple, Chromatic aberration |
| Composite | Blend mode (screen, multiply, overlay…), Mix images (by an amount or a mask), Image math, Mask, Shape mask, Dissolve |
| Value | Time, Number, Random, Parameter, Variable, Element property, Color |
| Math | Math, Map range, Smooth step, Clamp, Mix numbers, Curve, Wave (number), Smooth noise (number), Spring, Mix colors |
| Drive | Drive property, Drive color (element effects only) |
| Transition | Last page, Next page, Progress, Wipe by map, GL Transitions code (transition graphs only) |

Connections are typed: image ports only accept images, numbers accept numbers. Value nodes can feed any number input, so a *Wave (number)* can make a glow pulse, or a *Variable* can blur the screen as the player's stress rises.

**Pictures as data.** Generators make grayscale or colored pictures the size of the element (or of the screen). They can be fed into other nodes as maps: *Coordinates* (polar) → *Twirl*'s input, *Fractal noise* → *Displacement map*, *Pattern* → *Mask*, *Coordinates* → *Image math* → *Sample by UV*. *Image math* works on every pixel (add, multiply, smooth step, step, invert, fraction, sine bands…) with a second picture or a number.

The nodes in the first rows follow After Effects: *Turbulent displace* wobbles the picture with moving noise, *Fractal noise* makes clouds and smoke, *Radial blur* zooms or spins around a point, *Levels* and *Color balance* grade shadows, midtones and highlights, *Color ramp* recolors by brightness, *Halftone* draws printing dots, *Stroke* outlines the element's shape, and *Dissolve* eats the element away with a glowing edge (keyframe its *Progress* through a parameter for a transition).

**Drive** nodes do not change pixels: they set a property of this or another element each frame (for example sway a character with a wave). *Add* and *Multiply* combine with the element's own value. They never feed back into themselves.

### Shared value nodes (2.1)

Effect graphs and [geometry nodes](geometry.md) use **one set** of value nodes: Time, Number, Random, Variable, Element property, Color, Math, Map range, Smooth step, Clamp, Mix numbers, Curve, Wave (number), Smooth noise (number), Spring, Mix colors, Drive property, Drive color. They work the same in both. *Curve* reshapes 0…1 (ease in / out, or a peak 0 → 1 → 0 for effects that are strongest in the middle of a transition); *Math* takes angles in degrees or radians.

Projects from before 2.1 are converted when they are opened (the values are kept). Presets saved before 2.1 are converted when they are applied.

**Fewer look-alike nodes (2.1.1).** *Gradient map* became *Color ramp* (a project is converted when it opens; same result). *Noise* and *Gradient* are no longer in the menu: *Fractal noise* and *Coordinates & gradients* do the same with two colors. Graphs that already use them keep working. Transition graphs do not list *Drive property*, *Drive color* or *Element property* (a transition has no elements); screen effects do not list the drive nodes.

## Color tables (LUT)

A **.cube** file (exported by Premiere's Lumetri, After Effects' *Apply Color LUT*, DaVinci Resolve and most grading tools) recolors the picture exactly like in those programs. Import the .cube file in **Assets**, add a **Color table (LUT)** node (or the *LUT* screen-effect preset) and pick the file. *Amount* mixes between the original and the graded picture. 3D and 1D tables are supported.

## Live previews

Effect, screen-effect and transition nodes show what comes out of them: a small picture for image outputs, the current number next to the title for value nodes. 👁 in the graph toolbar turns previews off (useful on slow computers).

## Groups, reroute points and frames (2.1)

- **Group**: select nodes and press **⌘G / Ctrl+G** (or right-click › *Group selected nodes*). They become one node whose ports are the connections that crossed the selection. **Double-click** opens the group (its inputs and outputs are two boxes; drag to **+ new** to add a port); the path at the bottom left goes back (or **Esc**). **⇧⌘G / Shift+Ctrl+G** ungroups.
- **My nodes**: right-click a group › *Save to My nodes…*. Saved groups are offered at the end of the add-node menu, in any graph and any project on this computer (effect-type graphs and geometry nodes are kept apart).
- **Reroute point** (add-node menu › *Organize*): a dot that tidies a long connection.
- **Frame**: a titled box behind nodes (*Frame selected nodes* in the right-click menu). Drag its title to move it with the nodes inside; drag its corner to resize; double-click the title to rename.

## Parameters

Add **parameters** to an element effect to expose values as element properties. Parameters can be keyed on the timeline (◆) and set from scripts, so "glitch amount" can be animated like any other property.

## Custom shaders

The *Shader* node runs a GLSL ES 1.0 fragment shader. Inputs: `uniform sampler2D u_image; uniform vec2 u_size; uniform float u_time; varying vec2 uv;`. Write to `gl_FragColor`. Compile errors are shown in the effect editor; the element is drawn unchanged until the shader compiles.

## My presets

Save any effect you made as a preset and use it again — on other elements, in other scenes and in other projects.

- **Save** – in the effect editor click **Save as preset**, or click 🔖 on the effect's row in the Timeline, and give it a name. Using a name that already exists offers to replace that preset. For an effect linked to a shared effect, the element's current parameter values become the preset's defaults.
- **Use** – the ✦ menu and **Load preset** in the effect editor list **My presets** under the built-in ones. Applying a preset puts a copy of it on the element (it replaces the element's effect; **Undo** brings the old one back). Later changes to the preset do not change elements that already use it. Effect parameters keep their ids, so parameter keyframes on the Timeline keep working.
- **Manage** – **Manage presets…** (in the ✦ menu) lists your presets: rename them, add a description, see their nodes, parameters and the modules they use, apply one to the selected elements, or delete it.
- **Share** – **Save to file…** writes a `.vnefx` file; **Load from file…** adds `.vnefx` files to My presets (a preset with the same id is replaced).

Presets live in your user folder (`effect-presets/`), not in the project, so they are available in every project; projects only contain the copies applied to their elements. If a preset uses a module's effect nodes, a variable or another element that the current project does not have, a note after applying says what to turn on or pick again.

## Shared effects

**Save as shared effect** turns a graph into a project effect that several layers can link to — editing it updates all of them. **Make a local copy** detaches one layer.

Modules can add effect nodes and transitions; the *Retro FX* example adds *CRT scanlines*, *Posterize* and a *Pixel dissolve* scene transition.

The screen-effect button on the canvas toolbar (shown when a page has a screen effect) hides screen effects while you edit.
