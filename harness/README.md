# 🧪 Win32-Svelte Test Harness Suite

This directory contains three subdirectories for testing `win32-svelte` with real-world Win32 C applications:
- **`petzold/`**: Charles Petzold's classic **Programming Windows (5th Edition)** (Chapters 01 through 23).
- **`wine/`**: Classic Wine Win32 applications (`clock`, `winemine`, `notepad`, `calc`).
- **`prosise/`**: MFC applications from Jeff Prosise's **Programming Windows 95 with MFC**.

---

## 🎯 Purpose of the Harness

Instead of relying solely on synthetic or mock tests, this harness subjects `win32-svelte` to **150 real-world, authentic Win32 C applications** written between 1996 and 1998 by Charles Petzold.

Every chapter exercises specific subsystems of the Win32 API:
* **Chap 01–04**: Basic message boxes, formatted text output, window classes, `WndProc`, standard system metrics (`GetSystemMetrics`).
* **Chap 05**: GDI drawing primitives (lines, curves, rectangles, ellipses, sine waves).
* **Chap 06–07**: Keyboard and mouse message loops, caret management, hit testing (`Checker`, `Typer`).
* **Chap 08**: Win32 timers and digital clock rendering (`DigClock`, `Beeper`).
* **Chap 09**: Standard child controls (buttons, checkboxes, radio buttons, groupboxes).
* **Chap 10**: Menus, keyboard accelerators, popups, and string tables (`MenuDemo`, `PoePoem`).
* **Chap 11**: Modal and modeless dialog boxes (`About1`, `About2`, `About3`, `HexCalc`).
* **Chap 12**: System clipboard viewing, clipboard chains, and text transfer (`ClipText`, `ClipView`).
* **Chap 13**: Windows printing subsystem and print preview (`Print1`, `Print2`, `Print3`).
* **Chap 14**: Bitmaps, device contexts, raster operations, and BitBlt (`BitBlt`, `Blowup`, `Bounce`).
* **Chap 15–16**: Device-Independent Bitmaps (DIBs), palettes, and palette animation (`ShowDib`, `SysPal`).
* **Chap 17**: TrueType fonts, font metrics, text formatting, and font rotation (`EZTest`, `FontRot`).
* **Chap 18**: Metafiles and 32-bit Enhanced Metafiles (`Emf1`–`Emf13`, `EmfView`).
* **Chap 19**: Multiple Document Interface (MDI) frames and child windows (`MDIDemo`).
* **Chap 20**: Multithreading and worker thread synchronization (`BigJob1`, `BigJob2`, `Multi1`, `RndRctMT`).
* **Chap 21**: Dynamic Link Libraries (`LoadLibrary`, `GetProcAddress`, `EdrTest`, `ShowBit`).
* **Chap 22**: Sound and multimedia (waveform audio, MIDI synthesizer, MCI strings, `BachTocc`, `WakeUp`).
* **Chap 23**: Networking (Winsock 2.0 TCP/UDP sockets, WinINet FTP/HTTP client, `NetTime`, `UpdDemo`).

---

## 🛠️ How It Works

1. **Freestanding Compilation (`wasm32-freestanding`)**:
   Each C source file is compiled with `clang` into freestanding WebAssembly without linking against POSIX or glibc (`-nostdlib`, `-fno-builtin`, `-Wl,--no-entry`).
2. **Win32 C Headers (`include/`)**:
   Applications include standard Win32 headers (`<windows.h>`, `<commctrl.h>`, `<mmsystem.h>`, `<winsock2.h>`, `<wininet.h>`). The prototypes in `include/` annotate Win32 APIs with `__attribute__((import_module("win32"), import_name("...")))`.
3. **Execution in `win32-svelte`**:
   The compiled `.wasm` files reside in `public/wasm-demo/`. When an app is double-clicked in Windows Explorer or launched from the Start Menu, `Win32WasmRuntime` instantiates the module, provides the imports via `wasm_bridge.ts`, and invokes `WinMain()`.

---

## 🏗️ Building the Harness and Targets

### Prerequisites
* `zig` (0.13.0+) with WebAssembly target support (`wasm32-freestanding`).
* GNU `make`.
* Node.js (with `npx tsx`).

### Source Setup (Decoupled Book Submodules)
Petzold and Prosise sources and compiled binaries are decoupled via git submodules rather than hosted directly in this repository:
* **Petzold (5th Edition)** — git submodule (`yottaawesome/programming-windows-5th-edition`) at `harness/petzold/programming-windows-5th-edition`:
  ```bash
  git submodule update --init harness/petzold/programming-windows-5th-edition
  make -C harness petzold
  npm run sync:wasm
  ```
* **Prosise MFC 2e** — git submodule (`tslothorst/MFC`) at `harness/prosise/MFC`:
  ```bash
  git submodule update --init harness/prosise/MFC
  make -C harness prosise
  ```
* **Wine Apps** — LGPL sources (`calc`, `clock`, `notepad`, `winemine`) are included directly in `harness/wine/src`:
  ```bash
  make -C harness wine
  npm run sync:wasm
  ```

### Top-Level Build Targets (`make -C harness`)
* `petzold`: Build Petzold C++ applications (Chapters 01–23) from the submodule.
* `wine`: Build Wine Win32 applications from `harness/wine/src`.
* `prosise`: Build Prosise MFC 2e applications from the submodule into `public/wasm/`.
* `copy-wasm-files`: Copy compiled Wasm binaries and EMF files to `public/wasm-demo/` and regenerate `public/wasm-demo/manifest.json`.
* `clean`: Clean build artifacts.

### Manifest Generation
After building, the manifest script indexes all compiled applications in `public/wasm-demo/`:
```bash
npm run manifest:wasm
```
This generates `public/wasm-demo/manifest.json` (gitignored), which the web app and VFS load dynamically at runtime.

---

## 🔍 Auditing Applications

To run the automated headless verification audit across all compiled WASM binaries:
```bash
npx tsx -r ./src/test_setup.cjs scripts/audit_wasm_apps.ts
```
This verifies module instantiation, `WinMain` execution, window registration, child controls, and GDI drawing calls without requiring a visible browser.
