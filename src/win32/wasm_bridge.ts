import {
  kernel,
  DefWindowProc,
  DestroyWindow,
} from "./kernel.svelte";
import { type HDC, GetWindowCanvas } from "./gdi";
import { SvgMetafile, parseEmfToSvg } from "./metafile_svg";
import type { WndProc } from "./types";
import {
  WM_DESTROY,
  WM_KEYDOWN,
  WM_KEYUP,
  WM_LBUTTONDOWN,
  WM_LBUTTONUP,
  WM_CLOSE,
  WM_COMMAND,
  WS_OVERLAPPEDWINDOW,
  WS_VISIBLE,
} from "./constants";
import { S_OK, E_POINTER, E_NOINTERFACE } from "./com/types";
import { RegisterResourceBundle } from "./dialog";
import { createRegistryImports } from "./bridge/registry_imports";
import { createMultimediaImports } from "./bridge/multimedia_imports";
import { clipboardApis, systemClipboardData, systemClipboardOwner, systemClipboardOpenHwnd, systemClipboardViewers } from "./bridge/clipboard";
export { systemClipboardData, systemClipboardOwner, systemClipboardOpenHwnd, systemClipboardViewers };
import { printingApis } from "./bridge/printing";
import { paletteApis } from "./bridge/palette";
import { comApis } from "./bridge/com";
import { metafileApis, sharedEmfFiles } from "./bridge/metafile";
import { eventsThreadsApis } from "./bridge/events_threads";
import { timersDisplayApis } from "./bridge/timers_display";
import { textFontsApis } from "./bridge/text_fonts";
import { mouseWindowApis } from "./bridge/mouse_window";
import { controlsFilesApis } from "./bridge/controls_files";
import { menusResourcesApis } from "./bridge/menus_resources";
import { dialogsApis } from "./bridge/dialogs";
import { bitmapsDibsApis } from "./bridge/bitmaps_dibs";
import { commonDialogsApis } from "./bridge/common_dialogs";
import { gdiApis } from "./bridge/gdi";
import { userCoreApis } from "./bridge/user_core";

import type {
  WasmBridgeOptions,
  WasmStringLogEntry,
  WasmTableEntryInfo,
  WasmRuntimeStats,
  ClipboardViewerEntry,
  ParsedDibInfo,
} from "./bridge/types";
export type {
  WasmBridgeOptions,
  WasmStringLogEntry,
  WasmTableEntryInfo,
  WasmRuntimeStats,
  ClipboardViewerEntry,
  ParsedDibInfo,
};
import { WasmMemoryAccessor } from "./bridge/memory";
import { HandleTable } from "./bridge/handle_table";
export { WasmMemoryAccessor, HandleTable };

export const activeWasmRuntimes = new Set<Win32WasmRuntime>();



export const HANDLE_BASE = {
  OPEN_FILE: 100,
  EVENT: 1000,
  GLOBAL_ALLOC: 5000,
  METAFILE: 6000,
  COM_OBJECT: 7000,
  HDC: 8000,
  GDI: 9000,
} as const;

export class Win32WasmRuntime {
  public readonly mem = new WasmMemoryAccessor();
  private instance: WebAssembly.Instance | null = null;
  public get memory(): WebAssembly.Memory | null { return this.mem.memory; }
  public set memory(m: WebAssembly.Memory | null) { this.mem.memory = m; }
  public get table(): WebAssembly.Table | null { return this.mem.table; }
  public set table(t: WebAssembly.Table | null) { this.mem.table = t; }

  private hdcMap = new HandleTable<HDC>(HANDLE_BASE.HDC);
  public get nextHdcHandle(): number { return this.hdcMap.nextHandle; }
  public set nextHdcHandle(val: number) { this.hdcMap.nextHandle = val; }

  private gdiMap = new HandleTable<any>(HANDLE_BASE.GDI);
  public get nextGdiHandle(): number { return this.gdiMap.nextHandle; }
  public set nextGdiHandle(val: number) { this.gdiMap.nextHandle = val; }

  private comObjectMap = new HandleTable<any>(HANDLE_BASE.COM_OBJECT);
  public get nextComHandle(): number { return this.comObjectMap.nextHandle; }
  public set nextComHandle(val: number) { this.comObjectMap.nextHandle = val; }

  public get heapBumpPtr(): number { return this.mem.heapBumpPtr; }
  public set heapBumpPtr(val: number) { this.mem.heapBumpPtr = val; }

  private registeredClasses = new Map<string, WndProc>();
  private registeredClassMenuNames = new Map<string, string>();
  private registeredClassBgColors = new Map<string, string>();
  public get stringLogs(): WasmStringLogEntry[] { return this.mem.stringLogs; }
  private registeredWndProcIndices: number[] = [];
  private capturedHwnd: number | null = null;
  private cursorPos = { x: 100, y: 100 };
  private windowLongs = new Map<string, number>();
  private hdcRop2 = new Map<number, number>();
  private poePoemPtr = 0;
  private globalAllocMap = new HandleTable<{ size: number; flags: number; locked: number }>(HANDLE_BASE.GLOBAL_ALLOC);
  private _cmdLineWPtr: number | null = null;
  private openFileMap = new HandleTable<{ fileName: string; data: Uint8Array; position: number }>(HANDLE_BASE.OPEN_FILE);
  private fileDataCache = new Map<string, Uint8Array>();
  private metafileMap = new HandleTable<any>(HANDLE_BASE.METAFILE);
  public static sharedEmfFiles = sharedEmfFiles;
  private peekMessageCount = 0;
  private timerMap = new Map<number, ReturnType<typeof setInterval>>();
  private nextTimerId = 1;
  private nextEventHandle = HANDLE_BASE.EVENT;
  private eventMap = new Map<number, { manualReset: boolean; signaled: boolean }>();
  private nextThreadId = 1;
  private activeThreads = new Map<number, {
    fnIdx: number;
    arg: number;
    timerId?: ReturnType<typeof setInterval>;
    active: boolean;
    iterationCount?: number;
  }>();
  private currentThreadInfo: any = null;
  public isRunningWinMain = false;
  public hasExitedGetMessage = false;
  private gameHwnd: number | null = null;
  private isRunningGameLoop = false;
  private gameAnimFrameId: number | null = null;
  private startTime = 0;

  private mapGameKeyCode(keyCode: number): number {
    switch (keyCode) {
      case 8: return 127;  // Backspace
      case 9: return 9;    // Tab (Automap)
      case 13: return 13;  // Enter
      case 16: return 182; // Shift (Speed/Run)
      case 17: return 157; // Ctrl (Fire)
      case 18: return 184; // Alt (Strafe)
      case 27: return 27;  // Esc (Menu)
      case 32: return 32;  // Space (Open / Use)
      case 37: return 172; // Left arrow
      case 38: return 173; // Up arrow
      case 39: return 174; // Right arrow
      case 40: return 175; // Down arrow
      default:
        if (keyCode >= 65 && keyCode <= 90) return keyCode + 32; // a-z (standard DOS)
        if (keyCode >= 112 && keyCode <= 123) return keyCode + 75; // F1-F12
        return keyCode;
    }
  }

  private drawGenericScreen(ptr: number): void {
    if (!this.gameHwnd || !this.memory) return;
    const canvas = GetWindowCanvas(this.gameHwnd);
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    const screen = new Uint8ClampedArray(this.memory.buffer, ptr, 640 * 400 * 4);
    const imgData = new ImageData(screen, 640, 400);
    ctx.putImageData(imgData, 0, 0);
  }

  public handleGenericAppExit(): void {
    this.stopGameLoop();
    if (this.gameHwnd) {
      const hwnd = this.gameHwnd;
      this.gameHwnd = null;
      DestroyWindow(hwnd);
    }
  }

  public stopGameLoop(): void {
    this.isRunningGameLoop = false;
    if (this.gameAnimFrameId !== null) {
      if (typeof window !== "undefined" && typeof window.cancelAnimationFrame === "function") {
        window.cancelAnimationFrame(this.gameAnimFrameId);
      }
      this.gameAnimFrameId = null;
    }
  }

  private notifyEventWaiters(hEvent: number): void {
    for (const [, thread] of this.activeThreads) {
      if (thread.active && this.table) {
        const fn = this.table.get(thread.fnIdx);
        if (typeof fn === "function") {
          setTimeout(() => {
            if (thread.active) {
              try {
                fn(thread.arg);
              } catch (e) {
                console.error("Thread execution error:", e);
              }
            }
          }, 0);
        }
      }
    }
  }

  private normalizeMetafileName(name: string): string {
    return name.toLowerCase().replace(/\\/g, "/").split("/").pop() || name.toLowerCase();
  }

  public static registerEmf(name: string, data: Uint8Array | SvgMetafile): void {
    const norm = name.toLowerCase().replace(/\\/g, "/").split("/").pop() || name.toLowerCase();
    const metafile = data instanceof SvgMetafile ? data : parseEmfToSvg(data, norm);
    Win32WasmRuntime.sharedEmfFiles.set(norm, {
      type: "enhmetafile",
      name: norm,
      description: metafile.description,
      bounds: metafile.bounds,
      frame: metafile.frame,
      metafile,
      canvas: metafile.canvas,
      ctx: metafile.ctx,
      toSvg: (w?: number, h?: number) => metafile.toSvg(w, h),
    });
  }

  public static async preloadEmfFiles(): Promise<void> {
    const files = [
      "emf2.emf",
      "emf3.emf",
      "emf4.emf",
      "emf7.emf",
      "emf8.emf",
      "emf11.emf",
      "emf12.emf",
    ];
    if (typeof fetch === "undefined") return;
    await Promise.all(
      files.map(async (f) => {
        if (Win32WasmRuntime.sharedEmfFiles.has(f)) return;
        try {
          const resp = await fetch(`/wasm-demo/${f}`);
          if (resp.ok) {
            const buf = await resp.arrayBuffer();
            Win32WasmRuntime.registerEmf(f, new Uint8Array(buf));
          }
        } catch {
          // ignore network errors if offline
        }
      })
    );
  }

  private createSampleEmf(name: string): any {
    // If in Node environment, try reading candidate files directly
    if (typeof process !== "undefined" && process.versions?.node) {
      try {
        const fs = require("fs");
        const path = require("path");
        const candidates = [
          path.resolve(process.cwd(), "public/wasm-demo", name),
          path.resolve(process.cwd(), "harness/petzold/src/Chap18", name.replace(/\.emf$/i, ""), name),
          path.resolve(process.cwd(), "harness/petzold/src/Chap18", name.toLowerCase().replace(/\.emf$/i, ""), name.toLowerCase()),
          path.resolve(process.cwd(), name),
        ];
        for (const cand of candidates) {
          if (fs.existsSync(cand)) {
            const buf = fs.readFileSync(cand);
            const parsed = parseEmfToSvg(new Uint8Array(buf), name);
            return {
              type: "enhmetafile",
              name,
              description: parsed.description,
              bounds: parsed.bounds,
              frame: parsed.frame,
              metafile: parsed,
              canvas: parsed.canvas,
              ctx: parsed.ctx,
              toSvg: (w?: number, h?: number) => parsed.toSvg(w, h),
            };
          }
        }
      } catch {}
    }

    // Resolution-independent SVG Metafile sample
    const metafile = new SvgMetafile(
      "enhmetafile",
      { left: 0, top: 0, right: 600, bottom: 200 },
      { left: 0, top: 0, right: 15240, bottom: 5080 },
      name,
      "EMF Demo Vector Metafile"
    );

    metafile.commands.push({
      type: "rect",
      x: 10,
      y: 10,
      w: 580,
      h: 180,
      fill: "#ffffff",
      stroke: "#000000",
      strokeWidth: 2,
    });

    if (name.includes("3")) {
      metafile.commands.push({
        type: "rect",
        x: 100,
        y: 50,
        w: 100,
        h: 100,
        fill: "#0000ff",
        stroke: "#ff0000",
        strokeWidth: 2,
      });
      metafile.commands.push({
        type: "line",
        x1: 100,
        y1: 50,
        x2: 200,
        y2: 150,
        stroke: "#ff0000",
        strokeWidth: 2,
      });
      metafile.commands.push({
        type: "line",
        x1: 200,
        y1: 50,
        x2: 100,
        y2: 150,
        stroke: "#ff0000",
        strokeWidth: 2,
      });
    } else {
      for (let i = 1; i < 96; i++) {
        const x = 10 + (i * 580) / 96;
        const h = i % 16 === 0 ? 50 : i % 8 === 0 ? 35 : i % 4 === 0 ? 25 : 15;
        metafile.commands.push({
          type: "line",
          x1: x,
          y1: 10,
          x2: x,
          y2: 10 + h,
          stroke: "#000000",
          strokeWidth: 1,
        });
      }
    }

    return {
      type: "enhmetafile",
      name,
      description: metafile.description,
      bounds: metafile.bounds,
      frame: metafile.frame,
      metafile,
      canvas: metafile.canvas,
      ctx: metafile.ctx,
      toSvg: (w?: number, h?: number) => metafile.toSvg(w, h),
    };
  }

  public hInstance = 0;

  constructor(private options: WasmBridgeOptions = {}) {}

  public static getActiveRuntimes(): Win32WasmRuntime[] {
    return Array.from(activeWasmRuntimes);
  }

  public logString(api: string, ptr: number, text: string, direction: "read" | "write" = "read") {
    this.mem.logString(api, ptr, text, direction);
  }

  public readCString(ptr: number, api = "readCString"): string {
    return this.mem.readCString(ptr, api);
  }

  public writeCString(ptr: number, str: string, maxCount: number, api = "writeCString"): number {
    return this.mem.writeCString(ptr, str, maxCount, api);
  }

  public readWideString(ptr: number, api = "readWideString"): string {
    return this.mem.readWideString(ptr, api);
  }

  public writeWideString(
    ptr: number,
    str: string,
    maxCount?: number,
    api = "writeWideString",
    is32Bit = false
  ): number {
    return this.mem.writeWideString(ptr, str, maxCount, api, is32Bit);
  }

  private colorRefToRgb(colorRef: number): string {
    const r = colorRef & 0xff;
    const g = (colorRef >> 8) & 0xff;
    const b = (colorRef >> 16) & 0xff;
    return `rgb(${r},${g},${b})`;
  }

  public readGuidFromMemory(ptr: number): string {
    return this.mem.readGuidFromMemory(ptr);
  }

  private allocateMemory(size: number): number {
    return this.mem.allocateMemory(size);
  }

  public allocateWasmComProxy(instance: any): number {
    if (!this.memory || !this.table) return 0;
    const handle = ++this.nextComHandle;
    this.comObjectMap.set(handle, instance);

    const baseTableIdx = this.table.length;
    this.table.grow(3);

    // Slot 0: QueryInterface(This, riid, ppvObject)
    this.table.set(baseTableIdx, (thisPtr: number, riidPtr: number, ppvObjectPtr: number) => {
      if (!this.memory || !ppvObjectPtr) return E_POINTER;
      const view = new DataView(this.memory.buffer);
      const h = view.getUint32(thisPtr + 4, true);
      const target = this.comObjectMap.get(h);
      if (!target) return E_POINTER;

      const riidStr = this.readGuidFromMemory(riidPtr);
      const qiRes = target.QueryInterface(riidStr);
      if (qiRes.hr === S_OK && qiRes.ppv) {
        const newProxyPtr = this.allocateWasmComProxy(qiRes.ppv);
        view.setUint32(ppvObjectPtr, newProxyPtr, true);
        return S_OK;
      }
      view.setUint32(ppvObjectPtr, 0, true);
      return E_NOINTERFACE;
    });

    // Slot 1: AddRef(This)
    this.table.set(baseTableIdx + 1, (thisPtr: number) => {
      if (!this.memory) return 0;
      const view = new DataView(this.memory.buffer);
      const h = view.getUint32(thisPtr + 4, true);
      const target = this.comObjectMap.get(h);
      if (!target) return 0;
      return typeof target.AddRef === "function" ? target.AddRef() : 1;
    });

    // Slot 2: Release(This)
    this.table.set(baseTableIdx + 2, (thisPtr: number) => {
      if (!this.memory) return 0;
      const view = new DataView(this.memory.buffer);
      const h = view.getUint32(thisPtr + 4, true);
      const target = this.comObjectMap.get(h);
      if (!target) return 0;
      const count = typeof target.Release === "function" ? target.Release() : 0;
      if (count <= 0) {
        this.comObjectMap.delete(h);
      }
      return count;
    });

    // Allocate 12 bytes for vtable: 3 function pointers (indices in __indirect_function_table)
    const pVtbl = this.allocateMemory(12);
    const view = new DataView(this.memory.buffer);
    view.setUint32(pVtbl + 0, baseTableIdx, true);
    view.setUint32(pVtbl + 4, baseTableIdx + 1, true);
    view.setUint32(pVtbl + 8, baseTableIdx + 2, true);

    // Allocate 8 bytes for object instance: [pVtbl (4 bytes), handle (4 bytes)]
    const pObj = this.allocateMemory(8);
    view.setUint32(pObj + 0, pVtbl, true);
    view.setUint32(pObj + 4, handle, true);

    return pObj;
  }

  public resolveBrushColor(hbr: number): string {
    const brush = this.gdiMap.get(hbr);
    if (brush && typeof brush.color === "string") {
      return brush.color;
    }
    switch (hbr) {
      case 0:
        return "#ffffff"; // WHITE_BRUSH
      case 1:
        return "#c0c0c0"; // LTGRAY_BRUSH
      case 2:
        return "#808080"; // GRAY_BRUSH
      case 3:
        return "#404040"; // DKGRAY_BRUSH
      case 4:
        return "#000000"; // BLACK_BRUSH
      default:
        return "#ffffff";
    }
  }

  public getImportObject(): WebAssembly.Imports {
    const logWasmStub = (api: string, ...args: any[]) => {
      console.warn(`[WASM STUB] ${api}(${args.join(", ")})`);
    };

    const win32Imports: Record<string, any> = {
      ...userCoreApis(this as any, logWasmStub),

      // --- GDI APIs ---
      ...gdiApis(this as any),

        // --- COM / DCOM APIs ---
        ...comApis(this as any),

        // --- Chapter 07: Mouse Input & Window Helpers ---
        ...mouseWindowApis(this as any),

        // --- Chapter 08: Timers, Date/Time & Display DCs ---
        ...timersDisplayApis(this as any),

        // --- Chapter 09: Child Window Controls, Files & Environment ---
        ...controlsFilesApis(this as any),

        // --- Chapter 10: Menus, Accelerators & Resources ---
        ...menusResourcesApis(this as any),

        // --- Chapter 11: Dialog Boxes & Common Dialogs ---
        ...dialogsApis(this as any),

        // --- Win32 Registry APIs (Advapi32) ---
        ...createRegistryImports(this as any),

        ...commonDialogsApis(this as any),

        // --- Chapter 12: Clipboard & Global Memory ---
        ...clipboardApis(this as any),

        // --- Chapter 13: Printing & Spooler ---
        ...printingApis(this as any),

        // --- Chapter 14 & 15: Bitmaps, Bitblts & DIBs ---
        ...bitmapsDibsApis(this as any),

        // --- Chapter 16: The Palette Manager ---
        ...paletteApis(this as any),

        // --- Chapter 17: Text, Fonts, Paths, and Advanced GDI ---
        ...textFontsApis(this as any),

        // --- Chapter 18: Metafiles and Enhanced Metafiles (EMF) ---
        ...metafileApis(this as any),

...eventsThreadsApis(this as any, logWasmStub),

                // ====================================================================
        // Chapter 22 & 23: Multimedia, Winsock & WinINet
        // ====================================================================
        ...createMultimediaImports(Object.assign(this as any, { logStub: logWasmStub })),
      };

    const jsImports = {
      js_milliseconds_since_start: () => performance.now() - (this.startTime || (this.startTime = performance.now())),
      js_console_log: (ptr: number, len: number) => {
        if (this.memory) {
          const str = new TextDecoder("utf-8").decode(new Uint8Array(this.memory.buffer, ptr, len));
          this.logString("console_log", ptr, str);
        }
      },
      js_stdout: (ptr: number, len: number) => {
        if (this.memory) {
          const str = new TextDecoder("utf-8").decode(new Uint8Array(this.memory.buffer, ptr, len));
          this.logString("stdout", ptr, str);
        }
      },
      js_stderr: (ptr: number, len: number) => {
        if (this.memory) {
          const str = new TextDecoder("utf-8").decode(new Uint8Array(this.memory.buffer, ptr, len));
          this.logString("stderr", ptr, str);
          if (str.toLowerCase().includes("exit")) {
            this.handleGenericAppExit();
          }
        }
      },
      js_draw_screen: (ptr: number) => {
        this.drawGenericScreen(ptr);
      },
    };

    if (!this.memory) {
      this.memory = new WebAssembly.Memory({ initial: 108 });
    }

    return {
      win32: win32Imports,
      env: {
        ...win32Imports,
        memory: this.memory,
      },
      js: jsImports,
    };
  }

  public async instantiate(
    wasmSource: BufferSource | WebAssembly.Module
  ): Promise<WebAssembly.Instance> {
    const imports = this.getImportObject();
    let instance: WebAssembly.Instance;

    if (wasmSource instanceof WebAssembly.Module) {
      instance = await WebAssembly.instantiate(wasmSource, imports);
    } else {
      const res = await WebAssembly.instantiate(wasmSource, imports);
      instance = res.instance;
    }

    this.instance = instance;
    if (instance.exports.memory) {
      this.memory = instance.exports.memory as WebAssembly.Memory;
    }
    if (instance.exports.__indirect_function_table) {
      this.table = instance.exports.__indirect_function_table as WebAssembly.Table;
    }

    activeWasmRuntimes.add(this);

    return instance;
  }

  public destroy(): void {
    this.stopGameLoop();
    activeWasmRuntimes.delete(this);
    for (let i = systemClipboardViewers.length - 1; i >= 0; i--) {
      if (systemClipboardViewers[i].runtime === this) {
        systemClipboardViewers.splice(i, 1);
      }
    }
    this.hdcMap.clear();
    this.gdiMap.clear();
    this.comObjectMap.clear();
    this.registeredClasses.clear();
    this.globalAllocMap.clear();
    this.openFileMap.clear();
    this.poePoemPtr = 0;
    for (const [, t] of this.activeThreads) {
      t.active = false;
      if ((t as any).timerId) clearTimeout((t as any).timerId);
    }
    this.activeThreads.clear();
    for (const [, timer] of this.timerMap) {
      clearInterval(timer);
    }
    this.timerMap.clear();
    this.eventMap.clear();
  }

  public getStats(): WasmRuntimeStats {
    const memorySizeBytes = this.memory ? this.memory.buffer.byteLength : 0;
    const memoryPages = memorySizeBytes / 65536;
    const tableLength = this.table ? this.table.length : 0;
    const tableEntries: WasmTableEntryInfo[] = [];

    if (this.table) {
      for (let i = 0; i < Math.min(tableLength, 64); i++) {
        try {
          const item = this.table.get(i);
          tableEntries.push({
            index: i,
            isCallable: typeof item === "function",
          });
        } catch {
          tableEntries.push({
            index: i,
            isCallable: false,
          });
        }
      }
    }

    return {
      memorySizeBytes,
      memoryPages,
      tableLength,
      tableEntries,
      stringLogs: [...this.stringLogs],
      registeredWndProcIndices: [...this.registeredWndProcIndices],
      activeHdcCount: this.hdcMap.size,
      activeGdiObjectCount: this.gdiMap.size,
    };
  }

  public runWinMain(hInstance = 0, lpCmdLine = ""): number {
    if (!this.instance) {
      throw new Error("Wasm instance not instantiated yet");
    }

    this.hInstance = hInstance;
    if (this.options.resourceBundle && hInstance) {
      RegisterResourceBundle(this.options.resourceBundle, hInstance);
    }

    const winMain = this.instance.exports.WinMain as Function;
    if (typeof winMain === "function") {
      this.isRunningWinMain = true;
      this.hasExitedGetMessage = false;
      try {
        return winMain(hInstance, 0, 0, 5);
      } finally {
        this.isRunningWinMain = false;
        this.hasExitedGetMessage = false;
      }
    }

    const doomLoopStep = this.instance.exports.doom_loop_step as Function;
    if (typeof doomLoopStep === "function") {
      return this.runGameLoopApp(hInstance);
    }

    throw new Error("WASM module does not export WinMain or doom_loop_step function");
  }

  private runGameLoopApp(hInstance = 0): number {
    this.hInstance = hInstance;
    this.startTime = performance.now();

    const doomWndProc: WndProc = (hwnd, msg, wParam, lParam) => {
      switch (msg) {
        case WM_KEYDOWN: {
          const addEvent = this.instance?.exports.add_browser_event as Function;
          if (typeof addEvent === "function") {
            addEvent(0, this.mapGameKeyCode(wParam));
          }
          return 0;
        }
        case WM_KEYUP: {
          const addEvent = this.instance?.exports.add_browser_event as Function;
          if (typeof addEvent === "function") {
            addEvent(1, this.mapGameKeyCode(wParam));
          }
          return 0;
        }
        case WM_LBUTTONDOWN: {
          const addEvent = this.instance?.exports.add_browser_event as Function;
          if (typeof addEvent === "function") {
            addEvent(0, 157); // Ctrl (Fire)
          }
          return 0;
        }
        case WM_LBUTTONUP: {
          const addEvent = this.instance?.exports.add_browser_event as Function;
          if (typeof addEvent === "function") {
            addEvent(1, 157); // Ctrl (Fire)
          }
          return 0;
        }
        case WM_COMMAND: {
          const cmd = wParam & 0xffff;
          if (cmd === 1003 /* Exit */) {
            this.handleGenericAppExit();
          }
          return 0;
        }
        case WM_CLOSE: {
          this.stopGameLoop();
          DestroyWindow(hwnd);
          return 0;
        }
        case WM_DESTROY: {
          this.stopGameLoop();
          return 0;
        }
        default:
          return DefWindowProc(hwnd, msg, wParam, lParam);
      }
    };

    kernel.RegisterClassEx({
      className: "DOOM95",
      lpfnWndProc: doomWndProc,
    });

    const hwnd = kernel.CreateWindowEx(
      0,
      "DOOM95",
      "DOOM 95",
      WS_OVERLAPPEDWINDOW | WS_VISIBLE,
      this.options.initialX ?? 100,
      this.options.initialY ?? 50,
      656,
      468,
      null,
      null
    );

    this.gameHwnd = hwnd;
    const win = kernel.getWindow(hwnd);
    if (win) {
      if (this.options.appId) {
        win.appId = this.options.appId;
      }
      win.customProps = {
        hasCanvas: true,
        canvasWidth: 640,
        canvasHeight: 400,
        canvasStyle: "background: #000000; image-rendering: pixelated; cursor: default;",
      };
    }

    const mainFn = this.instance?.exports.main as Function;
    if (typeof mainFn === "function") {
      try {
        mainFn();
      } catch (err) {
        console.error("[WASM Game] main() error:", err);
      }
    }

    this.isRunningGameLoop = true;
    const stepFn = this.instance?.exports.doom_loop_step as Function;
    const loop = () => {
      if (!this.isRunningGameLoop) return;
      try {
        stepFn();
      } catch (err: any) {
        this.handleGenericAppExit();
        return;
      }
      if (typeof window !== "undefined" && typeof window.requestAnimationFrame === "function") {
        this.gameAnimFrameId = window.requestAnimationFrame(loop);
      }
    };

    if (typeof window !== "undefined" && typeof window.requestAnimationFrame === "function") {
      this.gameAnimFrameId = window.requestAnimationFrame(loop);
    } else {
      try {
        stepFn();
      } catch {}
    }

    return 0;
  }
}
