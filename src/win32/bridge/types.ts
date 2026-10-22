import type { ResourceBundle } from "../../rc/types";

export interface WasmBridgeOptions {
  initialX?: number;
  initialY?: number;
  initialWidth?: number;
  initialHeight?: number;
  resourceBundle?: ResourceBundle;
  appId?: string;
  enableJspi?: boolean;
}

export interface WasmStringLogEntry {
  timestamp: number;
  api: string;
  ptr: number;
  text: string;
  direction: "read" | "write";
}

export interface WasmTableEntryInfo {
  index: number;
  isCallable: boolean;
  name?: string;
}

export interface WasmRuntimeStats {
  memorySizeBytes: number;
  memoryPages: number;
  tableLength: number;
  tableEntries: WasmTableEntryInfo[];
  stringLogs: WasmStringLogEntry[];
  registeredWndProcIndices: number[];
  activeHdcCount: number;
  activeGdiObjectCount: number;
}

export interface ClipboardViewerEntry {
  runtime: any;
  hwnd: number;
}

export interface ParsedDibInfo {
  biSize: number;
  width: number;
  height: number;
  isTopDown: boolean;
  planes: number;
  bitCount: number;
  compression: number;
  numColors: number;
  palettePtr: number;
  headerSize: number;
}
