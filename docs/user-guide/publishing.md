# Publishing: size, itch.io and Steam

[简体中文](publishing.zh-CN.md)

## Size report and compression

**Export › Size and compression** shows what makes your game big and can ship smaller files. The project always keeps its own files.

- **Size report:** the size of the exported game by kind (images, audio, video, fonts), the largest files, and files nothing uses (they are never exported). **Remove unused from project** takes them out of the project (the files stay on disk; you can undo it).
- **Pictures as WebP:** PNG and JPEG pictures become WebP in the exported game, at the quality you choose. **Largest side** can make big pictures smaller; leave it at *Keep size* if elements are sized from the picture itself.
- **Audio as Opus:** WAV, FLAC, AIFF, MP3, AAC and Ogg become Ogg Opus at the bitrate you choose (96 kbps for music, 48–64 kbps for voices). A file only changes when that makes it clearly smaller.
- **Try compression** encodes now and shows the result. Encoded files are kept, so the export after it is quick.
- **Keep original:** the 🔒 next to a file (or right-click in Assets › **Keep original in export**) leaves it as it is, for pixel art or audio you want lossless.

Encoding runs in the editor window; audio needs a window that can encode Opus (the desktop app and current Chrome or Edge). Otherwise audio is exported unchanged and the export log says so. Older Safari versions may not play Ogg Opus; test a web export in the browsers you target.

## Publishing

**🎮 Game systems › Publish** (or the command palette, "publish"). Builds go to the export folder of the Export dialog.

### itch.io

Uses [butler](https://itch.io/docs/butler/), itch.io's uploader. Install it and log in once (`butler login`), then set its path in **Settings › Tools** if it is not on your PATH (**Check** shows its version).

1. **itch.io page:** your user name and the game's URL name, like `alice/my-game`.
2. Tick the platforms. Each has a **channel** (default `html5`, `mac`, `windows`); itch.io shows a download per channel and plays `html5` in the browser.
3. **Export and push.** Each platform is exported, then pushed with the game's version. Only changed files are uploaded.

### Steam

**Build Steam folder** exports macOS and Windows and makes `<title>-steam/` next to them:

| Item | What it is |
| --- | --- |
| `content/mac/`, `content/win/` | The game for each platform, one depot each |
| `scripts/app_build_<app id>.vdf`, `scripts/depot_build_<depot>.vdf` | SteamPipe build scripts using the **app ID** and **depot IDs** you entered |
| `achievements.csv` | API names, names, descriptions and hidden flags of your achievements, for the Steamworks site |
| `README.txt` | The upload command |

Upload it with SteamCMD from the Steamworks SDK:

```
steamcmd +login <account> +run_app_build "<folder>/scripts/app_build_<app id>.vdf" +quit
```

**Save achievements.csv** saves the list on its own.

#### Achievements on Steam

Exported desktop games pass achievements to Steam when the [steamworks.js](https://github.com/ceifa/steamworks.js) package is present in the app and the project has a Steam app ID:

- macOS: `<Game>.app/Contents/Resources/app/node_modules/steamworks.js`
- Windows: `resources/app/node_modules/steamworks.js`

The game then unlocks each achievement on Steam by its **Steam API name** when it unlocks in the game. Without it the game runs as usual and keeps achievements itself. Make the achievements on the Steamworks site with the same API names (see `achievements.csv`).
