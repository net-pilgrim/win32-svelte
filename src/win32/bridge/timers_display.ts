import type { BridgeContext } from "./context";
import { HDC } from "../gdi";
import { PrinterHDC } from "../print";

export function getSysColor(nIndex: number): number {
  switch (nIndex) {
    case 5: // COLOR_WINDOW
      return 0x00ffffff; // white
    case 8: // COLOR_WINDOWTEXT
      return 0x00000000; // black
    case 15: // COLOR_BTNFACE / COLOR_3DFACE
      return 0x00c0c0c0; // silver
    case 16: // COLOR_BTNSHADOW / COLOR_3DSHADOW
      return 0x00808080; // gray
    case 20: // COLOR_BTNHIGHLIGHT / COLOR_3DHIGHLIGHT
      return 0x00ffffff; // white
    case 21: // COLOR_3DDKSHADOW
      return 0x00000000; // black
    case 22: // COLOR_3DLIGHT
      return 0x00dfdfdf; // light gray
    case 13: // COLOR_HIGHLIGHT
      return 0x00800000; // dark blue
    case 14: // COLOR_HIGHLIGHTTEXT
      return 0x00ffffff; // white
    default:
      return 0x00c0c0c0;
  }
}

export function timersDisplayApis(ctx: BridgeContext) {
  const mod: any = {
    GetLocalTime: (lpSystemTime: number) => {
      if (!ctx.memory || !lpSystemTime) return;
      const now = new Date();
      const view = new DataView(ctx.memory.buffer);
      view.setUint16(lpSystemTime, now.getFullYear(), true);
      view.setUint16(lpSystemTime + 2, now.getMonth() + 1, true);
      view.setUint16(lpSystemTime + 4, now.getDay(), true);
      view.setUint16(lpSystemTime + 6, now.getDate(), true);
      view.setUint16(lpSystemTime + 8, now.getHours(), true);
      view.setUint16(lpSystemTime + 10, now.getMinutes(), true);
      view.setUint16(lpSystemTime + 12, now.getSeconds(), true);
      view.setUint16(lpSystemTime + 14, now.getMilliseconds(), true);
    },

    GetSystemTime: (lpSystemTime: number) => {
      if (!ctx.memory || !lpSystemTime) return;
      const now = new Date();
      const view = new DataView(ctx.memory.buffer);
      view.setUint16(lpSystemTime, now.getUTCFullYear(), true);
      view.setUint16(lpSystemTime + 2, now.getUTCMonth() + 1, true);
      view.setUint16(lpSystemTime + 4, now.getUTCDay(), true);
      view.setUint16(lpSystemTime + 6, now.getUTCDate(), true);
      view.setUint16(lpSystemTime + 8, now.getUTCHours(), true);
      view.setUint16(lpSystemTime + 10, now.getUTCMinutes(), true);
      view.setUint16(lpSystemTime + 12, now.getUTCSeconds(), true);
      view.setUint16(lpSystemTime + 14, now.getUTCMilliseconds(), true);
    },

    GetLocaleInfoA: (
      _Locale: number,
      LCType: number,
      lpLCData: number,
      cchData: number
    ) => {
      let str = "";
      if (LCType === 0x23) { // LOCALE_ITIME
        str = "1";
      } else if (LCType === 0x25) { // LOCALE_ITLZERO
        str = "1";
      } else {
        str = "0";
      }
      return ctx.writeCString(lpLCData, str, cchData);
    },
    GetLocaleInfo: (_Locale: number, LCType: number, lpLCData: number, cchData: number) =>
      mod.GetLocaleInfoA(_Locale, LCType, lpLCData, cchData),

    CreateDCA: (lpszDriver: number = 0, lpszDevice: number = 0) => {
      const driver = lpszDriver && ctx.memory ? ctx.readCString(lpszDriver).toUpperCase() : "";
      if (driver === "WINSPOOL" || driver === "WINSPOOL.DRV" || driver.includes("PRINT")) {
        const device = lpszDevice && ctx.memory ? ctx.readCString(lpszDevice) : "Generic / Text Only";
        return ctx.hdcMap.allocate(new PrinterHDC(device));
      }
      const canvas = typeof document !== "undefined" ? document.createElement("canvas") : ({} as any);
      const canvasCtx = canvas.getContext ? canvas.getContext("2d") : null;
      const hdc = new HDC(0 as any, canvas, canvasCtx as any);
      return ctx.hdcMap.allocate(hdc);
    },
    CreateDC: (...args: any[]) => mod.CreateDCA(...args),
    CreateICA: (...args: any[]) => mod.CreateDCA(...args),
    CreateIC: (...args: any[]) => mod.CreateICA(...args),

    DeleteDC: (hdcHandle: number) => {
      ctx.hdcMap.delete(hdcHandle);
      return 1;
    },

    GetPixel: (hdcHandle: number, x: number, y: number) => {
      const hdc = ctx.hdcMap.get(hdcHandle);
      const canvasCtx = hdc?.ctx;
      if (canvasCtx) {
        try {
          const pixel = canvasCtx.getImageData(x, y, 1, 1).data;
          return (pixel[0] & 0xff) | ((pixel[1] & 0xff) << 8) | ((pixel[2] & 0xff) << 16);
        } catch {
          return 0;
        }
      }
      return 0x00ffffff; // default white
    },

    GetSysColor: (nIndex: number) => getSysColor(nIndex),

    OffsetWindowOrgEx: (hdcHandle: number, dx: number, dy: number, lppt: number) => {
      const hdc = ctx.hdcMap.get(hdcHandle);
      if (hdc) {
        if (ctx.memory && lppt) {
          const dv = new DataView(ctx.memory.buffer);
          dv.setInt32(lppt + 0, (hdc as any).windowOrgX || 0, true);
          dv.setInt32(lppt + 4, (hdc as any).windowOrgY || 0, true);
        }
        (hdc as any).windowOrgX = ((hdc as any).windowOrgX || 0) + dx;
        (hdc as any).windowOrgY = ((hdc as any).windowOrgY || 0) + dy;
      }
      return 1;
    },
    OffsetViewportOrgEx: (hdcHandle: number, dx: number, dy: number, lppt: number) => {
      const hdc = ctx.hdcMap.get(hdcHandle);
      if (hdc) {
        if (ctx.memory && lppt) {
          const dv = new DataView(ctx.memory.buffer);
          dv.setInt32(lppt + 0, (hdc as any).viewportOrgX || 0, true);
          dv.setInt32(lppt + 4, (hdc as any).viewportOrgY || 0, true);
        }
        (hdc as any).viewportOrgX = ((hdc as any).viewportOrgX || 0) + dx;
        (hdc as any).viewportOrgY = ((hdc as any).viewportOrgY || 0) + dy;
      }
      return 1;
    },
  };
  return mod;
}
