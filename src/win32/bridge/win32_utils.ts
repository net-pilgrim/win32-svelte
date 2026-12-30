import type { BridgeContext } from "./context";
import { kernel, DefWindowProc } from "../kernel.svelte";
import type { WndProc } from "../types";

function formatVa(ctx: BridgeContext, fmtPtr: number, vaPtr: number, wide: boolean): string {
  if (!ctx.memory || !fmtPtr) return "";
  const fmt = wide ? ctx.readWideString(fmtPtr) : ctx.readCString(fmtPtr);
  const view = new DataView(ctx.memory.buffer);
  let argOff = vaPtr;
  let out = "";

  for (let i = 0; i < fmt.length; i++) {
    if (fmt[i] !== "%") {
      out += fmt[i];
      continue;
    }
    i++;
    if (i >= fmt.length) break;
    if (fmt[i] === "%") {
      out += "%";
      continue;
    }

    let padChar = " ";
    let leftAlign = false;
    while (i < fmt.length && (fmt[i] === "-" || fmt[i] === "+" || fmt[i] === " " || fmt[i] === "0")) {
      if (fmt[i] === "-") leftAlign = true;
      if (fmt[i] === "0" && !leftAlign) padChar = "0";
      i++;
    }
    let width = 0;
    while (i < fmt.length && fmt[i] >= "0" && fmt[i] <= "9") {
      width = width * 10 + (fmt.charCodeAt(i) - 48);
      i++;
    }
    if (i < fmt.length && fmt[i] === ".") {
      i++;
      while (i < fmt.length && fmt[i] >= "0" && fmt[i] <= "9") i++;
    }
    let isLong = false;
    let isShort = false;
    while (i < fmt.length && (fmt[i] === "l" || fmt[i] === "h")) {
      if (fmt[i] === "l") isLong = true;
      if (fmt[i] === "h") isShort = true;
      i++;
    }
    if (i >= fmt.length) break;

    const spec = fmt[i];
    let part = "";
    if (spec === "d" || spec === "i") {
      part = String(view.getInt32(argOff, true));
      argOff += 4;
    } else if (spec === "u") {
      part = String(view.getUint32(argOff, true));
      argOff += 4;
    } else if (spec === "x" || spec === "X" || spec === "p") {
      const val = view.getUint32(argOff, true).toString(16);
      part = spec === "X" ? val.toUpperCase() : val;
      argOff += 4;
    } else if (spec === "s" || spec === "S") {
      const ptr = view.getUint32(argOff, true);
      argOff += 4;
      if (ptr) {
        const readAsWide = wide ? !(isShort || spec === "S") : (isLong || spec === "S");
        part = readAsWide ? ctx.readWideString(ptr) : ctx.readCString(ptr);
      }
    } else if (spec === "c" || spec === "C") {
      const ch = view.getUint32(argOff, true);
      argOff += 4;
      part = String.fromCharCode(ch & 0xffff);
    } else if (spec === "f" || spec === "g" || spec === "e") {
      argOff = (argOff + 7) & ~7;
      part = String(view.getFloat64(argOff, true));
      argOff += 8;
    } else {
      part = spec;
    }

    if (width > part.length) {
      const pad = padChar.repeat(width - part.length);
      part = leftAlign ? part + pad : pad + part;
    }
    out += part;
  }

  return out;
}

export function win32UtilsApis(ctx: BridgeContext): Record<string, any> {
  const subclassPrevStack: WndProc[] = [];
  return {
    GetModuleHandleA: (_lpModuleName: number) => ctx.hInstance || 1,
    GetModuleHandleW: (_lpModuleName: number) => ctx.hInstance || 1,
    LocalFree: (_hMem: number) => 0,
    GetProcessHeap: () => 1,
    HeapAlloc: (_hHeap: number, dwFlags: number, dwBytes: number) => {
      const size = Math.max(1, dwBytes | 0);
      const ptr = ctx.allocateMemory(size);
      if (ptr && (dwFlags & 0x08) && ctx.memory) {
        new Uint8Array(ctx.memory.buffer, ptr, size).fill(0);
      }
      return ptr;
    },
    HeapFree: (_hHeap: number, _dwFlags: number, _lpMem: number) => 1,
    IsBadReadPtr: (lp: number, _ucb: number) => (lp === 0 ? 1 : 0),
    CharNextA: (lpsz: number) => {
      if (!ctx.memory || !lpsz) return lpsz;
      const b = new Uint8Array(ctx.memory.buffer)[lpsz];
      return b === 0 ? lpsz : lpsz + 1;
    },
    CharUpperA: (lpsz: number) => {
      if (!lpsz) return 0;
      if ((lpsz >>> 16) === 0) {
        const ch = lpsz & 0xff;
        return ch >= 97 && ch <= 122 ? ch - 32 : ch;
      }
      if (ctx.memory) {
        const mem = new Uint8Array(ctx.memory.buffer);
        for (let p = lpsz; mem[p] !== 0; p++) {
          if (mem[p] >= 97 && mem[p] <= 122) mem[p] -= 32;
        }
      }
      return lpsz;
    },
    GetTextExtentPointA: (hdcHandle: number, lpString: number, c: number, lpSize: number) => {
      if (!ctx.memory || !lpSize) return 0;
      const str = lpString ? ctx.readCString(lpString).slice(0, c >= 0 ? c : undefined) : "";
      const view = new DataView(ctx.memory.buffer);
      view.setInt32(lpSize, str.length * 8, true);
      view.setInt32(lpSize + 4, 16, true);
      void hdcHandle;
      return 1;
    },

    MulDiv: (nNumber: number, nNumerator: number, nDenominator: number) => {
      if (nDenominator === 0) return -1;
      return Math.round((nNumber * nNumerator) / nDenominator) | 0;
    },

    GetDpiForWindow: (_hwnd: number) => 96,

    SetRect: (lprc: number, left: number, top: number, right: number, bottom: number) => {
      if (!ctx.memory || !lprc) return 0;
      const view = new DataView(ctx.memory.buffer);
      view.setInt32(lprc, left, true);
      view.setInt32(lprc + 4, top, true);
      view.setInt32(lprc + 8, right, true);
      view.setInt32(lprc + 12, bottom, true);
      return 1;
    },

    IntersectRect: (lprcDst: number, lprcSrc1: number, lprcSrc2: number) => {
      if (!ctx.memory || !lprcDst || !lprcSrc1 || !lprcSrc2) return 0;
      const view = new DataView(ctx.memory.buffer);
      const left = Math.max(view.getInt32(lprcSrc1, true), view.getInt32(lprcSrc2, true));
      const top = Math.max(view.getInt32(lprcSrc1 + 4, true), view.getInt32(lprcSrc2 + 4, true));
      const right = Math.min(view.getInt32(lprcSrc1 + 8, true), view.getInt32(lprcSrc2 + 8, true));
      const bottom = Math.min(view.getInt32(lprcSrc1 + 12, true), view.getInt32(lprcSrc2 + 12, true));
      if (left >= right || top >= bottom) {
        view.setInt32(lprcDst, 0, true);
        view.setInt32(lprcDst + 4, 0, true);
        view.setInt32(lprcDst + 8, 0, true);
        view.setInt32(lprcDst + 12, 0, true);
        return 0;
      }
      view.setInt32(lprcDst, left, true);
      view.setInt32(lprcDst + 4, top, true);
      view.setInt32(lprcDst + 8, right, true);
      view.setInt32(lprcDst + 12, bottom, true);
      return 1;
    },

    PtInRect: (lprc: number, ptPtr: number) => {
      if (!ctx.memory || !lprc || !ptPtr) return 0;
      const view = new DataView(ctx.memory.buffer);
      const left = view.getInt32(lprc, true);
      const top = view.getInt32(lprc + 4, true);
      const right = view.getInt32(lprc + 8, true);
      const bottom = view.getInt32(lprc + 12, true);
      const x = view.getInt32(ptPtr, true);
      const y = view.getInt32(ptPtr + 4, true);
      return x >= left && x < right && y >= top && y < bottom ? 1 : 0;
    },

    lstrlenA: (lpString: number) => {
      if (!ctx.memory || !lpString) return 0;
      return ctx.readCString(lpString).length;
    },

    lstrcpyA: (lpString1: number, lpString2: number) => {
      if (!ctx.memory || !lpString1) return lpString1;
      const src = lpString2 ? ctx.readCString(lpString2) : "";
      ctx.writeCString(lpString1, src, src.length + 1);
      return lpString1;
    },

    lstrcatA: (lpString1: number, lpString2: number) => {
      if (!ctx.memory || !lpString1) return lpString1;
      const s1 = ctx.readCString(lpString1);
      const s2 = lpString2 ? ctx.readCString(lpString2) : "";
      ctx.writeCString(lpString1, s1 + s2, s1.length + s2.length + 1);
      return lpString1;
    },

    lstrcmpA: (lpString1: number, lpString2: number) => {
      const s1 = lpString1 && ctx.memory ? ctx.readCString(lpString1) : "";
      const s2 = lpString2 && ctx.memory ? ctx.readCString(lpString2) : "";
      if (s1 === s2) return 0;
      return s1 < s2 ? -1 : 1;
    },

    wsprintfA: (lpOut: number, lpFmt: number, vaPtr: number) => {
      if (!ctx.memory || !lpOut) return 0;
      const formatted = formatVa(ctx, lpFmt, vaPtr, false);
      ctx.writeCString(lpOut, formatted, formatted.length + 1);
      return formatted.length;
    },

    wvsprintfA: (lpOut: number, lpFmt: number, arglist: number) => {
      if (!ctx.memory || !lpOut) return 0;
      const formatted = formatVa(ctx, lpFmt, arglist, false);
      ctx.writeCString(lpOut, formatted, formatted.length + 1);
      return formatted.length;
    },

    lstrlenW: (lpString: number) => {
      if (!ctx.memory || !lpString) return 0;
      return ctx.readWideString(lpString).length;
    },

    lstrcpynW: (lpString1: number, lpString2: number, iMaxLength: number) => {
      if (!ctx.memory || !lpString1 || iMaxLength <= 0) return lpString1;
      const src = lpString2 ? ctx.readWideString(lpString2) : "";
      ctx.writeWideString(lpString1, src, iMaxLength);
      return lpString1;
    },

    lstrcatW: (lpString1: number, lpString2: number) => {
      if (!ctx.memory || !lpString1) return lpString1;
      const s1 = ctx.readWideString(lpString1);
      const s2 = lpString2 ? ctx.readWideString(lpString2) : "";
      ctx.writeWideString(lpString1, s1 + s2, s1.length + s2.length + 1);
      return lpString1;
    },

    lstrcmpW: (lpString1: number, lpString2: number) => {
      const s1 = lpString1 && ctx.memory ? ctx.readWideString(lpString1) : "";
      const s2 = lpString2 && ctx.memory ? ctx.readWideString(lpString2) : "";
      if (s1 === s2) return 0;
      return s1 < s2 ? -1 : 1;
    },

    wsprintfW: (lpOut: number, lpFmt: number, vaPtr: number) => {
      if (!ctx.memory || !lpOut) return 0;
      const formatted = formatVa(ctx, lpFmt, vaPtr, true);
      ctx.writeWideString(lpOut, formatted, formatted.length + 1);
      return formatted.length;
    },

    wnsprintfW: (lpOut: number, cchLimitIn: number, lpFmt: number, vaPtr: number) => {
      if (!ctx.memory || !lpOut || cchLimitIn <= 0) return 0;
      const formatted = formatVa(ctx, lpFmt, vaPtr, true);
      return ctx.writeWideString(lpOut, formatted, cchLimitIn);
    },

    PathFindFileNameW: (pPath: number) => {
      if (!ctx.memory || !pPath) return pPath;
      const s = ctx.readWideString(pPath);
      const idx = Math.max(s.lastIndexOf("\\"), s.lastIndexOf("/"));
      return idx >= 0 && idx + 1 < s.length ? pPath + (idx + 1) * 2 : pPath;
    },

    StrCmpNW: (s1Ptr: number, s2Ptr: number, nChar: number) => {
      if (nChar <= 0 || !ctx.memory) return 0;
      const s1 = (s1Ptr ? ctx.readWideString(s1Ptr) : "").slice(0, nChar);
      const s2 = (s2Ptr ? ctx.readWideString(s2Ptr) : "").slice(0, nChar);
      if (s1 === s2) return 0;
      return s1 < s2 ? -1 : 1;
    },

    StrCmpNIW: (s1Ptr: number, s2Ptr: number, nChar: number) => {
      if (nChar <= 0 || !ctx.memory) return 0;
      const s1 = (s1Ptr ? ctx.readWideString(s1Ptr) : "").slice(0, nChar).toLowerCase();
      const s2 = (s2Ptr ? ctx.readWideString(s2Ptr) : "").slice(0, nChar).toLowerCase();
      if (s1 === s2) return 0;
      return s1 < s2 ? -1 : 1;
    },

    StrStrW: (lpFirst: number, lpSrch: number) => {
      if (!ctx.memory || !lpFirst || !lpSrch) return 0;
      const hay = ctx.readWideString(lpFirst);
      const needle = ctx.readWideString(lpSrch);
      const idx = hay.indexOf(needle);
      return idx >= 0 ? lpFirst + idx * 2 : 0;
    },

    StrStrIW: (lpFirst: number, lpSrch: number) => {
      if (!ctx.memory || !lpFirst || !lpSrch) return 0;
      const hay = ctx.readWideString(lpFirst).toLowerCase();
      const needle = ctx.readWideString(lpSrch).toLowerCase();
      const idx = hay.indexOf(needle);
      return idx >= 0 ? lpFirst + idx * 2 : 0;
    },

    StrRStrIW: (lpSource: number, lpLast: number, lpSrch: number) => {
      if (!ctx.memory || !lpSource || !lpSrch) return 0;
      const hayFull = ctx.readWideString(lpSource);
      const maxChars = lpLast && lpLast >= lpSource ? Math.min(hayFull.length, (lpLast - lpSource) >> 1) : hayFull.length;
      const hay = hayFull.slice(0, maxChars).toLowerCase();
      const needle = ctx.readWideString(lpSrch).toLowerCase();
      if (!needle) return lpLast || lpSource + hayFull.length * 2;
      const idx = hay.lastIndexOf(needle);
      return idx >= 0 ? lpSource + idx * 2 : 0;
    },

    GetFileTitleW: (lpszFile: number, lpszTitle: number, cbBuf: number) => {
      if (!ctx.memory || !lpszFile) return -1;
      const full = ctx.readWideString(lpszFile);
      const slash = Math.max(full.lastIndexOf("\\"), full.lastIndexOf("/"));
      const base = slash >= 0 ? full.slice(slash + 1) : full;
      if (!lpszTitle || cbBuf === 0) return base.length + 1;
      ctx.writeWideString(lpszTitle, base, cbBuf);
      return 0;
    },

    DragAcceptFiles: (hWnd: number, fAccept: number) => {
      kernel.DragAcceptFiles(hWnd, fAccept !== 0);
    },
    DragQueryFileW: (hDrop: number, iFile: number, lpszFile: number, cch: number) => {
      const drop = ctx.dropMap.get(hDrop);
      if (!drop || !Array.isArray(drop.files)) return 0;
      if ((iFile >>> 0) === 0xffffffff) return drop.files.length;
      const entry = drop.files[iFile];
      if (!entry) return 0;
      const name = typeof entry === "string" ? entry : (entry.name ?? "");
      if (!lpszFile || cch === 0) return name.length;
      if (!ctx.memory) return 0;
      ctx.writeWideString(lpszFile, name, cch);
      return Math.min(name.length, cch - 1);
    },
    DragFinish: (hDrop: number) => {
      ctx.dropMap.delete(hDrop);
    },
    SetWindowSubclass: (hWnd: number, pfn: number, uId: number, dwRefData: number) => {
      const win = kernel.getWindow(hWnd);
      if (!win || !pfn) return 0;
      const list = ctx.subclasses.get(hWnd) ?? [];
      const existing = list.find((s) => s.pfn === pfn && s.uId === uId);
      if (existing) {
        existing.dwRefData = dwRefData;
        return 1;
      }
      const prevWndProc = win.wndProc;
      const record = { pfn, uId, dwRefData, prevWndProc };
      list.push(record);
      ctx.subclasses.set(hWnd, list);
      win.wndProc = (hwnd, uMsg, wParam, lParam) => {
        subclassPrevStack.push(prevWndProc);
        try {
          return ctx.invokeWasmCallback(
            pfn,
            hwnd,
            uMsg,
            typeof wParam === "number" ? wParam : 0,
            typeof lParam === "number" ? lParam : 0,
            uId,
            record.dwRefData
          );
        } finally {
          subclassPrevStack.pop();
        }
      };
      return 1;
    },
    DefSubclassProc: (hWnd: number, uMsg: number, wParam: number, lParam: number) => {
      const prev = subclassPrevStack[subclassPrevStack.length - 1];
      if (prev) return prev(hWnd, uMsg, wParam, lParam);
      return DefWindowProc(hWnd, uMsg, wParam, lParam);
    },
  };
}
