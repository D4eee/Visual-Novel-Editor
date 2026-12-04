# Cameras and 3D layers

**English** · [简体中文](cameras.zh-CN.md)

A **camera** (2.2) films a page in 3D, the way a real camera films a set. Elements can become **3D layers** at different depths. The camera then gives you perspective, parallax, depth of field and lens and exposure settings, and it can carry its own picture effect. Every camera setting can be keyframed.

A page without a camera looks exactly as before.

## Add a camera

**Add layer › Camera › Camera**. The new camera frames the page exactly: a 50 mm lens placed so that the page fills the picture. Nothing changes until you move it or change its settings.

With a camera on the page, the canvas shows:

- the **camera frame**: a dashed yellow outline of what the camera sees, with its name;
- the **camera monitor**: a small picture in the bottom-right corner of the canvas, showing what the camera films. Click it to look through the camera.

The toolbar has two camera buttons:

- **Look through the camera** (camera icon). It switches between editing the page (the page as you lay it out, with the camera frame on it) and the camera view (the finished picture). In the camera view you can't drag elements; click the button again, or **Edit the page** in the camera's inspector, to go back.
- **Guides** (scan icon). One click hides or shows all the guides. The small arrow next to it lets you pick which ones to show: **Camera frame**, **Rule of thirds**, **Safe areas (action / title)**, **Center**, **Camera monitor**. The choice is remembered.

## Camera settings

Select the camera in the layers list. Its inspector has these groups. Every number can be keyframed with the ◇ next to its name, and appears on the timeline.

**Position and direction**

| Setting | What it does |
| --- | --- |
| X, Y | The page point the camera is in front of. Moving them pans across the page. |
| Depth (Z) | The camera's distance in front of the page (negative = in front). The default, −1778 on a 1280-wide page, frames the page exactly at 50 mm. Closer = bigger. |
| Tilt (X), Pan (Y), Roll (Z) | Turn the camera up/down, left/right, or around its lens, in degrees. |

**Lens**

| Setting | What it does |
| --- | --- |
| Focal length | 8–600 mm. Longer lenses zoom in and flatten depth; shorter lenses widen the view and exaggerate depth. |
| Lens distortion | Barrel (positive) or pincushion (negative). |
| Color fringes | Chromatic aberration at the edges, in pixels. |
| Vignette, Vignette softness | Darkens the corners. |

**Focus and depth of field**

| Setting | What it does |
| --- | --- |
| Depth of field | On / off. |
| Focus depth (Z) | The depth that is sharp. 0 = the page. **Focus on…** in the camera inspector sets it to an element's depth. |
| Aperture | f-number. Smaller numbers (f/1.4) blur more in front of and behind the focus; larger numbers (f/16) keep more in focus. |
| Blur strength | Multiplies the blur, for a stronger or softer look than a real lens. |
| Bokeh shape | Round, or 5–9 aperture blades. |

**Exposure**

| Setting | What it does |
| --- | --- |
| Exposure mode | **Auto**: the picture stays correctly exposed; only Exposure compensation changes brightness. **Manual**: aperture, shutter speed and ISO set the brightness like a real camera (f/5.6, 1/125 s, ISO 100 = normal). |
| Shutter speed | 1/s. Slower shutters blur fast camera moves more (with Motion blur on) and, in manual mode, brighten the picture. |
| ISO | Brighter in manual mode; higher ISO also adds grain (with ISO noise on). |
| Exposure compensation | −5 to +5 EV, in both modes. |
| ISO noise, Motion blur | Turn the grain and the camera-move blur on or off. |

**Color**

| Setting | What it does |
| --- | --- |
| White balance | In kelvin. 6500 K = neutral; lower = the picture turns blue (as if lit by warm light), higher = warmer. |
| Tint | Green ↔ magenta. |
| Contrast, Saturation | 1 = unchanged. |
| Color table (LUT), LUT amount | A `.cube` file from Assets, mixed in by the amount. |

## 3D layers

Any top-level element (not inside a group) can become a 3D layer: select it and turn on **3D layer** at the top of its inspector. It gets **Depth (Z)**, **Turn X** and **Turn Y** (also on the timeline).

- Depth 0 is the page. Larger numbers are farther away, so they look smaller and, with depth of field, blurrier. Negative numbers come closer to the camera.
- Scale a far layer up to keep it filling the frame (a background at Z 1200 needs roughly 1.7× scale).
- Elements are drawn far to near; at the same depth, in layer order.
- Elements that are not 3D layers lie on the page (depth 0) and are filmed too.

**With a camera** (shown when the page has a camera) decides whether an element is filmed by the camera or stays fixed on the screen above the camera picture. By default text boxes, dialogue, choices, buttons, inventories and free dialogue stay on the screen, so the reader can always read and click them. Everything else is filmed.

Clicks go through the camera: clicking an element in the game, or in the camera view, hits what you see.

## Several cameras

A page can have several cameras. **The topmost visible camera in the layers list films the page.** The camera inspector says whether a camera is in use; **Use this camera** moves it to the top and makes it visible.

Ways to switch:

- **On the timeline:** give each camera an in and out point, or animate its visibility. The topmost camera that is visible at the moment wins.
- **With a block:** **Switch to [camera] over [seconds] s** cuts (0 s) or moves smoothly from the current camera to another. With **wait**, the script waits until the move ends. A switched camera stays in use until the next switch or the page ends.

## Camera moves (presets)

Select the camera and open **Presets**. **Camera moves** writes keyframes from the playhead:

- **Moves:** Push in, Pull out, Truck left, Truck right, Crane up, Pan, Orbit, Handheld, Shake.
- **Lens:** Zoom in, Dolly zoom (the camera moves while the lens zooms, so the subject stays the same size and the background stretches), Rack focus.

Each move starts from the camera's current settings. Edit the keyframes on the timeline afterwards.

## Camera effects

Select the camera and open **Effects**. A camera's effect works on everything the camera films, like a screen effect, and switches with the camera. The built-in list has **Film**, **Bloom**, **Color grade**, **LUT (.cube)**, **Black & white**, **Retro screen** and **Dream**, or start an **Empty** graph and build your own ([Effects](effects.md)). Elements fixed on the screen are not affected.

Order of the picture: the camera films the page (perspective and depth of field) → exposure, white balance, contrast and saturation, lens distortion, color fringes, vignette, grain and motion blur → LUT → the camera's effect → elements fixed on the screen → the page's screen effect.

## Blocks

In the **Looks** category:

| Block | What it does |
| --- | --- |
| Switch to [camera] over [seconds] s [wait] | Use another camera, as a cut or a smooth move. |
| [camera] focus on [element] in [seconds] s | Animate the focus to an element's depth. |
| [camera] look at [element] in [seconds] s | Move the camera's X and Y onto an element. |

Any camera property can also be changed with the usual property and tween blocks.

## AI

The AI assistant can add and set up cameras (`set_camera`: properties, focus on an element, use this camera, camera moves) and turn elements into 3D layers (`set_element_3d`). Try: *"Add a camera with a shallow depth of field focused on Mika, put the background far behind her, and push in slowly."*

## Tips

- For parallax, put the background at Z 1000–2000 (scaled up), characters at 0 and foreground props at negative Z, then truck or pan the camera.
- Keep text in the title safe area (the inner guide) so it isn't cut off on any screen.
- Depth of field and camera effects cost a little more to draw. On slow devices, keep the blur strength moderate.
