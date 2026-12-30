import type { BridgeContext } from "./context";
import { kernel, DefWindowProc, SendMessage, vfs } from "../kernel.svelte";
import { resolveResourceBundle } from "../dialog";
import { StartNotepad } from "../../samples/notepad";

export function shlwapiOleApis(ctx: BridgeContext): Record<string, any> {
  const bstrMap = new Map<number, number>(); // bstr ptr -> byte length

  const allocBstrBytes = (byteLen: number, srcPtr: number, copyBytes: number): number => {
    if (!ctx.memory) return 0;
    const total = 4 + byteLen + 2;
    const base = ctx.allocateMemory(total);
    if (!base) return 0;
    const dv = new DataView(ctx.memory.buffer);
    dv.setUint32(base, byteLen >>> 0, true);
    const bstr = base + 4;
    const mem = new Uint8Array(ctx.memory.buffer);
    mem.fill(0, bstr, bstr + byteLen + 2);
    if (srcPtr && copyBytes > 0) {
      const n = Math.min(copyBytes, byteLen);
      mem.set(mem.subarray(srcPtr, srcPtr + n), bstr);
    }
    bstrMap.set(bstr, byteLen);
    return bstr;
  };

  const mod: Record<string, any> = {
    // --- Shlwapi Path & String Helpers ---
    PathAddBackslashW: (pszPath: number) => {
      if (!pszPath || !ctx.memory) return 0;
      const s = ctx.readWideString(pszPath);
      if (s.endsWith("\\") || s.endsWith("/")) return pszPath + s.length * 2;
      ctx.writeWideString(pszPath, s + "\\", 260);
      return pszPath + (s.length + 1) * 2;
    },

    PathAppendW: (pszPath: number, pszMore: number) => {
      if (!pszPath || !pszMore || !ctx.memory) return 0;
      const base = ctx.readWideString(pszPath).replace(/[\\/]+$/, "");
      const more = ctx.readWideString(pszMore).replace(/^[\\/]+/, "");
      const joined = base ? `${base}\\${more}` : more;
      ctx.writeWideString(pszPath, joined, 260);
      return 1;
    },

    PathFileExistsW: (pszPath: number) => {
      if (!pszPath || !ctx.memory) return 0;
      const p = ctx.readWideString(pszPath).toLowerCase();
      if (!p) return 0;
      for (const key of ctx.fileDataCache.keys()) {
        if (key.toLowerCase() === p) return 1;
      }
      return 0;
    },

    PathIsDirectoryW: (pszPath: number) => {
      if (!pszPath || !ctx.memory) return 0;
      const p = ctx.readWideString(pszPath).replace(/\/+/g, "\\").replace(/\\+$/, "").toLowerCase();
      if (!p) return 0;
      if (p === "c:" || p === "\\") return 0x10;
      const prefix = p + "\\";
      for (const key of ctx.fileDataCache.keys()) {
        if (key.replace(/\/+/g, "\\").toLowerCase().startsWith(prefix)) return 0x10;
      }
      return 0;
    },

    PathQuoteSpacesW: (lpsz: number) => {
      if (!lpsz || !ctx.memory) return;
      const s = ctx.readWideString(lpsz);
      if (s.includes(" ") && !(s.startsWith('"') && s.endsWith('"'))) {
        ctx.writeWideString(lpsz, `"${s}"`, 260);
      }
    },

    PathUnquoteSpacesW: (lpsz: number) => {
      if (!lpsz || !ctx.memory) return;
      const s = ctx.readWideString(lpsz);
      if (s.length >= 2 && s.startsWith('"') && s.endsWith('"')) {
        ctx.writeWideString(lpsz, s.slice(1, -1), 260);
      }
    },

    PathRemoveArgsW: (pszPath: number) => {
      if (!pszPath || !ctx.memory) return;
      const s = ctx.readWideString(pszPath);
      const sp = s.indexOf(" ");
      if (sp >= 0) ctx.writeWideString(pszPath, s.slice(0, sp), 260);
    },

    PathRemoveFileSpecW: (pszPath: number) => {
      if (!pszPath || !ctx.memory) return 0;
      const s = ctx.readWideString(pszPath);
      const slash = Math.max(s.lastIndexOf("\\"), s.lastIndexOf("/"));
      if (slash < 0) return 0;
      const next = slash === 2 && s[1] === ":" ? s.slice(0, 3) : s.slice(0, slash);
      ctx.writeWideString(pszPath, next, 260);
      return 1;
    },

    PathRenameExtensionW: (pszPath: number, pszExt: number) => {
      if (!pszPath || !pszExt || !ctx.memory) return 0;
      const s = ctx.readWideString(pszPath);
      const ext = ctx.readWideString(pszExt);
      const slash = Math.max(s.lastIndexOf("\\"), s.lastIndexOf("/"));
      const dot = s.lastIndexOf(".");
      const next = dot > slash ? s.slice(0, dot) + ext : s + ext;
      ctx.writeWideString(pszPath, next, 260);
      return 1;
    },

    PathStripPathW: (pszPath: number) => {
      if (!pszPath || !ctx.memory) return;
      const s = ctx.readWideString(pszPath);
      const slash = Math.max(s.lastIndexOf("\\"), s.lastIndexOf("/"));
      if (slash >= 0) ctx.writeWideString(pszPath, s.slice(slash + 1), 260);
    },

    StrCpyNW: (pszDst: number, pszSrc: number, cchMax: number) => {
      if (!pszDst || cchMax <= 0 || !ctx.memory) return pszDst;
      const s = pszSrc ? ctx.readWideString(pszSrc) : "";
      ctx.writeWideString(pszDst, s, cchMax);
      return pszDst;
    },

    StrRChrW: (lpStart: number, lpEnd: number, wMatch: number) => {
      if (!lpStart || !ctx.memory) return 0;
      const s = ctx.readWideString(lpStart);
      const maxLen = lpEnd && lpEnd >= lpStart ? Math.min(s.length, (lpEnd - lpStart) >> 1) : s.length;
      const ch = String.fromCharCode(wMatch & 0xffff);
      const idx = s.slice(0, maxLen).lastIndexOf(ch);
      return idx >= 0 ? lpStart + idx * 2 : 0;
    },

    StrToIntExW: (pszString: number, dwFlags: number, piRet: number) => {
      if (!pszString || !ctx.memory) return 0;
      const s = ctx.readWideString(pszString).trim();
      const allowHex = (dwFlags & 1 /* STIF_SUPPORT_HEX */) !== 0;
      let val: number;
      if (allowHex && /^0[xX][0-9a-fA-F]+/.test(s)) {
        val = parseInt(s, 16);
      } else if (/^[+-]?\d+/.test(s)) {
        val = parseInt(s, 10);
      } else {
        return 0;
      }
      if (Number.isNaN(val)) return 0;
      if (piRet) new DataView(ctx.memory.buffer).setInt32(piRet, val | 0, true);
      return 1;
    },

    StrTrimA: (psz: number, pszTrimChars: number) => {
      if (!psz || !pszTrimChars || !ctx.memory) return 0;
      const orig = ctx.readCString(psz);
      const chars = new Set(ctx.readCString(pszTrimChars).split(""));
      let start = 0;
      let end = orig.length;
      while (start < end && chars.has(orig[start])) start++;
      while (end > start && chars.has(orig[end - 1])) end--;
      if (start === 0 && end === orig.length) return 0;
      ctx.writeCString(psz, orig.slice(start, end), orig.length + 1);
      return 1;
    },

    // --- OLE Automation BSTR ---
    SysAllocStringLen: (strIn: number, ui: number) => {
      const byteLen = (ui >>> 0) * 2;
      return allocBstrBytes(byteLen, strIn, byteLen);
    },

    SysAllocStringByteLen: (psz: number, len: number) => {
      const byteLen = len >>> 0;
      return allocBstrBytes(byteLen, psz, byteLen);
    },

    SysReAllocStringLen: (pbstr: number, psz: number, len: number) => {
      if (!pbstr || !ctx.memory) return 0;
      const dv = new DataView(ctx.memory.buffer);
      const oldBstr = dv.getUint32(pbstr, true);
      const byteLen = (len >>> 0) * 2;
      const src = psz || oldBstr;
      const oldLen = bstrMap.get(oldBstr) ?? 0;
      const copyLen = psz ? byteLen : Math.min(oldLen, byteLen);
      const next = allocBstrBytes(byteLen, src, copyLen);
      if (!next) return 0;
      bstrMap.delete(oldBstr);
      dv.setUint32(pbstr, next, true);
      return 1;
    },

    SysFreeString: (bstr: number) => {
      if (bstr) bstrMap.delete(bstr);
    },

    // --- ComCtl32 StatusBar & Toolbar ---
    CreateStatusWindowA: (style: number, lpszText: number, hwndParent: number, wID: number) => {
      const text = lpszText && ctx.memory ? ctx.readCString(lpszText) : "";
      return kernel.CreateWindowEx(
        0,
        "msctls_statusbar32",
        text,
        style,
        0,
        0,
        400,
        22,
        hwndParent || null,
        wID || null
      );
    },

    CreateToolbarEx: (
      hwndParent: number,
      ws: number,
      wID: number,
      _nBitmaps: number,
      _hBMInst: number,
      _wBMID: number,
      _lpButtons: number,
      iNumButtons: number,
      _dxButton: number,
      _dyButton: number,
      _dxBitmap: number,
      _dyBitmap: number,
      _uStructSize: number
    ) => {
      kernel.RegisterClassEx({
        className: "ToolbarWindow32",
        lpfnWndProc: (hwnd, msg, _wParam, lParam) => {
          const w = kernel.getWindow(hwnd);
          if (msg === 0x0418 /* TB_BUTTONCOUNT */) return w?.customProps?.buttonCount ?? 0;
          if (msg === 0x041d /* TB_GETITEMRECT */ && lParam && ctx.memory) {
            const dv = new DataView(ctx.memory.buffer);
            dv.setInt32(lParam + 0, 0, true);
            dv.setInt32(lParam + 4, 0, true);
            dv.setInt32(lParam + 8, 24, true);
            dv.setInt32(lParam + 12, 24, true);
            return 1;
          }
          return DefWindowProc(hwnd, msg, _wParam, lParam);
        },
      });
      const hTb = kernel.CreateWindowEx(
        0,
        "ToolbarWindow32",
        "",
        ws,
        0,
        0,
        400,
        26,
        hwndParent || null,
        wID || null
      );
      const win = kernel.getWindow(hTb);
      if (win) {
        win.customProps.buttonCount = iNumButtons;
        win.controlState = { ...(win.controlState ?? {}), toolbarButtons: [], toolbarStrings: [] };
        if (_lpButtons && iNumButtons > 0 && ctx.memory) {
          const dv = new DataView(ctx.memory.buffer);
          const stride = _uStructSize >= 20 ? _uStructSize : 20;
          for (let bi = 0; bi < iNumButtons; bi++) {
            const base = _lpButtons + bi * stride;
            if (base + 20 > ctx.memory.buffer.byteLength) break;
            const iBitmap = dv.getInt32(base + 0, true);
            const idCommand = dv.getInt32(base + 4, true);
            const fsState = dv.getUint8(base + 8);
            const fsStyle = dv.getUint8(base + 9);
            const iString = dv.getInt32(base + 16, true);
            const text = iString > 0xffff ? ctx.readWideString(iString) : undefined;
            win.controlState.toolbarButtons!.push({ idCommand, iBitmap, fsState, fsStyle, text });
          }
        }
      }
      return hTb;
    },

    // --- User32 / GDI32 / Kernel32 Additional APIs ---
    CallWindowProcW: (
      lpPrevWndFunc: number,
      hWnd: number,
      Msg: number,
      wParam: number,
      lParam: number
    ) => {
      if (lpPrevWndFunc && ctx.table) {
        const fn = ctx.table.get(lpPrevWndFunc);
        if (typeof fn === "function") return fn(hWnd, Msg, wParam, lParam);
      }
      return DefWindowProc(hWnd, Msg, wParam, lParam);
    },

    SendDlgItemMessageW: (
      hDlg: number,
      nIDDlgItem: number,
      Msg: number,
      wParam: number,
      lParam: number
    ) => {
      const child = kernel.windows.find((w) => w.parentHwnd === hDlg && w.menuId === nIDDlgItem);
      if (!child) return 0;
      const res = SendMessage(child.hwnd, Msg, wParam, lParam);
      return typeof res === "number" ? res : 0;
    },

    SetParent: (hWndChild: number, hWndNewParent: number) => {
      const win = kernel.getWindow(hWndChild);
      if (!win) return 0;
      const prev = win.parentHwnd ?? 0;
      win.parentHwnd = hWndNewParent || null;
      return prev;
    },

    GetClassNameA: (hWnd: number, lpClassName: number, nMaxCount: number) => {
      const win = kernel.getWindow(hWnd);
      if (!win || !lpClassName || nMaxCount <= 0 || !ctx.memory) return 0;
      return ctx.writeCString(lpClassName, win.className, nMaxCount);
    },

    GetClassLongW: (_hWnd: number, _nIndex: number) => 0,

    UnregisterClassW: (lpClassName: number, _hInstance: number) => {
      if (lpClassName > 0xffff && ctx.memory) {
        ctx.registeredClasses.delete(ctx.readWideString(lpClassName).toUpperCase());
      }
      return 1;
    },

    EnumWindows: (lpEnumFunc: number, lParam: number) => {
      if (!lpEnumFunc || !ctx.table) return 0;
      const cb = ctx.table.get(lpEnumFunc);
      if (typeof cb !== "function") return 0;
      for (const win of [...kernel.windows]) {
        if (win.parentHwnd === null && kernel.getWindow(win.hwnd)) {
          if (!cb(win.hwnd, lParam)) break;
        }
      }
      return 1;
    },

    FindWindowExW: (hwndParent: number, hwndChildAfter: number, lpszClass: number, lpszWindow: number) => {
      const targetCls = lpszClass > 0xffff && ctx.memory ? ctx.readWideString(lpszClass).toLowerCase() : null;
      const targetTitle = lpszWindow > 0xffff && ctx.memory ? ctx.readWideString(lpszWindow).toLowerCase() : null;
      const list = kernel.windows.filter((w) => (w.parentHwnd ?? 0) === hwndParent);
      let startIdx = 0;
      if (hwndChildAfter) {
        const idx = list.findIndex((w) => w.hwnd === hwndChildAfter);
        if (idx >= 0) startIdx = idx + 1;
      }
      for (let i = startIdx; i < list.length; i++) {
        const w = list[i];
        if (targetCls && w.className.toLowerCase() !== targetCls) continue;
        if (targetTitle && w.title.toLowerCase() !== targetTitle) continue;
        return w.hwnd;
      }
      return 0;
    },

    WindowFromPoint: (x: number, y: number) => {
      for (let i = kernel.windows.length - 1; i >= 0; i--) {
        const w = kernel.windows[i];
        if (w.visible && x >= w.x && x < w.x + w.width && y >= w.y && y < w.y + w.height) {
          return w.hwnd;
        }
      }
      return 0;
    },

    GetMessagePos: () => ((ctx.cursorPos.y & 0xffff) << 16) | (ctx.cursorPos.x & 0xffff),

    OffsetRect: (lprc: number, dx: number, dy: number) => {
      if (!lprc || !ctx.memory) return 0;
      const dv = new DataView(ctx.memory.buffer);
      dv.setInt32(lprc + 0, dv.getInt32(lprc + 0, true) + dx, true);
      dv.setInt32(lprc + 4, dv.getInt32(lprc + 4, true) + dy, true);
      dv.setInt32(lprc + 8, dv.getInt32(lprc + 8, true) + dx, true);
      dv.setInt32(lprc + 12, dv.getInt32(lprc + 12, true) + dy, true);
      return 1;
    },

    GetAsyncKeyState: (vKey: number) => ctx.keyStates.get(vKey & 0xff) ?? 0,

    TrackPopupMenuEx: (
      _hMenu: number,
      _fuFlags: number,
      _x: number,
      _y: number,
      _hwnd: number,
      _lptpm: number
    ) => 1,

    GetMenuItemID: (hMenu: number, nPos: number) => {
      const item = kernel.GetMenuRecord(hMenu)?.items[nPos];
      if (!item || item.hSubMenu) return -1;
      return item.id;
    },

    GetMenuState: (hMenu: number, uId: number, uFlags: number) => {
      const rec = kernel.GetMenuRecord(hMenu);
      if (!rec) return -1;
      const item = (uFlags & 0x0400 /* MF_BYPOSITION */)
        ? rec.items[uId]
        : rec.items.find((i) => i.id === uId);
      if (!item) return -1;
      let flags = 0;
      if (item.checked) flags |= 0x0008;
      if (item.disabled) flags |= 0x0001 | 0x0002;
      if (item.isSeparator) flags |= 0x0800;
      if (item.hSubMenu) flags |= 0x0010;
      return flags;
    },

    GetMenuStringW: (hMenu: number, uIDItem: number, lpString: number, cchMax: number, uFlags: number) => {
      const rec = kernel.GetMenuRecord(hMenu);
      const item = rec
        ? ((uFlags & 0x0400 /* MF_BYPOSITION */) ? rec.items[uIDItem] : rec.items.find((i) => i.id === uIDItem))
        : undefined;
      const text = item?.text ?? "";
      if (!lpString || cchMax <= 0 || !ctx.memory) return text.length;
      return ctx.writeWideString(lpString, text, cchMax);
    },

    RemoveMenu: (hMenu: number, uPosition: number, uFlags: number) =>
      kernel.DeleteMenu(hMenu, uPosition, uFlags) ? 1 : 0,

    CreateFontW: (
      cHeight: number,
      _cWidth: number,
      _cEscapement: number,
      _cOrientation: number,
      cWeight: number,
      bItalic: number,
      _bUnderline: number,
      _bStrikeOut: number,
      _iCharSet: number,
      _iOutPrecision: number,
      _iClipPrecision: number,
      _iQuality: number,
      _iPitchAndFamily: number,
      pszFaceName: number
    ) => {
      const faceName = pszFaceName && ctx.memory ? ctx.readWideString(pszFaceName) : "Fixedsys";
      const handle = ++ctx.nextGdiHandle;
      ctx.gdiMap.set(handle, {
        type: "font",
        height: Math.abs(cHeight) || 14,
        weight: cWeight || 400,
        italic: bItalic !== 0,
        faceName,
      });
      return handle;
    },

    GetObjectW: (hgdiobj: number, cbBuffer: number, lpvObject: number) => {
      if (!ctx.memory) return 0;
      const obj = ctx.gdiMap.get(hgdiobj);
      const isStockFont = !obj && hgdiobj >= 10 && hgdiobj <= 17;
      if (!obj && !isStockFont) return 0;
      if (obj?.type === "bitmap") {
        if (!lpvObject) return 24;
        if (cbBuffer >= 24) {
          const dv = new DataView(ctx.memory.buffer);
          const w = obj.width || obj.canvas?.width || 16;
          const h = obj.height || obj.canvas?.height || 16;
          dv.setInt32(lpvObject + 0, 0, true);
          dv.setInt32(lpvObject + 4, w, true);
          dv.setInt32(lpvObject + 8, h, true);
          dv.setInt32(lpvObject + 12, Math.ceil((w * 32) / 8), true);
          dv.setUint16(lpvObject + 16, 1, true);
          dv.setUint16(lpvObject + 18, 32, true);
          dv.setUint32(lpvObject + 20, 0, true);
          return 24;
        }
      }
      if (obj?.type === "font" || isStockFont) {
        if (!lpvObject) return 92; // sizeof(LOGFONTW)
        if (cbBuffer >= 92) {
          const dv = new DataView(ctx.memory.buffer);
          new Uint8Array(ctx.memory.buffer, lpvObject, 92).fill(0);
          dv.setInt32(lpvObject + 0, -(Math.abs(obj?.height) || 12), true);
          dv.setInt32(lpvObject + 16, obj?.weight || 400, true);
          dv.setUint8(lpvObject + 20, obj?.italic ? 1 : 0);
          ctx.writeWideString(lpvObject + 28, obj?.faceName || "MS Sans Serif", 32);
          return 92;
        }
      }
      return 0;
    },

    GetBitmapBits: (_hbit: number, _cb: number, _lpvBits: number) => 0,
    GetEnhMetaFileBits: (_hemf: number, _nSize: number, _lpData: number) => 0,
    GetEnhMetaFileDescriptionW: (_hemf: number, _cch: number, _lpDesc: number) => 0,
    GetMetaFileBitsEx: (_hmf: number, _cbBuffer: number, _lpData: number) => 0,

    CopyFileW: (lpExisting: number, lpNew: number, bFailIfExists: number) => {
      if (!lpExisting || !lpNew || !ctx.memory) return 0;
      const src = ctx.readWideString(lpExisting);
      const dst = ctx.readWideString(lpNew);
      let found: Uint8Array | undefined;
      for (const [k, v] of ctx.fileDataCache.entries()) {
        if (k.toLowerCase() === src.toLowerCase()) { found = v; break; }
      }
      if (!found) return 0;
      if (bFailIfExists && ctx.fileDataCache.has(dst)) return 0;
      const copy = new Uint8Array(found);
      ctx.fileDataCache.set(dst, copy);
      vfs.writeBinaryFile(dst, copy).catch(() => {});
      return 1;
    },

    CreateDirectoryW: (_lpPathName: number, _lpSec: number) => 1,

    GetFullPathNameW: (lpFileName: number, nBufferLength: number, lpBuffer: number, lpFilePart: number) => {
      if (!lpFileName || !ctx.memory) return 0;
      const raw = ctx.readWideString(lpFileName);
      const full = /^[A-Za-z]:/.test(raw) ? raw : `C:\\${raw.replace(/^[\\/]+/, "")}`;
      if (!lpBuffer || nBufferLength === 0) return full.length + 1;
      const written = ctx.writeWideString(lpBuffer, full, nBufferLength);
      if (lpFilePart) {
        const slash = Math.max(full.lastIndexOf("\\"), full.lastIndexOf("/"));
        new DataView(ctx.memory.buffer).setUint32(lpFilePart, lpBuffer + (slash + 1) * 2, true);
      }
      return written;
    },

    GetModuleFileNameW: (_hModule: number, lpFilename: number, nSize: number) => {
      if (!lpFilename || nSize <= 0 || !ctx.memory) return 0;
      return ctx.writeWideString(lpFilename, "C:\\wasm_application\\frhed.exe", nSize);
    },

    FindResourceW: (hModule: number, lpName: number, lpType: number) =>
      mod.FindResourceExW(hModule, lpType, lpName, 0),
    FindResourceExW: (hModule: number, lpType: number, lpName: number, _wLanguage: number) => {
      if (lpType !== 6 /* RT_STRING */ || !ctx.memory || lpName <= 0 || lpName > 0xffff) return 0;
      const bundle = ctx.options.resourceBundle || resolveResourceBundle(hModule) || resolveResourceBundle(ctx.hInstance);
      const st = bundle?.stringTable;
      if (!st) return 0;
      const baseId = (lpName - 1) * 16;
      const strings: string[] = [];
      let anyFound = false;
      let totalU16 = 0;
      for (let i = 0; i < 16; i++) {
        const s = st[baseId + i] ?? "";
        if (s) anyFound = true;
        strings.push(s);
        totalU16 += 1 + s.length;
      }
      if (!anyFound) return 0;
      const byteSize = totalU16 * 2;
      const ptr = ctx.allocateMemory(byteSize);
      if (!ptr) return 0;
      const dv = new DataView(ctx.memory.buffer);
      let off = ptr;
      for (const s of strings) {
        dv.setUint16(off, s.length, true);
        off += 2;
        for (let j = 0; j < s.length; j++) {
          dv.setUint16(off, s.charCodeAt(j), true);
          off += 2;
        }
      }
      const handle = ++ctx.nextGdiHandle;
      ctx.gdiMap.set(handle, { type: "res_block", ptr, size: byteSize });
      return handle;
    },

    GetLocaleInfoW: (_Locale: number, LCType: number, lpLCData: number, cchData: number) => {
      const str = LCType === 0x23 || LCType === 0x25 ? "1" : "en-US";
      if (!lpLCData || cchData <= 0 || !ctx.memory) return str.length + 1;
      return ctx.writeWideString(lpLCData, str, cchData) + 1;
    },

    GetThreadLocale: () => 0x0409, // en-US
    EnumSystemLocalesW: (_lpLocaleEnumProc: number, _dwFlags: number) => 1,

    GetProfileIntW: (_lpAppName: number, _lpKeyName: number, nDefault: number) => nDefault,

    CharToOemBuffA: (lpszSrc: number, lpszDst: number, cchDstLength: number) => {
      if (!lpszSrc || !lpszDst || !ctx.memory || cchDstLength <= 0) return 0;
      const mem = new Uint8Array(ctx.memory.buffer);
      mem.copyWithin(lpszDst, lpszSrc, lpszSrc + cchDstLength);
      return 1;
    },

    IsDBCSLeadByteEx: (_CodePage: number, _TestChar: number) => 0,

    FatalAppExitA: (_uAction: number, lpMessageText: number) => {
      const msg = lpMessageText && ctx.memory ? ctx.readCString(lpMessageText) : "FatalAppExit";
      console.error("[WASM FatalAppExit]", msg);
    },

    ShellExecuteW: (
      _hwnd: number,
      _lpOperation: number,
      lpFile: number,
      _lpParameters: number,
      _lpDirectory: number,
      _nShowCmd: number
    ) => {
      const file = lpFile && ctx.memory ? ctx.readWideString(lpFile) : "";
      if (file) StartNotepad(480, 80, file);
      return 32;
    },

    // --- OLE DnD / Shell Folder / Hardware Stubs ---
    // shortcut: browser WASM cannot run OLE COM drag-drop or raw disk DeviceIoControl
    OleInitialize: (_pvReserved: number) => 0,
    OleUninitialize: () => {},
    RegisterDragDrop: (_hwnd: number, _pDropTarget: number) => 0,
    RevokeDragDrop: (_hwnd: number) => 0,
    DoDragDrop: (_pDataObj: number, _pDropSource: number, _dwOKEffects: number, _pdwEffect: number) => 0x00040101,
    ReleaseStgMedium: (_pmedium: number) => {},
    CreateStreamOnHGlobal: (_hGlobal: number, _fDeleteOnRelease: number, _ppstm: number) => 0x80004001,
    GetHGlobalFromStream: (_pstm: number, _phglobal: number) => 0x80004001,
    CoLockObjectExternal: (_pUnk: number, _fLock: number, _fLastUnlockReleases: number) => 0,
    SHBrowseForFolderW: (_lpbi: number) => 0,
    SHGetDesktopFolder: (_ppshf: number) => 0x80004001,
    SHGetMalloc: (_ppMalloc: number) => 0x80004001,
    CoGetMalloc: (_dwMemContext: number, _ppMalloc: number) => 0x80004001,
    SHGetPathFromIDListW: (_pidl: number, _pszPath: number) => 0,
    DeviceIoControl: (
      _hDevice: number,
      _dwIoControlCode: number,
      _lpInBuffer: number,
      _nInBufferSize: number,
      _lpOutBuffer: number,
      _nOutBufferSize: number,
      _lpBytesReturned: number,
      _lpOverlapped: number
    ) => 0,

    // --- DeferWindowPos batching (real MoveWindow) ---
    BeginDeferWindowPos: (_nNumWindows: number) => {
      const h = ++ctx.nextGdiHandle;
      ctx.gdiMap.set(h, { type: "hdwp", ops: [] as Array<any> });
      return h;
    },
    DeferWindowPos: (
      hWinPosInfo: number,
      hWnd: number,
      _hWndInsertAfter: number,
      x: number,
      y: number,
      cx: number,
      cy: number,
      uFlags: number
    ) => {
      const rec = ctx.gdiMap.get(hWinPosInfo);
      if (rec?.type === "hdwp") {
        rec.ops.push({ hWnd, x, y, cx, cy, uFlags });
      }
      return hWinPosInfo;
    },
    EndDeferWindowPos: (hWinPosInfo: number) => {
      const rec = ctx.gdiMap.get(hWinPosInfo);
      if (rec?.type === "hdwp") {
        for (const op of rec.ops) {
          const w = kernel.getWindow(op.hWnd);
          if (!w) continue;
          const nx = (op.uFlags & 0x0002 /* SWP_NOMOVE */) ? w.x : op.x;
          const ny = (op.uFlags & 0x0002 /* SWP_NOMOVE */) ? w.y : op.y;
          const nw = (op.uFlags & 0x0001 /* SWP_NOSIZE */) ? w.width : op.cx;
          const nh = (op.uFlags & 0x0001 /* SWP_NOSIZE */) ? w.height : op.cy;
          kernel.MoveWindow(op.hWnd, nx, ny, nw, nh, true);
        }
        ctx.gdiMap.delete(hWinPosInfo);
      }
      return 1;
    },

    // --- WH_CBT hooks (used by winefile MDI child creation) ---
    SetWindowsHookExW: (idHook: number, lpfn: number, _hmod: number, _dwThreadId: number) => {
      const id = ++ctx.nextGdiHandle;
      if (idHook === 5 /* WH_CBT */ && lpfn) {
        const listener = (hwnd: number) => {
          ctx.invokeWasmCallback(lpfn, 3 /* HCBT_CREATEWND */, hwnd, 0);
        };
        kernel.cbtCreateListeners.add(listener);
        ctx.cbtHooks.push({ id, fnIdx: lpfn });
        ctx.gdiMap.set(id, { type: "hook", listener });
      }
      return id;
    },
    UnhookWindowsHookEx: (hhk: number) => {
      const rec = ctx.gdiMap.get(hhk);
      if (rec?.type === "hook" && rec.listener) {
        kernel.cbtCreateListeners.delete(rec.listener);
        ctx.gdiMap.delete(hhk);
      }
      ctx.cbtHooks = ctx.cbtHooks.filter((h) => h.id !== hhk);
      return 1;
    },
    CallNextHookEx: (_hhk: number, _nCode: number, _wParam: number, _lParam: number) => 0,
    GetCurrentThreadId: () => 1,

    // --- Window state & status bar W ---
    IsIconic: (hwnd: number) => (kernel.getWindow(hwnd)?.minimized ? 1 : 0),
    IsZoomed: (hwnd: number) => (kernel.getWindow(hwnd)?.maximized ? 1 : 0),
    IsWindowVisible: (hwnd: number) => (kernel.getWindow(hwnd)?.visible ? 1 : 0),
    GetWindowInfo: (hwnd: number, pwi: number) => {
      const w = kernel.getWindow(hwnd);
      if (!w || !pwi || !ctx.memory) return 0;
      const dv = new DataView(ctx.memory.buffer);
      dv.setUint32(pwi + 0, 60, true);
      dv.setInt32(pwi + 4, w.x, true);
      dv.setInt32(pwi + 8, w.y, true);
      dv.setInt32(pwi + 12, w.x + w.width, true);
      dv.setInt32(pwi + 16, w.y + w.height, true);
      dv.setInt32(pwi + 20, w.x, true);
      dv.setInt32(pwi + 24, w.y, true);
      dv.setInt32(pwi + 28, w.x + w.width, true);
      dv.setInt32(pwi + 32, w.y + w.height, true);
      dv.setUint32(pwi + 36, w.style >>> 0, true);
      dv.setUint32(pwi + 40, w.exStyle >>> 0, true);
      dv.setUint32(pwi + 44, kernel.activeHwnd === hwnd ? 1 : 0, true);
      dv.setUint32(pwi + 48, 2, true);
      dv.setUint32(pwi + 52, 2, true);
      return 1;
    },
    ScrollWindowEx: (hWnd: number) => {
      kernel.SendMessage(hWnd, 0x000f /* WM_PAINT */, 0, 0);
      return 1;
    },
    CreateStatusWindowW: (style: number, lpszText: number, hwndParent: number, wID: number) => {
      const text = lpszText && ctx.memory ? ctx.readWideString(lpszText) : "";
      return kernel.CreateWindowEx(
        0,
        "msctls_statusbar32",
        text,
        style,
        0,
        0,
        400,
        20,
        hwndParent || null,
        wID || null
      );
    },

    // --- Drive, directory, and VFS file metadata APIs ---
    GetCurrentDirectoryW: (nBufferLength: number, lpBuffer: number) => {
      const dir = ctx.currentDir || "C:\\";
      if (!lpBuffer || nBufferLength <= 0 || !ctx.memory) return dir.length + 1;
      return ctx.writeWideString(lpBuffer, dir, nBufferLength);
    },
    SetCurrentDirectoryW: (lpPathName: number) => {
      if (!lpPathName || !ctx.memory) return 0;
      ctx.currentDir = ctx.readWideString(lpPathName) || "C:\\";
      return 1;
    },
    GetLogicalDriveStringsW: (nBufferLength: number, lpBuffer: number) => {
      const drives = "C:\\\0";
      if (!lpBuffer || nBufferLength <= 0 || !ctx.memory) return drives.length + 1;
      const dv = new DataView(ctx.memory.buffer);
      const n = Math.min(drives.length, nBufferLength - 1);
      for (let i = 0; i < n; i++) dv.setUint16(lpBuffer + i * 2, drives.charCodeAt(i), true);
      dv.setUint16(lpBuffer + n * 2, 0, true);
      return n;
    },
    GetDriveTypeW: (_lpRootPathName: number) => 3 /* DRIVE_FIXED */,
    GetVolumeInformationW: (
      _lpRootPathName: number,
      lpVolumeNameBuffer: number,
      nVolumeNameSize: number,
      lpVolumeSerialNumber: number,
      lpMaximumComponentLength: number,
      lpFileSystemFlags: number,
      lpFileSystemNameBuffer: number,
      nFileSystemNameSize: number
    ) => {
      if (!ctx.memory) return 0;
      const dv = new DataView(ctx.memory.buffer);
      if (lpVolumeNameBuffer && nVolumeNameSize > 0) ctx.writeWideString(lpVolumeNameBuffer, "WIN32-VFS", nVolumeNameSize);
      if (lpVolumeSerialNumber) dv.setUint32(lpVolumeSerialNumber, 0x19980625, true);
      if (lpMaximumComponentLength) dv.setUint32(lpMaximumComponentLength, 255, true);
      if (lpFileSystemFlags) dv.setUint32(lpFileSystemFlags, 0, true);
      if (lpFileSystemNameBuffer && nFileSystemNameSize > 0) ctx.writeWideString(lpFileSystemNameBuffer, "FAT32", nFileSystemNameSize);
      return 1;
    },
    GetDiskFreeSpaceExW: (
      _lpDirectoryName: number,
      lpFreeBytesAvailable: number,
      lpTotalNumberOfBytes: number,
      lpTotalNumberOfFreeBytes: number
    ) => {
      if (!ctx.memory) return 0;
      const dv = new DataView(ctx.memory.buffer);
      const total = 512n * 1024n * 1024n;
      const free = 480n * 1024n * 1024n;
      if (lpFreeBytesAvailable) dv.setBigUint64(lpFreeBytesAvailable, free, true);
      if (lpTotalNumberOfBytes) dv.setBigUint64(lpTotalNumberOfBytes, total, true);
      if (lpTotalNumberOfFreeBytes) dv.setBigUint64(lpTotalNumberOfFreeBytes, free, true);
      return 1;
    },
    GetFileAttributesW: (lpFileName: number) => {
      if (!lpFileName || !ctx.memory) return -1;
      const p = ctx.readWideString(lpFileName).replace(/\//g, "\\").replace(/\\+$/, "").toLowerCase();
      if (!p || p === "c:" || ctx.vfsDirCache.has(p + "\\")) return 0x10 /* FILE_ATTRIBUTE_DIRECTORY */;
      const slash = p.lastIndexOf("\\");
      const dir = slash >= 0 ? p.slice(0, slash + 1) : "c:\\";
      const name = slash >= 0 ? p.slice(slash + 1) : p;
      const found = ctx.vfsDirCache.get(dir)?.find((e) => e.name.toLowerCase() === name);
      if (found) return found.isDirectory ? 0x10 : 0x80;
      for (const k of ctx.fileDataCache.keys()) {
        if (k.replace(/\//g, "\\").toLowerCase() === p) return 0x80;
      }
      return -1;
    },
    GetFileAttributesExW: (lpFileName: number, _fInfoLevelId: number, lpFileInformation: number) => {
      if (!lpFileName || !lpFileInformation || !ctx.memory) return 0;
      const attrs = mod.GetFileAttributesW(lpFileName);
      if (attrs === -1) return 0;
      const dv = new DataView(ctx.memory.buffer);
      dv.setUint32(lpFileInformation + 0, attrs, true);
      dv.setUint32(lpFileInformation + 28, 0, true);
      dv.setUint32(lpFileInformation + 32, 0, true);
      return 1;
    },
    GetFileInformationByHandle: (hFile: number, lpFileInformation: number) => {
      if (!lpFileInformation || !ctx.memory) return 0;
      const rec = ctx.openFileMap.get(hFile);
      if (!rec) return 0;
      const dv = new DataView(ctx.memory.buffer);
      dv.setUint32(lpFileInformation + 0, 0x80, true);
      dv.setUint32(lpFileInformation + 32, 0, true);
      dv.setUint32(lpFileInformation + 36, rec.length >>> 0, true);
      dv.setUint32(lpFileInformation + 40, 1, true);
      dv.setUint32(lpFileInformation + 44, 0, true);
      dv.setUint32(lpFileInformation + 48, hFile >>> 0, true);
      return 1;
    },
    CompareFileTime: (lp1: number, lp2: number) => {
      if (!ctx.memory || !lp1 || !lp2) return 0;
      const dv = new DataView(ctx.memory.buffer);
      const a = dv.getBigUint64(lp1, true);
      const b = dv.getBigUint64(lp2, true);
      return a < b ? -1 : a > b ? 1 : 0;
    },
    FileTimeToLocalFileTime: (lpFileTime: number, lpLocalFileTime: number) => {
      if (!ctx.memory || !lpFileTime || !lpLocalFileTime) return 0;
      const dv = new DataView(ctx.memory.buffer);
      dv.setUint32(lpLocalFileTime + 0, dv.getUint32(lpFileTime + 0, true), true);
      dv.setUint32(lpLocalFileTime + 4, dv.getUint32(lpFileTime + 4, true), true);
      return 1;
    },
    SetErrorMode: (_uMode: number) => 0,

    // --- Text, GDI clipping, ImageList & Icon helpers ---
    DrawTextW: (hdcHandle: number, lpchText: number, cchText: number, lprc: number, format: number) => {
      const hdc = ctx.hdcMap.get(hdcHandle);
      if (!ctx.memory || !lpchText) return 0;
      const raw = ctx.readWideString(lpchText);
      const text = cchText >= 0 ? raw.slice(0, cchText) : raw;
      const fontObj = (hdc as any)?.selectedFont;
      const fontSize = fontObj && Math.abs(fontObj.height) ? Math.abs(fontObj.height) : 13;
      const charW = Math.round(fontSize * 0.55) || 7;
      if (lprc && (format & 0x0400 /* DT_CALCRECT */)) {
        const dv = new DataView(ctx.memory.buffer);
        const left = dv.getInt32(lprc + 0, true);
        const top = dv.getInt32(lprc + 4, true);
        dv.setInt32(lprc + 8, left + text.length * charW, true);
        dv.setInt32(lprc + 12, top + fontSize, true);
        return fontSize;
      }
      if (lprc && text.length > 0) {
        const dv = new DataView(ctx.memory.buffer);
        const left = dv.getInt32(lprc + 0, true);
        const top = dv.getInt32(lprc + 4, true);
        const right = dv.getInt32(lprc + 8, true);
        const bottom = dv.getInt32(lprc + 12, true);
        const odRow = (hdc as any)?._ownerDrawRow;
        if (odRow) {
          const topOff = odRow._rcTop ?? 0;
          const align: "left" | "center" | "right" =
            (format & 0x0002 /* DT_RIGHT */)
              ? "right"
              : (format & 0x0001 /* DT_CENTER */)
              ? "center"
              : "left";
          odRow.texts.push({
            x: left,
            y: top - topOff,
            width: right > left ? right - left : undefined,
            text,
            color: hdc?.textColor || "#000000",
            align,
          });
        }
        if (hdc?.ctx) {
          hdc.ctx.font = `${fontSize}px "${fontObj?.faceName || "MS Sans Serif"}", "Pixelated MS Sans Serif", Tahoma, sans-serif`;
          hdc.ctx.fillStyle = hdc.textColor || "#000000";
          hdc.ctx.textBaseline = "top";
          let x = left;
          if (format & 0x0002 /* DT_RIGHT */) {
            x = Math.max(left, right - text.length * charW);
          } else if (format & 0x0001 /* DT_CENTER */) {
            x = left + Math.max(0, Math.floor((right - left - text.length * charW) / 2));
          }
          const y = (format & 0x0004 /* DT_VCENTER */) ? top + Math.max(0, Math.floor((bottom - top - fontSize) / 2)) : top;
          hdc.ctx.fillText(text, x, y);
        }
      }
      return fontSize;
    },
    CharUpperW: (lpsz: number) => {
      if (lpsz <= 0xffff) return String.fromCharCode(lpsz).toUpperCase().charCodeAt(0);
      if (ctx.memory) {
        const s = ctx.readWideString(lpsz).toUpperCase();
        ctx.writeWideString(lpsz, s, s.length + 1);
      }
      return lpsz;
    },
    lstrcmpiW: (lp1: number, lp2: number) => {
      const a = lp1 && ctx.memory ? ctx.readWideString(lp1).toLowerCase() : "";
      const b = lp2 && ctx.memory ? ctx.readWideString(lp2).toLowerCase() : "";
      return a < b ? -1 : a > b ? 1 : 0;
    },
    GetNumberFormatW: (
      _Locale: number,
      _dwFlags: number,
      lpValue: number,
      _lpFormat: number,
      lpNumberStr: number,
      cchNumber: number
    ) => {
      const raw = lpValue && ctx.memory ? ctx.readWideString(lpValue) : "0";
      const num = Number(raw);
      const formatted = Number.isFinite(num) ? Math.trunc(num).toLocaleString("en-US") : raw;
      if (!lpNumberStr || cchNumber <= 0 || !ctx.memory) return formatted.length + 1;
      return ctx.writeWideString(lpNumberStr, formatted, cchNumber) + 1;
    },
    StrFormatByteSizeW: (dw: bigint | number, pszBuf: number, cchBuf: number) => {
      const bytes = Math.max(0, Number(dw));
      const str =
        bytes >= 1048576
          ? `${(bytes / 1048576).toFixed(1)} MB`
          : bytes >= 1024
          ? `${(bytes / 1024).toFixed(1)} KB`
          : `${bytes} bytes`;
      if (pszBuf && cchBuf > 0 && ctx.memory) ctx.writeWideString(pszBuf, str, cchBuf);
      return pszBuf;
    },
    SetRectEmpty: (lprc: number) => {
      if (!ctx.memory || !lprc) return 0;
      const dv = new DataView(ctx.memory.buffer);
      dv.setInt32(lprc + 0, 0, true);
      dv.setInt32(lprc + 4, 0, true);
      dv.setInt32(lprc + 8, 0, true);
      dv.setInt32(lprc + 12, 0, true);
      return 1;
    },
    CreateRectRgnIndirect: (lprc: number) => {
      const h = ++ctx.nextGdiHandle;
      if (ctx.memory && lprc) {
        const dv = new DataView(ctx.memory.buffer);
        ctx.gdiMap.set(h, {
          type: "region",
          left: dv.getInt32(lprc + 0, true),
          top: dv.getInt32(lprc + 4, true),
          right: dv.getInt32(lprc + 8, true),
          bottom: dv.getInt32(lprc + 12, true),
        });
      }
      return h;
    },
    GetClipRgn: (_hdc: number, _hrgn: number) => 0,
    ExtSelectClipRgn: (_hdc: number, _hrgn: number, _mode: number) => 2 /* SIMPLEREGION */,
    ImageList_LoadImageW: (_hi: number, _lpbmp: number, cx: number) => {
      const h = ++ctx.nextGdiHandle;
      ctx.gdiMap.set(h, { type: "imagelist", cx: cx || 16 });
      return h;
    },
    ImageList_DrawEx: (
      _himl: number,
      i: number,
      hdcHandle: number,
      x: number,
      y: number,
      dx: number,
      dy: number
    ) => {
      const hdc = ctx.hdcMap.get(hdcHandle);
      const odRow = (hdc as any)?._ownerDrawRow;
      if (odRow) {
        const topOff = odRow._rcTop ?? 0;
        odRow.icons.push({
          x,
          y: y - topOff,
          width: dx || 16,
          height: dy || 13,
          imageIndex: i,
        });
      }
      if (hdc?.ctx) {
        // Fallback canvas glyph when an explicit canvas is registered
        const w = dx || 14;
        const h = dy || 12;
        hdc.ctx.fillStyle = i >= 3 ? "#f5cc45" : "#d8e4f0";
        hdc.ctx.fillRect(x + 1, y + 2, w - 2, h - 3);
        hdc.ctx.strokeStyle = "#5a5a5a";
        hdc.ctx.strokeRect(x + 1, y + 2, w - 2, h - 3);
      }
      return 1;
    },
    ImageList_Destroy: (himl: number) => {
      ctx.gdiMap.delete(himl);
      return 1;
    },
    ExtractIconExW: () => 0,
    DrawIconEx: () => 1,
    DestroyIcon: () => 1,

    // --- Version / Shell PIDL / CommDlg / WNet stubs ---
    // shortcut: browser WASM has no PE version resources, Windows PIDL shell namespace, or SMB shares
    CommDlgExtendedError: () => 0,
    GetFileVersionInfoSizeW: () => 0,
    GetFileVersionInfoW: () => 0,
    VerQueryValueW: () => 0,
    ILClone: () => 0,
    ILCombine: () => 0,
    SHBindToParent: () => 0x80004001,
    SHGetDataFromIDListW: () => 0x80004001,
    SHFileOperationW: () => 0,
    ShellExecuteExW: () => 1,
    WNetConnectionDialog: () => 0,
    WNetDisconnectDialog: () => 0,
    WNetGetLastErrorW: () => 0,
  };

  return mod;
}
