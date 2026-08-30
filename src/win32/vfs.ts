import {
  GENERIC_READ,
  GENERIC_WRITE,
  CREATE_NEW,
  CREATE_ALWAYS,
  OPEN_EXISTING,
  OPEN_ALWAYS,
  TRUNCATE_EXISTING,
  FILE_ATTRIBUTE_READONLY,
  FILE_ATTRIBUTE_HIDDEN,
  FILE_ATTRIBUTE_SYSTEM,
  FILE_ATTRIBUTE_DIRECTORY,
  FILE_ATTRIBUTE_ARCHIVE,
  FILE_ATTRIBUTE_NORMAL,
  FILE_BEGIN,
  FILE_CURRENT,
  FILE_END,
  INVALID_HANDLE_VALUE,
} from "./constants";

import type { HANDLE, WIN32_FIND_DATA, VFSFileInfo } from "./types";
import {
  SAMPLE_APP_C_SOURCE,
  WINDOWS_H_SOURCE,
  WIN32_WASM_SHIM_H_SOURCE,
  INTRIN_H_SOURCE,
  getSampleAppWasmBytes,
} from "../wasm/sample_app_wasm";
import { WASM_FILES_MANIFEST, type WasmManifestEntry } from "../wasm/wasm_files_manifest";

let cachedWasmManifest: WasmManifestEntry[] | null = null;

async function getWasmManifest(): Promise<WasmManifestEntry[]> {
  if (cachedWasmManifest !== null) return cachedWasmManifest;
  // Prefer dynamically generated public/wasm-demo/manifest.json when harness binaries are synced locally
  if (typeof process !== "undefined" && process.versions?.node) {
    try {
      const fs = await import("fs");
      const path = await import("path");
      const manifestPath = path.resolve(process.cwd(), "public/wasm-demo/manifest.json");
      if (fs.existsSync(manifestPath)) {
        const parsed = JSON.parse(fs.readFileSync(manifestPath, "utf8"));
        if (Array.isArray(parsed)) {
          cachedWasmManifest = parsed;
          return cachedWasmManifest;
        }
      }
    } catch {}
  } else if (typeof fetch !== "undefined") {
    try {
      const resp = await fetch("/wasm-demo/manifest.json");
      const ct = resp.headers.get("content-type") || "";
      if (resp.ok && !ct.includes("text/html")) {
        const parsed = await resp.json();
        if (Array.isArray(parsed)) {
          cachedWasmManifest = parsed;
          return cachedWasmManifest;
        }
      }
    } catch {}
  }
  cachedWasmManifest = WASM_FILES_MANIFEST;
  return cachedWasmManifest;
}

// --- OPFS In-Memory Shim for Node.js / Fallback Environments ---
interface MockEntry {
  kind: "file" | "directory";
  name: string;
}

class InMemoryFileHandle {
  readonly kind = "file" as const;
  name: string;
  private data: Uint8Array;
  private lastModified: number;

  constructor(name: string, initialData: Uint8Array = new Uint8Array(), modified = Date.now()) {
    this.name = name;
    this.data = initialData;
    this.lastModified = modified;
  }

  async getFile(): Promise<any> {
    const data = this.data;
    const modified = this.lastModified;
    return {
      name: this.name,
      size: data.byteLength,
      lastModified: modified,
      async arrayBuffer() {
        return data.buffer.slice(data.byteOffset, data.byteOffset + data.byteLength);
      },
      async text() {
        return new TextDecoder().decode(data);
      },
    };
  }

  async createWritable(): Promise<any> {
    const chunks: Uint8Array[] = [];
    const self = this;
    return {
      async write(chunk: any) {
        if (typeof chunk === "string") {
          chunks.push(new TextEncoder().encode(chunk));
        } else if (chunk instanceof Uint8Array) {
          chunks.push(chunk);
        } else if (chunk instanceof ArrayBuffer) {
          chunks.push(new Uint8Array(chunk));
        } else if (chunk?.data) {
          const d = chunk.data;
          if (typeof d === "string") chunks.push(new TextEncoder().encode(d));
          else if (d instanceof Uint8Array) chunks.push(d);
          else if (d instanceof ArrayBuffer) chunks.push(new Uint8Array(d));
        }
      },
      async close() {
        const totalLen = chunks.reduce((acc, c) => acc + c.length, 0);
        const merged = new Uint8Array(totalLen);
        let offset = 0;
        for (const c of chunks) {
          merged.set(c, offset);
          offset += c.length;
        }
        self.data = merged;
        self.lastModified = Date.now();
      },
    };
  }
}

class InMemoryDirectoryHandle {
  readonly kind = "directory" as const;
  name: string;
  private entriesMap = new Map<string, InMemoryDirectoryHandle | InMemoryFileHandle>();

  constructor(name: string) {
    this.name = name;
  }

  async getDirectoryHandle(name: string, options: { create?: boolean } = {}): Promise<InMemoryDirectoryHandle> {
    const entry = this.entriesMap.get(name);
    if (entry) {
      if (entry.kind !== "directory") {
        throw new Error(`Entry ${name} is a file, not a directory.`);
      }
      return entry as InMemoryDirectoryHandle;
    }
    if (options.create) {
      const dir = new InMemoryDirectoryHandle(name);
      this.entriesMap.set(name, dir);
      return dir;
    }
    throw new Error(`Directory ${name} not found.`);
  }

  async getFileHandle(name: string, options: { create?: boolean } = {}): Promise<InMemoryFileHandle> {
    const entry = this.entriesMap.get(name);
    if (entry) {
      if (entry.kind !== "file") {
        throw new Error(`Entry ${name} is a directory, not a file.`);
      }
      return entry as InMemoryFileHandle;
    }
    if (options.create) {
      const file = new InMemoryFileHandle(name);
      this.entriesMap.set(name, file);
      return file;
    }
    throw new Error(`File ${name} not found.`);
  }

  async removeEntry(name: string, _options?: { recursive?: boolean }): Promise<void> {
    if (!this.entriesMap.has(name)) {
      throw new Error(`Entry ${name} not found.`);
    }
    this.entriesMap.delete(name);
  }

  async *entries(): AsyncIterableIterator<[string, InMemoryDirectoryHandle | InMemoryFileHandle]> {
    for (const entry of this.entriesMap.entries()) {
      yield entry;
    }
  }

  async *values(): AsyncIterableIterator<InMemoryDirectoryHandle | InMemoryFileHandle> {
    for (const val of this.entriesMap.values()) {
      yield val;
    }
  }
}

// --- Active File Handle Record ---
interface FileHandleRecord {
  handle: HANDLE;
  path: string;
  fileHandle: any;
  access: number;
  position: number;
  buffer?: Uint8Array;
}

// --- Find First/Next Handle Record ---
interface FindSearchRecord {
  handle: HANDLE;
  items: WIN32_FIND_DATA[];
  index: number;
}

export type VFSChangeEvent = {
  action: "create" | "write" | "delete" | "rename" | "mkdir" | "rmdir";
  path: string;
};

export class Win32VFS {
  private rootDir: any = null;
  private isMemoryFallback = false;
  private initialized = false;
  private initPromise: Promise<void> | null = null;
  private nextHandle = 1000;
  private openFiles = new Map<HANDLE, FileHandleRecord>();
  private activeFinds = new Map<HANDLE, FindSearchRecord>();
  private changeListeners = new Set<(event: VFSChangeEvent) => void>();

  /**
   * Initializes the Origin Private File System (OPFS) or fallback mock.
   */
  async init(): Promise<void> {
    if (this.initialized) return;
    if (this.initPromise) return this.initPromise;

    this.initPromise = (async () => {
      if (
        typeof navigator !== "undefined" &&
        navigator.storage &&
        typeof navigator.storage.getDirectory === "function"
      ) {
        try {
          this.rootDir = await navigator.storage.getDirectory();
          this.isMemoryFallback = false;
        } catch (err) {
          console.warn("OPFS navigator.storage.getDirectory failed, falling back to memory shim:", err);
          this.rootDir = new InMemoryDirectoryHandle("root");
          this.isMemoryFallback = true;
        }
      } else {
        this.rootDir = new InMemoryDirectoryHandle("root");
        this.isMemoryFallback = true;
      }

      await this.seedDefaultsIfNeeded();
      this.initialized = true;
    })();

    return this.initPromise;
  }


  getBackendType(): "opfs" | "memory" {
    return this.isMemoryFallback ? "memory" : "opfs";
  }

  isInitialized(): boolean {
    return this.initialized;
  }

  /**
   * Registers a listener for filesystem changes (create, write, delete, etc.)
   */
  addChangeListener(listener: (event: VFSChangeEvent) => void): () => void {
    this.changeListeners.add(listener);
    return () => this.changeListeners.delete(listener);
  }

  notifyChange(action: VFSChangeEvent["action"], path: string): void {
    const event: VFSChangeEvent = { action, path };
    for (const listener of this.changeListeners) {
      try {
        listener(event);
      } catch (e) {
        console.error("VFS change listener error:", e);
      }
    }
  }

  /**
   * Normalizes Win32 paths such as "C:\My Documents\sample_app.c", "C:/INCLUDE", or "test.txt".
   */
  normalizePath(rawPath: string): { drive: string; parts: string[]; fullPath: string } {
    let p = rawPath.replace(/\\/g, "/").trim();
    let drive = "C";

    // Match leading drive letter (e.g., "C:", "A:", "D:")
    const driveMatch = p.match(/^([a-zA-Z]):(.*)$/);
    if (driveMatch) {
      drive = driveMatch[1].toUpperCase();
      p = driveMatch[2];
    }

    // Split segments and filter out '.' and empty parts, resolving '..'
    const rawSegments = p.split("/").filter((s) => s.length > 0 && s !== ".");
    const parts: string[] = [];
    for (const seg of rawSegments) {
      if (seg === "..") {
        if (parts.length > 0) parts.pop();
      } else {
        parts.push(seg);
      }
    }

    const fullPath = `${drive}:\\${parts.join("\\")}`;
    return { drive, parts, fullPath };
  }

  /**
   * Traverses down the OPFS directory tree starting from root down to the target parent directory handle.
   */
  private async getDirectoryHandleForParts(
    drive: string,
    dirParts: string[],
    create = false
  ): Promise<any> {
    await this.ensureInit();

    // The top-level folder inside root is the drive letter (e.g. "C", "A", "D")
    let currentDir = await this.rootDir.getDirectoryHandle(drive, { create });
    for (const part of dirParts) {
      currentDir = await currentDir.getDirectoryHandle(part, { create });
    }
    return currentDir;
  }

  private async ensureInit() {
    if (this.initialized) return;
    if (this.initPromise) {
      await this.initPromise;
    } else {
      await this.init();
    }
  }

  // --- Seed Initial Windows 98 File System ---
  private async seedDefaultsIfNeeded(): Promise<void> {
    // Default Lua example scripts (single source of truth for C:\lua\)
    const defaultLuaFiles: Record<string, string> = {
      "lua/hello.lua": `-- ========================================================
-- Sample 1: Hello Win32 & Audio
-- ========================================================
print("Starting Lua 5.3 Scripting Engine...")
print("Running inside win32-svelte on Svelte 5 + 98.css")

win32.PlaySound("Chime")

win32.MessageBox(
    "Hello from Lua 5.3 running in Windows 98!\\n\\n" ..
    "• Engine: Fengari Lua 5.3 VM\\n" ..
    "• OS Subsystem: Win32 User & GDI\\n" ..
    "• Standard libraries: math, string, table, os",
    "Lua 5.3 IDE",
    win32.MB_OK | win32.MB_ICONINFORMATION
)

local sum = 0
for i = 1, 10 do
    sum = sum + i
end
print("Computation test: Sum 1..10 is " .. sum)
print("Finished!")
`,
      "lua/gui_demo.lua": `-- ========================================================
-- Sample 2: Dynamic Win32 GUI & State
-- ========================================================
print("Creating dynamic Win32 GUI application from Lua...")

local win = win32.CreateWindow(
    "LuaDynamicApp",
    "Dynamic Lua Win32 Application",
    180, 100, 340, 210,
    win32.WS_OVERLAPPEDWINDOW | win32.WS_VISIBLE
)

local clicks = 0
local btnCounter = nil

btnCounter = win32.CreateButton("Clicks: 0", 20, 20, 140, 30, win, function(h)
    clicks = clicks + 1
    win32.SetWindowText(h, "Clicks: " .. clicks)
    win32.PlaySound("Ding")
    print("Button clicked from Lua! Total clicks:", clicks)
    if clicks == 5 then
        win32.MessageBox(win, "High five! You clicked 5 times!", "Lua Counter", win32.MB_ICONINFORMATION)
        win32.PlaySound("Tada")
    end
end)

win32.CreateButton("Show Message", 170, 20, 140, 30, win, function()
    win32.MessageBox(win, "Hello from secondary Lua button!", "Notice", win32.MB_OK)
end)

win32.CreateStatic("Edit this script, press Ctrl+S to save, and F5 to run!", 20, 70, 290, 30, win)
`,
      "lua/gdi_art.lua": `-- ========================================================
-- Sample 3: Procedural GDI Graphics & Paint
-- ========================================================
print("Registering custom GDI drawing window in Lua...")

win32.RegisterClass("LuaGdiClass", function(hwnd, msg, wp, lp)
    if msg == win32.WM_PAINT then
        local hdc = win32.BeginPaint(hwnd)
        for i = 1, 8 do
            local pen = win32.CreatePen(0, 2, string.format("#%02x%02x%02x", i * 30, 255 - i * 25, (i * 45) % 255))
            local brush = win32.CreateSolidBrush(string.format("#%02x%02x%02x", 255 - i * 28, i * 25, 200 - i * 20))
            win32.SelectObject(hdc, brush)
            win32.SelectObject(hdc, pen)
            win32.Rectangle(hdc, 15 + i*16, 15 + i*10, 290 - i*14, 180 - i*8)
            win32.Ellipse(hdc, 35 + i*12, 25 + i*8, 270 - i*12, 160 - i*8)
            win32.DeleteObject(brush)
            win32.DeleteObject(pen)
        end
        win32.SetTextColor(hdc, "#000080")
        win32.TextOut(hdc, 45, 95, "Generated Procedurally by Lua 5.3!")
        win32.EndPaint(hwnd)
        return 0
    end
    return win32.DefWindowProc(hwnd, msg, wp, lp)
end)

local win = win32.CreateWindow("LuaGdiClass", "Lua GDI Procedural Art", 240, 130, 330, 230)
win32.ShowWindow(win, win32.SW_SHOW)
win32.PlaySound("Chime")
`,
      "lua/com_demo.lua": `-- ========================================================
-- Sample 4: Win32 COM & Distributed COM (DCOM) Automation
-- ========================================================
print("========================================")
print("Win32 COM / DCOM Automation Demo")
print("========================================")

-- 1. In-process COM: Calc.Engine ({3B8A8820-2E24-11D1-A2A9-00A0C9062910})
print("\\n[1] Creating in-process COM: Calc.Engine...")
local calc = win32.CreateObject("Calc.Engine")
if calc then
    local a, b = 45, 15
    print(string.format("  • Calc.Add(%d, %d) = %s", a, b, tostring(calc:Add(a, b))))
    print(string.format("  • Calc.Subtract(%d, %d) = %s", a, b, tostring(calc:Subtract(a, b))))
    print(string.format("  • Calc.Multiply(%d, %d) = %s", a, b, tostring(calc:Multiply(a, b))))
    print(string.format("  • Calc.Divide(%d, %d) = %s", a, b, tostring(calc:Divide(a, b))))
    print(string.format("  • Calc.Eval('(12 + 8) * 5') = %s", tostring(calc:Eval("(12 + 8) * 5"))))
else
    print("  ✗ Failed to create Calc.Engine")
end

-- 2. In-process COM: Audio.Synthesizer ({7C9B9930-2E24-11D1-A2A9-00A0C9062920})
print("\\n[2] Creating in-process COM: Audio.Synthesizer...")
local audio = win32.CreateObject("Audio.Synthesizer")
if audio then
    print("  • Triggering procedural Windows 98 Tada sound effect...")
    audio:PlayTada()
    print("  ✓ Sound played via COM IDispatch invocation!")
else
    print("  ✗ Failed to create Audio.Synthesizer")
end

-- 3. In-process COM: Notepad.Document ({9D0C0040-2E24-11D1-A2A9-00A0C9062930})
print("\\n[3] Creating in-process COM: Notepad.Document...")
local doc = win32.CreateObject("Notepad.Document")
if doc then
    doc:AppendLine("--- COM Text Document Buffer ---")
    doc:AppendLine("Item 1: Win32 Automation via IDispatch")
    doc:AppendLine("Item 2: Svelte 5 + 98.css Native Windows")
    doc:AppendLine("Item 3: Distributed COM Cross-Tab RPC")
    print("  • Document line count: " .. tostring(doc:GetLineCount()))
    print("  • Document content:\\n" .. doc:GetText())
else
    print("  ✗ Failed to create Notepad.Document")
end

-- 4. Distributed COM (DCOM): Cross-Tab / Remote Object Activation
print("\\n[4] Connecting to Distributed COM (DCOM) Bus...")
print("  • Bus Endpoint: broadcast://win32-dcom-bus")
win32.CreateRemoteObject("Calc.Engine", "win32-dcom-bus", function(remoteCalc, err)
    if err then
        print("  ✗ DCOM Error: " .. tostring(err))
        return
    end
    print("  ✓ DCOM Connection established! Remote Object Exporter OID resolved.")

    -- Remote method invocation via DComProxy ORPC
    remoteCalc:Add(250, 750, function(result)
        print("  ★ DCOM ORPC Result: 250 + 750 = " .. tostring(result))
        win32.PlaySound("Chime")
        print("\\nALL COM & DCOM DEMOS COMPLETED SUCCESSFULLY! ⚡🎉")
    end)
end)
`,
      "lua/com_waveplayer.lua": `-- ========================================================
-- Sample 5: COM Automation -> Open WavePlayer & Play Synth
-- ========================================================
-- Activates the compiled C++ MFC WavePlayer WASM app via
-- Win32 COM Automation (CLSID {BF2E2260-2E24-11D1-A2A9-00A0C9062950}).
print("==============================================")
print("COM Automation: WavePlayer.Application")
print("==============================================")

local player, err = win32.CreateObject("WavePlayer.Application")
if not player then
    print("✗ Failed to activate WavePlayer.Application: " .. tostring(err))
    return
end

print("[1] Launching WavePlayer WASM via COM IDispatch:Open()...")
player:Open(200, 90, function(hwnd)
    print("  ✓ WavePlayer window opened (HWND = " .. tostring(hwnd) .. ")")

    -- Tracks: 0=Synthwave Arpeggio, 1=Win98 Ambient Pad, 2=8-Bit Chiptune, 3=440 Hz Sine
    local track = player:SelectTrack(2)
    print("[2] Selected track #" .. tostring(track) .. " (8-Bit Chiptune Lead)")

    player:ToggleVisualizer()
    print("[3] Toggled Spectrum / Oscilloscope visualizer")

    player:Play()
    print("[4] Started real-time AudioWorklet PCM playback via COM!")
    print("    (Try editing SelectTrack(0..3) or calling player:Stop()!)")
end)
`,
      "lua/com_paint.lua": `-- ========================================================
-- Sample 6: COM Automation -> Open MS Paint & Draw a Scene
-- ========================================================
-- Activates the compiled C++ MFC Windows 98 Paint WASM app via
-- Win32 COM Automation (CLSID {C03F3370-2E24-11D1-A2A9-00A0C9062960}).
print("==============================================")
print("COM Automation: Paint.Application")
print("==============================================")

local paint, err = win32.CreateObject("Paint.Application")
if not paint then
    print("✗ Failed to activate Paint.Application: " .. tostring(err))
    return
end

print("[1] Launching Windows 98 Paint WASM via COM IDispatch:Open()...")
paint:Open(110, 40, function(hwnd)
    print("  ✓ MS Paint window opened (HWND = " .. tostring(hwnd) .. ")")

    -- Palette indices: 0=Black, 4=Green, 13=Brown, 16=Red, 17=Yellow, 20=Blue, 22=Cream, 24=Sky
    print("[2] Painting sky & green meadow...")
    paint:SelectColor(24) -- Light cyan sky
    paint:FloodFill(10, 10)

    paint:SelectColor(4)  -- Dark green horizon
    paint:DrawLine(0, 220, 479, 220)
    paint:FloodFill(20, 260)

    print("[3] Drawing sun...")
    paint:SelectColor(17) -- Bright yellow
    paint:DrawEllipse(360, 25, 430, 95)
    paint:FloodFill(395, 60)

    print("[4] Drawing retro house...")
    paint:SelectColor(0)  -- Black outline
    paint:DrawRect(140, 140, 300, 240)
    paint:DrawLine(130, 140, 220, 75)
    paint:DrawLine(220, 75, 310, 140)
    paint:DrawLine(130, 140, 310, 140)

    paint:SelectColor(16) -- Bright red roof
    paint:FloodFill(220, 115)

    paint:SelectColor(22) -- Cream house walls
    paint:FloodFill(160, 180)

    paint:SelectColor(13) -- Brown door
    paint:DrawRect(202, 185, 238, 240)
    paint:FloodFill(220, 210)

    paint:SelectColor(20) -- Blue window
    paint:DrawRect(158, 165, 190, 195)
    paint:FloodFill(174, 180)

    print("  ✓ Retro house scene painted inside live MSPaint WASM via COM!")
end)
`,
    };

    const cHandle = await this.rootDir.getDirectoryHandle("C", { create: true });
    try {
      // Check if drive 'C' and 'wasm_application' already exist
      await cHandle.getDirectoryHandle("wasm_application", { create: false });
      // Ensure C:\lua exists and seed any newly added default scripts without overwriting user edits
      const luaDir = await cHandle.getDirectoryHandle("lua", { create: true });
      for (const [relPath, text] of Object.entries(defaultLuaFiles)) {
        const fileName = relPath.split("/").pop()!;
        try {
          await luaDir.getFileHandle(fileName, { create: false });
        } catch {
          const fh = await luaDir.getFileHandle(fileName, { create: true });
          const w = await fh.createWritable();
          await w.write(new TextEncoder().encode(text));
          await w.close();
        }
      }
      return; // Already initialized!
    } catch {
      // Need to seed
    }

    // Default structure and files for Drive C
    const defaultFiles: Record<string, string> = {
      "My Documents/Welcome.txt": "Welcome to win32-svelte with Origin Private File System (OPFS)!\r\n\r\n" +
        "This virtual filesystem is backed by the modern W3C Origin Private File System standard.\r\n" +
        "Features supported:\r\n" +
        "• Native Win32 File APIs (CreateFile, ReadFile, WriteFile, FindFirstFile, etc.)\r\n" +
        "• True persistent browser sandboxed storage (persists across refreshes)\r\n" +
        "• Full drag-and-drop file import from your real host computer\r\n" +
        "• File export/download back to your desktop\r\n" +
        "• Live reactive updates in Windows Explorer\r\n",
      "wasm_application/sample_app.c": SAMPLE_APP_C_SOURCE,
      "wasm_application/windows.h": WINDOWS_H_SOURCE,
      "wasm_application/include/windows.h": WINDOWS_H_SOURCE,
      "wasm_application/include/win32_wasm_shim.h": WIN32_WASM_SHIM_H_SOURCE,
      "wasm_application/include/intrin.h": INTRIN_H_SOURCE,
      ...defaultLuaFiles,
      "wasm-demo/README.txt":
        "WebAssembly Win32 Applications (wasm-demo)\r\n" +
        "==========================================\r\n\r\n" +
        "This directory lists locally built Win32 harness applications (Petzold, Wine).\r\n" +
        "Third-party sources and compiled binaries are decoupled from this repo.\r\n\r\n" +
        "To build and populate this folder locally:\r\n" +
        "  git submodule update --init\r\n" +
        "  make -C harness petzold && npm run sync:wasm\r\n\r\n" +
        "You can also drag and drop any .wasm file directly onto Explorer or the Desktop.\r\n",
    };

    const defaultDirs = [
      "My Documents",
      "wasm_application",
      "wasm_application/include",
      "wasm-demo",
      "lua",
      "Recycle Bin",
    ];

    // Helper to get or create nested directory inside C
    const getSubDir = async (dirPath: string) => {
      const parts = dirPath.split("/").filter(Boolean);
      let cur = cHandle;
      for (const p of parts) {
        cur = await cur.getDirectoryHandle(p, { create: true });
      }
      return cur;
    };

    // Helper to write file into C
    const writeToC = async (relPath: string, data: Uint8Array | string) => {
      const parts = relPath.split("/").filter(Boolean);
      const fileName = parts.pop()!;
      const dirHandle = await getSubDir(parts.join("/"));
      const fileHandle = await dirHandle.getFileHandle(fileName, { create: true });
      const writable = await fileHandle.createWritable();
      if (typeof data === "string") {
        await writable.write(new TextEncoder().encode(data));
      } else {
        await writable.write(data);
      }
      await writable.close();
    };

    // Create directories
    for (const dir of defaultDirs) {
      await getSubDir(dir);
    }

    // Write text files
    for (const [relPath, content] of Object.entries(defaultFiles)) {
      await writeToC(relPath, content);
    }

    // Write WASM application binary
    await writeToC("wasm_application/sample_app.wasm", getSampleAppWasmBytes());
  }

  // --- Win32 File APIs (kernel32.dll) ---

  /**
   * Win32 CreateFile API
   */
  async CreateFile(
    lpFileName: string,
    dwDesiredAccess: number = GENERIC_READ | GENERIC_WRITE,
    _dwShareMode: number = 0,
    _lpSecurityAttributes: any = null,
    dwCreationDisposition: number = OPEN_ALWAYS,
    _dwFlagsAndAttributes: number = FILE_ATTRIBUTE_NORMAL,
    _hTemplateFile: any = null
  ): Promise<HANDLE> {
    await this.ensureInit();

    const { drive, parts } = this.normalizePath(lpFileName);
    if (parts.length === 0) {
      return INVALID_HANDLE_VALUE;
    }

    const fileName = parts[parts.length - 1];
    const dirParts = parts.slice(0, parts.length - 1);

    try {
      const dirHandle = await this.getDirectoryHandleForParts(
        drive,
        dirParts,
        dwCreationDisposition === CREATE_ALWAYS || dwCreationDisposition === OPEN_ALWAYS
      );

      let fileHandle: any = null;
      let fileExists = false;

      try {
        fileHandle = await dirHandle.getFileHandle(fileName, { create: false });
        fileExists = true;
      } catch {
        fileExists = false;
      }

      switch (dwCreationDisposition) {
        case CREATE_NEW:
          if (fileExists) return INVALID_HANDLE_VALUE; // File already exists
          fileHandle = await dirHandle.getFileHandle(fileName, { create: true });
          break;
        case CREATE_ALWAYS:
          fileHandle = await dirHandle.getFileHandle(fileName, { create: true });
          // Truncate to 0
          {
            const writable = await fileHandle.createWritable();
            await writable.truncate?.(0);
            await writable.close();
          }
          break;
        case OPEN_EXISTING:
          if (!fileExists) return INVALID_HANDLE_VALUE; // Does not exist
          break;
        case OPEN_ALWAYS:
          if (!fileExists) {
            fileHandle = await dirHandle.getFileHandle(fileName, { create: true });
          }
          break;
        case TRUNCATE_EXISTING:
          if (!fileExists) return INVALID_HANDLE_VALUE;
          {
            const writable = await fileHandle.createWritable();
            await writable.truncate?.(0);
            await writable.close();
          }
          break;
      }

      const hFile = ++this.nextHandle;
      this.openFiles.set(hFile, {
        handle: hFile,
        path: `${drive}:\\${parts.join("\\")}`,
        fileHandle,
        access: dwDesiredAccess,
        position: 0,
      });

      this.notifyChange("create", `${drive}:\\${parts.join("\\")}`);
      return hFile;
    } catch (err) {
      console.warn(`CreateFile failed for "${lpFileName}":`, err);
      return INVALID_HANDLE_VALUE;
    }
  }

  /**
   * Win32 ReadFile API
   */
  async ReadFile(
    hFile: HANDLE,
    nNumberOfBytesToRead?: number
  ): Promise<{ bytesRead: number; buffer: Uint8Array }> {
    const record = this.openFiles.get(hFile);
    if (!record) {
      throw new Error(`Invalid file handle: ${hFile}`);
    }

    const file = await record.fileHandle.getFile();
    const arrayBuffer = await file.arrayBuffer();
    const fullBytes = new Uint8Array(arrayBuffer);

    const startPos = Math.min(record.position, fullBytes.length);
    const readLen = nNumberOfBytesToRead !== undefined
      ? Math.min(nNumberOfBytesToRead, fullBytes.length - startPos)
      : fullBytes.length - startPos;

    const slice = fullBytes.slice(startPos, startPos + readLen);
    record.position += slice.length;

    return {
      bytesRead: slice.length,
      buffer: slice,
    };
  }

  /**
   * Win32 WriteFile API
   */
  async WriteFile(
    hFile: HANDLE,
    data: Uint8Array | string
  ): Promise<{ bytesWritten: number }> {
    const record = this.openFiles.get(hFile);
    if (!record) {
      throw new Error(`Invalid file handle: ${hFile}`);
    }

    const bytes = typeof data === "string" ? new TextEncoder().encode(data) : data;
    const file = await record.fileHandle.getFile();
    const oldBuffer = new Uint8Array(await file.arrayBuffer());

    // Merge old buffer with new bytes at current position
    const newLen = Math.max(oldBuffer.length, record.position + bytes.length);
    const merged = new Uint8Array(newLen);
    merged.set(oldBuffer, 0);
    merged.set(bytes, record.position);

    const writable = await record.fileHandle.createWritable();
    await writable.write(merged);
    await writable.close();

    record.position += bytes.length;
    this.notifyChange("write", record.path);

    return { bytesWritten: bytes.length };
  }

  /**
   * Win32 SetFilePointer API
   */
  async SetFilePointer(
    hFile: HANDLE,
    lDistanceToMove: number,
    dwMoveMethod: number = FILE_BEGIN
  ): Promise<number> {
    const record = this.openFiles.get(hFile);
    if (!record) return -1;

    const file = await record.fileHandle.getFile();
    const size = file.size;

    let newPos = record.position;
    switch (dwMoveMethod) {
      case FILE_BEGIN:
        newPos = lDistanceToMove;
        break;
      case FILE_CURRENT:
        newPos = record.position + lDistanceToMove;
        break;
      case FILE_END:
        newPos = size + lDistanceToMove;
        break;
    }

    newPos = Math.max(0, newPos);
    record.position = newPos;
    return newPos;
  }

  /**
   * Win32 GetFileSize API
   */
  async GetFileSize(hFile: HANDLE): Promise<number> {
    const record = this.openFiles.get(hFile);
    if (!record) return -1;

    const file = await record.fileHandle.getFile();
    return file.size;
  }

  /**
   * Win32 CloseHandle API
   */
  async CloseHandle(hObject: HANDLE): Promise<boolean> {
    if (this.openFiles.has(hObject)) {
      this.openFiles.delete(hObject);
      return true;
    }
    if (this.activeFinds.has(hObject)) {
      this.activeFinds.delete(hObject);
      return true;
    }
    return false;
  }

  /**
   * Win32 CreateDirectory API
   */
  async CreateDirectory(lpPathName: string): Promise<boolean> {
    await this.ensureInit();
    const { drive, parts } = this.normalizePath(lpPathName);
    try {
      await this.getDirectoryHandleForParts(drive, parts, true);
      this.notifyChange("mkdir", `${drive}:\\${parts.join("\\")}`);
      return true;
    } catch (err) {
      console.warn(`CreateDirectory failed for "${lpPathName}":`, err);
      return false;
    }
  }

  /**
   * Win32 RemoveDirectory API
   */
  async RemoveDirectory(lpPathName: string, recursive = false): Promise<boolean> {
    await this.ensureInit();
    const { drive, parts } = this.normalizePath(lpPathName);
    if (parts.length === 0) return false;

    const targetName = parts[parts.length - 1];
    const parentParts = parts.slice(0, parts.length - 1);

    try {
      const parentHandle = await this.getDirectoryHandleForParts(drive, parentParts, false);
      await parentHandle.removeEntry(targetName, { recursive });
      this.notifyChange("rmdir", `${drive}:\\${parts.join("\\")}`);
      return true;
    } catch (err) {
      console.warn(`RemoveDirectory failed for "${lpPathName}":`, err);
      return false;
    }
  }

  /**
   * Win32 DeleteFile API
   */
  async DeleteFile(lpFileName: string): Promise<boolean> {
    await this.ensureInit();
    const { drive, parts } = this.normalizePath(lpFileName);
    if (parts.length === 0) return false;

    const targetName = parts[parts.length - 1];
    const parentParts = parts.slice(0, parts.length - 1);

    try {
      const parentHandle = await this.getDirectoryHandleForParts(drive, parentParts, false);
      await parentHandle.removeEntry(targetName, { recursive: false });
      this.notifyChange("delete", `${drive}:\\${parts.join("\\")}`);
      return true;
    } catch (err) {
      console.warn(`DeleteFile failed for "${lpFileName}":`, err);
      return false;
    }
  }

  /**
   * Win32 MoveFile API (Rename / Relocate)
   */
  async MoveFile(lpExistingFileName: string, lpNewFileName: string): Promise<boolean> {
    await this.ensureInit();
    try {
      const content = await this.readBinaryFile(lpExistingFileName);
      const writeOk = await this.writeBinaryFile(lpNewFileName, content);
      if (writeOk) {
        await this.DeleteFile(lpExistingFileName);
        this.notifyChange("rename", lpNewFileName);
        return true;
      }
      return false;
    } catch (err) {
      console.warn(`MoveFile failed from "${lpExistingFileName}" to "${lpNewFileName}":`, err);
      return false;
    }
  }

  /**
   * Win32 CopyFile API
   */
  async CopyFile(
    lpExistingFileName: string,
    lpNewFileName: string,
    bFailIfExists = false
  ): Promise<boolean> {
    await this.ensureInit();
    if (bFailIfExists && (await this.FileExists(lpNewFileName))) {
      return false;
    }
    try {
      const content = await this.readBinaryFile(lpExistingFileName);
      return await this.writeBinaryFile(lpNewFileName, content);
    } catch {
      return false;
    }
  }

  /**
   * Win32 FindFirstFile API
   */
  async FindFirstFile(
    lpFileName: string
  ): Promise<{ handle: HANDLE; findData: WIN32_FIND_DATA | null }> {
    await this.ensureInit();
    const { drive, parts } = this.normalizePath(lpFileName);

    let searchPattern = "*";
    let dirParts = parts;

    if (parts.length > 0) {
      const last = parts[parts.length - 1];
      if (last.includes("*") || last.includes("?")) {
        searchPattern = last;
        dirParts = parts.slice(0, parts.length - 1);
      }
    }

    try {
      const entries = await this.getDirectoryEntriesInternal(drive, dirParts);
      const matches: WIN32_FIND_DATA[] = [];

      // Convert searchPattern (e.g. "*.txt", "*", "WIN*") to RegExp
      const regexPattern = new RegExp(
        "^" +
          searchPattern
            .replace(/\./g, "\\.")
            .replace(/\*/g, ".*")
            .replace(/\?/g, ".") +
          "$",
        "i"
      );

      for (const entry of entries) {
        if (regexPattern.test(entry.name)) {
          matches.push({
            dwFileAttributes: entry.attributes,
            cFileName: entry.name,
            nFileSizeHigh: 0,
            nFileSizeLow: entry.size,
            ftCreationTime: entry.modified,
            ftLastWriteTime: entry.modified,
          });
        }
      }

      if (matches.length === 0) {
        return { handle: INVALID_HANDLE_VALUE, findData: null };
      }

      const hFind = ++this.nextHandle;
      this.activeFinds.set(hFind, {
        handle: hFind,
        items: matches,
        index: 1, // first item returned immediately
      });

      return { handle: hFind, findData: matches[0] };
    } catch {
      return { handle: INVALID_HANDLE_VALUE, findData: null };
    }
  }

  /**
   * Win32 FindNextFile API
   */
  async FindNextFile(hFindFile: HANDLE): Promise<WIN32_FIND_DATA | null> {
    const record = this.activeFinds.get(hFindFile);
    if (!record) return null;

    if (record.index < record.items.length) {
      const item = record.items[record.index];
      record.index++;
      return item;
    }
    return null;
  }

  /**
   * Win32 FindClose API
   */
  async FindClose(hFindFile: HANDLE): Promise<boolean> {
    return this.CloseHandle(hFindFile);
  }

  /**
   * Win32 GetFileAttributes API
   */
  async GetFileAttributes(lpFileName: string): Promise<number> {
    await this.ensureInit();
    const { drive, parts } = this.normalizePath(lpFileName);
    if (parts.length === 0) {
      return FILE_ATTRIBUTE_DIRECTORY;
    }

    if (drive === "C" && parts.length === 1 && parts[0].toLowerCase() === "wasm-demo") {
      return FILE_ATTRIBUTE_DIRECTORY;
    }
    if (drive === "C" && parts.length === 2 && parts[0].toLowerCase() === "wasm-demo") {
      const fileName = parts[1].toLowerCase();
      const manifest = await getWasmManifest();
      if (manifest.some((e) => e.name.toLowerCase() === fileName)) {
        return FILE_ATTRIBUTE_READONLY | FILE_ATTRIBUTE_ARCHIVE;
      }
    }

    const name = parts[parts.length - 1];
    const parentParts = parts.slice(0, parts.length - 1);

    try {
      const parentDir = await this.getDirectoryHandleForParts(drive, parentParts, false);

      // Try as directory
      try {
        await parentDir.getDirectoryHandle(name, { create: false });
        return FILE_ATTRIBUTE_DIRECTORY;
      } catch {
        // Try as file
        await parentDir.getFileHandle(name, { create: false });
        return FILE_ATTRIBUTE_NORMAL;
      }
    } catch {
      return -1; // INVALID_FILE_ATTRIBUTES
    }
  }

  /**
   * Returns list of configured drive letters (e.g., ["A:", "C:", "D:"])
   */
  GetLogicalDrives(): string[] {
    return ["A:", "C:", "D:"];
  }

  // --- High-Level Convenience Methods ---

  async FileExists(filePath: string): Promise<boolean> {
    const { drive, parts } = this.normalizePath(filePath);
    if (drive === "C" && parts.length === 2 && parts[0].toLowerCase() === "wasm-demo") {
      const fileName = parts[1].toLowerCase();
      const manifest = await getWasmManifest();
      if (manifest.some((e) => e.name.toLowerCase() === fileName)) {
        return true;
      }
    }
    const attr = await this.GetFileAttributes(filePath);
    return attr !== -1 && (attr & FILE_ATTRIBUTE_DIRECTORY) === 0;
  }

  async DirectoryExists(dirPath: string): Promise<boolean> {
    const attr = await this.GetFileAttributes(dirPath);
    return attr !== -1 && (attr & FILE_ATTRIBUTE_DIRECTORY) !== 0;
  }

  async readTextFile(filePath: string): Promise<string> {
    const hFile = await this.CreateFile(filePath, GENERIC_READ, 0, null, OPEN_EXISTING);
    if (hFile === INVALID_HANDLE_VALUE) {
      throw new Error(`Cannot open file for reading: ${filePath}`);
    }
    try {
      const { buffer } = await this.ReadFile(hFile);
      return new TextDecoder().decode(buffer);
    } finally {
      await this.CloseHandle(hFile);
    }
  }

  async writeTextFile(filePath: string, content: string): Promise<boolean> {
    const hFile = await this.CreateFile(filePath, GENERIC_WRITE, 0, null, CREATE_ALWAYS);
    if (hFile === INVALID_HANDLE_VALUE) return false;
    try {
      await this.WriteFile(hFile, content);
      return true;
    } finally {
      await this.CloseHandle(hFile);
    }
  }

  async readBinaryFile(filePath: string): Promise<Uint8Array> {
    const { drive, parts } = this.normalizePath(filePath);

    // Try normal OPFS CreateFile first
    try {
      const hFile = await this.CreateFile(filePath, GENERIC_READ, 0, null, OPEN_EXISTING);
      if (hFile !== INVALID_HANDLE_VALUE) {
        try {
          const { buffer } = await this.ReadFile(hFile);
          if (buffer && buffer.length > 0) {
            return buffer;
          }
        } finally {
          await this.CloseHandle(hFile);
        }
      }
    } catch {
      // Fallback
    }

    // Special handling for C:\wasm-demo\<file>
    if (drive === "C" && parts.length === 2 && parts[0].toLowerCase() === "wasm-demo") {
      const fileName = parts[1];
      if (typeof fetch !== "undefined") {
        const resp = await fetch(`/wasm-demo/${fileName}`);
        if (resp.ok) {
          const contentType = resp.headers.get("content-type") || "";
          if (!contentType.includes("text/html")) {
            const buf = await resp.arrayBuffer();
            const bytes = new Uint8Array(buf);
            const lower = fileName.toLowerCase();
            if (
              bytes.length >= 4 &&
              bytes[0] === 0x00 &&
              bytes[1] === 0x61 &&
              bytes[2] === 0x73 &&
              bytes[3] === 0x6d
            ) {
              return bytes;
            }
            if (lower.endsWith(".emf") || lower.endsWith(".wmf") || lower.endsWith(".bmp") || lower.endsWith(".bin")) {
              return bytes;
            }
          }
        }
      }
    }

    throw new Error(`Cannot open file for reading: ${filePath}`);
  }

  async writeBinaryFile(filePath: string, content: Uint8Array): Promise<boolean> {
    const hFile = await this.CreateFile(filePath, GENERIC_WRITE, 0, null, CREATE_ALWAYS);
    if (hFile === INVALID_HANDLE_VALUE) return false;
    try {
      await this.WriteFile(hFile, content);
      return true;
    } finally {
      await this.CloseHandle(hFile);
    }
  }

  /**
   * Lists all directory entries for Explorer views.
   */
  async getDirectoryEntries(dirPath: string): Promise<VFSFileInfo[]> {
    await this.ensureInit();
    const { drive, parts } = this.normalizePath(dirPath);
    return this.getDirectoryEntriesInternal(drive, parts);
  }

  private async getDirectoryEntriesInternal(
    drive: string,
    dirParts: string[]
  ): Promise<VFSFileInfo[]> {
    const results: VFSFileInfo[] = [];
    const basePath = `${drive}:\\${dirParts.join("\\")}${dirParts.length > 0 ? "\\" : ""}`;

    try {
      const dirHandle = await this.getDirectoryHandleForParts(drive, dirParts, false);
      for await (const [name, handle] of dirHandle.entries()) {
        if (handle.kind === "directory") {
          results.push({
            name,
            path: `${basePath}${name}`,
            isDirectory: true,
            size: 0,
            modified: Date.now(),
            attributes: FILE_ATTRIBUTE_DIRECTORY,
            icon: "📁",
            typeDesc: "File Folder",
          });
        } else if (handle.kind === "file") {
          const file = await handle.getFile();
          const ext = name.includes(".") ? name.split(".").pop()?.toUpperCase() || "" : "";
          results.push({
            name,
            path: `${basePath}${name}`,
            isDirectory: false,
            size: file.size,
            modified: file.lastModified || Date.now(),
            attributes: FILE_ATTRIBUTE_ARCHIVE,
            icon: this.getIconForExt(ext),
            typeDesc: this.getTypeDescForExt(ext),
          });
        }
      }
    } catch (err) {
      // If C:\wasm-demo does not exist in OPFS yet, we still populate it virtually
      if (!(drive === "C" && dirParts.length === 1 && dirParts[0].toLowerCase() === "wasm-demo")) {
        throw err;
      }
    }

    // Virtual directory support for C:\wasm-demo
    if (drive === "C" && dirParts.length === 1 && dirParts[0].toLowerCase() === "wasm-demo") {
      const manifest = await getWasmManifest();
      for (const entry of manifest) {
        if (!results.some((r) => r.name.toLowerCase() === entry.name.toLowerCase())) {
          const lower = entry.name.toLowerCase();
          const isEmf = lower.endsWith(".emf");
          const isWmf = lower.endsWith(".wmf");
          const icon = isEmf || isWmf ? "🖼️" : "⚡";
          const typeDesc = isEmf
            ? `Enhanced Metafile (${entry.chapter})`
            : isWmf
              ? `Windows Metafile (${entry.chapter})`
              : `WebAssembly App (${entry.chapter})`;
          results.push({
            name: entry.name,
            path: `C:\\wasm-demo\\${entry.name}`,
            isDirectory: false,
            size: entry.size,
            modified: Date.now(),
            attributes: FILE_ATTRIBUTE_READONLY | FILE_ATTRIBUTE_ARCHIVE,
            icon,
            typeDesc,
          });
        }
      }
    } else if (drive === "C" && dirParts.length === 0) {
      if (!results.some((r) => r.name.toLowerCase() === "wasm-demo")) {
        results.push({
          name: "wasm-demo",
          path: "C:\\wasm-demo",
          isDirectory: true,
          size: 0,
          modified: Date.now(),
          attributes: FILE_ATTRIBUTE_DIRECTORY,
          icon: "📁",
          typeDesc: "File Folder",
        });
      }
    }

    // Sort: directories first, then alphabetical
    results.sort((a, b) => {
      if (a.isDirectory && !b.isDirectory) return -1;
      if (!a.isDirectory && b.isDirectory) return 1;
      return a.name.localeCompare(b.name);
    });

    return results;
  }

  private getIconForExt(ext: string): string {
    switch (ext) {
      case "EXE":
        return "🗂️";
      case "WASM":
        return "⚡";
      case "BAT":
      case "COM":
        return "📟";
      case "SYS":
      case "INI":
      case "INF":
        return "⚙️";
      case "TXT":
      case "DOC":
      case "LOG":
        return "📄";
      case "BMP":
      case "ICO":
      case "PNG":
      case "JPG":
        return "🎨";
      case "EMF":
      case "WMF":
        return "🖼️";
      case "WAV":
      case "MID":
        return "🎵";
      case "LUA":
        return "🌙";
      default:
        return "📄";
    }
  }

  private getTypeDescForExt(ext: string): string {
    switch (ext) {
      case "EXE":
        return "Application";
      case "WASM":
        return "WebAssembly Application";
      case "BAT":
        return "MS-DOS Batch File";
      case "COM":
        return "MS-DOS Application";
      case "SYS":
        return "System file";
      case "INI":
        return "Configuration Settings";
      case "INF":
        return "Setup Information";
      case "TXT":
        return "Text Document";
      case "DOC":
        return "WordPad Document";
      case "LOG":
        return "Text Document";
      case "BMP":
        return "Bitmap Image";
      case "EMF":
        return "Enhanced Metafile Vector Image";
      case "WMF":
        return "Windows Metafile Vector Image";
      case "LUA":
        return "Lua 5.3 Script";
      default:
        return ext ? `${ext} File` : "File";
    }
  }

  /**
   * Triggers a browser download to export a virtual file directly to the user's host OS desktop.
   */
  async exportFileToHost(filePath: string): Promise<void> {
    const data = await this.readBinaryFile(filePath);
    const { parts } = this.normalizePath(filePath);
    const fileName = parts.length > 0 ? parts[parts.length - 1] : "export.bin";

    if (typeof document !== "undefined") {
      const blob = new Blob([data.buffer as ArrayBuffer], { type: "application/octet-stream" });
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = fileName;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      URL.revokeObjectURL(url);
    }
  }

  /**
   * Imports a file dropped from the host OS into a virtual directory.
   */
  async importFileFromHost(
    destDir: string,
    name: string,
    content: Uint8Array | string
  ): Promise<string> {
    const { fullPath } = this.normalizePath(`${destDir}\\${name}`);
    if (typeof content === "string") {
      await this.writeTextFile(fullPath, content);
    } else {
      await this.writeBinaryFile(fullPath, content);
    }
    return fullPath;
  }
}

// Global VFS Singleton
export const vfs = new Win32VFS();
