# win32-svelte

A browser implementation of a subset of the Win32 API, written in TypeScript on Svelte 5 and styled with 98.css. It provides a Windows 98 / XP / Modern Fluent desktop, a message-driven window manager with MDI, a canvas-backed GDI, a set of supporting subsystems (registry, filesystem, printing, metafiles, MIDI, ODBC, COM, WASI), and a bridge that lets C and C++ programs compiled to `wasm32-wasi` (using Zig's bundled `wasi-libc` and MinGW-w64 Win32 headers) run directly in the browser.

Demo: https://win32-svelte.pages.dev/

<img width="1600" height="927" alt="win32-svelte desktop" src="https://github.com/user-attachments/assets/61f3e2a3-9420-41af-8a9a-4cde1606b49f" />

> "Why write modern reactive components when you can register a `WNDCLASSEX` and write a 1995-era `WndProc` switch statement in TypeScript?"

This is an experimental prototype. It implements enough of Win32 and WASI to run its own samples, the Petzold/Prosise harnesses, and untouched upstream C/C++ Win32 applications such as **Frhed** (WinMerge hex editor) and **Wine File Manager** (`winefile`). It is not a general Windows compatibility layer, it does not execute x86 `.exe` binaries, and many calls remain approximations or stubs. See [Known limitations](#known-limitations) before relying on any behaviour.

Status below was last checked on 2026-12-30.

## What it is for

- Learning and teaching Win32 programming without Windows, a compiler SDK, or an emulator.
- Experimenting with compiling source-available C/C++ Win32 and MFC code to WebAssembly and running it in a browser tab, with the platform supplied by JavaScript instead of bundled into each binary.
- Prototyping browser-native legacy Win32/MFC/VB6 migration workflows (recompiling source-available apps to small `.wasm` bundles, bridging ODBC/VFS/print/audio to web APIs, and auditing API readiness).
- Exploring how a message-oriented, handle-based programming model maps onto Svelte 5 runes (`$state`, `$derived`, `$effect`).

It is not for running closed-source `.exe` files. Projects that do that (for example Boxedwine, which runs Wine on an emulated CPU and kernel) work differently and are a different tool.

## Quick start

Requirements: Node.js 24 or newer (the `engines` field in `package.json` and the CI workflow both specify 24) and npm.

```bash
git clone https://github.com/net-pilgrim/win32-svelte.git
cd win32-svelte
npm install
npm run dev
```

Open the URL Vite prints, normally `http://localhost:5173`.

| Script | Purpose |
|---|---|
| `npm run dev` | Vite dev server with hot reload |
| `npm run build` / `npm run preview` | Production build to `dist/`, and a local preview of it |
| `npm run deploy` | Build and deploy `dist/` to Cloudflare Pages via Wrangler |
| `npm run check` | `svelte-check` and `tsc` |
| `npm test` | Runs 32 test suites in sequence (see [Testing](#testing)) |
| `npm run test:visual` | Playwright tests for the desktop shell |
| `npm run rc -- <file.rc> -o <out.ts>` | Compile a Win32 resource script |
| `npm run analyze -- <file-or-dir>` | Run the Win32/MFC/PE Migration Readiness Analyzer CLI (`--json` supported) |
| `npm run build:mspaint` | Build the Windows Paint MFC/Win32 Wasm app (`examples/mspaint_wasm`) |
| `npm run build:northwind` | Compile `northwind.rc` and build the Northwind ERP MFC+ODBC+JSPI Wasm app |
| `npm run build:waveplayer` | Build the WavePlayer MFC+`waveOut`+AudioWorklet Wasm app |
| `npm run build:prosise-mfc` | Build Prosise MFC 2e Phase 1 Wasm apps |
| `npm run build:example` | Build `examples/simple_c_app` with `make` |
| `npm run build:mfc` | Build `examples/starter_mfc_app` with `make` |
| `npm run build:mfc-wasm` | Build the C++ MFC example `examples/mfc_wasm_app` with `make` |
| `npm run sync:wasm` | Copy built harness binaries into `public/wasm-demo/` |

Deployment: `wrangler.toml` and `.github/workflows/deploy.yml` deploy the static Vite build (`dist/`) to Cloudflare Pages (`win32-svelte.pages.dev`) on pushes to `master`. Cloudflare Pages automatically serves `index.html` for SPA routes when no `404.html` is present.

## Architecture

```mermaid
flowchart TD
    subgraph Apps["Applications"]
        TS["TypeScript apps (src/samples)"]
        MFC["MFC-style TypeScript (src/win32/mfc)"]
        LUA["Lua 5.3 scripts (fengari)"]
        WASM["C / C++ compiled to wasm32-wasi (wasi-libc + MinGW-w64)"]
    end

    Bridge["Wasm bridge (src/win32/wasm_bridge.ts): 'win32' (746) + 'wasi_snapshot_preview1' (33)"]

    subgraph Runtime["Win32 runtime (src/win32)"]
        Kernel["Kernel: HWND table, classes, messages, timers, menus, dialogs"]
        GDI["GDI over canvas"]
        Sub["Registry, VFS, print spooler, metafiles, MIDI and audio, ODBC, COM"]
    end

    subgraph UI["Presentation (Svelte 5, 98.css)"]
        Shell["Desktop, Window, Control, MenuBar, StartMenu, MessageBoxModal"]
    end

    TS --> Kernel
    MFC --> Kernel
    LUA --> Kernel
    WASM --> Bridge --> Kernel
    Kernel --> GDI
    Kernel --> Sub
    Kernel -->|"reactive state"| Shell
    Shell -->|"DOM events become WM_* messages"| Kernel
```

The kernel owns the truth: windows are entries in an in-memory handle table held in Svelte runes state. The UI layer renders that state. Child controls (buttons, edits, list and tree views and so on) become DOM elements, while a window's client area for GDI drawing is a `<canvas>`.

## Writing an application

There are three ways to target the runtime.

### TypeScript, Win32 style

```typescript
import { RegisterClassEx, CreateWindowEx, ShowWindow, DefWindowProc, MessageBox } from "./win32/kernel.svelte";
import { WM_CREATE, WM_COMMAND, WS_OVERLAPPEDWINDOW, WS_VISIBLE, WS_CHILD, SW_SHOW } from "./win32/constants";

function MyWndProc(hwnd, msg, wParam, lParam) {
  switch (msg) {
    case WM_CREATE:
      CreateWindowEx(0, "BUTTON", "Click Me", WS_CHILD | WS_VISIBLE, 20, 20, 100, 26, hwnd, 101);
      return 0;
    case WM_COMMAND:
      if (wParam === 101) MessageBox(hwnd, "Hello from win32-svelte", "Notice");
      return 0;
    default:
      return DefWindowProc(hwnd, msg, wParam, lParam);
  }
}

RegisterClassEx({ className: "MyWindowClass", lpfnWndProc: MyWndProc });
const hwnd = CreateWindowEx(0, "MyWindowClass", "Sample Window", WS_OVERLAPPEDWINDOW, 100, 100, 300, 200);
ShowWindow(hwnd, SW_SHOW);
```

The whole library is importable from `src/win32/index.ts` without the desktop shell. Working examples are in `src/samples/`, and `howto-wasm.md` covers direct library use.

### TypeScript, MFC style

`src/win32/mfc/` provides `CObject`, `CCmdTarget` (message maps), `CWnd`, `CFrameWnd`, `CDialog`, `CWinApp`, `CDC`/`CPaintDC`, and wrappers for common controls. `examples/starter_mfc_app/` is a template, and `src/samples/mfc_demo.ts` is a larger example. Document/View classes and MFC toolbars and status bars are not implemented.

### C or C++ compiled to WebAssembly

Shared toolchain settings live in `mk/wasm.mk`. Programs compile with Zig (`zig cc` / `zig c++`) targeting **`wasm32-wasi`** (`-mexec-model=reactor`) against Zig's bundled **`wasi-libc`** and **MinGW-w64 Win32 headers** (`libc/include/any-windows-any`), paired with the thin shim headers in `include/` (`win32_wasm_shim.h`, `afxwin.h`, `windows.h`). Win32 APIs resolve against `src/win32/wasm_bridge.ts` (**746** bridged Win32 import entries across `win32`/`env` plus **33** `wasi_snapshot_preview1` imports). When `enableJspi: true` is set on `Win32WasmRuntime` in a JSPI-capable engine (Chrome, Edge, Firefox, Node 24+), blocking calls (`MessageBox`, `DialogBoxParam`, `GetOpenFileName`, `GetSaveFileName`, `ChooseColor`, `SQLExecDirect`) suspend and resume the Wasm stack synchronously via `WebAssembly.Suspending` / `WebAssembly.promising`. Modules export `WinMain` and their indirect function table so the TypeScript kernel can invoke C/C++ window procedures.

```bash
make -C examples/simple_c_app        # C example (3.2 KB)
make -C examples/mfc_wasm_app        # C++ MFC example (9.6 KB)
npm run build:mspaint                # Windows Paint (MFC/Win32, 47 KB)
npm run build:northwind              # Northwind ERP (MFC + .rc + ODBC + JSPI, 16 KB)
npm run build:waveplayer             # WavePlayer (MFC + waveOut + AudioWorklet, 20 KB)
make -C harness/wine                 # Wine apps incl. winefile.wasm (50 KB)
make -C harness/frhed                # Upstream WinMerge Frhed hex editor (207 KB)
```

`mk/wasm.mk` uses `-target wasm32-wasi -mexec-model=reactor -fms-extensions -include include/win32_wasm_shim.h -Iinclude -isystem <zig-mingw-w64> -Os`, with link flags `-Wl,--strip-debug -Wl,--export=WinMain -Wl,--export-table -Wl,--import-symbols`. `howto-wasm.md` has the full walkthrough. A built program can be launched by double-clicking it in the Explorer sample, from the Desktop or Start menu, by dragging a `.wasm` file into the Explorer window, or from a VFS path.

C programs get a real C standard library via `wasi-libc` (`malloc`, `stdio`, `string`, `stdlib`, `math`, `time`, etc.) backed by the 33 WASI preview1 host imports. C++ builds currently pass `-nostdlib++ -fno-exceptions -fno-rtti`, so C-with-classes and `include/afxwin.h` MFC code compile cleanly (including 50+ `.cpp` files in upstream Frhed), while C++ STL (`libc++`), exceptions, and RTTI are not yet linked.

## Subsystem coverage

| Area | Location | What exists | Limits |
|---|---|---|---|
| Window manager | `kernel.svelte.ts` | HWND table, `RegisterClassEx`, `CreateWindowEx`, synchronous `SendMessage`, queued `PostMessage`, `SetTimer`, menus, `MessageBox`, drag and drop of files | Client and window rectangles are approximate. `AdjustWindowRectEx` and `ScreenToClient` are minimal |
| Dialogs and resources | `dialog.ts`, `src/rc/` | `.rc` compiler (lexer, preprocessor, parser, emitter, Vite plugin), `DialogBoxParam`/`CreateDialogParam`, `LoadMenu`, string tables, dialog units | Only the resource syntax the tests and samples use is covered |
| GDI | `gdi.ts` | Canvas-backed device contexts, pens and brushes, lines, rectangles, ellipses, polygons, text | Output is not pixel-exact against Windows |
| Common controls | `ui/Control.svelte` | Buttons, edit, static, combo box, standard & owner-draw `LISTBOX` (native Svelte DOM via `WM_DRAWITEM` recording), `SysHeader32`, `ToolbarWindow32`, progress bar, trackbar, tab, tree view, list view (report mode), status bar, SysLink, MDI (`MDICLIENT`) | No tree label editing or drag-reordering of list columns |
| Metafiles | `metafile_svg.ts` | EMF and WMF parsers that render to SVG, a live metafile recorder, canvas playback | Five harness programs (Emf8 to Emf12) currently fail, see below |
| Registry | `registry.ts` | `advapi32` registry over `localStorage` with an in-memory fallback, all standard hives, `.reg` import and export, a `REGEDIT` sample | Persistence is per browser profile |
| Filesystem | `vfs.ts` | Virtual drives backed by the Origin Private File System with an in-memory fallback, file import and export | Handle-based file I/O and directory enumeration are listed as open in `TODO.md` |
| Printing | `print.ts` | Print spooler model and print dialog, output through the browser's `window.print()` | In the Wasm bridge, `StartDoc`, `StartPage`, `EndPage` and `EndDoc` currently return success without doing work |
| Audio and MIDI | `audio.ts`, `midi.ts`, `waveout_worklet.ts`, `public/waveout-processor.js` | Synthesised system sounds with Web Audio, `midiOut*` over `midi.js`, and real `waveOut*` 8/16-bit PCM streaming (`MM_WOM_DONE`) backed by an off-main-thread Web Audio `AudioWorkletProcessor` | Waveform recording (`waveIn*`) and MCI playback remain stubs |
| ODBC | `odbc.ts`, `bridge/odbc_imports.ts` | ODBC 3.0 API surface bridged to both TypeScript and Wasm (`SQLAllocHandle`, `SQLConnect`, `SQLExecDirect`, `SQLFetch`, `SQLGetData`, etc.) with a Supabase REST driver and local demo CRUD tables (`SELECT`, `INSERT`, `DELETE`) | Needs a configured Supabase project or REST gateway for live production databases; parameterized `SQLPrepare`/`SQLBindParameter` not yet implemented |
| Migration analyzer | `migration_analyzer.ts`, `scripts/analyze_migration.ts` | Static readiness scanner for C/C++/MFC source, `.rc` scripts, `.wasm` modules, and Windows PE32/PE32+ `.exe`/`.dll` Import Directory Tables with stub generation | PE parser audits imports only; does not execute x86 binaries |
| COM and DCOM | `src/win32/com/` | In-memory COM, `IDispatch` automation, simulated DCOM with a `BroadcastChannel` transport | Simulated, and only partly implemented |
| Lua | `lua_engine.ts` | Lua 5.3 through `fengari-web` with Win32 bindings | |
| DOOM | `doom_runtime.ts` | `wasm-doom` running in a Win32 window | |
| Networking | `wasm_bridge.ts` | `socket`, `connect`, `send`, `recv` and WinINet entries exist | These are canned stubs, not network access. For example `recv` returns a fixed time value so that Petzold's NetTime has something to show |
| Dynamic loading | `wasm_bridge.ts` | `LoadLibrary`, `GetProcAddress` | Stubs: they return a fixed handle and a null address |
| Threads | `wasm_bridge.ts` | `_beginthread` | Simulated cooperatively with timers, not preemptive threads |

## Sample applications

The Desktop and Start menu (defined in `startmenu.json`, supporting nested submenus and Win32 `&` accelerator mnemonics) include:
- **Untouched upstream C/C++ Win32 Wasm apps**: **Frhed Hex Editor** (`harness/frhed/`, WinMerge/frhed, 50+ C++ files -> 207 KB `.wasm` with live hex editing, undo, and VFS save), **Wine File Manager** (`harness/wine/src/winefile/`, untouched `winefile.c` -> 50 KB `.wasm` MDI app with native Svelte panes, headers, and toolbars), plus Wine **Calculator**, **Notepad**, **WineMine**, and **Clock**.
- **MFC/Win32 Wasm showcase apps**: **Paint (MFC WASM)** (`examples/mspaint_wasm/`, 16 tools, 28-color palette, BMP Open/Save), **Northwind ERP (MFC+ODBC+JSPI)** (`examples/northwind_erp_wasm/`, compiled `.rc` modal dialogs, live ODBC CRUD, CSV export, and live Classic ↔ Modern Fluent skin toggle), **WavePlayer (AudioWorklet WASM)** (`examples/waveplayer_wasm/`, real-time DSP synth + RIFF `.wav` playback over `waveOut*` AudioWorklet), **Controls Sampler (WASM C99)** (`examples/controls_sampler/`), and **Prosise MFC 2e (WASM)** apps (`Hello`, `Ruler`, `Accel`, `Tic-Tac-Toe`, `MouseCap`).
- **Desktop & tooling apps**: **Migration Readiness Analyzer** (drag-and-drop `.cpp`/`.rc`/`.wasm`/`.exe` compatibility scorer), Windows Explorer, Registry Editor, Monaco Code Editor, Notepad, Calculator, Minesweeper, GDI Paint, Control Gallery, MFC Scribble, RC Compiler Demo, ODBC Administrator, ISQL Query Tool, Lua 5.3 Command Center, DOOM 95, HWND Tree Inspector, and Petzold demos.

The shell supports live theme switching (`classic`, `xp-blue`, `xp-olive`, `xp-silver`, and `modern` Fluent) via the desktop theme switcher or `HKCU\Software\win32-svelte\Theme` in the registry, plus CSS variables on `StartMenu` (`--win98-menu-bg`, `--win98-menu-color`, `--win98-highlight`, `--win98-highlight-text`, `--win98-menu-disabled`, `--win98-focus-outline`, `--win98-font-family`). Its `flat` prop (default `true`) switches between flat and beveled entries, and it supports keyboard navigation.

## Footprint & commercial uses

### Measured footprint

| Layer | Uncompressed | Gzipped / Notes |
|---|---:|---|
| **Core Win32 + MFC + Svelte runtime** (`kernel.svelte` + `index.js` + `index.css` + `waveout-processor.js`) | **~1.15 MB** | **~355 KB gzipped** (746 Win32 + 33 WASI preview1 bridged APIs) |
| **Compiled C/C++ Wasm apps** (`wasm32-wasi`, stripped) | | |
| — `controls_sampler.wasm` (Win32 Common Controls) | **12 KB** | ~5 KB gzipped |
| — `northwind_erp.wasm` (MFC + `.rc` + ODBC + JSPI + Print) | **16 KB** | ~7 KB gzipped |
| — `waveplayer.wasm` (MFC + `waveOut` + DSP + WAV I/O) | **20 KB** | ~9 KB gzipped |
| — `mspaint.wasm` (16 tools, DIB, flood fill, BMP Open/Save) | **47 KB** | ~20 KB gzipped |
| — `winefile.wasm` (untouched upstream Wine File Manager, MDI) | **50 KB** | ~22 KB gzipped |
| — `frhed.wasm` (untouched upstream WinMerge Frhed, 50+ C++ files) | **207 KB** | ~85 KB gzipped |
| **Optional demo payloads** (not required in a production SDK build) | **~22.4 MB** | Monaco Editor (~14 MB), `doom.wasm` (6.6 MB), Wine demos (1.8 MB), Lua host (233 KB) |
| **Full `dist/` with all demos** | **25 MB** | Removing optional demos yields a **< 1.5 MB static bundle** |
| **Runtime source** (`src/win32/` + `src/rc/`) | **38,814 LOC** | Zero Windows servers; deploys as static files on any CDN |

Compared with Citrix / Azure Virtual Desktop ($30–$100/user/month + Windows CALs + RDP streaming) or Electron desktop ports (80–150 MB per installer), a source-recompiled Wasm app ships as ~355 KB shared runtime plus 15–60 KB per app and works offline via OPFS.

### Possible commercial uses

1. **Legacy Enterprise Modernization ("Citrix/VDI Exit")**: Use the Migration Readiness Analyzer (`npm run analyze`) to audit customer C++/MFC/VB6/PE import tables, then recompile source-available LOB apps (ERP, claims, logistics, healthcare billing) to `.wasm` with ODBC mapped to authenticated REST/SQL gateways and zero operator retraining—reskinning gradually from Classic Win98 to Modern Fluent.
2. **Browser-Native Industrial, CAD & Audio DSP Tools**: Ship browser demos, SaaS tiers, or Chromebook/iPad companions from existing C/C++ Win32 GDI + `waveOut` DSP codebases using the DIB canvas and off-main-thread `AudioWorklet` pipeline.
3. **Zero-Install Product Demos & Training Sandboxes**: Embed self-contained desktop software directly inside marketing pages or LMS training portals with sub-second cold start and no backend VMs to provision.
4. **Offline Kiosk & Field Terminals**: Replace aging Windows Embedded / Windows 7 floor terminals (warehouses, POS, manufacturing) with locked-down Linux/ChromeOS browsers running sub-1 MB offline bundles over OPFS.
5. **Education & Digital Preservation**: Run classic Win32/MFC curricula (Petzold/Prosise) and archival source-available software safely in a browser sandbox instead of multi-gigabyte VM images.

**Why source-recompilation wins (and what comes next)**:
- **Built for modernization, not frozen binaries**: Recompiling from C/C++/MFC/VB6 source is the point—unlike x86 emulation or VDI (which lock teams inside an unmaintainable black box), teams keep proven business logic running on day 1 and incrementally bolt on SSO, cloud APIs, modern Svelte screens, and new features.
- **Enterprise-ready browser target**: Corporate IT standardizes on Chrome and Edge (both Chromium/V8 with native WebAssembly JSPI, alongside Firefox), so synchronous blocking Win32 calls work out of the box across managed enterprise fleets.
- **Active foundation, clear next milestones**: This is an early foundation rather than a final SDK—next milestones toward production adoption are expanded MFC (`CDialog`/`DDX`/`CRecordset`), parameterized ODBC (`SQLPrepare`/`SQLBindParameter`) over an authenticated HTTPS SQL proxy, and publishing the ~355 KB core runtime as a standalone package separate from the optional demos (Monaco, DOOM).

## Petzold, Wine & third-party harness

`harness/` contains build harnesses for third-party Win32 codebases:
- `harness/frhed/`: references the WinMerge **Frhed** hex editor via git submodule (`harness/frhed/frhed`), compiled to `public/wasm-demo/frhed.wasm`.
- `harness/wine/`: classic LGPL Wine apps (`clock`, `notepad`, `calc`, `winemine`, and untouched `winefile`) hosted in `harness/wine/src`, with prebuilt `.wasm` binaries in `public/wasm-demo/`.
- `harness/petzold/`: references Charles Petzold's *Programming Windows* (5th edition) via the [`yottaawesome/programming-windows-5th-edition`](https://github.com/yottaawesome/programming-windows-5th-edition) git submodule (`harness/petzold/programming-windows-5th-edition`).
- `harness/prosise/`: references Jeff Prosise's *Programming Windows with MFC* (2nd edition) via the [`tslothorst/MFC`](https://github.com/tslothorst/MFC) git submodule (`harness/prosise/MFC`).

To initialize the submodules and build locally (requires Zig 0.13.0+, GNU make, and Node.js):

```bash
git submodule update --init
make -C harness petzold prosise wine frhed
npm run sync:wasm
```

Built Petzold `.wasm`/`.emf` binaries and `manifest.json` are copied to `public/wasm-demo/` (gitignored except for the 6 prebuilt Wine + Frhed `.wasm` binaries) and discovered dynamically by Explorer and the Start Menu. See `harness/README.md` for details and headless auditing (`npx tsx -r ./src/test_setup.cjs scripts/audit_wasm_apps.ts`).

## Known limitations

1. **The message loop for Wasm programs is not a real blocking loop (though blocking modals work under JSPI).** In `wasm_bridge.ts`, `GetMessageA` returns 0 immediately, `TranslateMessage` and `DispatchMessageA` are logged no-ops, and `PeekMessageA` reports `WM_QUIT` after 25 calls. `WinMain` therefore returns straight away and the TypeScript kernel dispatches messages afterwards. With `enableJspi: true` on JSPI-capable runtimes (Chrome/Edge/Firefox/Node 24), synchronous blocking calls (`MessageBox`, `DialogBoxParam`, `GetOpenFileName`, `GetSaveFileName`, `ChooseColor`, `SQLExecDirect`) suspend and resume the Wasm stack; browsers without JSPI fall back to async callbacks or `OFN_ENABLEHOOK`.
2. **Unimplemented calls usually log and continue.** A stubbed call writes a `[WASM STUB]` line to the console and returns a default value. It does not stop the program, so silent divergence is possible.
3. **Fidelity is approximate.** Canvas text metrics, window geometry, and owner-draw layouts are close approximations rather than pixel-identical Windows rendering.
4. **Library and network calls are stubs.** See the coverage table.
5. **Coverage is limited to what the samples and harness need.** 746 Win32 functions + 33 WASI preview1 functions are exposed to Wasm modules, against thousands in the full Windows API.
6. **C++ STL / exceptions / RTTI are not linked yet.** C code uses Zig's real `wasi-libc`, while C++ currently builds with `-nostdlib++ -fno-exceptions -fno-rtti`.
7. **Accelerator tables, mnemonic underlines and tab-stop navigation are only partly implemented.**

## Testing

```bash
npm test            # 32 suites in sequence
npm run test:visual # Playwright desktop-shell tests
```

`npm test` covers the VFS, print spooler, ODBC, Wasm bridge, Lua, `.rc` compiler, Start menu, Monaco editor, common dialogs, MFC layer, registry, window lifecycle, metafile, MIDI, Wine (`clock`, `winemine`, `notepad`, `calc`, `winefile`), Frhed hex editor, DOOM, VB6, import snapshot lock, themes, Controls Sampler, MSPaint Wasm, JSPI/ODBC Northwind ERP, Migration Readiness Analyzer, WavePlayer AudioWorklet, and optional submodule harness suites. Suites that depend on locally built Petzold or Prosise binaries (`harness/petzold/build/`, `public/wasm-demo/`, `public/wasm/Prosise*.wasm`) skip cleanly when those binaries are not built. A CI workflow (`.github/workflows/headers.yml`) compiles all 6 C/C++ WASM example apps with Zig (`wasm32-wasi` + MinGW-w64 + `wasi-libc`) and runs `npm test`, `npm run check`, and `npm run build` on changes under `src/win32`, `src/rc`, `include`, `mk`, and `examples`.

## Repository layout

```
src/win32/            runtime: kernel, GDI, dialogs, VFS, registry, print, ODBC, MIDI, audio,
                      metafiles, Lua, DOOM, Wasm bridge
  com/                COM, automation, simulated DCOM
  mfc/                MFC-style class library
  ui/                 Svelte components for the desktop shell and controls
  __tests__/          unit tests
src/rc/               resource script compiler and Vite plugin
src/samples/          sample applications
src/wasm/             sample C app and embedding script
include/              Win32 WASM shim (`win32_wasm_shim.h`), C++ MFC (`afxwin.h`), and MinGW-w64 glue
mk/                   shared `wasm32-wasi` + Zig MinGW-w64 + `wasi-libc` toolchain definitions (`wasm.mk`)
harness/              Frhed, Wine, Petzold & Prosise harnesses and chapter scanner
examples/             standalone C, C++ MFC, MSPaint, Northwind ERP, WavePlayer, and Controls Sampler projects
scripts/              Wasm manifest generator, migration readiness analyzer CLI, headless audit
public/wasm-demo/     prebuilt Wine & Frhed binaries plus locally built Petzold binaries and manifest (gitignored)
tests/                Playwright specs
howto-wasm.md         guide to building Wasm applications
TODO.md               exploration notes and roadmap (items are checked off as done)
CHANGELOG.md          change history
```

`TODO.md` separates implemented work from open items, and also records exploratory ideas that are not planned work, such as a containerised backend for remote filesystems, sockets and process execution.

## Licence

The project is licensed under the GNU Affero General Public License v3.0 (see `LICENSE`). Windows 98 styling comes from [98.css](https://github.com/jdan/98.css) (MIT), and the Wine apps in `harness/wine/src/` are licensed under LGPL v2.1+.

Charles Petzold's *Programming Windows* and Jeff Prosise's *Programming Windows with MFC* samples are referenced via git submodules rather than hosted in this repository, and retain their own respective licences and copyrights.
