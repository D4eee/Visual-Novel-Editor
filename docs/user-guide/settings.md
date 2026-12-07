# Settings

Open **Settings** with the ⚙ button in the top bar (⌘/Ctrl+,). The window has these sections:

| Section | What it holds | Saved in |
| --- | --- | --- |
| **Project** (when a project is open) | Game title, description, resolution, text speed, default transition, title screen, the [Extras menu](voice-and-extras.md#extras-menu), text box style and font | the project |
| **General** | Interface language; save the project automatically (and after how long); number of undo steps; reset all editor settings | this computer |
| **Appearance** | **Solid** or **Glass** look, the **theme** (black, white and gray families), your own background and accent color, the editor's **icon**, font size, interface size (zoom), interface font, what is shown around the stage, fewer interface animations — see [Appearance](#appearance) | this computer |
| **Editing** | Ease of new keyframes, timeline time as seconds or timecode, frames per second (frame stepping and timecode), snapping on the canvas by default, audio waveforms in the timeline, the [manuscript](manuscript.md) on or off and its link hints | this computer |
| **AI assistant** | Model service and API key, model, address, longest reply (default 16,000 tokens), most steps per reply (default 60), what the assistant may do, and the list of editor tools — see [AI assistant](ai-assistant.md) | this computer (keys encrypted) |
| **Image generation** | Image service (OpenAI format, Stability AI or Replicate), API key, model and address — see [Assets](assets.md#generating-images) | this computer (keys encrypted) |
| **Tools** | The Plugalyzer program and extra plugin folders for [VST3 processing](mixer.md#vst3-plugins-offline), and the butler program for [pushing to itch.io](publishing.md#itchio) | this computer |

Editor settings apply at once. A recovery copy of an open project is kept every 15 seconds whether or not automatic saving is on.

## Appearance

Version 2.0 gives the editor several looks. They belong to this computer and never change your game.

### Solid or glass

- **Solid:** opaque panels in the theme's colors (the look of earlier versions).
- **Glass:** see-through, blurred panels with a light edge.
  - **Behind the glass:** in the macOS app, **Desktop** lets your desktop and other windows show through, blurred by macOS. Everywhere you can pick a wallpaper (Aurora, Dusk, Ocean, Ember, Mist) or **your own picture**.
  - **Clarity** sets how much shows through; **Blur** sets how soft it is.
  - Glass follows the theme: a dark theme gives dark glass, a white theme light glass. The scene canvas keeps a darker backdrop so the stage stays easy to read.

### Themes

| Family | Themes |
| --- | --- |
| **Black** | Default, Black & gold, Black & red, Black & blue, Black & violet, plus the earlier Midnight, Dim and Warm |
| **White** | White, Ivory, Lavender |
| **Gray** | Graphite, Slate, Fog |

Each theme sets every color: background, panels, lines, text, accent, the story graph, menus and scroll bars. **Background color** and **Accent color** below the themes override the theme's own (**Use theme** takes them back). Picking a theme resets both.

### Icon

The icon shows on the start page, in the top bar, in the browser tab and, in the desktop app, on the Dock or taskbar. Pick **Classic** (the default), **Sapphire**, **Lavender**, **Crimson**, **Violet** or **Gold**, or **Add…** a picture of your own (a PNG with a transparent background looks best; it is scaled to 256 px). Rest on one of your icons and click **×** to remove it.

The icon of the application file itself (in Finder or Explorer) stays the default: changing it would break the app's signature. The Dock shows your icon from the moment the editor starts.
