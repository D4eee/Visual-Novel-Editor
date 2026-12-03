# Bones and geometry nodes

**English** · [简体中文](geometry.zh-CN.md)

Two tools change an element's shape and movement without drawing new pictures:

- **Bones** bend an element like a puppet: a character's arm, a tail, a flag, a speech bubble that sways.
- **Geometry nodes** move, copy and bend an element with math: floating, orbiting, a ring of pulsing copies, a jelly wobble.

Both work on every visible element (images, text, shapes, text boxes, characters…), in the editor, the preview and exported games. They are found in the element's right-click menu (on the canvas or in the layers panel) and in the inspector's **Effects** tab, section *Geometry & bones*.

## Bones

### Add and place bones

1. Right-click the element → **Add bone**. The bone starts near the bottom of the element and points up.
2. To make a chain (upper arm → forearm → hand), right-click a bone → **Add child bone**. The child starts at the parent's tip and moves with it.
3. Place the bones over the parts that should bend. On the canvas:
   - drag the **round joint** to move a bone;
   - drag the **tip** (or the bone's body) to turn it;
   - hold **Alt** while dragging the tip to change the bone's length.

Bones are listed under their element in the layers panel and the timeline. Select one to edit it in the inspector: position, rotation, *Stretch* (along the bone), *Scale Y*, *Length* and its color in the editor. Bones are never drawn in the game.

### Bind

While the bones are dashed, they only show where they are. Click **Bind bones** (right-click menu, or *Geometry & bones* in the Effects tab): the current pose becomes the **rest pose**. From then on, turning, moving or stretching a bone bends the part of the element near it; parts between two bones blend smoothly.

Changed the rest pose later? Move the bones and click **Rebind bones**. **Unbind bones** turns the bending off and keeps the bones.

### Animate

Bones are elements, so animate them like any element: turn on record mode or a property's stopwatch, move the playhead and turn a bone. Bones can also be driven by geometry nodes (the **Turn bone** node), for example a tail that wags with a *Wave*.

### Settings

| Setting | What it does |
| --- | --- |
| Mesh detail | How many cells the element is cut into for bending. More cells bend more smoothly and cost more |
| Influence falloff | How sharply a bone's influence fades with distance. Higher: each bone bends only the part right next to it |
| Room around | Extra space around the element for parts that bend outside its box |
| Show mesh | Draws the bent mesh in the editor |

Duplicating an element copies its bones, and the copy stays bound.

## Geometry nodes

Right-click an element → **Geometry nodes…** opens the node editor. Pick a **starting point** on the left (*Float*, *Pulsing ring*, *Grid wave*, *Jelly*, *Flag in the wind*, *Swirl*, or *Empty*), then change the nodes. Double-click or right-click the graph to add a node; drag from a port to connect, or drop a connection on empty space to add a matching node.

### What the nodes do

| Category | Nodes |
| --- | --- |
| Input | Time, Index (of each copy), Random, This element, Element property, Variable |
| Value, math, vector | Number, Math, Map range, Smooth step, Clamp, Mix (with easing), Curve, Wave, Smooth noise, Spring, Color, Mix colors, Vector, Split vector, Vector math |
| Copies | Grid of copies, Circle of copies, Line of copies, Copies along a curve (wave, spiral, arc, heart, infinity) |
| Copies: change | Change copies (offset, rotation, scale, opacity), Join copies, Keep some copies |
| Bend (mesh) | Wave bend, Twist, Bend, Bulge / pinch, Wobble, Squash & stretch, Taper |
| Bones | Turn bone, Bone angle |
| Drive | Move element, Drive property, Drive color |
| Output | Output (copies and bends) |

Connections are typed by color: numbers (blue), vectors (purple), copies (green) and bends (orange). A number can go into a vector input (both x and y).

**Copies.** A copy node (grid, circle, line, curve) makes copies of the element around its position; connect it through *Change copies* to **Output** → *Copies*. Number inputs are **worked out for each copy**: connect *Index* (0, 1, 2…) or *Random* to an input of *Change copies* and every copy gets its own value. For example, *Index* → *Math (× 0.1)* → *Wave* phase makes the copies pulse one after another.

**Bends.** Chain bend nodes (each has a *Bend* input and output) and connect the last one to **Output** → *Bend*. Bends and bones work together: the element is bent by the nodes, then by its bones.

**Drive.** *Move element* adds an offset, a turn, a scale and an opacity to the element every frame (on top of its keyframes). *Turn bone* turns, moves or stretches one of its bones. *Drive property* sets any number property of this or another element, including an effect's parameters (listed as *Effect: …*), with *set*, *add* or *multiply*.

Geometry nodes run every frame while the game plays and in the editor; drivers read the elements' own values, so they never feed back into themselves.

Since 2.1 the value and math nodes (Time, Number, Random, Variable, Element property, Math, Map range, Mix, Curve, Wave, Smooth noise, Spring, Drive property…) are **the same nodes as in effect graphs**, so what you learn in one works in the other. Older projects are converted when opened. **Groups** (⌘G / Ctrl+G), **My nodes**, **reroute points** and **frames** work here as in [effect graphs](effects.md#groups-reroute-points-and-frames-21).

### Saving and sharing

Saving a look in the **Presets** tab (*Save current look*) keeps the element's geometry nodes; applying the look gives them to another element of the same type. Mods can add geometry nodes (module API 1.8, `api.geometry.register`); the *Motion paths* mod in the [community folder](../../community/README.md) adds orbits, Lissajous paths, bounces and swarms.
