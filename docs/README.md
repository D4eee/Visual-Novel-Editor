# Documentation

**English** · [简体中文](README.zh-CN.md) · [Project home](../README.md)

Find the right guide for creating a story, extending the editor, or working on the codebase.

## Create a story

| Guide | Contents |
| --- | --- |
| [User guide](user-guide/README.md) | Workspaces, tools, and the full guide directory |
| [Getting started](user-guide/getting-started.md) | Create, preview, and export a story with two routes |
| [AI assistant](user-guide/ai-assistant.md) | Connect a model and let it work on your project |
| [Settings](user-guide/settings.md) | Language, appearance, editing, and AI settings |
| [Game systems](user-guide/game-module.md) | Page inheritance, global elements, sprites, parameters, lists, and collectibles |
| [Bones and geometry nodes](user-guide/geometry.md) | Bend any element with bones; move, copy and bend it with node math |
| [Effects](user-guide/effects.md) | Effect graphs on elements and on the whole screen; LUTs; live previews; node groups |
| [Transitions](user-guide/transitions.md) | Transitions of pages and story connections; transition graphs; GL Transitions code |
| [Cameras](user-guide/cameras.md) | Cameras and 3D layers: lens, focus, exposure, color; several cameras; camera moves, effects and framing guides |
| [Video editing](user-guide/video-editing.md) | A play block's own video timeline: clips, audio tracks, razor / ripple / roll / slip / slide, fades, speed; dockable and floating windows |
| [Working together](user-guide/collaboration.md) | Share a project, roles and assignments, task board, comments, change log |
| [Manuscript](user-guide/manuscript.md) | Write the whole story first and link it to scenes |
| [Route tester](user-guide/route-tester.md) | Play every branch and find what players can never reach |
| [System screens, codex and achievements](user-guide/system-screens.md) | Design the title, menu, save and settings screens from presets; an in-game encyclopedia; achievements |
| [Mixer and VST3 processing](user-guide/mixer.md) | Buses, effects, ducking; bake VST3 plugins into sound files |
| [Size, itch.io and Steam](user-guide/publishing.md) | Smaller exports, pushing to itch.io, a Steam upload folder |
| [Voice acting and the Extras menu](user-guide/voice-and-extras.md) | Recordings and actor scripts, lip sync, and the title screen's Extras menu |
| [Exporting](user-guide/export.md) | Web and desktop game builds, runtime requirements, and signing |

Chinese translations are available for [Getting started](user-guide/getting-started.zh-CN.md), [Game systems](user-guide/game-module.zh-CN.md), [Working together](user-guide/collaboration.zh-CN.md), [Bones and geometry nodes](user-guide/geometry.zh-CN.md), [Effects](user-guide/effects.zh-CN.md), [Transitions](user-guide/transitions.zh-CN.md), [Cameras](user-guide/cameras.zh-CN.md), [Video editing](user-guide/video-editing.zh-CN.md), [Manuscript](user-guide/manuscript.zh-CN.md), [Route tester](user-guide/route-tester.zh-CN.md), [Voice acting and the Extras menu](user-guide/voice-and-extras.zh-CN.md), [System screens](user-guide/system-screens.zh-CN.md), [Mixer](user-guide/mixer.zh-CN.md) and [Publishing](user-guide/publishing.zh-CN.md). The [Chinese guide index](user-guide/README.zh-CN.md) clearly labels guides that are currently available only in English.

## Extend the editor

| Reference | Contents |
| --- | --- |
| [Module development](modding/README.md) | Runtime and editor extensions, manifests, testing, and compatibility |
| [Module quick start](modding/getting-started.md) | Create your first module |
| [API reference](api/README.md) | SDK types and extension interfaces |
| [Collaboration protocol](collab/PROTOCOL.md) | How rooms work over HTTP: for tunnel, virtual-LAN and proxy tools |
| [Community mods and presets](../community/README.md) | Download mods and effect presets, or share your own |

## MCP / AI editor tools

[Open the guide hub](mcp/README.md) for the [human guide / 中文](mcp/HUMAN.md) and [AI agent reference](mcp/AI.md), including all 58 tool schemas. These are built-in assistant tools; the current editor does not expose a standalone MCP server.

## For AI agents

| Guide | Contents |
| --- | --- |
| [Developing (for AI agents)](ai/DEVELOPING.md) | Repository map, data model, edits and undo, host API, recipes for extending the program, conventions, build and tests |
| [Using (for AI agents)](ai/USING.md) | Making a game with the editor: graph, scenes, script format, dialogue, sound, animation, interactions, translations, export, assistant tools |

## Develop and release

- [Architecture](architecture/README.md): package boundaries, data flow, and design decisions.
- [Build and release](architecture/build-and-release.md): development setup, packaging, and distribution.
- [Version 2.3.2 release notes](release-notes/v2.3.2.md): changes, downloads, and installation (earlier: [2.3.1](release-notes/v2.3.1.md), [2.3.0](release-notes/v2.3.0.md), [2.2.0](release-notes/v2.2.0.md), [2.1.1](release-notes/v2.1.1.md), [2.1.0](release-notes/v2.1.0.md), [2.0.0](release-notes/v2.0.0.md), [1.6.0](release-notes/v1.6.0.md), [1.5.0](release-notes/v1.5.0.md), [1.4.0](release-notes/v1.4.0.md), [1.3.1](release-notes/v1.3.1.md), [1.3.0](release-notes/v1.3.0.md), [1.2.0](release-notes/v1.2.0.md), [1.1.1](release-notes/v1.1.1.md), [1.1.0](release-notes/v1.1.0.md), [1.0.0](release-notes/v1.0.0.md), [0.3.1](release-notes/v0.3.1.md)).

Documentation on `main` follows the current source. For a published build, consult its release notes and assets.
