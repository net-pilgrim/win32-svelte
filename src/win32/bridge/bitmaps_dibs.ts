import type { BridgeContext } from "./context";
import { vfs } from "../kernel.svelte";
import { HDC, GetDC, CreateSolidBrush } from "../gdi";
import { resolveResourceBundle, FindBitmapResource, FindIconResource } from "../dialog";
import { parseDibInfo, renderDibToCanvas } from "./dib_utils";

export function bitmapsDibsApis(ctx: BridgeContext) {
  const mod: any = {
    // --- Chapter 14: Bitmaps & Bitblts ---
    BitBlt: (
      hdcDestHandle: number,
      xDest: number,
      yDest: number,
      wDest: number,
      hDest: number,
      hdcSrcHandle: number,
      xSrc: number,
      ySrc: number,
      _rop: number
    ) => {
      const hdcDest = ctx.hdcMap.get(hdcDestHandle);
      const hdcSrc = ctx.hdcMap.get(hdcSrcHandle);
      if (hdcDest?.ctx && hdcSrc?.canvas) {
        try {
          hdcDest.ctx.drawImage(
            hdcSrc.canvas,
            xSrc, ySrc, wDest, hDest,
            xDest, yDest, wDest, hDest
          );
        } catch {
          // ignore
        }
      }
      return 1;
    },

    StretchBlt: (
      hdcDestHandle: number,
      xDest: number,
      yDest: number,
      wDest: number,
      hDest: number,
      hdcSrcHandle: number,
      xSrc: number,
      ySrc: number,
      wSrc: number,
      hSrc: number,
      _rop: number
    ) => {
      const hdcDest = ctx.hdcMap.get(hdcDestHandle);
      const hdcSrc = ctx.hdcMap.get(hdcSrcHandle);
      if (hdcDest?.ctx && hdcSrc?.canvas) {
        try {
          hdcDest.ctx.drawImage(
            hdcSrc.canvas,
            xSrc, ySrc, wSrc, hSrc,
            xDest, yDest, wDest, hDest
          );
        } catch {
          // ignore
        }
      }
      return 1;
    },

    PatBlt: (
      hdcHandle: number,
      x: number,
      y: number,
      w: number,
      h: number,
      rop: number
    ) => {
      const hdc = ctx.hdcMap.get(hdcHandle);
      if (hdc?.ctx) {
        hdc.ctx.save();
        let fillStyle = hdc.currentBrush?.color || "#000000";
        if (rop === 0x00000042 /* WHITENESS */) {
          fillStyle = "#ffffff";
        } else if (rop === 0x00000062 /* BLACKNESS */) {
          fillStyle = "#000000";
        } else if (rop === 0x00550009 /* DSTINVERT */) {
          hdc.ctx.globalCompositeOperation = "difference";
          fillStyle = "#ffffff";
        }
        hdc.ctx.fillStyle = fillStyle;
        hdc.ctx.fillRect(x, y, w, h);
        hdc.ctx.restore();
      }
      if ((hdc as any)?.svgRecorder) {
        (hdc as any).svgRecorder.recordRectangle(x, y, x + w, y + h);
      }
      return 1;
    },

    CreateCompatibleDC: (hdcHandle: number) => {
      const srcHdc = ctx.hdcMap.get(hdcHandle);
      const width = srcHdc?.canvas?.width || 800;
      const height = srcHdc?.canvas?.height || 600;
      let canvas: any = null;
      let canvasCtx: any = null;
      if (typeof document !== "undefined") {
        canvas = document.createElement("canvas");
        canvas.width = width;
        canvas.height = height;
        canvasCtx = canvas.getContext("2d");
      }
      const handle = ++ctx.nextHdcHandle;
      const memHdc = new HDC(0 as any, canvas, canvasCtx);
      ctx.hdcMap.set(handle, memHdc);
      return handle;
    },

    CreateCompatibleBitmap: (_hdcHandle: number, cx: number, cy: number) => {
      const handle = ++ctx.nextGdiHandle;
      let canvas: any = null;
      let canvasCtx: any = null;
      if (typeof document !== "undefined") {
        canvas = document.createElement("canvas");
        canvas.width = cx || 1;
        canvas.height = cy || 1;
        canvasCtx = canvas.getContext("2d");
      }
      ctx.gdiMap.set(handle, {
        type: "bitmap",
        width: cx,
        height: cy,
        canvas,
        ctx: canvasCtx,
      });
      return handle;
    },

    CreateBitmap: (nWidth: number, nHeight: number, nPlanes: number, nBitCount: number, lpBits: number) => {
      const handle = ++ctx.nextGdiHandle;
      let canvas: any = null;
      let canvasCtx: any = null;
      if (typeof document !== "undefined") {
        canvas = document.createElement("canvas");
        canvas.width = Math.max(1, nWidth);
        canvas.height = Math.max(1, nHeight);
        canvasCtx = canvas.getContext("2d");
        if (canvasCtx) {
          const imgData = canvasCtx.createImageData(canvas.width, canvas.height);
          const dst = imgData.data;
          if (lpBits && ctx.memory) {
            const u8 = new Uint8Array(ctx.memory.buffer);
            if (nBitCount === 8) {
              const stride = ((nWidth * 8 + 15) >> 4) << 1;
              for (let y = 0; y < nHeight; y++) {
                const rowOffset = lpBits + y * stride;
                for (let x = 0; x < nWidth; x++) {
                  const idx = u8[rowOffset + x];
                  const dstIdx = (y * nWidth + x) * 4;
                  let r = 0, g = 0, b = 0;
                  if (idx < 16) {
                    const vga: [number, number, number][] = [
                      [0, 0, 0], [128, 0, 0], [0, 128, 0], [128, 128, 0],
                      [0, 0, 128], [128, 0, 128], [0, 128, 128], [192, 192, 192],
                      [128, 128, 128], [255, 0, 0], [0, 255, 0], [255, 255, 0],
                      [0, 0, 255], [255, 0, 255], [0, 255, 255], [255, 255, 255]
                    ];
                    [r, g, b] = vga[idx] || [0, 0, 0];
                  } else if (idx >= 240) {
                    const val = ((idx - 240) * 16) & 255;
                    r = val; g = val; b = val;
                  } else {
                    const cubeIdx = idx - 16;
                    r = Math.floor(cubeIdx / 36) * 51;
                    g = (Math.floor(cubeIdx / 6) % 6) * 51;
                    b = (cubeIdx % 6) * 51;
                  }
                  dst[dstIdx + 0] = r;
                  dst[dstIdx + 1] = g;
                  dst[dstIdx + 2] = b;
                  dst[dstIdx + 3] = 255;
                }
              }
            } else if (nBitCount === 1) {
              const stride = ((nWidth + 15) >> 4) << 1;
              for (let y = 0; y < nHeight; y++) {
                const rowOffset = lpBits + y * stride;
                for (let x = 0; x < nWidth; x++) {
                  const byteVal = u8[rowOffset + (x >> 3)];
                  const bit = (byteVal >> (7 - (x & 7))) & 1;
                  const val = bit ? 255 : 0;
                  const dstIdx = (y * nWidth + x) * 4;
                  dst[dstIdx + 0] = val;
                  dst[dstIdx + 1] = val;
                  dst[dstIdx + 2] = val;
                  dst[dstIdx + 3] = 255;
                }
              }
            } else {
              const bytesPerPixel = Math.max(1, Math.floor(nBitCount / 8));
              for (let i = 0; i < nWidth * nHeight; i++) {
                const srcIdx = lpBits + i * bytesPerPixel;
                const dstIdx = i * 4;
                dst[dstIdx + 0] = u8[srcIdx + 2] ?? 0;
                dst[dstIdx + 1] = u8[srcIdx + 1] ?? 0;
                dst[dstIdx + 2] = u8[srcIdx + 0] ?? 0;
                dst[dstIdx + 3] = 255;
              }
            }
          }
          canvasCtx.putImageData(imgData, 0, 0);
        }
      }
      ctx.gdiMap.set(handle, {
        type: "bitmap",
        width: nWidth,
        height: nHeight,
        planes: nPlanes,
        bitsPixel: nBitCount,
        canvas,
        ctx: canvasCtx,
      });
      return handle;
    },

    CreateBitmapIndirect: (pbm: number) => {
      const handle = ++ctx.nextGdiHandle;
      let width = 64;
      let height = 64;
      if (ctx.memory && pbm) {
        const view = new DataView(ctx.memory.buffer);
        width = view.getInt32(pbm + 4, true) || 64;
        height = view.getInt32(pbm + 8, true) || 64;
      }
      ctx.gdiMap.set(handle, {
        type: "bitmap",
        width,
        height,
      });
      return handle;
    },

    GetWindowDC: (hWnd: number) => {
      const hdc = GetDC(hWnd);
      const handle = ++ctx.nextHdcHandle;
      ctx.hdcMap.set(handle, hdc);
      return handle;
    },
    GetDCEx: (hWnd: number, _hrgnClip: number, _flags: number) => mod.GetWindowDC(hWnd),

    LoadBitmapA: (hInstance: number, lpBitmapName: number) => {
      const resId = lpBitmapName > 0xffff && ctx.memory ? (ctx.readCString(lpBitmapName) || 0) : lpBitmapName;
      const bundle = ctx.options.resourceBundle || resolveResourceBundle(hInstance) || resolveResourceBundle(ctx.hInstance);
      const bmpRes = FindBitmapResource(resId, bundle);
      if (bmpRes) {
        const handle = ++ctx.nextGdiHandle;
        ctx.gdiMap.set(handle, {
          type: "bitmap",
          width: bmpRes.width,
          height: bmpRes.height,
          canvas: bmpRes.canvas,
          ctx: bmpRes.ctx,
        });
        return handle;
      }
      const handle = ++ctx.nextGdiHandle;
      let canvas: any = null;
      let canvasCtx: any = null;
      if (typeof document !== "undefined") {
        canvas = document.createElement("canvas");
        canvas.width = 32;
        canvas.height = 32;
        canvasCtx = canvas.getContext("2d");
      }
      ctx.gdiMap.set(handle, { type: "bitmap", width: 32, height: 32, canvas, ctx: canvasCtx });
      return handle;
    },
    LoadBitmapW: (...args: any[]) => mod.LoadBitmapA(...args),
    LoadBitmap: (...args: any[]) => mod.LoadBitmapA(...args),

    LoadImageA: (hInst: number, name: number, type: number, cx: number, cy: number, _fuLoad: number) => {
      const resId = name > 0xffff && ctx.memory ? (ctx.readCString(name) || 0) : name;
      const bundle = ctx.options.resourceBundle || resolveResourceBundle(hInst) || resolveResourceBundle(ctx.hInstance);
      const res = (type === 1 /* IMAGE_ICON */)
        ? FindIconResource(resId, bundle)
        : FindBitmapResource(resId, bundle);
      if (res) {
        const handle = ++ctx.nextGdiHandle;
        ctx.gdiMap.set(handle, {
          type: type === 1 ? "icon" : "bitmap",
          width: cx || res.width,
          height: cy || res.height,
          canvas: res.canvas,
          ctx: res.ctx,
        });
        return handle;
      }
      const handle = ++ctx.nextGdiHandle;
      return handle;
    },
    LoadImageW: (...args: any[]) => mod.LoadImageA(...args),
    LoadImage: (...args: any[]) => mod.LoadImageA(...args),

    CreateHatchBrush: (_iHatch: number, color: number) => {
      const brush = CreateSolidBrush(typeof color === "string" ? color : ctx.colorRefToRgb(color));
      const handle = ++ctx.nextGdiHandle;
      ctx.gdiMap.set(handle, brush);
      return handle;
    },
    CreatePatternBrush: (_hbm: number) => mod.CreateHatchBrush(0, 0x008080),

    SetStretchBltMode: (hdcHandle: number, mode: number) => {
      const hdc = ctx.hdcMap.get(hdcHandle);
      const prev = (hdc as any)?.stretchBltMode ?? 1;
      if (hdc) {
        (hdc as any).stretchBltMode = mode;
        if (hdc.ctx && "imageSmoothingEnabled" in hdc.ctx) {
          hdc.ctx.imageSmoothingEnabled = mode === 4 /* HALFTONE */;
        }
      }
      return prev;
    },
    GetStretchBltMode: (hdcHandle: number) => {
      const hdc = ctx.hdcMap.get(hdcHandle);
      return (hdc as any)?.stretchBltMode ?? 1;
    },

    LockWindowUpdate: (_hWndLock: number) => 1,
    GetDesktopWindow: () => 0,

    EnumDisplaySettingsA: (_lpszDeviceName: number, iModeNum: number, lpDevMode: number) => {
      if (iModeNum > 0 || !ctx.memory || !lpDevMode) return 0;
      const dv = new DataView(ctx.memory.buffer);
      dv.setUint32(lpDevMode + 108, 1024, true); // dmPelsWidth
      dv.setUint32(lpDevMode + 112, 768, true);  // dmPelsHeight
      return 1;
    },
    EnumDisplaySettings: (...args: any[]) => mod.EnumDisplaySettingsA(...args),

    GetTextExtentPoint32A: (hdcHandle: number, _lpString: number, c: number, lpsz: number) => {
      if (ctx.memory && lpsz) {
        const hdc = ctx.hdcMap.get(hdcHandle);
        const fontObj = (hdc as any)?.selectedFont;
        const height = fontObj && Math.abs(fontObj.height) ? Math.abs(fontObj.height) : 16;
        const charWidth = Math.round(height * 0.5) || 8;
        const count = c > 0 ? c : 1;
        const dv = new DataView(ctx.memory.buffer);
        dv.setInt32(lpsz + 0, count * charWidth, true); // cx
        dv.setInt32(lpsz + 4, height, true);            // cy
      }
      return 1;
    },
    GetTextExtentPoint32W: (hdcHandle: number, _lpString: number, c: number, lpsz: number) => {
      if (ctx.memory && lpsz) {
        const hdc = ctx.hdcMap.get(hdcHandle);
        const fontObj = (hdc as any)?.selectedFont;
        const height = fontObj && Math.abs(fontObj.height) ? Math.abs(fontObj.height) : 16;
        const charWidth = Math.round(height * 0.5) || 8;
        const count = c > 0 ? c : 1;
        const dv = new DataView(ctx.memory.buffer);
        dv.setInt32(lpsz + 0, count * charWidth, true); // cx
        dv.setInt32(lpsz + 4, height, true);            // cy
      }
      return 1;
    },
    GetTextExtentPoint32: (...args: any[]) => mod.GetTextExtentPoint32A(...args),

    LoadLibraryA: (_lpLibFileName: number) => 0x1000,
    LoadLibraryW: (_lpLibFileName: number) => 0x1000,
    LoadLibrary: (...args: any[]) => mod.LoadLibraryA(...args),
    FreeLibrary: (_hModule: number) => 1,
    GetProcAddress: (_hModule: number, _lpProcName: number) => 0,

    GetTickCount: () => Date.now() & 0xffffffff,

    GetMenuItemInfoA: (
      _hMenu: number,
      _item: number,
      _fByPosition: number,
      lpmii: number
    ) => {
      if (ctx.memory && lpmii) {
        const dv = new DataView(ctx.memory.buffer);
        dv.setUint32(lpmii + 20, 0, true); // hSubMenu
        dv.setUint32(lpmii + 36, ++ctx.nextGdiHandle, true); // dwTypeData
      }
      return 1;
    },
    GetMenuItemInfo: (...args: any[]) => mod.GetMenuItemInfoA(...args),

    // --- Chapter 15: Device-Independent Bitmaps (DIBs) ---
    SetDIBitsToDevice: (
      hdcHandle: number,
      xDest: number,
      yDest: number,
      w: number,
      h: number,
      xSrc: number,
      ySrc: number,
      uStartScan: number,
      cScanLines: number,
      lpvBits: number,
      lpbmi: number,
      _fuColorUse: number
    ) => {
      const hdc = ctx.hdcMap.get(hdcHandle);
      if (!hdc || !hdc.ctx || !ctx.memory) return 0;
      const view = new DataView(ctx.memory.buffer);
      const info = parseDibInfo(view, lpbmi);

      if (cScanLines >= info.height && uStartScan === 0) {
        const canvas = renderDibToCanvas(ctx.memory.buffer, lpbmi, lpvBits);
        if (canvas) {
          hdc.ctx.drawImage(canvas, xSrc, ySrc, w, h, xDest, yDest, w, h);
        }
      } else {
        // Partial scan lines (e.g. SeqDisp line-by-line)
        const rowBytes = Math.floor(((info.width * info.bitCount + 31) & ~31) / 8);
        const canvas = document.createElement("canvas");
        canvas.width = Math.max(1, info.width);
        canvas.height = Math.max(1, cScanLines);
        const canvasCtx = canvas.getContext("2d");
        if (canvasCtx) {
          const imgData = canvasCtx.createImageData(info.width, cScanLines);
          const dst = imgData.data;
          const isCore = info.biSize === 12;
          const paletteEntrySize = isCore ? 3 : 4;
          const paletteU8 = new Uint8Array(ctx.memory.buffer, info.palettePtr, info.numColors * paletteEntrySize);
          const srcU8 = new Uint8Array(ctx.memory.buffer);

          for (let line = 0; line < cScanLines; line++) {
            const srcRowOffset = lpvBits + line * rowBytes;
            const dstRowOffset = line * (info.width * 4);
            if (info.bitCount === 8) {
              for (let x = 0; x < info.width; x++) {
                const palEntry = srcU8[srcRowOffset + x];
                const palIdx = palEntry * paletteEntrySize;
                const dstIdx = dstRowOffset + x * 4;
                dst[dstIdx + 0] = paletteU8[palIdx + 2];
                dst[dstIdx + 1] = paletteU8[palIdx + 1];
                dst[dstIdx + 2] = paletteU8[palIdx + 0];
                dst[dstIdx + 3] = 255;
              }
            } else if (info.bitCount === 24) {
              for (let x = 0; x < info.width; x++) {
                const sIdx = srcRowOffset + x * 3;
                const dIdx = dstRowOffset + x * 4;
                dst[dIdx + 0] = srcU8[sIdx + 2];
                dst[dIdx + 1] = srcU8[sIdx + 1];
                dst[dIdx + 2] = srcU8[sIdx + 0];
                dst[dIdx + 3] = 255;
              }
            }
          }
          canvasCtx.putImageData(imgData, 0, 0);
          const targetY = yDest + (info.isTopDown ? uStartScan : (info.height - 1 - uStartScan)) - ySrc;
          hdc.ctx.drawImage(canvas, xDest, targetY);
        }
      }
      return cScanLines;
    },

    StretchDIBits: (
      hdcHandle: number,
      xDest: number,
      yDest: number,
      DestWidth: number,
      DestHeight: number,
      xSrc: number,
      ySrc: number,
      SrcWidth: number,
      SrcHeight: number,
      lpBits: number,
      lpbmi: number,
      _iUsage: number,
      _rop: number
    ) => {
      const hdc = ctx.hdcMap.get(hdcHandle);
      if (!hdc || !hdc.ctx || !ctx.memory) return 0;
      const canvas = renderDibToCanvas(ctx.memory.buffer, lpbmi, lpBits);
      if (canvas) {
        hdc.ctx.drawImage(
          canvas,
          xSrc,
          ySrc,
          SrcWidth,
          SrcHeight,
          xDest,
          yDest,
          DestWidth,
          DestHeight
        );
      }
      return DestHeight;
    },

    CreateDIBSection: (
      _hdcHandle: number,
      pbmiPtr: number,
      _usage: number,
      ppvBitsPtr: number,
      _hSection: number,
      _offset: number
    ) => {
      if (!ctx.memory) return 0;
      const view = new DataView(ctx.memory.buffer);
      const info = parseDibInfo(view, pbmiPtr);
      const rowBytes = Math.floor(((info.width * info.bitCount + 31) & ~31) / 8);
      const totalBytes = rowBytes * info.height;

      const pBits = ctx.allocateMemory(totalBytes);
      if (ppvBitsPtr) {
        view.setUint32(ppvBitsPtr, pBits, true);
      }

      const hBitmap = ++ctx.nextGdiHandle;
      const canvas = document.createElement("canvas");
      canvas.width = Math.max(1, info.width);
      canvas.height = Math.max(1, info.height);
      ctx.gdiMap.set(hBitmap, {
        type: "DIBSECTION",
        width: info.width,
        height: info.height,
        bitCount: info.bitCount,
        rowBytes,
        pBits,
        pbmiPtr,
        canvas,
        ctx: canvas.getContext("2d"),
      });
      return hBitmap;
    },

    CreateDIBitmap: (
      _hdcHandle: number,
      pbmihPtr: number,
      fdwInit: number,
      lpbInit: number,
      lpbmi: number,
      _fuUsage: number
    ) => {
      if (!ctx.memory) return 0;
      const view = new DataView(ctx.memory.buffer);
      const info = parseDibInfo(view, lpbmi || pbmihPtr);
      let canvas: HTMLCanvasElement | null = null;
      if ((fdwInit & 4) && lpbInit) {
        canvas = renderDibToCanvas(ctx.memory.buffer, lpbmi || pbmihPtr, lpbInit);
      }
      if (!canvas) {
        canvas = document.createElement("canvas");
        canvas.width = Math.max(1, info.width || 100);
        canvas.height = Math.max(1, info.height || 100);
      }
      const hBitmap = ++ctx.nextGdiHandle;
      ctx.gdiMap.set(hBitmap, {
        type: "bitmap",
        width: canvas.width,
        height: canvas.height,
        canvas,
        ctx: canvas.getContext("2d"),
      });
      return hBitmap;
    },

    SetDIBits: (
      _hdc: number,
      hbm: number,
      _start: number,
      cLines: number,
      lpBits: number,
      lpbmi: number,
      _ColorUse: number
    ) => {
      const obj = ctx.gdiMap.get(hbm);
      if (obj && obj.ctx && ctx.memory) {
        const canvas = renderDibToCanvas(ctx.memory.buffer, lpbmi, lpBits);
        if (canvas) {
          obj.ctx.drawImage(canvas, 0, 0);
        }
      }
      return cLines;
    },

    GetDIBits: (
      _hdc: number,
      _hbm: number,
      _start: number,
      cLines: number,
      _lpBits: number,
      _lpbmi: number,
      _usage: number
    ) => cLines,

    SetFilePointer: (
      hFile: number,
      lDistanceToMove: number,
      _lpDistanceToMoveHigh: number,
      dwMoveMethod: number
    ) => {
      const file = ctx.openFileMap.get(hFile);
      if (!file) return -1;
      if (dwMoveMethod === 0) { // FILE_BEGIN
        file.position = Math.max(0, lDistanceToMove);
      } else if (dwMoveMethod === 1) { // FILE_CURRENT
        file.position = Math.max(0, file.position + lDistanceToMove);
      } else if (dwMoveMethod === 2) { // FILE_END
        file.position = Math.max(0, file.length + lDistanceToMove);
      }
      return file.position;
    },

    DeleteFileA: (lpFileName: number) => {
      if (!lpFileName || !ctx.memory) return 0;
      const fileName = ctx.readCString(lpFileName);
      if (!fileName) return 0;
      const lower = fileName.toLowerCase();
      for (const key of Array.from(ctx.fileDataCache.keys())) {
        if (key.toLowerCase() === lower) {
          ctx.fileDataCache.delete(key);
        }
      }
      vfs.DeleteFile(fileName).catch(() => {});
      return 1;
    },
    DeleteFile: (...args: any[]) => mod.DeleteFileA(...args),
  };

  return mod;
}
