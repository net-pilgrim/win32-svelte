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
      if (!obj) return 0;
      if (obj.type === "bitmap") {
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
      if (obj.type === "font") {
        if (!lpvObject) return 92; // sizeof(LOGFONTW)
        if (cbBuffer >= 92) {
          const dv = new DataView(ctx.memory.buffer);
          new Uint8Array(ctx.memory.buffer, lpvObject, 92).fill(0);
          dv.setInt32(lpvObject + 0, -(obj.height || 14), true);
          dv.setInt32(lpvObject + 16, obj.weight || 400, true);
          dv.setUint8(lpvObject + 20, obj.italic ? 1 : 0);
          ctx.writeWideString(lpvObject + 28, obj.faceName || "Fixedsys", 32);
          return 92;
        }
      }
      return 0;
    },

    GetBitmapBits: (_hbit: number, _cb: number, _lpvBits: number) => 0,
    GetEnhMetaFileBits: (_hemf: number, _nSize: number, _lpData: number) => 0,
    GetEnhMetaFileDescriptionW: (_hemf: number, _cch: number, _lpDesc: number) => 0,
    GetMetaFileBitsEx: (_hmf: number, _cbBuffer: number, _lpData: number) => 0,

    FindNextFileW: (_hFindFile: number, _lpFindFileData: number) => 0,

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
  };

  return mod;
}
