import type { WasmMemoryAccessor } from "./memory";
import type { HandleTable } from "./handle_table";
import type { WasmBridgeOptions } from "./types";
import type { HDC } from "../gdi";
import type { WndProc } from "../types";

export interface BridgeContext {
  mem: WasmMemoryAccessor;
  memory: WebAssembly.Memory | null;
  table: WebAssembly.Table | null;
  options: WasmBridgeOptions;

  hdcMap: HandleTable<HDC>;
  gdiMap: HandleTable<any>;
  comObjectMap: HandleTable<any>;
  metafileMap: HandleTable<any>;
  dropMap: HandleTable<any>;
  accelMap: HandleTable<any>;
  globalAllocMap: HandleTable<{ size: number; flags: number; locked: number }>;
  openFileMap: HandleTable<{
    fileName: string;
    data: Uint8Array;
    length: number;
    position: number;
    dirty?: boolean;
  }>;
  ownedTopLevelHwnds: Set<number>;

  registeredClasses: Map<string, WndProc>;
  registeredClassMenuNames: Map<string, string>;
  registeredClassBgColors: Map<string, string>;
  classAtoms: Map<number, string>;
  cbtHooks: Array<{ id: number; fnIdx: number }>;
  currentDir: string;
  vfsDirCache: Map<string, Array<{ name: string; isDirectory: boolean; size: number; modified: number }>>;
  registeredWndProcIndices: number[];
  windowLongs: Map<string, number>;
  hdcRop2: Map<number, number>;
  fileDataCache: Map<string, Uint8Array>;
  keyStates: Map<number, number>;
  subclasses: Map<number, Array<{ pfn: number; uId: number; dwRefData: number; prevWndProc: WndProc }>>;
  lastError: number;
  cursorPos: { x: number; y: number };
  capturedHwnd: number | null;
  timerMap: Map<number, any>;
  nextTimerId: number;
  eventMap: Map<number, { manualReset: boolean; signaled: boolean }>;
  nextEventHandle: number;
  activeThreads: Map<number, any>;
  nextThreadId: number;
  currentThreadInfo: any;
  gameHwnd: number | null;
  hInstance: number;
  isRunningGameLoop: boolean;
  isRunningWinMain: boolean;
  hasExitedGetMessage: boolean;
  jspiEnabled: boolean;
  dialogResolvers: Map<number, (result: number) => void>;
  startTime: number;
  poePoemPtr: number;
  _cmdLineWPtr: number | null;
  peekMessageCount: number;

  invokeWasmCallback(fnIdx: number, ...args: number[]): number;

  logString(api: string, ptr: number, text: string, direction?: "read" | "write"): void;
  readCString(ptr: number, api?: string): string;
  writeCString(ptr: number, str: string, maxCount: number, api?: string): number;
  readWideString(ptr: number, api?: string): string;
  writeWideString(ptr: number, str: string, maxCount?: number, api?: string, is32Bit?: boolean): number;
  readGuidFromMemory(ptr: number): string;
  allocateMemory(size: number): number;
  colorRefToRgb(colorRef: number): string;
  resolveBrushColor(hbr: number): string;
  allocateWasmComProxy(instance: any): number;
  normalizeMetafileName(name: string): string;
  createSampleEmf(name: string): any;
  notifyEventWaiters(hEvent: number): void;
  logWasmStub(api: string, ...args: any[]): void;
  nextHdcHandle: number;
  nextGdiHandle: number;
  nextComHandle: number;
  drawGenericScreen(ptr: number): void;
  handleGenericAppExit(): void;
  stopGameLoop(): void;
  destroy(): void;
  runWinMain(nCmdShow?: number): number;
}
