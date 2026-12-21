# WavePlayer — MFC/Win32 `waveOut` + Web Audio `AudioWorklet` Player (WASM)

A compact classic audio player compiled from freestanding C++ MFC (`<afxwin.h>`, `<mmsystem.h>`) to WebAssembly that streams double-buffered 16-bit stereo PCM through Win32 `waveOutOpen` / `waveOutWrite` / `MM_WOM_DONE` backed by a real off-main-thread Web Audio `AudioWorkletProcessor` (`public/waveout-processor.js`).

## Features
- Real-time double-buffered Win32 `waveOut` PCM streaming (44.1 kHz, 16-bit stereo)
- 4 built-in C++ WASM DSP tracks (Synthwave Arp, Win98 Ambient Pad, 8-Bit Chiptune, 440 Hz Reference Tone)
- RIFF/WAVE `.wav` file Open & Export via JSPI blocking `GetOpenFileNameA` / `GetSaveFileNameA`
- Live GDI Oscilloscope & 16-Band Spectrum Visualizer, Volume slider, and Low-Pass Filter toggle

## Building

```bash
npm run build:waveplayer
```
