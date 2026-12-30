# 🧪 Simple Win32 C WebAssembly Application

This directory contains a minimal C project with a `Makefile` (including `../../mk/wasm.mk`) that compiles a native Win32 C application to **WebAssembly (`wasm32-wasi` + `wasi-libc` + MinGW-w64 headers)** for execution inside **`win32-svelte`**.

---

## 📁 Project Structure

```
examples/simple_c_app/
├── Makefile       # Cross-compiler build automation (Zig CC / Clang)
├── main.c         # Pure C99 Win32 application source code
└── README.md      # Documentation and instructions
```

---

## ⚡ Features Demonstrated

- **Compact WASI Reactor Binary**: Compiled with Zig `wasi-libc` + MinGW-w64 Win32 headers; stripped binary size is only **~3.2 KB**.
- **Standard Win32 Boilerplate**:
  - `WNDCLASSEX` registration via `RegisterClassEx`.
  - Top-level window creation with `CreateWindowEx`.
  - Child control hierarchy (`STATIC`, `BUTTON`).
- **Interactive Message Handling (`WndProc`)**:
  - `WM_CREATE`: Instantiates child buttons and labels; starts a real-time animation timer.
  - `WM_COMMAND`: Handles button clicks (`LOWORD(wParam)`), formats dynamic strings without libc, and updates control labels with `SetWindowText`.
  - `WM_TIMER`: 30 FPS tick updates for real-time procedural animations.
  - `WM_PAINT`: GDI 2D graphics rendering with `BeginPaint`, `FillRect`, `CreateSolidBrush`, `CreatePen`, `SelectObject`, `Rectangle`, `Ellipse`, `TextOut`, and `EndPaint`.
  - `WM_DESTROY`: Clean timer teardown (`KillTimer`) and message loop exit (`PostQuitMessage`).
- **Win32 System Integration**:
  - Message dialogs via `MessageBox`.
  - Synthesized sound effects via `MessageBeep`.

---

## 🛠️ Prerequisites

To compile the application, you need:

1. **GNU Make** (available on Linux, macOS, and Windows via MSYS2/WSL)
2. A C compiler with WebAssembly target support:
   - **[Zig](https://ziglang.org/)** (`zig cc`) – **Recommended** (includes built-in Clang/LLVM cross-compiler out of the box)
   - *or* **LLVM / Clang** (`clang` with `lld`)

---

## 🚀 Building with `make`

Run `make` inside this directory:

```bash
make
```

Output:
```
zig cc -target wasm32-wasi -mexec-model=reactor -fms-extensions -include ../../include/win32_wasm_shim.h -I../../include -isystem <zig>/libc/include/any-windows-any -Os -Wall main.c -Wl,--strip-debug -Wl,--export=WinMain -Wl,--export-table -Wl,--import-symbols -o simple_app.wasm
Built simple_app.wasm successfully!
```

### Available Make Targets

| Target | Description |
|---|---|
| `make` or `make build` | Compiles `main.c` into `simple_app.wasm` |
| `make clean` | Removes generated `simple_app.wasm` binary |
| `make copy-to-public` | Copies `simple_app.wasm` and `main.c` to `../../public/wasm/` |
| `make help` | Displays available targets and detected compiler |

### Customizing the Compiler or Flags

You can override flags directly on the command line:

```bash
# Enable debug symbols
make CFLAGS="$(WASM_CFLAGS) -g -O0"
```

---

## 🔍 Linker and Compiler Flags Explained

| Flag | Purpose |
|---|---|
| `-target wasm32-wasi` | Compiles for 32-bit WebAssembly using Zig's bundled `wasi-libc`. |
| `-mexec-model=reactor` | Builds a reactor module so the host can keep invoking `WndProc` callbacks after `WinMain`. |
| `-include ../../include/win32_wasm_shim.h` | Adapts Zig's MinGW-w64 Win32 headers for `wasm32-wasi`. |
| `-Wl,--export=WinMain` | Exports `WinMain` as a WebAssembly function export so the browser runtime can invoke it. |
| `-Wl,--export-table` | Exports `__indirect_function_table`, enabling the TypeScript kernel to dispatch window messages to the C `WndProc` function pointer. |
| `-Wl,--import-symbols` | Emits unresolved Win32 calls as WASM imports resolved by `wasm_bridge.ts`. |

---

## 🏃 Running in the Browser Sandbox

Once built, you can run `simple_app.wasm` in `win32-svelte` using several methods:

### 1. Drag & Drop into Windows Explorer
Start the web app (`npm run dev`) and open **Windows Explorer**. Drag `simple_app.wasm` from your local file manager directly into the Explorer window. The file will be stored in the virtual filesystem (OPFS) and can be executed with a double-click!

### 2. Programmatic Launch via TypeScript
You can launch the compiled `.wasm` file using the runtime bridge in your TypeScript code:

```typescript
import { StartWasmApp } from "./samples/wasm_app";

// Launch directly from virtual filesystem path
await StartWasmApp(160, 120, "C:\\wasm_application\\simple_app.wasm");
```

### 3. Direct Instantiation via Bytecode
If loading from a `Uint8Array` or network fetch:

```typescript
import { Win32WasmRuntime } from "./win32/wasm_bridge";

const response = await fetch("/wasm/simple_app.wasm");
const wasmBytes = await response.arrayBuffer();

const runtime = new Win32WasmRuntime();
await runtime.instantiate(wasmBytes);
runtime.runWinMain();
```
