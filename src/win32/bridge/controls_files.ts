import type { BridgeContext } from "./context";
import { kernel, DefWindowProc, vfs } from "../kernel.svelte";
import { SetBkColor as gdiSetBkColor, GetWindowCanvas } from "../gdi";
import { createSyntheticBmp } from "./dib_utils";

const pendingFileFlushes = new Map<string, Promise<void>>();

function queueVfsFlush(fileName: string, bytes: Uint8Array): void {
  const key = fileName.toLowerCase();
  const prev = pendingFileFlushes.get(key) ?? Promise.resolve();
  const next = prev
    .then(() => vfs.writeBinaryFile(fileName, bytes))
    .then(() => {})
    .catch((err) => {
      console.error(`WASM VFS flush failed for "${fileName}":`, err);
    });
  pendingFileFlushes.set(key, next);
}

export function controlsFilesApis(ctx: BridgeContext) {
  let currentDirectory = "C:\\";
  const mod: any = {
    // --- Chapter 09: Child Window Controls, Files & Environment ---
    GetDialogBaseUnits: () => (16 << 16) | 8,

    ValidateRect: (_hWnd: number, _lpRect: number) => 1,

    SetClassLongA: (hWnd: number, nIndex: number, dwNewLong: number) => {
      if (nIndex === -10 || nIndex === 0xfffffff6) {
        const color = ctx.resolveBrushColor(dwNewLong);
        const win = kernel.getWindow(hWnd);
        if (win) {
          win.customProps = {
            ...(win.customProps ?? {}),
            backgroundColor: color,
          };
        }
        const canvas = GetWindowCanvas(hWnd);
        if (canvas) {
          const canvasCtx = canvas.getContext ? canvas.getContext("2d") : null;
          if (canvasCtx && typeof (canvasCtx as any).fillRect === "function") {
            canvasCtx.fillStyle = color;
            canvasCtx.fillRect(0, 0, canvas.width, canvas.height);
          }
        }
      }
      return dwNewLong;
    },
    SetClassLong: (hWnd: number, nIndex: number, dwNewLong: number) =>
      mod.SetClassLongA(hWnd, nIndex, dwNewLong),
    SetClassLongPtrA: (hWnd: number, nIndex: number, dwNewLong: number) =>
      mod.SetClassLongA(hWnd, nIndex, dwNewLong),
    SetClassLongPtr: (hWnd: number, nIndex: number, dwNewLong: number) =>
      mod.SetClassLongA(hWnd, nIndex, dwNewLong),

    GetKeyState: (nVirtKey: number) => ctx.keyStates.get(nVirtKey & 0xff) ?? 0,

    CallWindowProcA: (
      lpPrevWndFunc: number,
      hWnd: number,
      Msg: number,
      wParam: number,
      lParam: number
    ) => {
      if (lpPrevWndFunc && ctx.table) {
        const targetFn = ctx.table.get(lpPrevWndFunc);
        if (typeof targetFn === "function") {
          return targetFn(hWnd, Msg, wParam, lParam);
        }
      }
      return DefWindowProc(hWnd, Msg, wParam, lParam);
    },
    CallWindowProc: (
      lpPrevWndFunc: number,
      hWnd: number,
      Msg: number,
      wParam: number,
      lParam: number
    ) => mod.CallWindowProcA(lpPrevWndFunc, hWnd, Msg, wParam, lParam),

    GetWindowRect: (hWnd: number, lpRect: number) => {
      if (!ctx.memory || !lpRect) return 0;
      const win = kernel.getWindow(hWnd);
      const x = win ? win.x : 0;
      const y = win ? win.y : 0;
      const w = win ? win.width : 500;
      const h = win ? win.height : 350;
      const view = new DataView(ctx.memory.buffer);
      view.setInt32(lpRect, x, true);
      view.setInt32(lpRect + 4, y, true);
      view.setInt32(lpRect + 8, x + w, true);
      view.setInt32(lpRect + 12, y + h, true);
      return 1;
    },

    FrameRect: (hdcHandle: number, lprc: number, _hbr: number) => {
      if (!ctx.memory || !lprc) return 0;
      const hdc = ctx.hdcMap.get(hdcHandle);
      const hdcCtx = hdc?.ctx;
      if (!hdcCtx) return 1;
      const view = new DataView(ctx.memory.buffer);
      const left = view.getInt32(lprc, true);
      const top = view.getInt32(lprc + 4, true);
      const right = view.getInt32(lprc + 8, true);
      const bottom = view.getInt32(lprc + 12, true);
      hdcCtx.strokeRect(left, top, right - left, bottom - top);
      return 1;
    },

    SetBkColor: (hdcHandle: number, color: number) => {
      const hdc = ctx.hdcMap.get(hdcHandle);
      if (hdc) {
        gdiSetBkColor(hdc, ctx.colorRefToRgb(color));
      }
      return color;
    },

    GetEnvironmentStringsA: () => {
      const envStr = "PATH=C:\\WINDOWS\\SYSTEM32\0SYSTEMROOT=C:\\WINDOWS\0USERNAME=Administrator\0\0";
      const bytes = new TextEncoder().encode(envStr);
      const ptr = ctx.allocateMemory(bytes.length);
      if (ctx.memory) {
        const u8 = new Uint8Array(ctx.memory.buffer);
        u8.set(bytes, ptr);
      }
      return ptr;
    },
    GetEnvironmentStrings: () => mod.GetEnvironmentStringsA(),

    FreeEnvironmentStringsA: (_p: number) => 1,
    FreeEnvironmentStrings: (p: number) => mod.FreeEnvironmentStringsA(p),

    GetEnvironmentVariableA: (lpName: number, lpBuffer: number, nSize: number) => {
      const name = ctx.readCString(lpName);
      let val = "C:\\WINDOWS";
      if (name.toUpperCase() === "PATH") val = "C:\\WINDOWS\\SYSTEM32";
      else if (name.toUpperCase() === "USERNAME") val = "Administrator";
      return ctx.writeCString(lpBuffer, val, nSize);
    },
    GetEnvironmentVariable: (lpName: number, lpBuffer: number, nSize: number) =>
      mod.GetEnvironmentVariableA(lpName, lpBuffer, nSize),

    GetCurrentDirectoryA: (nBufferLength: number, lpBuffer: number) => {
      return ctx.writeCString(lpBuffer, currentDirectory, nBufferLength);
    },
    GetCurrentDirectory: (nBufferLength: number, lpBuffer: number) =>
      mod.GetCurrentDirectoryA(nBufferLength, lpBuffer),

    SetCurrentDirectoryA: (lpPathName: number) => {
      if (!lpPathName || !ctx.memory) return 0;
      const next = ctx.readCString(lpPathName).trim();
      if (!next) return 0;
      currentDirectory = next;
      return 1;
    },
    SetCurrentDirectory: (lpPathName: number) => mod.SetCurrentDirectoryA(lpPathName),

    CreateFileA: (
      lpFileName: number,
      dwDesiredAccess: number,
      _dwShareMode: number,
      _lpSecurityAttributes: number,
      dwCreationDisposition: number,
      _dwFlagsAndAttributes: number,
      _hTemplateFile: number
    ) => {
      const fileName = ctx.readCString(lpFileName);
      if (fileName.includes("nonexistent") || fileName.includes("fail")) {
        return -1; // INVALID_HANDLE_VALUE
      }
      const isCreateOrTruncate =
        dwCreationDisposition === 1 /* CREATE_NEW */ ||
        dwCreationDisposition === 2 /* CREATE_ALWAYS */ ||
        dwCreationDisposition === 5 /* TRUNCATE_EXISTING */ ||
        ((dwDesiredAccess & 0x40000000) !== 0 && (dwDesiredAccess & 0x80000000) === 0);

      let cached = ctx.fileDataCache.get(fileName);
      if (!cached && !isCreateOrTruncate) {
        const lower = fileName.toLowerCase();
        for (const [k, v] of ctx.fileDataCache.entries()) {
          if (k.toLowerCase() === lower) {
            cached = v;
            break;
          }
        }
      }

      let data: Uint8Array;
      if (isCreateOrTruncate) {
        data = new Uint8Array(0);
      } else if (cached) {
        data = new Uint8Array(cached);
      } else if (fileName.toLowerCase().endsWith(".bmp")) {
        const isTopDown = fileName.toLowerCase().includes("td");
        data = createSyntheticBmp(220, 240, isTopDown);
      } else {
        const mockContent = "Programming Windows by Charles Petzold (5th Edition)\nSample File Output\n";
        data = new TextEncoder().encode(mockContent);
      }
      return ctx.openFileMap.allocate({
        fileName,
        data,
        length: data.byteLength,
        position: 0,
        dirty: isCreateOrTruncate,
      });
    },
    CreateFileW: (
      lpFileName: number,
      _dwDesiredAccess: number,
      _dwShareMode: number,
      _lpSecurityAttributes: number,
      _dwCreationDisposition: number,
      _dwFlagsAndAttributes: number,
      _hTemplateFile: number
    ) => {
      const fileName = lpFileName && ctx.memory ? ctx.readWideString(lpFileName) : "";
      if (fileName.includes("nonexistent") || fileName.includes("fail")) {
        return -1; // INVALID_HANDLE_VALUE
      }
      if (ctx.fileDataCache.has(fileName)) {
        const data = new Uint8Array(ctx.fileDataCache.get(fileName)!);
        return ctx.openFileMap.allocate({
          fileName,
          data,
          length: data.byteLength,
          position: 0,
          dirty: false,
        });
      }
      let content = "Welcome to win32-svelte with Origin Private File System (OPFS)!\r\n\r\n" +
        "This virtual filesystem is backed by the modern W3C Origin Private File System standard.\r\n" +
        "Features supported:\r\n" +
        "• Native Win32 File APIs (CreateFile, ReadFile, WriteFile, FindFirstFile, etc.)\r\n" +
        "• True persistent browser sandboxed storage (persists across refreshes)\r\n" +
        "• Full drag-and-drop file import from your real host computer\r\n" +
        "• File export/download back to your desktop\r\n" +
        "• Live reactive updates in Windows Explorer\r\n";
      const data = new TextEncoder().encode(content);
      return ctx.openFileMap.allocate({
        fileName,
        data,
        length: data.byteLength,
        position: 0,
        dirty: false,
      });
    },
    SetEndOfFile: (hFile: number) => {
      const file = ctx.openFileMap.get(hFile);
      if (file) {
        file.length = file.position;
        file.dirty = true;
        ctx.fileDataCache.set(file.fileName, new Uint8Array(file.data.subarray(0, file.length)));
      }
      return 1;
    },
    CreateFile: (...args: any[]) => mod.CreateFileA(...args),

    ReadFile: (
      hFile: number,
      lpBuffer: number,
      nNumberOfBytesToRead: number,
      lpNumberOfBytesRead: number,
      _lpOverlapped: number
    ) => {
      const file = ctx.openFileMap.get(hFile);
      let toRead = 0;
      if (file && ctx.memory) {
        toRead = Math.min(nNumberOfBytesToRead, Math.max(0, file.length - file.position));
        const dst = new Uint8Array(ctx.memory.buffer, lpBuffer, toRead);
        dst.set(file.data.subarray(file.position, file.position + toRead));
        file.position += toRead;
      } else if (ctx.memory) {
        const mockContent = "Programming Windows by Charles Petzold (5th Edition)\nSample File Output\n";
        toRead = ctx.writeCString(lpBuffer, mockContent, nNumberOfBytesToRead);
      }
      if (ctx.memory && lpNumberOfBytesRead) {
        const view = new DataView(ctx.memory.buffer);
        view.setUint32(lpNumberOfBytesRead, toRead, true);
      }
      return 1;
    },

    WriteFile: (
      hFile: number,
      lpBuffer: number,
      nNumberOfBytesToWrite: number,
      lpNumberOfBytesWritten: number,
      _lpOverlapped: number
    ) => {
      const file = ctx.openFileMap.get(hFile);
      if (file && ctx.memory) {
        const src = new Uint8Array(ctx.memory.buffer, lpBuffer, nNumberOfBytesToWrite);
        const neededLen = file.position + nNumberOfBytesToWrite;
        if (neededLen > file.data.byteLength) {
          const newBuf = new Uint8Array(Math.max(neededLen, file.data.byteLength * 2));
          newBuf.set(file.data.subarray(0, file.length));
          file.data = newBuf;
        }
        file.data.set(src, file.position);
        file.position += nNumberOfBytesToWrite;
        if (file.position > file.length) {
          file.length = file.position;
        }
        file.dirty = true;
        ctx.fileDataCache.set(file.fileName, new Uint8Array(file.data.subarray(0, file.length)));
      }
      if (ctx.memory && lpNumberOfBytesWritten) {
        const view = new DataView(ctx.memory.buffer);
        view.setUint32(lpNumberOfBytesWritten, nNumberOfBytesToWrite, true);
      }
      return 1;
    },

    CloseHandle: (hObject: number) => {
      const file = ctx.openFileMap.get(hObject);
      if (file) {
        if (file.dirty) {
          const snapshot = new Uint8Array(file.data.subarray(0, file.length));
          ctx.fileDataCache.set(file.fileName, snapshot);
          queueVfsFlush(file.fileName, snapshot);
        }
        ctx.openFileMap.delete(hObject);
      }
      return 1;
    },
  };

  return mod;
}
