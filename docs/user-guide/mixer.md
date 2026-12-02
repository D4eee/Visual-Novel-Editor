# Mixer and VST3 processing

[简体中文](mixer.zh-CN.md)

Open the mixer from **🎮 Game systems › Mixer** (or the command palette, "mixer").

## Buses

Every sound plays on a **bus**: **Music**, **Sound effect**, **Voice** and **Ambience**, plus buses you add (for example *UI sounds*). Audio elements and blocks choose their bus with **Category**; buses you add appear in that list.

Each bus is a strip:

- **Effects** from top to bottom. **+ Effect** adds one; click an effect to set it, tick it to turn it on or off, **⋯** to move or delete it.
- **Fader:** volume from silent to +6 dB (double-click: 0 dB).
- **M** mutes the bus.
- **☰** (on by default) gives players a slider for the bus in Settings. Your own buses can be added to a designed settings screen too (see [System screens](system-screens.md)).

**Master** is the last strip: every bus goes through it. A limiter on Master keeps the loudest moments from clipping.

### Built-in effects

| Effect | Settings |
| --- | --- |
| **Equalizer** | Low, mid (with its frequency) and high, in dB |
| **Compressor** | Threshold, ratio, attack, release, makeup gain |
| **Reverb** | Length, decay, mix |
| **Echo** | Time, feedback, mix |
| **Filter** | Low-pass or high-pass, frequency, Q (a muffled "behind the door" sound, a radio) |
| **Limiter** | Ceiling |

Modules can add more effects (`api.audio.register`); they appear in the same list.

### Ducking

**Lower music while voices play** turns music down by the set amount while a voice line plays, and brings it back over the set time.

### Listening

**Listen** plays an audio file through a bus with the current mix. Changes are heard as you make them. With ducking on, **Try ducking** plays a two-second pretend voice.

### Where the mix plays

The mix plays in exported games (desktop and web) and in previews. With nothing changed, games use plain volume control as before. Audio served from another website cannot go through the mix and plays unchanged.

## VST3 plugins (offline)

Games cannot load VST3 plugins, but the editor can run them over a sound file and keep the result. The game then plays the processed file, and players need no plugins.

**What you need:** [Plugalyzer](https://github.com/CrushedPixel/Plugalyzer), a free command-line plugin host. Install it, then set its path in **Settings › Tools** (empty: the `plugalyzer` command). **Find plugins** lists the plugins in your system's VST3 folders; add other folders below it.

**Processing a sound:**

1. Right-click an audio file in **Assets › Process with VST3…** (or **Mixer › Process with VST3…**).
2. **Add plugin:** pick one of the plugins found, or a `.vst3` file. Add as many as you like; they run in order.
3. **Parameters** lists a plugin's parameters. **+ Parameter** sets one by name or number, with the value Plugalyzer expects. A `.vstpreset` file can set them all at once.
4. **Process.** The sound is read, run through each plugin, and added to the project as a new WAV file. The original stays as it is.

The plugin chain is remembered for the next file. The log under the chain shows the commands that ran and any error.
