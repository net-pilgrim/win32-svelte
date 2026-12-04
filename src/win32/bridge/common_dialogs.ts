import type { BridgeContext } from "./context";
import { kernel, vfs, GetWindowText } from "../kernel.svelte";

export function commonDialogsApis(ctx: BridgeContext) {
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
          newBuf.set(file.data);
          file.data = newBuf;
        }
        file.data.set(src, file.position);
        file.position += nNumberOfBytesToWrite;
        ctx.fileDataCache.set(file.fileName, file.data.subarray(0, file.position));
        if (typeof document !== "undefined") {
          vfs.writeBinaryFile(file.fileName, file.data.subarray(0, file.position)).catch(() => {});
        }
      }
      if (ctx.memory && lpNumberOfBytesWritten) {
        const view = new DataView(ctx.memory.buffer);
        view.setUint32(lpNumberOfBytesWritten, nNumberOfBytesToWrite, true);
      }
      return 1;
    },

    GetWindowTextLengthA: (hWnd: number) => {
      const text = GetWindowText(hWnd) ?? "";
      return text.length;
    },
    GetWindowTextLengthW: (hWnd: number) => {
      const text = GetWindowText(hWnd) ?? "";
      return text.length;
    },
    GetWindowTextLength: (...args: any[]) => mod.GetWindowTextLengthA(...args),

    RegisterWindowMessageA: (_lpString: number) => 0xc000,
    RegisterWindowMessageW: (_lpString: number) => 0xc001,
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
        if (right > left && bottom > top) {
          kernel.MoveWindow(hWnd, left, top, right - left, bottom - top, true);
        }
        if (showCmd !== 0) {
          kernel.ShowWindow(hWnd, showCmd || 1);
        }
      }
      return 1;
    },

    Sleep: (_dwMilliseconds: number) => {},

    GetFileSize: (hFile: number, lpFileSizeHigh: number) => {
      const file = ctx.openFileMap.get(hFile);
      const size = file ? file.data.byteLength : 1024;
      if (lpFileSizeHigh && ctx.memory) {
        new DataView(ctx.memory.buffer).setUint32(lpFileSizeHigh, 0, true);
      }
      return size;
    },
    IsTextUnicode: (_lpv: number, _iSize: number, _lpiResult: number) => 0,

    WideCharToMultiByte: (
      _CodePage: number,
      _dwFlags: number,
      _lpWideCharStr: number,
      _cchWideChar: number,
      _lpMultiByteStr: number,
      _cbMultiByte: number,
      _lpDefaultChar: number,
      _lpUsedDefaultChar: number
    ) => 0,

    MultiByteToWideChar: (
      _CodePage: number,
      _dwFlags: number,
      _lpMultiByteStr: number,
      _cbMultiByte: number,
      _lpWideCharStr: number,
      _cchWideChar: number
    ) => 0,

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

    GetOpenFileNameA: (lpofn: number) => {
      if (ctx.memory && lpofn) {
        const view = new DataView(ctx.memory.buffer);
        const hwndOwner = view.getUint32(lpofn + 4, true);
        const lpstrFilter = view.getUint32(lpofn + 12, true);
        const lpstrFile = view.getUint32(lpofn + 28, true);
        const nMaxFile = view.getUint32(lpofn + 32, true) || 260;
        const lpstrFileTitle = view.getUint32(lpofn + 36, true);
        const nMaxFileTitle = view.getUint32(lpofn + 40, true) || 260;
        const lpstrInitialDir = view.getUint32(lpofn + 44, true);
        const lpstrTitle = view.getUint32(lpofn + 48, true);
        const lpstrDefExt = view.getUint32(lpofn + 60, true);

        const filterStr = lpstrFilter ? ctx.readCString(lpstrFilter) : "";
        const defExtStr = lpstrDefExt ? ctx.readCString(lpstrDefExt) : "";
        const initialDirStr = lpstrInitialDir ? ctx.readCString(lpstrInitialDir) : "C:\\My Documents";
        const titleStr = lpstrTitle ? ctx.readCString(lpstrTitle) : "Open";

        let defaultFile = "Welcome.txt";
        if (filterStr.toLowerCase().includes("emf") || defExtStr.toLowerCase().includes("emf")) {
          defaultFile = "emf8.emf";
        } else if (filterStr.toLowerCase().includes("bmp")) {
          defaultFile = "Apollo11.bmp";
        }
        const fullPath = `${initialDirStr}\\${defaultFile}`;

        if (lpstrFile) {
          ctx.writeCString(lpstrFile, fullPath, nMaxFile);
        }
        if (lpstrFileTitle) {
          ctx.writeCString(lpstrFileTitle, defaultFile, nMaxFileTitle);
        }

        if (typeof document !== "undefined") {
          kernel.GetOpenFileName({
            hwndOwner: hwndOwner || null,
            initialDir: initialDirStr,
            filter: filterStr,
            title: titleStr,
            defExt: defExtStr,
          }).then(async (chosenPath) => {
            if (!chosenPath) return;
            const fileName = chosenPath.replace(/\\/g, "/").split("/").pop() || "Untitled";
            try {
              const text = await vfs.readTextFile(chosenPath);
              const editChild = kernel.windows.find(
                (w) => w.parentHwnd === hwndOwner && w.className?.toLowerCase() === "edit"
              );
              if (editChild) {
                kernel.SetWindowText(editChild.hwnd, text);
              }
              kernel.SetWindowText(hwndOwner, `${fileName} - Notepad`);
            } catch (e) {
              console.warn("Failed to open file from dialog:", chosenPath, e);
            }
          });
        }
      }
      return 1;
    },
    GetOpenFileName: (...args: any[]) => mod.GetOpenFileNameA(...args),

    GetSaveFileNameA: (lpofn: number) => {
      if (ctx.memory && lpofn) {
        const view = new DataView(ctx.memory.buffer);
        const hwndOwner = view.getUint32(lpofn + 4, true);
        const lpstrFilter = view.getUint32(lpofn + 12, true);
        const lpstrFile = view.getUint32(lpofn + 28, true);
        const nMaxFile = view.getUint32(lpofn + 32, true) || 260;
        const lpstrFileTitle = view.getUint32(lpofn + 36, true);
        const nMaxFileTitle = view.getUint32(lpofn + 40, true) || 260;
        const lpstrInitialDir = view.getUint32(lpofn + 44, true);
        const lpstrTitle = view.getUint32(lpofn + 48, true);
        const lpstrDefExt = view.getUint32(lpofn + 60, true);

        const filterStr = lpstrFilter ? ctx.readCString(lpstrFilter) : "";
        const defExtStr = lpstrDefExt ? ctx.readCString(lpstrDefExt) : "";
        const initialDirStr = lpstrInitialDir ? ctx.readCString(lpstrInitialDir) : "C:\\My Documents";
        const titleStr = lpstrTitle ? ctx.readCString(lpstrTitle) : "Save As";
        const defaultFile = "Document.txt";
        const fullPath = `${initialDirStr}\\${defaultFile}`;

        if (lpstrFile) {
          ctx.writeCString(lpstrFile, fullPath, nMaxFile);
        }
        if (lpstrFileTitle) {
          ctx.writeCString(lpstrFileTitle, defaultFile, nMaxFileTitle);
        }

        if (typeof document !== "undefined") {
          kernel.GetSaveFileName({
            hwndOwner: hwndOwner || null,
            initialDir: initialDirStr,
            filter: filterStr,
            title: titleStr,
            fileName: defaultFile,
            defExt: defExtStr,
          }).then(async (chosenPath) => {
            if (!chosenPath) return;
            const fileName = chosenPath.replace(/\\/g, "/").split("/").pop() || "Untitled";
            try {
              const editChild = kernel.windows.find(
                (w) => w.parentHwnd === hwndOwner && w.className?.toLowerCase() === "edit"
              );
              const text = editChild ? kernel.GetWindowText(editChild.hwnd) : "";
              await vfs.writeTextFile(chosenPath, text);
              kernel.SetWindowText(hwndOwner, `${fileName} - Notepad`);
            } catch (e) {
              console.warn("Failed to save file from dialog:", chosenPath, e);
            }
          });
        }
      }
      return 1;
    },
    GetSaveFileName: (...args: any[]) => mod.GetSaveFileNameA(...args),

    GetOpenFileNameW: (lpofn: number) => {
      if (ctx.memory && lpofn) {
        const view = new DataView(ctx.memory.buffer);
        const hwndOwner = view.getUint32(lpofn + 4, true);
        const lpstrFilter = view.getUint32(lpofn + 12, true);
        const lpstrFile = view.getUint32(lpofn + 28, true);
        const nMaxFile = view.getUint32(lpofn + 32, true) || 260;
        const lpstrFileTitle = view.getUint32(lpofn + 36, true);
        const nMaxFileTitle = view.getUint32(lpofn + 40, true) || 260;
        const lpstrInitialDir = view.getUint32(lpofn + 44, true);
        const lpstrTitle = view.getUint32(lpofn + 48, true);
        const lpstrDefExt = view.getUint32(lpofn + 60, true);

        const filterStr = lpstrFilter ? ctx.readWideString(lpstrFilter) : "";
        const defExtStr = lpstrDefExt ? ctx.readWideString(lpstrDefExt) : "";
        const initialDirStr = lpstrInitialDir ? ctx.readWideString(lpstrInitialDir) : "C:\\My Documents";
        const titleStr = lpstrTitle ? ctx.readWideString(lpstrTitle) : "Open";
        const defaultFile = "Welcome.txt";
        const fullPath = `${initialDirStr}\\${defaultFile}`;

        if (lpstrFile) {
          ctx.writeWideString(lpstrFile, fullPath, nMaxFile);
        }
        if (lpstrFileTitle) {
          ctx.writeWideString(lpstrFileTitle, defaultFile, nMaxFileTitle);
        }

        if (typeof document !== "undefined") {
          kernel.GetOpenFileName({
            hwndOwner: hwndOwner || null,
            initialDir: initialDirStr,
            filter: filterStr,
            title: titleStr,
            defExt: defExtStr,
          }).then(async (chosenPath) => {
            if (!chosenPath) return;
            const fileName = chosenPath.replace(/\\/g, "/").split("/").pop() || "Untitled";
            try {
              const text = await vfs.readTextFile(chosenPath);
              const editChild = kernel.windows.find(
                (w) => w.parentHwnd === hwndOwner && w.className?.toLowerCase() === "edit"
              );
              if (editChild) {
                kernel.SetWindowText(editChild.hwnd, text);
              }
              kernel.SetWindowText(hwndOwner, `${fileName} - Notepad`);
            } catch (e) {
              console.warn("Failed to open file from dialog:", chosenPath, e);
            }
          });
        }
      }
      return 1;
    },

    GetSaveFileNameW: (lpofn: number) => {
      if (ctx.memory && lpofn) {
        const view = new DataView(ctx.memory.buffer);
        const hwndOwner = view.getUint32(lpofn + 4, true);
        const lpstrFilter = view.getUint32(lpofn + 12, true);
        const lpstrFile = view.getUint32(lpofn + 28, true);
        const nMaxFile = view.getUint32(lpofn + 32, true) || 260;
        const lpstrFileTitle = view.getUint32(lpofn + 36, true);
        const nMaxFileTitle = view.getUint32(lpofn + 40, true) || 260;
        const lpstrInitialDir = view.getUint32(lpofn + 44, true);
        const lpstrTitle = view.getUint32(lpofn + 48, true);
        const lpstrDefExt = view.getUint32(lpofn + 60, true);

        const filterStr = lpstrFilter ? ctx.readWideString(lpstrFilter) : "";
        const defExtStr = lpstrDefExt ? ctx.readWideString(lpstrDefExt) : "";
        const initialDirStr = lpstrInitialDir ? ctx.readWideString(lpstrInitialDir) : "C:\\My Documents";
        const titleStr = lpstrTitle ? ctx.readWideString(lpstrTitle) : "Save As";
        const defaultFile = "Document.txt";
        const fullPath = `${initialDirStr}\\${defaultFile}`;

        if (lpstrFile) {
          ctx.writeWideString(lpstrFile, fullPath, nMaxFile);
        }
        if (lpstrFileTitle) {
          ctx.writeWideString(lpstrFileTitle, defaultFile, nMaxFileTitle);
        }

        if (typeof document !== "undefined") {
          kernel.GetSaveFileName({
            hwndOwner: hwndOwner || null,
            initialDir: initialDirStr,
            filter: filterStr,
            title: titleStr,
            fileName: defaultFile,
            defExt: defExtStr,
          }).then(async (chosenPath) => {
            if (!chosenPath) return;
            const fileName = chosenPath.replace(/\\/g, "/").split("/").pop() || "Untitled";
            try {
              const editChild = kernel.windows.find(
                (w) => w.parentHwnd === hwndOwner && w.className?.toLowerCase() === "edit"
              );
              const text = editChild ? kernel.GetWindowText(editChild.hwnd) : "";
              await vfs.writeTextFile(chosenPath, text);
              kernel.SetWindowText(hwndOwner, `${fileName} - Notepad`);
            } catch (e) {
              console.warn("Failed to save file from dialog:", chosenPath, e);
            }
          });
        }
      }
      return 1;
    },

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
        const hdc = ++ctx.nextHdcHandle;
        dv.setUint32(lppd + 16, hdc, true);
      }
      return 1;
    },
    StartDocW: (_hdcHandle: number, _lpdi: number) => 1,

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

    FindFirstFileW: (_lpFileName: number, _lpFindFileData: number) => -1,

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
      _options: number,
      _lprect: number,
      lpString: number,
      c: number,
      _lpDx: number
    ) => {
      const hdc = ctx.hdcMap.get(hdcHandle);
      if (hdc?.ctx && lpString && ctx.memory) {
        const str = ctx.readWideString(lpString);
        hdc.ctx.fillText(c > 0 ? str.slice(0, c) : str, x, y);
      }
      return 1;
    },

    GetProfileStringA: (
      _appPtr: number,
      _keyPtr: number,
      defPtr: number,
      retBufPtr: number,
      size: number
    ) => {
      const def = defPtr && ctx.memory ? ctx.readCString(defPtr) : "";
      if (retBufPtr && ctx.memory && size > 0) {
        ctx.writeCString(retBufPtr, def, size);
        return Math.min(def.length, size - 1);
      }
      return 0;
    },

    WriteProfileStringA: (_appPtr: number, _keyPtr: number, _strPtr: number) => 1,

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
