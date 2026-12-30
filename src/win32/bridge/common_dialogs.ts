import type { BridgeContext } from "./context";
import { kernel, vfs, GetWindowText } from "../kernel.svelte";
import { PrinterHDC } from "../print";

function readDoubleNullString(memory: WebAssembly.Memory, ptr: number, isWide: boolean): string {
  if (!ptr) return "";
  const maxUnits = 1024;
  const out: string[] = [];
  if (isWide) {
    const view = new DataView(memory.buffer);
    for (let i = 0; i < maxUnits; i++) {
      const code = view.getUint16(ptr + i * 2, true);
      if (code === 0) {
        if (view.getUint16(ptr + (i + 1) * 2, true) === 0) break;
        out.push("\0");
      } else {
        out.push(String.fromCharCode(code));
      }
    }
  } else {
    const u8 = new Uint8Array(memory.buffer);
    for (let i = 0; i < maxUnits; i++) {
      const b = u8[ptr + i];
      if (b === 0) {
        if (u8[ptr + i + 1] === 0) break;
        out.push("\0");
      } else {
        out.push(String.fromCharCode(b));
      }
    }
  }
  return out.join("");
}

function handleFileDialog(
  ctx: BridgeContext,
  lpofn: number,
  isWide: boolean,
  isSave: boolean
): number {
  if (!ctx.memory || !lpofn) return 0;

  const view = new DataView(ctx.memory.buffer);
  const hwndOwner = view.getUint32(lpofn + 4, true);
  const lpstrFilter = view.getUint32(lpofn + 12, true);
  const lpstrFile = view.getUint32(lpofn + 28, true);
  const nMaxFile = view.getUint32(lpofn + 32, true) || 260;
  const lpstrFileTitle = view.getUint32(lpofn + 36, true);
  const nMaxFileTitle = view.getUint32(lpofn + 40, true) || 260;
  const lpstrInitialDir = view.getUint32(lpofn + 44, true);
  const lpstrTitle = view.getUint32(lpofn + 48, true);
  const flags = view.getUint32(lpofn + 52, true);
  const lpstrDefExt = view.getUint32(lpofn + 60, true);
  const lpfnHook = view.getUint32(lpofn + 68, true);

  const readStr = (p: number) => (p ? (isWide ? ctx.readWideString(p) : ctx.readCString(p)) : "");
  const writeStr = (p: number, s: string, maxLen: number) =>
    isWide ? ctx.writeWideString(p, s, maxLen) : ctx.writeCString(p, s, maxLen);

  const filterStr = lpstrFilter ? readDoubleNullString(ctx.memory, lpstrFilter, isWide) : "";
  const defExtStr = readStr(lpstrDefExt);
  const existingFile = readStr(lpstrFile);
  let initialDirStr = readStr(lpstrInitialDir) || "C:\\My Documents";
  const titleStr = readStr(lpstrTitle) || (isSave ? "Save As" : "Open");

  let defaultFile = "";
  if (existingFile) {
    const norm = existingFile.replace(/\//g, "\\");
    const lastSlash = norm.lastIndexOf("\\");
    if (lastSlash >= 0) {
      if (!readStr(lpstrInitialDir)) initialDirStr = norm.slice(0, lastSlash) || "C:\\";
      defaultFile = norm.slice(lastSlash + 1);
    } else {
      defaultFile = norm;
    }
  }
  if (!defaultFile) {
    if (isSave) {
      defaultFile = defExtStr ? `untitled.${defExtStr.replace(/^\./, "")}` : "Document.txt";
    } else if (filterStr.toLowerCase().includes("emf") || defExtStr.toLowerCase().includes("emf")) {
      defaultFile = "emf8.emf";
    } else if (filterStr.toLowerCase().includes("bmp") || defExtStr.toLowerCase().includes("bmp")) {
      defaultFile = "Apollo11.bmp";
    } else {
      defaultFile = "Welcome.txt";
    }
  }

  const writeChosenPath = (chosenPath: string) => {
    if (!ctx.memory) return;
    const fileName = chosenPath.replace(/\\/g, "/").split("/").pop() || "Untitled";
    if (lpstrFile) writeStr(lpstrFile, chosenPath, nMaxFile);
    if (lpstrFileTitle) writeStr(lpstrFileTitle, fileName, nMaxFileTitle);
    const dv = new DataView(ctx.memory.buffer);
    const fileOffset = Math.max(0, chosenPath.length - fileName.length);
    const dotIdx = fileName.lastIndexOf(".");
    const extOffset = dotIdx >= 0 ? fileOffset + dotIdx + 1 : 0;
    dv.setUint16(lpofn + 56, fileOffset, true);
    dv.setUint16(lpofn + 58, extOffset, true);
  };

  const OFN_ENABLEHOOK = 0x0020;
  const hookFn =
    (flags & OFN_ENABLEHOOK) && lpfnHook && ctx.table ? ctx.table.get(lpfnHook) : null;

  const dialogOpts = {
    hwndOwner: hwndOwner || null,
    initialDir: initialDirStr,
    filter: filterStr,
    title: titleStr,
    fileName: defaultFile,
    defExt: defExtStr,
  };

  // JSPI mode: suspend WASM stack until the user confirms or cancels the real modal dialog
  if (ctx.jspiEnabled) {
    const promise = isSave
      ? kernel.GetSaveFileName(dialogOpts)
      : kernel.GetOpenFileName(dialogOpts);
    return promise.then(async (chosenPath) => {
      if (!chosenPath || !ctx.memory) return 0;
      writeChosenPath(chosenPath);
      if (!isSave) {
        try {
          const bytes = await vfs.readBinaryFile(chosenPath);
          ctx.fileDataCache.set(chosenPath, bytes);
        } catch {}
      }
      if (typeof hookFn === "function") {
        ctx.invokeWasmCallback(lpfnHook, hwndOwner, 0x004e /* WM_NOTIFY */, 0xfffffda2 /* CDN_FILEOK */, lpofn);
      }
      return 1;
    }) as any;
  }

  if (typeof hookFn === "function") {
    const promise = isSave
      ? kernel.GetSaveFileName(dialogOpts)
      : kernel.GetOpenFileName(dialogOpts);
    promise.then(async (chosenPath) => {
      if (!chosenPath || !ctx.memory) return;
      writeChosenPath(chosenPath);
      if (!isSave) {
        try {
          const bytes = await vfs.readBinaryFile(chosenPath);
          ctx.fileDataCache.set(chosenPath, bytes);
        } catch {
          // Leave cache empty so CreateFile fallback can handle synthetic files
        }
      }
      // Deliver CDN_FILEOK via WM_NOTIFY to the OFN hook proc
      hookFn(hwndOwner, 0x004e /* WM_NOTIFY */, 0xfffffda2 /* CDN_FILEOK */, lpofn);
    });
    return 0;
  }

  // Legacy synchronous fallback for Win32/Wine apps without OFN_ENABLEHOOK
  const baseDir = initialDirStr.endsWith("\\") ? initialDirStr.slice(0, -1) : initialDirStr;
  writeChosenPath(`${baseDir}\\${defaultFile}`);

  if (typeof document !== "undefined") {
    const promise = isSave
      ? kernel.GetSaveFileName(dialogOpts)
      : kernel.GetOpenFileName(dialogOpts);
    promise.then(async (chosenPath) => {
      if (!chosenPath) return;
      writeChosenPath(chosenPath);
      const fileName = chosenPath.replace(/\\/g, "/").split("/").pop() || "Untitled";
      const editChild = kernel.windows.find(
        (w) => w.parentHwnd === hwndOwner && w.className?.toLowerCase() === "edit"
      );
      if (!isSave) {
        try {
          const bytes = await vfs.readBinaryFile(chosenPath);
          ctx.fileDataCache.set(chosenPath, bytes);
        } catch {}
      }
      if (!editChild) return;
      try {
        if (isSave) {
          const text = kernel.GetWindowText(editChild.hwnd);
          await vfs.writeTextFile(chosenPath, text);
        } else {
          const text = await vfs.readTextFile(chosenPath);
          kernel.SetWindowText(editChild.hwnd, text);
        }
        kernel.SetWindowText(hwndOwner, `${fileName} - Notepad`);
      } catch (e) {
        console.warn(`Failed to ${isSave ? "save" : "open"} file from dialog:`, chosenPath, e);
      }
    });
  }
  return 1;
}

export function commonDialogsApis(ctx: BridgeContext) {
  const registeredMessages = new Map<string, number>();
  let nextRegisteredMsg = 0xc000;
  const profileStore = new Map<string, string>();
  const registerMessage = (name: string): number => {
    if (!name) return 0;
    const existing = registeredMessages.get(name);
    if (existing !== undefined) return existing;
    if (nextRegisteredMsg > 0xffff) return 0;
    const id = nextRegisteredMsg++;
    registeredMessages.set(name, id);
    return id;
  };
  const mod: any = {
    CreateFontIndirectA: (lplf: number) => {
      const handle = ++ctx.nextGdiHandle;
      let logFontBytes: Uint8Array | null = null;
      let faceName = "MS Sans Serif";
      let height = 16;
      let weight = 400;
      let italic = false;
      if (ctx.memory && lplf) {
        logFontBytes = new Uint8Array(60);
        logFontBytes.set(new Uint8Array(ctx.memory.buffer, lplf, 60));
        const dv = new DataView(ctx.memory.buffer);
        height = dv.getInt32(lplf + 0, true);
        weight = dv.getInt32(lplf + 16, true);
        italic = dv.getUint8(lplf + 20) !== 0;
        faceName = ctx.readCString(lplf + 28) || "MS Sans Serif";
      }
      const fontObj = {
        type: "font" as const,
        faceName,
        height,
        weight,
        italic,
        raw: logFontBytes,
      };
      ctx.gdiMap.set(handle, fontObj);
      return handle;
    },
    CreateFontIndirect: (...args: any[]) => mod.CreateFontIndirectA(...args),

    GetObjectA: (hgdiobj: number, cbBuffer: number, lpvObject: number) => {
      if (!ctx.memory || !lpvObject) return 0;
      const obj = ctx.gdiMap.get(hgdiobj);
      if (obj && (obj.type === "bitmap" || obj.type === "DIBSECTION" || obj.width !== undefined)) {
        const width = obj.width || 64;
        const height = obj.height || 64;
        const widthBytes = obj.rowBytes || Math.ceil(width / 8);
        const view = new DataView(ctx.memory.buffer);
        if (cbBuffer >= 24) {
          view.setInt32(lpvObject + 0, 0, true);          // bmType
          view.setInt32(lpvObject + 4, width, true);      // bmWidth
          view.setInt32(lpvObject + 8, height, true);     // bmHeight
          view.setInt32(lpvObject + 12, widthBytes, true);// bmWidthBytes
          view.setUint16(lpvObject + 16, obj.planes || 1, true);        // bmPlanes
          view.setUint16(lpvObject + 18, obj.bitsPixel || obj.bitCount || 1, true); // bmBitsPixel
          view.setUint32(lpvObject + 20, obj.pBits || 0, true);        // bmBits
          return 24;
        }
      }
      if (obj && obj.type === "font" && obj.raw) {
        const copyLen = Math.min(cbBuffer, obj.raw.length);
        new Uint8Array(ctx.memory.buffer, lpvObject, copyLen).set(obj.raw.subarray(0, copyLen));
        return copyLen;
      }
      return 0;
    },
    GetObject: (...args: any[]) => mod.GetObjectA(...args),

    GetWindowTextLengthA: (hWnd: number) => {
      const text = GetWindowText(hWnd) ?? "";
      return text.length;
    },
    GetWindowTextLengthW: (hWnd: number) => {
      const text = GetWindowText(hWnd) ?? "";
      return text.length;
    },
    GetWindowTextLength: (...args: any[]) => mod.GetWindowTextLengthA(...args),

    RegisterWindowMessageA: (lpString: number) => {
      if (!lpString || !ctx.memory) return 0;
      return registerMessage(ctx.readCString(lpString));
    },
    RegisterWindowMessageW: (lpString: number) => {
      if (!lpString || !ctx.memory) return 0;
      return registerMessage(ctx.readWideString(lpString));
    },
    RegisterWindowMessage: (...args: any[]) =>
      mod.RegisterWindowMessageA(...args),

    GetCommandLineW: () => {
      if (!ctx._cmdLineWPtr && ctx.memory) {
        ctx._cmdLineWPtr = ctx.allocateMemory(128);
        ctx.writeWideString(ctx._cmdLineWPtr, "notepad.exe", 64);
      }
      return ctx._cmdLineWPtr ?? 0;
    },

    IsDialogMessageW: (_hDlg: number, _lpMsg: number) => 0,

    GetWindowPlacement: (hWnd: number, lpwndpl: number) => {
      if (!ctx.memory || !lpwndpl) return 0;
      const win = kernel.getWindow(hWnd);
      const view = new DataView(ctx.memory.buffer);
      view.setUint32(lpwndpl + 8, win?.minimized ? 2 : (win?.maximized ? 3 : 1), true);
      if (win) {
        view.setInt32(lpwndpl + 28, win.x, true);
        view.setInt32(lpwndpl + 32, win.y, true);
        view.setInt32(lpwndpl + 36, win.x + win.width, true);
        view.setInt32(lpwndpl + 40, win.y + win.height, true);
      }
      return 1;
    },
    SetWindowPlacement: (hWnd: number, lpwndpl: number) => {
      if (!ctx.memory || !lpwndpl) return 0;
      const win = kernel.getWindow(hWnd);
      if (win) {
        const view = new DataView(ctx.memory.buffer);
        const showCmd = view.getUint32(lpwndpl + 8, true);
        const left = view.getInt32(lpwndpl + 28, true);
        const top = view.getInt32(lpwndpl + 32, true);
        const right = view.getInt32(lpwndpl + 36, true);
        const bottom = view.getInt32(lpwndpl + 40, true);
        if (showCmd === 3 /* SW_SHOWMAXIMIZED */ && win.parentHwnd) {
          const parent = kernel.getWindow(win.parentHwnd);
          if (parent && parent.className.toUpperCase() === "MDICLIENT" && parent.width > 0 && parent.height > 0) {
            kernel.MoveWindow(hWnd, 0, 0, parent.width, parent.height, true);
          }
        } else if (right > left && bottom > top) {
          kernel.MoveWindow(hWnd, left, top, right - left, bottom - top, true);
        }
        if (showCmd !== 0) {
          kernel.ShowWindow(hWnd, showCmd || 1);
        }
      }
      return 1;
    },

    Sleep: (dwMilliseconds: number) => {
      if (ctx.jspiEnabled && dwMilliseconds > 0) {
        return new Promise<void>((resolve) => setTimeout(resolve, dwMilliseconds));
      }
    },

    GetFileSize: (hFile: number, lpFileSizeHigh: number) => {
      const file = ctx.openFileMap.get(hFile);
      const size = file ? file.length : 1024;
      if (lpFileSizeHigh && ctx.memory) {
        new DataView(ctx.memory.buffer).setUint32(lpFileSizeHigh, 0, true);
      }
      return size;
    },
    IsTextUnicode: (lpv: number, iSize: number, lpiResult: number) => {
      if (!ctx.memory || !lpv || iSize < 2) return 0;
      const view = new DataView(ctx.memory.buffer);
      const req = lpiResult ? view.getInt32(lpiResult, true) : 0xffff;
      const bytes = new Uint8Array(ctx.memory.buffer, lpv, iSize);
      let matched = 0;
      if (bytes[0] === 0xff && bytes[1] === 0xfe) matched |= 0x0008; // IS_TEXT_UNICODE_SIGNATURE
      if (bytes[0] === 0xfe && bytes[1] === 0xff) matched |= 0x0080; // IS_TEXT_UNICODE_REVERSE_SIGNATURE
      let oddNulls = 0;
      const pairs = iSize >> 1;
      for (let i = 0; i < pairs; i++) {
        if (bytes[i * 2 + 1] === 0 && bytes[i * 2] !== 0) oddNulls++;
      }
      if (oddNulls > 0 && oddNulls >= pairs * 0.7) {
        matched |= 0x0001 | 0x1000; // IS_TEXT_UNICODE_ASCII16 | IS_TEXT_UNICODE_NULL_BYTES
      }
      const res = matched & req;
      if (lpiResult) view.setInt32(lpiResult, res, true);
      return res !== 0 ? 1 : 0;
    },

    WideCharToMultiByte: (
      codePage: number,
      _dwFlags: number,
      lpWideCharStr: number,
      cchWideChar: number,
      lpMultiByteStr: number,
      cbMultiByte: number,
      _lpDefaultChar: number,
      _lpUsedDefaultChar: number
    ) => {
      if (!ctx.memory || !lpWideCharStr) return 0;
      const dv = new DataView(ctx.memory.buffer);
      let str = "";
      let includeNull = false;
      if (cchWideChar === -1) {
        includeNull = true;
        let off = lpWideCharStr;
        while (off + 1 < ctx.memory.buffer.byteLength) {
          const ch = dv.getUint16(off, true);
          if (ch === 0) break;
          str += String.fromCharCode(ch);
          off += 2;
        }
      } else {
        for (let i = 0; i < cchWideChar && lpWideCharStr + i * 2 + 1 < ctx.memory.buffer.byteLength; i++) {
          str += String.fromCharCode(dv.getUint16(lpWideCharStr + i * 2, true));
        }
      }
      const bytes = codePage === 65001
        ? new TextEncoder().encode(includeNull ? str + "\0" : str)
        : Uint8Array.from(includeNull ? str + "\0" : str, (c) => c.charCodeAt(0) & 0xff);
      if (!lpMultiByteStr || cbMultiByte === 0) return bytes.length;
      const n = Math.min(bytes.length, cbMultiByte);
      new Uint8Array(ctx.memory.buffer, lpMultiByteStr, n).set(bytes.subarray(0, n));
      return n;
    },

    MultiByteToWideChar: (
      codePage: number,
      _dwFlags: number,
      lpMultiByteStr: number,
      cbMultiByte: number,
      lpWideCharStr: number,
      cchWideChar: number
    ) => {
      if (!ctx.memory || !lpMultiByteStr) return 0;
      const u8 = new Uint8Array(ctx.memory.buffer);
      let len = cbMultiByte;
      let includeNull = false;
      if (cbMultiByte === -1) {
        includeNull = true;
        len = 0;
        while (lpMultiByteStr + len < u8.length && u8[lpMultiByteStr + len] !== 0) len++;
      }
      const slice = u8.subarray(lpMultiByteStr, lpMultiByteStr + Math.max(0, len));
      const str = codePage === 65001
        ? new TextDecoder("utf-8").decode(slice)
        : Array.from(slice, (b) => String.fromCharCode(b)).join("");
      const totalChars = str.length + (includeNull ? 1 : 0);
      if (!lpWideCharStr || cchWideChar === 0) return totalChars;
      const dv = new DataView(ctx.memory.buffer);
      const count = Math.min(str.length, cchWideChar);
      for (let i = 0; i < count; i++) {
        dv.setUint16(lpWideCharStr + i * 2, str.charCodeAt(i), true);
      }
      if (includeNull && count < cchWideChar) {
        dv.setUint16(lpWideCharStr + count * 2, 0, true);
        return count + 1;
      }
      return count;
    },

    ChooseColorA: (lpcc: number) => {
      if (ctx.memory && lpcc) {
        const view = new DataView(ctx.memory.buffer);
        const hwndOwner = view.getUint32(lpcc + 4, true);
        const rgbResult = view.getUint32(lpcc + 12, true);
        const lpCustColors = view.getUint32(lpcc + 16, true);
        const Flags = view.getUint32(lpcc + 20, true);

        const customColors: number[] = [];
        if (lpCustColors && ctx.memory) {
          const dv = new DataView(ctx.memory.buffer);
          for (let i = 0; i < 16; i++) {
            customColors.push(dv.getUint32(lpCustColors + i * 4, true));
          }
        }

        if (ctx.jspiEnabled) {
          return kernel
            .ChooseColor({
              hwndOwner: hwndOwner || null,
              color: rgbResult,
              customColors: customColors.length > 0 ? customColors : undefined,
              flags: Flags,
            })
            .then((result) => {
              if (!result || !ctx.memory) return 0;
              const dv = new DataView(ctx.memory.buffer);
              dv.setUint32(lpcc + 12, result.colorRef, true);
              if (lpCustColors && result.customColors) {
                for (let i = 0; i < 16 && i < result.customColors.length; i++) {
                  dv.setUint32(lpCustColors + i * 4, result.customColors[i], true);
                }
              }
              return 1;
            });
        }

        if (typeof document !== "undefined") {
          kernel
            .ChooseColor({
              hwndOwner: hwndOwner || null,
              color: rgbResult,
              customColors: customColors.length > 0 ? customColors : undefined,
              flags: Flags,
            })
            .then((result) => {
              if (!result || !ctx.memory) return;
              const dv = new DataView(ctx.memory.buffer);
              dv.setUint32(lpcc + 12, result.colorRef, true);
              if (lpCustColors && result.customColors) {
                for (let i = 0; i < 16 && i < result.customColors.length; i++) {
                  dv.setUint32(lpCustColors + i * 4, result.customColors[i], true);
                }
              }
            });
        }
      }
      return 1;
    },
    ChooseColorW: (lpcc: number) => mod.ChooseColorA(lpcc),
    ChooseColor: (...args: any[]) => mod.ChooseColorA(...args),

    ChooseFontA: (lpcf: number) => {
      if (ctx.memory && lpcf) {
        const view = new DataView(ctx.memory.buffer);
        const hwndOwner = view.getUint32(lpcf + 4, true);
        const lpLogFont = view.getUint32(lpcf + 12, true);
        const iPointSize = view.getInt32(lpcf + 16, true);
        const Flags = view.getUint32(lpcf + 20, true);
        const nSizeMin = view.getInt32(lpcf + 52, true);
        const nSizeMax = view.getInt32(lpcf + 56, true);

        const CF_INITTOLOGFONTSTRUCT = 0x40;
        const CF_EFFECTS = 0x100;
        const CF_LIMITSIZE = 0x2000;

        let faceName = "MS Sans Serif";
        let bold = false;
        let italic = false;
        let underline = false;
        let strikeout = false;
        let pointSize = iPointSize > 0 ? iPointSize : 10;

        if (lpLogFont) {
          const lfHeight = view.getInt32(lpLogFont + 0, true);
          const lfWeight = view.getInt32(lpLogFont + 16, true);
          if (Flags & CF_INITTOLOGFONTSTRUCT) {
            faceName = ctx.readCString(lpLogFont + 28) || faceName;
            bold = lfWeight >= 700;
            italic = view.getUint8(lpLogFont + 20) !== 0;
            if (Flags & CF_EFFECTS) {
              underline = view.getUint8(lpLogFont + 21) !== 0;
              strikeout = view.getUint8(lpLogFont + 22) !== 0;
            }
            if (lfHeight !== 0) {
              pointSize = Math.round((Math.abs(lfHeight) * 72) / 96);
            }
          }
          ctx.writeCString(lpLogFont + 28, faceName, 32, "ChooseFontA");
        }

        if (typeof document !== "undefined") {
          kernel
            .ChooseFont({
              hwndOwner: hwndOwner || null,
              title: "Font",
              faceName,
              pointSize,
              bold,
              italic,
              underline,
              strikeout,
              flags: Flags,
              minSize: Flags & CF_LIMITSIZE ? nSizeMin : undefined,
              maxSize: Flags & CF_LIMITSIZE ? nSizeMax : undefined,
            })
            .then((result) => {
              if (!result || !ctx.memory || !lpLogFont) return;
              const dv = new DataView(ctx.memory.buffer);
              dv.setInt32(lpLogFont + 0, result.lfHeight, true);
              dv.setInt32(lpLogFont + 16, result.weight, true);
              dv.setUint8(lpLogFont + 20, result.italic ? 1 : 0);
              dv.setUint8(lpLogFont + 21, result.underline ? 1 : 0);
              dv.setUint8(lpLogFont + 22, result.strikeout ? 1 : 0);
              ctx.writeCString(lpLogFont + 28, result.faceName, 32, "ChooseFontA");
              dv.setInt32(lpcf + 16, result.pointSize, true);
            });
        }
      }
      return 1;
    },
    ChooseFont: (...args: any[]) => mod.ChooseFontA(...args),

    ChooseFontW: (lpcf: number) => {
      if (ctx.memory && lpcf) {
        const view = new DataView(ctx.memory.buffer);
        const hwndOwner = view.getUint32(lpcf + 4, true);
        const lpLogFont = view.getUint32(lpcf + 12, true);
        const iPointSize = view.getInt32(lpcf + 16, true);
        const Flags = view.getUint32(lpcf + 20, true);
        const nSizeMin = view.getInt32(lpcf + 52, true);
        const nSizeMax = view.getInt32(lpcf + 56, true);

        const CF_INITTOLOGFONTSTRUCT = 0x40;
        const CF_EFFECTS = 0x100;
        const CF_LIMITSIZE = 0x2000;

        let faceName = "MS Sans Serif";
        let bold = false;
        let italic = false;
        let underline = false;
        let strikeout = false;
        let pointSize = iPointSize > 0 ? iPointSize : 10;

        if (lpLogFont) {
          const lfHeight = view.getInt32(lpLogFont + 0, true);
          const lfWeight = view.getInt32(lpLogFont + 16, true);
          if (Flags & CF_INITTOLOGFONTSTRUCT) {
            faceName = ctx.readWideString(lpLogFont + 28) || faceName;
            bold = lfWeight >= 700;
            italic = view.getUint8(lpLogFont + 20) !== 0;
            if (Flags & CF_EFFECTS) {
              underline = view.getUint8(lpLogFont + 21) !== 0;
              strikeout = view.getUint8(lpLogFont + 22) !== 0;
            }
            if (lfHeight !== 0) {
              pointSize = Math.round((Math.abs(lfHeight) * 72) / 96);
            }
          }
          ctx.writeWideString(lpLogFont + 28, faceName, 32, "ChooseFontW");
        }

        if (typeof document !== "undefined") {
          kernel
            .ChooseFont({
              hwndOwner: hwndOwner || null,
              title: "Font",
              faceName,
              pointSize,
              bold,
              italic,
              underline,
              strikeout,
              flags: Flags,
              minSize: Flags & CF_LIMITSIZE ? nSizeMin : undefined,
              maxSize: Flags & CF_LIMITSIZE ? nSizeMax : undefined,
            })
            .then((result) => {
              if (!result || !ctx.memory || !lpLogFont) return;
              const dv = new DataView(ctx.memory.buffer);
              dv.setInt32(lpLogFont + 0, result.lfHeight, true);
              dv.setInt32(lpLogFont + 16, result.weight, true);
              dv.setUint8(lpLogFont + 20, result.italic ? 1 : 0);
              dv.setUint8(lpLogFont + 21, result.underline ? 1 : 0);
              dv.setUint8(lpLogFont + 22, result.strikeout ? 1 : 0);
              ctx.writeWideString(lpLogFont + 28, result.faceName, 32, "ChooseFontW");
              dv.setInt32(lpcf + 16, result.pointSize, true);
            });
        }
      }
      return 1;
    },

    GetOpenFileNameA: (lpofn: number) => handleFileDialog(ctx, lpofn, false, false),
    GetOpenFileName: (...args: any[]) => mod.GetOpenFileNameA(...args),

    GetSaveFileNameA: (lpofn: number) => handleFileDialog(ctx, lpofn, false, true),
    GetSaveFileName: (...args: any[]) => mod.GetSaveFileNameA(...args),

    GetOpenFileNameW: (lpofn: number) => handleFileDialog(ctx, lpofn, true, false),

    GetSaveFileNameW: (lpofn: number) => handleFileDialog(ctx, lpofn, true, true),

    FindTextA: (_lpfr: number) => ++ctx.nextGdiHandle,
    FindTextW: (_lpfr: number) => ++ctx.nextGdiHandle,
    FindText: (...args: any[]) => mod.FindTextA(...args),

    ReplaceTextA: (_lpfr: number) => ++ctx.nextGdiHandle,
    ReplaceTextW: (_lpfr: number) => ++ctx.nextGdiHandle,
    ReplaceText: (...args: any[]) => mod.ReplaceTextA(...args),

    PrintDlgW: (lppd: number) => {
      if (typeof document !== "undefined") {
        kernel.ShowPrintDialog({
          nCopies: 1,
          nFromPage: 1,
          nToPage: 1,
        }).catch(() => {});
      }
      if (ctx.memory && lppd) {
        const dv = new DataView(ctx.memory.buffer);
        const hdc = ctx.hdcMap.allocate(new PrinterHDC("Generic / Text Only"));
        dv.setUint32(lppd + 16, hdc, true);
      }
      return 1;
    },

    FormatMessageW: (
      _dwFlags: number,
      _lpSource: number,
      _dwMessageId: number,
      _dwLanguageId: number,
      lpBuffer: number,
      nSize: number,
      _Arguments: number
    ) => {
      if (lpBuffer && ctx.memory && nSize > 0) {
        ctx.writeWideString(lpBuffer, "Operation completed successfully.", nSize);
        return 33;
      }
      return 0;
    },

    WinHelpW: (_hWndMain: number, _lpszHelp: number, _uCommand: number, _dwData: number) => 1,

    GetCPInfoExW: (_CodePage: number, _dwFlags: number, lpCPInfoEx: number) => {
      if (ctx.memory && lpCPInfoEx) {
        const view = new DataView(ctx.memory.buffer);
        view.setUint32(lpCPInfoEx, 2, true);
        view.setUint32(lpCPInfoEx + 20, 1252, true);
        ctx.writeWideString(lpCPInfoEx + 24, "ANSI", 32);
      }
      return 1;
    },

    GetTextMetricsW: (hdcHandle: number, lpTm: number) => {
      const hdc = ctx.hdcMap.get(hdcHandle);
      const fontObj = (hdc as any)?.selectedFont;
      const height = fontObj && Math.abs(fontObj.height) ? Math.abs(fontObj.height) : 16;
      if (ctx.memory && lpTm) {
        const dv = new DataView(ctx.memory.buffer);
        dv.setInt32(lpTm + 0, height, true);
        dv.setInt32(lpTm + 4, Math.round(height * 0.8), true);
        dv.setInt32(lpTm + 8, Math.round(height * 0.2), true);
        dv.setInt32(lpTm + 12, 0, true);
        dv.setInt32(lpTm + 16, 0, true);
        dv.setInt32(lpTm + 20, Math.round(height * 0.5), true);
        dv.setInt32(lpTm + 24, height, true);
        dv.setInt32(lpTm + 28, fontObj?.weight || 400, true);
      }
      return 1;
    },

    GetTextExtentExPointW: (
      hdcHandle: number,
      _lpString: number,
      cchString: number,
      maxExtent: number,
      lpnFit: number,
      _alpDx: number,
      lpSize: number
    ) => {
      if (ctx.memory && lpSize) {
        const hdc = ctx.hdcMap.get(hdcHandle);
        const fontObj = (hdc as any)?.selectedFont;
        const height = fontObj && Math.abs(fontObj.height) ? Math.abs(fontObj.height) : 16;
        const charWidth = Math.round(height * 0.5) || 8;
        const count = cchString > 0 ? cchString : 0;
        const fit = maxExtent > 0 ? Math.min(count, Math.floor(maxExtent / charWidth)) : count;
        const dv = new DataView(ctx.memory.buffer);
        if (lpnFit) dv.setInt32(lpnFit, fit, true);
        dv.setInt32(lpSize + 0, count * charWidth, true);
        dv.setInt32(lpSize + 4, height, true);
      }
      return 1;
    },

    ExtTextOutW: (
      hdcHandle: number,
      x: number,
      y: number,
      options: number,
      lprect: number,
      lpString: number,
      c: number,
      _lpDx: number
    ) => {
      const hdc = ctx.hdcMap.get(hdcHandle);
      if (!hdc?.ctx) return 1;
      if ((options & 0x0002 /* ETO_OPAQUE */) !== 0 && lprect && ctx.memory) {
        const dv = new DataView(ctx.memory.buffer);
        const left = dv.getInt32(lprect + 0, true);
        const top = dv.getInt32(lprect + 4, true);
        const right = dv.getInt32(lprect + 8, true);
        const bottom = dv.getInt32(lprect + 12, true);
        hdc.ctx.fillStyle = hdc.bkColor || "#ffffff";
        hdc.ctx.fillRect(left, top, right - left, bottom - top);
      }
      if (lpString && ctx.memory) {
        const raw = ctx.readWideString(lpString);
        const text = c >= 0 ? raw.slice(0, c) : raw;
        if (text.length > 0) {
          const fontObj = (hdc as any).selectedFont;
          const fontSize = fontObj && Math.abs(fontObj.height) ? Math.abs(fontObj.height) : 14;
          const fontWeight = fontObj?.weight >= 700 ? "bold " : "";
          const fontStyle = fontObj?.italic ? "italic " : "";
          const face = fontObj?.faceName || "monospace";
          hdc.ctx.font = `${fontStyle}${fontWeight}${fontSize}px ${face}, monospace`;
          hdc.ctx.fillStyle = hdc.textColor || "#000000";
          hdc.ctx.textBaseline = "top";
          hdc.ctx.fillText(text, x, y);
        }
      }
      return 1;
    },

    GetProfileStringA: (
      appPtr: number,
      keyPtr: number,
      defPtr: number,
      retBufPtr: number,
      size: number
    ) => {
      const app = appPtr && ctx.memory ? ctx.readCString(appPtr) : "";
      const key = keyPtr && ctx.memory ? ctx.readCString(keyPtr) : "";
      const def = defPtr && ctx.memory ? ctx.readCString(defPtr) : "";
      const storeKey = `${app.toLowerCase()}\0${key.toLowerCase()}`;
      let val = profileStore.get(storeKey);
      if (val === undefined && typeof localStorage !== "undefined") {
        try {
          const saved = localStorage.getItem(`win32_profile:${storeKey}`);
          if (saved !== null) val = saved;
        } catch {}
      }
      const out = val ?? def;
      if (retBufPtr && ctx.memory && size > 0) {
        ctx.writeCString(retBufPtr, out, size);
        return Math.min(out.length, size - 1);
      }
      return 0;
    },

    WriteProfileStringA: (appPtr: number, keyPtr: number, strPtr: number) => {
      if (!appPtr || !ctx.memory) return 0;
      const app = ctx.readCString(appPtr);
      const key = keyPtr ? ctx.readCString(keyPtr) : "";
      const storeKey = `${app.toLowerCase()}\0${key.toLowerCase()}`;
      if (!strPtr) {
        profileStore.delete(storeKey);
        if (typeof localStorage !== "undefined") {
          try { localStorage.removeItem(`win32_profile:${storeKey}`); } catch {}
        }
        return 1;
      }
      const val = ctx.readCString(strPtr);
      profileStore.set(storeKey, val);
      if (typeof localStorage !== "undefined") {
        try { localStorage.setItem(`win32_profile:${storeKey}`, val); } catch {}
      }
      return 1;
    },

    SetMenuItemInfoA: (
      hMenu: number,
      item: number,
      _fByPosition: number,
      lpmii: number
    ) => {
      if (ctx.memory && lpmii) {
        const dv = new DataView(ctx.memory.buffer);
        const fMask = dv.getUint32(lpmii + 4, true);
        const fState = dv.getUint32(lpmii + 12, true);
        if (fMask & 0x0001 /* MIIM_STATE */) {
          const isChecked = (fState & 0x0008 /* MFS_CHECKED */) !== 0;
          kernel.CheckMenuItem(hMenu, item, isChecked ? 8 : 0);
        }
      }
      return 1;
    },
  };

  return mod;
}
