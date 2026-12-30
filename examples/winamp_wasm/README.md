# WinAmp 98 — Win32/MFC WebAssembly Music Player

A classic Winamp 2.x-inspired music player written in C++ (`<afxwin.h>`, `waveOut*` AudioWorklet PCM streaming) and compiled to WebAssembly (`wasm32-wasi` + `wasi-libc` + MinGW-w64 headers via `mk/wasm.mk`).

## Features

- **Classic Winamp 2.x Dark Metallic Deck**:
  - Pixel-sharp 7-segment green LED timer (`MM:SS`) with play/pause/stop status indicators.
  - Click-to-cycle real-time visualizer: **19-band Winamp Spectrum Analyzer** (green → yellow → red bars with falling white peak caps), **Neon Oscilloscope**, and **Stereo VU Peak Meters**.
  - Scrolling green LCD track title marquee + `kbps` / `kHz` / `STEREO` badges.
  - Draggable **Volume**, **Stereo Balance (L/R pan)**, and **Seek / Position** sliders.
  - Classic transport controls (`Prev`, `Play`, `Pause`, `Stop`, `Next`, `Open WAV`) + `EQ`, `PL`, `SHUFFLE`, `REPEAT` toggles + Winamp hotkeys (`Z`, `X`, `C`, `V`, `B`, `Space`, arrows).
- **10-Band Graphic Equalizer** (collapsible via `EQ`):
  - Preamp + 10 draggable sliders (`60 Hz`–`16 kHz`), mini response curve preview, `ON` toggle, and classic presets (`Flat`, `Rock`, `Techno`, `Bass Boost`, `Club`, `Treble`, `Soft`).
  - Real-time C++ DSP low/mid/high filter stage applied to the AudioWorklet PCM stream.
- **Playlist Editor** (collapsible via `PL`):
  - 6 built-in procedural stereo synth tracks + RIFF/WAVE `.wav` loading (8/16-bit mono/stereo via Open dialog or drag-and-drop `WM_DROPFILES`) and `.wav` export (JSPI).

## Building

```bash
npm run build:winamp
```
