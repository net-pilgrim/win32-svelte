import type { WasmStringLogEntry } from "./types";

export class WasmMemoryAccessor {
  public memory: WebAssembly.Memory | null = null;
  public table: WebAssembly.Table | null = null;
  public stringLogs: WasmStringLogEntry[] = [];
  public heapBumpPtr = 0;
  private heapBumpLimit = 0;
  private guestMalloc: ((size: number) => number) | null = null;

  private cachedView: DataView | null = null;
  private cachedBuffer: ArrayBuffer | null = null;

  public init(memory: WebAssembly.Memory, table?: WebAssembly.Table | null): void {
    this.memory = memory;
    this.table = table ?? null;
    this.heapBumpPtr = 0;
    this.heapBumpLimit = 0;
    this.guestMalloc = null;
    this.cachedView = null;
    this.cachedBuffer = null;
  }

  public setGuestAllocator(mallocFn: ((size: number) => number) | null): void {
    this.guestMalloc = mallocFn;
  }

  public reset(): void {
    this.memory = null;
    this.table = null;
    this.stringLogs = [];
    this.heapBumpPtr = 0;
    this.heapBumpLimit = 0;
    this.guestMalloc = null;
    this.cachedView = null;
    this.cachedBuffer = null;
  }

  public get view(): DataView {
    if (!this.memory) {
      throw new Error("WasmMemoryAccessor: memory is not initialized");
    }
    if (!this.cachedView || this.cachedBuffer !== this.memory.buffer) {
      this.cachedBuffer = this.memory.buffer;
      this.cachedView = new DataView(this.memory.buffer);
    }
    return this.cachedView;
  }

  public get u8(): Uint8Array {
    if (!this.memory) {
      throw new Error("WasmMemoryAccessor: memory is not initialized");
    }
    return new Uint8Array(this.memory.buffer);
  }

  public getView(offset = 0, length?: number): DataView {
    if (!this.memory) {
      throw new Error("WasmMemoryAccessor: memory is not initialized");
    }
    return new DataView(this.memory.buffer, offset, length);
  }

  public getU8(offset = 0, length?: number): Uint8Array {
    if (!this.memory) {
      throw new Error("WasmMemoryAccessor: memory is not initialized");
    }
    return new Uint8Array(this.memory.buffer, offset, length);
  }

  public getUint8(ptr: number): number {
    return this.view.getUint8(ptr);
  }

  public setUint8(ptr: number, val: number): void {
    this.view.setUint8(ptr, val);
  }

  public getUint16(ptr: number, littleEndian = true): number {
    return this.view.getUint16(ptr, littleEndian);
  }

  public setUint16(ptr: number, val: number, littleEndian = true): void {
    this.view.setUint16(ptr, val, littleEndian);
  }

  public getInt32(ptr: number, littleEndian = true): number {
    return this.view.getInt32(ptr, littleEndian);
  }

  public setInt32(ptr: number, val: number, littleEndian = true): void {
    this.view.setInt32(ptr, val, littleEndian);
  }

  public getUint32(ptr: number, littleEndian = true): number {
    return this.view.getUint32(ptr, littleEndian);
  }

  public setUint32(ptr: number, val: number, littleEndian = true): void {
    this.view.setUint32(ptr, val, littleEndian);
  }

  public logString(
    api: string,
    ptr: number,
    text: string,
    direction: "read" | "write" = "read"
  ): void {
    this.stringLogs.push({
      timestamp: Date.now(),
      api,
      ptr,
      text,
      direction,
    });
    if (this.stringLogs.length > 100) {
      this.stringLogs.shift();
    }
  }

  public readCString(ptr: number, api = "readCString"): string {
    if (!ptr || !this.memory) return "";
    const bytes = new Uint8Array(this.memory.buffer);
    let str = "";
    let i = ptr;
    while (i < bytes.length && bytes[i] !== 0) {
      str += String.fromCharCode(bytes[i]);
      i++;
    }
    this.logString(api, ptr, str, "read");
    return str;
  }

  public writeCString(
    ptr: number,
    str: string,
    maxCount: number,
    api = "writeCString"
  ): number {
    if (!ptr || !this.memory || maxCount <= 0) return 0;
    const bytes = new Uint8Array(this.memory.buffer);
    const toWrite = Math.min(str.length, maxCount - 1);
    for (let i = 0; i < toWrite; i++) {
      bytes[ptr + i] = str.charCodeAt(i) & 0xff;
    }
    bytes[ptr + toWrite] = 0;
    this.logString(api, ptr, str.substring(0, toWrite), "write");
    return toWrite;
  }

  public readWideString(ptr: number, api = "readWideString"): string {
    if (!ptr || !this.memory) return "";
    const u8 = new Uint8Array(this.memory.buffer);
    if (ptr >= u8.length) return "";

    // In wasm32-freestanding, wchar_t defaults to 4 bytes (UTF-32) for clang string literals.
    let is32Bit = false;
    if (
      ptr + 8 <= u8.length &&
      u8[ptr] !== 0 &&
      u8[ptr + 1] === 0 &&
      u8[ptr + 2] === 0 &&
      u8[ptr + 3] === 0 &&
      u8[ptr + 5] === 0 &&
      u8[ptr + 6] === 0 &&
      u8[ptr + 7] === 0
    ) {
      is32Bit = true;
    }
    const stride = is32Bit ? 4 : 2;
    const dv = this.view;
    let str = "";
    let cur = ptr;
    while (cur + stride <= this.memory.buffer.byteLength) {
      const code = is32Bit ? dv.getUint32(cur, true) : dv.getUint16(cur, true);
      if (code === 0 || code > 0x10ffff) break;
      str += String.fromCodePoint(code);
      cur += stride;
    }
    this.logString(api, ptr, str, "read");
    return str;
  }

  public writeWideString(
    ptr: number,
    str: string,
    maxCount?: number,
    api = "writeWideString",
    is32Bit = false
  ): number {
    if (!ptr || !this.memory || (maxCount !== undefined && maxCount <= 0)) return 0;
    const dv = this.view;
    const stride = is32Bit ? 4 : 2;
    let written = 0;
    const toWrite =
      maxCount !== undefined && maxCount > 0
        ? Math.min(str.length, maxCount - 1)
        : str.length;

    for (let i = 0; i < toWrite; i++) {
      const code = str.charCodeAt(i);
      const offset = ptr + written * stride;
      if (offset + stride > this.memory.buffer.byteLength) break;
      if (is32Bit) {
        dv.setUint32(offset, code, true);
      } else {
        dv.setUint16(offset, code, true);
      }
      written++;
    }
    const termOffset = ptr + written * stride;
    if (termOffset + stride <= this.memory.buffer.byteLength) {
      if (is32Bit) {
        dv.setUint32(termOffset, 0, true);
      } else {
        dv.setUint16(termOffset, 0, true);
      }
    }
    this.logString(api, ptr, str.substring(0, written), "write");
    return written;
  }

  public readGuidFromMemory(ptr: number): string {
    if (!this.memory || !ptr) return "";
    const u8 = new Uint8Array(this.memory.buffer);
    if (u8[ptr] === 0x7b /* '{' */ || (u8[ptr] >= 0x41 && u8[ptr] <= 0x7a)) {
      const str = this.readCString(ptr);
      if (str.startsWith("{") || str.includes(".")) {
        return str;
      }
    }
    const dv = this.view;
    const d1 = dv.getUint32(ptr, true).toString(16).toUpperCase().padStart(8, "0");
    const d2 = dv.getUint16(ptr + 4, true).toString(16).toUpperCase().padStart(4, "0");
    const d3 = dv.getUint16(ptr + 6, true).toString(16).toUpperCase().padStart(4, "0");
    let d4 = "";
    for (let i = 0; i < 8; i++) {
      d4 += dv.getUint8(ptr + 8 + i).toString(16).toUpperCase().padStart(2, "0");
    }
    return `{${d1}-${d2}-${d3}-${d4.substring(0, 4)}-${d4.substring(4)}}`;
  }

  // shortcut: host-owned pages never free until runtime.destroy(), upgrade when all modules export malloc
  public allocateMemory(size: number): number {
    if (!this.memory) return 0;
    const alignedSize = Math.max(8, (size + 7) & ~7);
    if (this.guestMalloc) {
      const ptr = this.guestMalloc(alignedSize);
      if (ptr > 0) return ptr;
    }
    if (this.heapBumpPtr === 0 || this.heapBumpPtr + alignedSize > this.heapBumpLimit) {
      const neededPages = Math.max(1, Math.ceil(alignedSize / 65536));
      const oldByteLen = this.memory.buffer.byteLength;
      this.memory.grow(neededPages);
      this.heapBumpPtr = oldByteLen;
      this.heapBumpLimit = this.memory.buffer.byteLength;
    }
    const ptr = this.heapBumpPtr;
    this.heapBumpPtr += alignedSize;
    return ptr;
  }
}
