import type { BridgeContext } from "./context";
import type { ClipboardViewerEntry } from "./types";
import { SendMessage } from "../kernel.svelte";

export const systemClipboardData = new Map<number, Uint8Array>();
export let systemClipboardOwner = 0;
export let systemClipboardOpenHwnd = 0;
export const systemClipboardViewers: ClipboardViewerEntry[] = [];
const registeredClipboardFormats = new Map<string, number>();
const registeredClipboardNames = new Map<number, string>();
let nextClipboardFormat = 0xc000;

export function clipboardApis(ctx: BridgeContext) {
  return {
    GlobalAlloc: (uFlags: number, dwBytes: number) => {
      const ptr = ctx.allocateMemory(dwBytes);
      if (!ptr) return 0;
      if (uFlags & 0x0040) { // GMEM_ZEROINIT
        if (ctx.memory) {
          new Uint8Array(ctx.memory.buffer, ptr, dwBytes).fill(0);
        }
      }
      ctx.globalAllocMap.set(ptr, { size: dwBytes, flags: uFlags, locked: 0 });
      return ptr;
    },

    GlobalReAlloc: (hMem: number, dwBytes: number, uFlags: number) => {
      const old = ctx.globalAllocMap.get(hMem);
      const newPtr = ctx.allocateMemory(dwBytes);
      if (!newPtr) return 0;
      if (ctx.memory) {
        if (uFlags & 0x0040) {
          new Uint8Array(ctx.memory.buffer, newPtr, dwBytes).fill(0);
        }
        if (old && hMem) {
          const copyLen = Math.min(old.size, dwBytes);
          new Uint8Array(ctx.memory.buffer, newPtr, copyLen).set(
            new Uint8Array(ctx.memory.buffer, hMem, copyLen)
          );
        }
      }
      ctx.globalAllocMap.delete(hMem);
      ctx.globalAllocMap.set(newPtr, { size: dwBytes, flags: uFlags, locked: 0 });
      return newPtr;
    },

    RegisterClipboardFormatW: (lpszFormat: number) => {
      if (!lpszFormat || !ctx.memory) return 0;
      const name = ctx.readWideString(lpszFormat);
      if (!name) return 0;
      const key = name.toLowerCase();
      const existing = registeredClipboardFormats.get(key);
      if (existing !== undefined) return existing;
      const id = nextClipboardFormat++;
      registeredClipboardFormats.set(key, id);
      registeredClipboardNames.set(id, name);
      return id;
    },

    CountClipboardFormats: () => systemClipboardData.size,

    EnumClipboardFormats: (format: number) => {
      const keys = Array.from(systemClipboardData.keys());
      if (keys.length === 0) return 0;
      if (format === 0) return keys[0];
      const idx = keys.indexOf(format);
      return idx >= 0 && idx + 1 < keys.length ? keys[idx + 1] : 0;
    },

    GetClipboardFormatNameW: (format: number, lpszFormatName: number, cchMaxCount: number) => {
      const name = registeredClipboardNames.get(format);
      if (!name || !lpszFormatName || cchMaxCount <= 0 || !ctx.memory) return 0;
      return ctx.writeWideString(lpszFormatName, name, cchMaxCount);
    },

    GlobalLock: (hMem: number) => {
      const block = ctx.globalAllocMap.get(hMem);
      if (block) block.locked++;
      return hMem;
    },

    GlobalUnlock: (hMem: number) => {
      const block = ctx.globalAllocMap.get(hMem);
      if (block && block.locked > 0) block.locked--;
      return 0;
    },

    GlobalSize: (hMem: number) => {
      const block = ctx.globalAllocMap.get(hMem);
      return block ? block.size : 0;
    },

    GlobalFree: (hMem: number) => {
      ctx.globalAllocMap.delete(hMem);
      return 0;
    },

    OpenClipboard: (hWndNewOwner: number) => {
      systemClipboardOpenHwnd = hWndNewOwner;
      return 1;
    },

    CloseClipboard: () => {
      systemClipboardOpenHwnd = 0;
      return 1;
    },

    EmptyClipboard: () => {
      systemClipboardData.clear();
      systemClipboardOwner = systemClipboardOpenHwnd;
      return 1;
    },

    IsClipboardFormatAvailable: (format: number) => {
      if (format === 1 /* CF_TEXT */ || format === 13 /* CF_UNICODETEXT */) {
        return systemClipboardData.has(1) || systemClipboardData.has(13) ? 1 : 0;
      }
      return systemClipboardData.has(format) ? 1 : 0;
    },

    GetClipboardData: (uFormat: number) => {
      let bytes = systemClipboardData.get(uFormat);
      if (!bytes) {
        // Automatic text conversion between CF_TEXT (1) and CF_UNICODETEXT (13)
        if (uFormat === 1 && systemClipboardData.has(13)) {
          const u16Bytes = systemClipboardData.get(13)!;
          const u16 = new Uint16Array(u16Bytes.buffer, u16Bytes.byteOffset, Math.floor(u16Bytes.byteLength / 2));
          const ansi = new Uint8Array(u16.length + 1);
          for (let i = 0; i < u16.length; i++) {
            ansi[i] = u16[i] <= 0xFF ? u16[i] : 63; // '?'
          }
          bytes = ansi;
        } else if (uFormat === 13 && systemClipboardData.has(1)) {
          const ansi = systemClipboardData.get(1)!;
          const u16 = new Uint16Array(ansi.length + 1);
          for (let i = 0; i < ansi.length; i++) {
            u16[i] = ansi[i];
          }
          bytes = new Uint8Array(u16.buffer, u16.byteOffset, u16.byteLength);
        }
      }

      if (!bytes || !ctx.memory) return 0;

      const ptr = ctx.allocateMemory(bytes.byteLength);
      new Uint8Array(ctx.memory.buffer, ptr, bytes.byteLength).set(bytes);
      ctx.globalAllocMap.set(ptr, { size: bytes.byteLength, flags: 0, locked: 0 });
      return ptr;
    },

    SetClipboardData: (uFormat: number, hMem: number) => {
      if (!ctx.memory) return 0;
      let size = 0;
      const block = ctx.globalAllocMap.get(hMem);
      if (block) {
        size = block.size;
      } else if (uFormat === 1) { // CF_TEXT: scan for null terminator
        const view = new Uint8Array(ctx.memory.buffer, hMem);
        while (size < view.length && view[size] !== 0) size++;
        size++; // include null terminator
      } else if (uFormat === 13) { // CF_UNICODETEXT: scan for UTF-16 null
        const view = new Uint16Array(ctx.memory.buffer, hMem);
        while (size < view.length && view[size] !== 0) size++;
        size = (size + 1) * 2;
      } else {
        size = 256;
      }

      const srcBytes = new Uint8Array(ctx.memory.buffer, hMem, size);
      const copy = new Uint8Array(size);
      copy.set(srcBytes);
      systemClipboardData.set(uFormat, copy);

      // Broadcast WM_DRAWCLIPBOARD (0x0308) to clipboard viewer chain
      if (systemClipboardViewers.length > 0) {
        const topViewer = systemClipboardViewers[systemClipboardViewers.length - 1];
        SendMessage(topViewer.hwnd, 0x0308, 0, 0);
      }

      return hMem;
    },

    SetClipboardViewer: (hWndNewViewer: number) => {
      const prevViewerHwnd = systemClipboardViewers.length > 0 
        ? systemClipboardViewers[systemClipboardViewers.length - 1].hwnd 
        : 0;
      systemClipboardViewers.push({ runtime: ctx, hwnd: hWndNewViewer });
      return prevViewerHwnd;
    },

    ChangeClipboardChain: (hWndRemove: number, hWndNewNext: number) => {
      const idx = systemClipboardViewers.findIndex(v => v.hwnd === hWndRemove);
      if (idx !== -1) {
        systemClipboardViewers.splice(idx, 1);
      }
      if (systemClipboardViewers.length > 0) {
        const topViewer = systemClipboardViewers[systemClipboardViewers.length - 1];
        SendMessage(topViewer.hwnd, 0x030D, hWndRemove, hWndNewNext); // WM_CHANGECBCHAIN
      }
      return 1;
    },
  };
}
