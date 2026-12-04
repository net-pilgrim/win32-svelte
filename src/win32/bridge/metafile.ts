import type { BridgeContext } from "./context";
import { HDC, Rectangle, Ellipse, MoveToEx, LineTo, SetTextColor, TextOut } from "../gdi";
import {
  SvgMetafile,
  MetafileSvgRecorder,
  type MetafileBounds,
} from "../metafile_svg";

export const sharedEmfFiles = new Map<string, any>();

export function metafileApis(ctx: BridgeContext) {
  const mf: any = {
    CreateMetaFileA: (lpFilename: number) => {
          const name = lpFilename ? ctx.readCString(lpFilename) : null;
          const canvas = typeof document !== "undefined" ? document.createElement("canvas") : ({} as any);
          canvas.width = 1000;
          canvas.height = 1000;
          const canvasCtx = canvas.getContext ? canvas.getContext("2d") : null;
          const hdc = new HDC(0 as any, canvas, canvasCtx as any);
          (hdc as any).isMetafile = true;
          (hdc as any).metafileName = name;
          (hdc as any).svgRecorder = new MetafileSvgRecorder("metafile", name);
          const handle = ++ctx.nextHdcHandle;
          ctx.hdcMap.set(handle, hdc);
          return handle;
        },
        CreateMetaFile: (...args: any[]) => mf.CreateMetaFileA(...args),

        CloseMetaFile: (hdcHandle: number) => {
          const hdc = ctx.hdcMap.get(hdcHandle);
          const handle = ++ctx.nextGdiHandle;
          const recorder = (hdc as any)?.svgRecorder as MetafileSvgRecorder | undefined;
          const metafile = recorder ? recorder.close() : new SvgMetafile("metafile", undefined, undefined, (hdc as any)?.metafileName);
          const hmfObj = {
            type: "metafile",
            canvas: metafile.canvas,
            ctx: metafile.ctx,
            name: (hdc as any)?.metafileName,
            bounds: metafile.bounds,
            metafile,
            toSvg: (w?: number, h?: number) => metafile.toSvg(w, h),
          };
          ctx.gdiMap.set(handle, hmfObj);
          ctx.metafileMap.set(handle, hmfObj);
          if (hmfObj.name) {
            sharedEmfFiles.set(ctx.normalizeMetafileName(hmfObj.name), hmfObj);
          }
          ctx.hdcMap.delete(hdcHandle);
          return handle;
        },

        PlayMetaFile: (hdcHandle: number, hmfHandle: number) => {
          const hdc = ctx.hdcMap.get(hdcHandle);
          const hmf = ctx.metafileMap.get(hmfHandle) || ctx.gdiMap.get(hmfHandle);
          if (hdc?.ctx && hmf) {
            const wExtX = (hdc as any).windowExtX;
            const wExtY = (hdc as any).windowExtY;
            const vExtX = (hdc as any).viewportExtX;
            const vExtY = (hdc as any).viewportExtY;
            const wOrgX = (hdc as any).windowOrgX || 0;
            const wOrgY = (hdc as any).windowOrgY || 0;
            const vOrgX = (hdc as any).viewportOrgX || 0;
            const vOrgY = (hdc as any).viewportOrgY || 0;

            let destRect: MetafileBounds | undefined;
            if (wExtX && wExtY && vExtX && vExtY) {
              const b = hmf.bounds || hmf.metafile?.bounds || { left: 0, top: 0, right: 100, bottom: 100 };
              const left = Math.round(((b.left - wOrgX) * vExtX) / wExtX + vOrgX);
              const top = Math.round(((b.top - wOrgY) * vExtY) / wExtY + vOrgY);
              const right = Math.round(((b.right - wOrgX) * vExtX) / wExtX + vOrgX);
              const bottom = Math.round(((b.bottom - wOrgY) * vExtY) / wExtY + vOrgY);
              destRect = { left, top, right, bottom };
            }

            if (hmf.metafile) {
              hmf.metafile.renderToCanvas(hdc.ctx, destRect);
            } else if (hmf.canvas) {
              if (destRect) {
                hdc.ctx.drawImage(
                  hmf.canvas,
                  destRect.left,
                  destRect.top,
                  destRect.right - destRect.left,
                  destRect.bottom - destRect.top
                );
              } else {
                hdc.ctx.drawImage(hmf.canvas, 0, 0);
              }
            }
          }
          return 1;
        },

        DeleteMetaFile: (hmfHandle: number) => {
          ctx.metafileMap.delete(hmfHandle);
          ctx.gdiMap.delete(hmfHandle);
          return 1;
        },

        CreateEnhMetaFileA: (
          _hdcRefHandle: number,
          lpFilename: number,
          lpRect: number,
          lpDescription: number
        ) => {
          const name = lpFilename ? ctx.readCString(lpFilename) : null;
          const desc = lpDescription ? ctx.readCString(lpDescription) : null;
          let bounds: MetafileBounds = { left: 0, top: 0, right: 1024, bottom: 768 };
          if (lpRect && ctx.memory) {
            const dv = new DataView(ctx.memory.buffer);
            bounds = {
              left: dv.getInt32(lpRect + 0, true),
              top: dv.getInt32(lpRect + 4, true),
              right: dv.getInt32(lpRect + 8, true),
              bottom: dv.getInt32(lpRect + 12, true),
            };
          }
          const canvas = typeof document !== "undefined" ? document.createElement("canvas") : ({} as any);
          canvas.width = Math.max(1, Math.abs(bounds.right - bounds.left)) || 1024;
          canvas.height = Math.max(1, Math.abs(bounds.bottom - bounds.top)) || 768;
          const canvasCtx = canvas.getContext ? canvas.getContext("2d") : null;
          const hdc = new HDC(0 as any, canvas, canvasCtx as any);
          (hdc as any).isEnhMetafile = true;
          (hdc as any).emfName = name;
          (hdc as any).emfDescription = desc;
          (hdc as any).svgRecorder = new MetafileSvgRecorder("enhmetafile", name, desc, bounds);
          const handle = ++ctx.nextHdcHandle;
          ctx.hdcMap.set(handle, hdc);
          return handle;
        },
        CreateEnhMetaFile: (...args: any[]) => mf.CreateEnhMetaFileA(...args),

        CloseEnhMetaFile: (hdcHandle: number) => {
          const hdc = ctx.hdcMap.get(hdcHandle);
          const handle = ++ctx.nextGdiHandle;
          const recorder = (hdc as any)?.svgRecorder as MetafileSvgRecorder | undefined;
          const metafile = recorder ? recorder.close() : new SvgMetafile("enhmetafile", undefined, undefined, (hdc as any)?.emfName, (hdc as any)?.emfDescription);
          const hemfObj = {
            type: "enhmetafile",
            canvas: metafile.canvas,
            ctx: metafile.ctx,
            name: (hdc as any)?.emfName,
            description: (hdc as any)?.emfDescription,
            bounds: metafile.bounds,
            frame: metafile.frame,
            metafile,
            toSvg: (w?: number, h?: number) => metafile.toSvg(w, h),
          };
          ctx.gdiMap.set(handle, hemfObj);
          ctx.metafileMap.set(handle, hemfObj);
          if (hemfObj.name) {
            sharedEmfFiles.set(ctx.normalizeMetafileName(hemfObj.name), hemfObj);
          }
          ctx.hdcMap.delete(hdcHandle);
          return handle;
        },

        PlayEnhMetaFile: (hdcHandle: number, hemfHandle: number, lpRect: number) => {
          const hdc = ctx.hdcMap.get(hdcHandle);
          const hemf = ctx.metafileMap.get(hemfHandle) || ctx.gdiMap.get(hemfHandle);
          if (hdc?.ctx && hemf) {
            let destRect: MetafileBounds | undefined;
            if (lpRect && ctx.memory) {
              const dv = new DataView(ctx.memory.buffer);
              const left = dv.getInt32(lpRect + 0, true);
              const top = dv.getInt32(lpRect + 4, true);
              const right = dv.getInt32(lpRect + 8, true);
              const bottom = dv.getInt32(lpRect + 12, true);
              destRect = { left, top, right, bottom };
            }
            if (destRect && (destRect.right <= destRect.left || destRect.bottom <= destRect.top)) {
              const canvas = hdc.canvas;
              if (canvas && canvas.width > 0 && canvas.height > 0) {
                destRect = { left: 0, top: 0, right: canvas.width, bottom: canvas.height };
              } else {
                destRect = undefined;
              }
            }
            if (hemf.metafile) {
              hemf.metafile.renderToCanvas(hdc.ctx, destRect);
            } else if (hemf.canvas) {
              if (destRect) {
                hdc.ctx.drawImage(hemf.canvas, destRect.left, destRect.top, destRect.right - destRect.left, destRect.bottom - destRect.top);
              } else {
                hdc.ctx.drawImage(hemf.canvas, 0, 0);
              }
            }
          }
          return 1;
        },

        DeleteEnhMetaFile: (hemfHandle: number) => {
          ctx.metafileMap.delete(hemfHandle);
          ctx.gdiMap.delete(hemfHandle);
          return 1;
        },

        GetEnhMetaFileA: (lpFilename: number) => {
          const name = lpFilename ? ctx.readCString(lpFilename) : "";
          const norm = ctx.normalizeMetafileName(name);
          let hemf = sharedEmfFiles.get(norm);
          if (!hemf) {
            hemf = ctx.createSampleEmf(norm);
            sharedEmfFiles.set(norm, hemf);
          }
          const handle = ++ctx.nextGdiHandle;
          ctx.gdiMap.set(handle, hemf);
          ctx.metafileMap.set(handle, hemf);
          return handle;
        },
        GetEnhMetaFile: (...args: any[]) => mf.GetEnhMetaFileA(...args),

        GetEnhMetaFileHeader: (hemfHandle: number, _cbBuffer: number, lpemh: number) => {
          if (!ctx.memory || !lpemh) return 108;
          const hemf = ctx.metafileMap.get(hemfHandle) || ctx.gdiMap.get(hemfHandle);
          const dv = new DataView(ctx.memory.buffer);
          dv.setUint32(lpemh + 0, 1, true); // iType: EMR_HEADER
          dv.setUint32(lpemh + 4, 108, true); // nSize: 108
          const b = hemf?.bounds || hemf?.metafile?.bounds || { left: 0, top: 0, right: 600, bottom: 200 };
          dv.setInt32(lpemh + 8, b.left, true);
          dv.setInt32(lpemh + 12, b.top, true);
          dv.setInt32(lpemh + 16, b.right, true);
          dv.setInt32(lpemh + 20, b.bottom, true);
          const f = hemf?.frame || hemf?.metafile?.frame || { left: 0, top: 0, right: 15240, bottom: 5080 };
          dv.setInt32(lpemh + 24, f.left, true);
          dv.setInt32(lpemh + 28, f.top, true);
          dv.setInt32(lpemh + 32, f.right, true);
          dv.setInt32(lpemh + 36, f.bottom, true);
          dv.setUint32(lpemh + 40, 0x464d4520, true); // ENHMETA_SIGNATURE
          dv.setUint32(lpemh + 44, 0x00010000, true);
          dv.setUint32(lpemh + 48, 4096, true);
          dv.setUint32(lpemh + 52, 10, true);
          dv.setUint16(lpemh + 56, 5, true);
          dv.setUint16(lpemh + 58, 0, true);
          dv.setUint32(lpemh + 60, 0, true);
          dv.setUint32(lpemh + 64, 0, true);
          dv.setUint32(lpemh + 68, 0, true);
          dv.setInt32(lpemh + 72, 1024, true);
          dv.setInt32(lpemh + 76, 768, true);
          dv.setInt32(lpemh + 80, 320, true);
          dv.setInt32(lpemh + 84, 240, true);
          return 108;
        },

        GetEnhMetaFileDescriptionA: (
          hemfHandle: number,
          cchBuffer: number,
          lpDescription: number
        ) => {
          const hemf = ctx.metafileMap.get(hemfHandle) || ctx.gdiMap.get(hemfHandle);
          const desc = hemf?.description || hemf?.metafile?.description || "EMF Demo\0Charles Petzold\0";
          if (!lpDescription || cchBuffer === 0) return desc.length;
          if (ctx.memory) {
            const bytes = new TextEncoder().encode(desc);
            const heap = new Uint8Array(ctx.memory.buffer);
            const toWrite = Math.min(bytes.length, cchBuffer - 1);
            heap.set(bytes.subarray(0, toWrite), lpDescription);
            heap[lpDescription + toWrite] = 0;
            return toWrite;
          }
          return 0;
        },
        GetEnhMetaFileDescription: (...args: any[]) =>
          mf.GetEnhMetaFileDescriptionA(...args),

        GetEnhMetaFilePaletteEntries: (
          _hemfHandle: number,
          _cEntries: number,
          _ppe: number
        ) => 0,

        CopyEnhMetaFileA: (hemfSrcHandle: number, lpFilename: number) => {
          const src = ctx.metafileMap.get(hemfSrcHandle) || ctx.gdiMap.get(hemfSrcHandle);
          const handle = ++ctx.nextGdiHandle;
          const copy = { ...src, name: lpFilename ? ctx.readCString(lpFilename) : null };
          ctx.gdiMap.set(handle, copy);
          ctx.metafileMap.set(handle, copy);
          return handle;
        },
        CopyEnhMetaFile: (...args: any[]) => mf.CopyEnhMetaFileA(...args),

        EnumEnhMetaFile: (
          hdcHandle: number,
          hemfHandle: number,
          lpEnhMetaFunc: number,
          lpData: number,
          _lpRect: number
        ) => {
          if (!ctx.table) return 1;
          const fn = ctx.table.get(lpEnhMetaFunc);
          if (typeof fn !== "function") return 1;

          const hemf = ctx.metafileMap.get(hemfHandle) || ctx.gdiMap.get(hemfHandle);
          const rawBytes: Uint8Array | undefined = hemf?.metafile?.rawBytes;

          if (rawBytes && rawBytes.byteLength >= 8) {
            const dv = new DataView(rawBytes.buffer, rawBytes.byteOffset, rawBytes.byteLength);
            const handleTableBuf = ctx.allocateMemory(256);
            let off = 0;
            while (off + 8 <= rawBytes.byteLength) {
              const recType = dv.getUint32(off + 0, true);
              const recSize = dv.getUint32(off + 4, true);
              if (recSize < 8 || off + recSize > rawBytes.byteLength) break;

              const recordBuf = ctx.allocateMemory(recSize);
              if (ctx.memory) {
                new Uint8Array(ctx.memory.buffer).set(
                  rawBytes.subarray(off, off + recSize),
                  recordBuf
                );
              }
              const cont = fn(hdcHandle, handleTableBuf, recordBuf, 1, lpData);
              if (!cont || recType === 14 /* EMR_EOF */) break;
              off += recSize;
            }
            return 1;
          }

          const recordBuf = ctx.allocateMemory(64);
          const handleTableBuf = ctx.allocateMemory(32);
          const dv = new DataView(ctx.memory!.buffer);

          // Record 1: EMR_HEADER (1)
          dv.setUint32(recordBuf + 0, 1, true); // iType
          dv.setUint32(recordBuf + 4, 32, true); // nSize
          let cont = fn(hdcHandle, handleTableBuf, recordBuf, 1, lpData);
          if (!cont) return 1;

          // Record 2: EMR_RECTANGLE (43)
          dv.setUint32(recordBuf + 0, 43, true); // iType
          dv.setUint32(recordBuf + 4, 24, true); // nSize
          dv.setInt32(recordBuf + 8, 100, true); // left
          dv.setInt32(recordBuf + 12, 100, true); // top
          dv.setInt32(recordBuf + 16, 200, true); // right
          dv.setInt32(recordBuf + 20, 200, true); // bottom
          cont = fn(hdcHandle, handleTableBuf, recordBuf, 1, lpData);
          if (!cont) return 1;

          // Record 3: EMR_EOF (14)
          dv.setUint32(recordBuf + 0, 14, true); // iType
          dv.setUint32(recordBuf + 4, 20, true); // nSize
          fn(hdcHandle, handleTableBuf, recordBuf, 1, lpData);
          return 1;
        },

        PlayEnhMetaFileRecord: (
          hdcHandle: number,
          _lpht: number,
          lpmr: number,
          _cht: number
        ) => {
          if (!ctx.memory || !lpmr) return 1;
          const dv = new DataView(ctx.memory.buffer);
          const iType = dv.getUint32(lpmr + 0, true);
          const hdc = ctx.hdcMap.get(hdcHandle);
          if (!hdc) return 1;

          if (iType === 43 /* EMR_RECTANGLE */) {
            const left = dv.getInt32(lpmr + 8, true);
            const top = dv.getInt32(lpmr + 12, true);
            const right = dv.getInt32(lpmr + 16, true);
            const bottom = dv.getInt32(lpmr + 20, true);
            Rectangle(hdc, left, top, right, bottom);
          } else if (iType === 42 /* EMR_ELLIPSE */) {
            const left = dv.getInt32(lpmr + 8, true);
            const top = dv.getInt32(lpmr + 12, true);
            const right = dv.getInt32(lpmr + 16, true);
            const bottom = dv.getInt32(lpmr + 20, true);
            Ellipse(hdc, left, top, right, bottom);
          } else if (iType === 27 /* EMR_MOVETOEX */) {
            const x = dv.getInt32(lpmr + 8, true);
            const y = dv.getInt32(lpmr + 12, true);
            MoveToEx(hdc, x, y);
          } else if (iType === 54 /* EMR_LINETO */) {
            const x = dv.getInt32(lpmr + 8, true);
            const y = dv.getInt32(lpmr + 12, true);
            LineTo(hdc, x, y);
          } else if (iType === 24 /* EMR_SETTEXTCOLOR */) {
            const crColor = dv.getUint32(lpmr + 8, true);
            SetTextColor(hdc, ctx.colorRefToRgb(crColor));
          } else if (iType === 84 /* EMR_EXTTEXTOUTW */ || iType === 83 /* EMR_EXTTEXTOUTA */) {
            const x = dv.getInt32(lpmr + 36, true);
            const y = dv.getInt32(lpmr + 40, true);
            const cChars = dv.getUint32(lpmr + 44, true);
            const offString = dv.getUint32(lpmr + 48, true);
            if (cChars > 0 && offString > 0) {
              const strStart = lpmr + offString;
              let text = "";
              if (iType === 84) {
                const chars: string[] = [];
                for (let i = 0; i < cChars; i++) {
                  chars.push(String.fromCharCode(dv.getUint16(strStart + i * 2, true)));
                }
                text = chars.join("");
              } else {
                const bytes = new Uint8Array(ctx.memory.buffer, strStart, cChars);
                text = new TextDecoder().decode(bytes);
              }
              TextOut(hdc, x, y, text);
            }
          }
          return 1;
        },
  };
  return mf;
}
