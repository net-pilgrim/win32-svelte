# 📐 C++ MFC WebAssembly Application

This directory contains a **C++ Microsoft Foundation Classes (MFC)** application targeting WebAssembly (`wasm32-wasi` + `wasi-libc` + MinGW-w64 headers via `../../mk/wasm.mk`). It compiles classic C++ object-oriented Win32 code directly into a ~10 KB `.wasm` binary using `zig c++`.

---

## 📁 File Structure

```
examples/mfc_wasm_app/
├── Makefile       # Multi-compiler build automation (Zig C++ / Clang++)
├── main.cpp       # Pure C++ MFC application source code
└── README.md      # Build and architecture documentation
```

---

## 🏛️ Features Demonstrated

- **Compact C++ on WASI (`wasi-libc` + `-nostdlib++`)**: Uses Zig's bundled `wasi-libc` and MinGW-w64 Win32 headers without linking `libc++`.
- **Classic MFC Class Hierarchy**:
  - `CObject`: Root object with runtime class identification.
  - `CCmdTarget`: Command and message routing target.
  - `CWnd`: Window encapsulation (`m_hWnd`, `ShowWindow`, `UpdateWindow`, `SetWindowText`, `Invalidate`).
  - `CFrameWnd`: SDI frame window creation (`Create`).
  - `CPaintDC`: RAII-scoped `BeginPaint` / `EndPaint` wrapper with GDI drawing methods (`Rectangle`, `Ellipse`, `TextOut`, `FillRect`).
  - `CWinApp`: Global application object managing `InitInstance()`.
- **Interactive Controls & Events**:
  - `BUTTON` and `STATIC` child controls.
  - State management responding to `WM_COMMAND`.
  - System message boxes (`MessageBoxA`) and alert beeps (`MessageBeep`).

---

## 🛠️ Prerequisites

1. **GNU Make**
2. C++ Compiler with WebAssembly backend:
   - **[Zig](https://ziglang.org/)** (`zig c++`) – **Recommended**
   - *or* **Clang++** (`clang++` with `lld`)

---

## 🚀 Building with `make`

Run `make` inside this directory:

```bash
make
```

Output:
```
zig c++ -target wasm32-wasi -mexec-model=reactor -fms-extensions -include ../../include/win32_wasm_shim.h -I../../include -isystem <zig>/libc/include/any-windows-any -Os -nostdlib++ -fno-exceptions -fno-rtti -Wall main.cpp -Wl,--strip-debug -Wl,--export=WinMain -Wl,--export-table -Wl,--import-symbols -o mfc_app.wasm
Built mfc_app.wasm successfully!
```

### Makefile Targets

| Target | Command | Purpose |
|---|---|---|
| `all` / `build` | `make` | Compiles `main.cpp` into `mfc_app.wasm` |
| `clean` | `make clean` | Removes generated `.wasm` binary |
| `copy-to-public` | `make copy-to-public` | Copies binary and source to `../../public/wasm/` |
| `help` | `make help` | Displays compiler information and targets |

---

## 🔍 Compiler Flags Explained

| Flag | Purpose |
|---|---|
| `-target wasm32-wasi` | Emits 32-bit WebAssembly linked with Zig's bundled `wasi-libc`. |
| `-mexec-model=reactor` | Keeps the module alive for message callbacks after `WinMain` returns. |
| `-nostdlib++ -fno-exceptions -fno-rtti` | Omits `libc++`, C++ exception tables, and RTTI to keep output compact (~10 KB). |
| `-I../../include` | Includes `afxwin.h` and `win32_wasm_shim.h` overlaid on Zig's MinGW-w64 headers. |
| `-Wl,--export=WinMain` | Exports `WinMain` entry point for execution. |
| `-Wl,--export-table` | Exports `__indirect_function_table` so JavaScript can dispatch window messages to `MfcWndProc`. |
| `-Wl,--import-symbols` | Emits unresolved Win32 calls as WASM imports resolved by `wasm_bridge.ts`. |

---

## 🏃 Running in the Browser Sandbox

1. **Windows Explorer**: Start `win32-svelte` (`npm run dev`) and drag `mfc_app.wasm` into Explorer to store in the virtual filesystem and double-click to run.
2. **TypeScript Runtime**:
   ```typescript
   import { StartWasmApp } from "./samples/wasm_app";
   await StartWasmApp(160, 100, "C:\\wasm_application\\mfc_app.wasm");
   ```
