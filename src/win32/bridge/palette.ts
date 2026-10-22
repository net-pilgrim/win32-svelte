import type { BridgeContext } from "./context";

export function paletteApis(ctx: BridgeContext) {
  return {
    CreatePalette: (plp: number) => {
      const handle = ++ctx.nextGdiHandle;
      const entries: { r: number; g: number; b: number; flags: number }[] = [];
      if (ctx.memory && plp) {
        const view = new DataView(ctx.memory.buffer);
        const count = view.getUint16(plp + 2, true);
        for (let i = 0; i < count; i++) {
          const offset = plp + 4 + i * 4;
          entries.push({
            r: view.getUint8(offset + 0),
            g: view.getUint8(offset + 1),
            b: view.getUint8(offset + 2),
            flags: view.getUint8(offset + 3),
          });
        }
      }
      ctx.gdiMap.set(handle, { type: "palette", entries });
      return handle;
    },

    CreateHalftonePalette: (_hdc: number) => {
      const handle = ++ctx.nextGdiHandle;
      const entries: { r: number; g: number; b: number; flags: number }[] = [];
      for (let i = 0; i < 256; i++) {
        entries.push({ r: i, g: i, b: i, flags: 0 });
      }
      ctx.gdiMap.set(handle, { type: "palette", entries });
      return handle;
    },

    SelectPalette: (hdcHandle: number, hpal: number, _bForceBkgd: number) => {
      const hdc = ctx.hdcMap.get(hdcHandle);
      if (hdc) {
        const prev = (hdc as any).hPalette || 0;
        (hdc as any).hPalette = hpal;
        return prev || hpal;
      }
      return hpal;
    },

    RealizePalette: (hdcHandle: number) => {
      const hdc = ctx.hdcMap.get(hdcHandle);
      const pal = hdc ? ctx.gdiMap.get((hdc as any).hPalette) : null;
      return pal && pal.entries ? pal.entries.length : 256;
    },

    GetSystemPaletteEntries: (
      _hdc: number,
      iStart: number,
      cEntries: number,
      ppe: number
    ) => {
      if (!ctx.memory || !ppe) return 0;
      const view = new DataView(ctx.memory.buffer);
      const count = Math.min(cEntries, 256 - iStart);
      for (let i = 0; i < count; i++) {
        const idx = iStart + i;
        const offset = ppe + i * 4;
        view.setUint8(offset + 0, idx);
        view.setUint8(offset + 1, idx);
        view.setUint8(offset + 2, idx);
        view.setUint8(offset + 3, 0);
      }
      return count;
    },

    GetPaletteEntries: (
      hpal: number,
      iStart: number,
      cEntries: number,
      ppe: number
    ) => {
      if (!ctx.memory || !ppe) return 0;
      const pal = ctx.gdiMap.get(hpal);
      const entries = pal?.entries || [];
      const count = Math.min(cEntries, Math.max(0, entries.length - iStart));
      const view = new DataView(ctx.memory.buffer);
      for (let i = 0; i < count; i++) {
        const e = entries[iStart + i] || { r: 0, g: 0, b: 0, flags: 0 };
        const offset = ppe + i * 4;
        view.setUint8(offset + 0, e.r);
        view.setUint8(offset + 1, e.g);
        view.setUint8(offset + 2, e.b);
        view.setUint8(offset + 3, e.flags);
      }
      return count;
    },

    SetPaletteEntries: (
      hpal: number,
      iStart: number,
      cEntries: number,
      ppe: number
    ) => {
      if (!ctx.memory || !ppe) return 0;
      const pal = ctx.gdiMap.get(hpal);
      if (!pal || !pal.entries) return 0;
      const view = new DataView(ctx.memory.buffer);
      for (let i = 0; i < cEntries; i++) {
        const offset = ppe + i * 4;
        pal.entries[iStart + i] = {
          r: view.getUint8(offset + 0),
          g: view.getUint8(offset + 1),
          b: view.getUint8(offset + 2),
          flags: view.getUint8(offset + 3),
        };
      }
      return cEntries;
    },

    AnimatePalette: (
      hpal: number,
      iStart: number,
      cEntries: number,
      ppe: number
    ) => {
      if (!ctx.memory || !ppe) return 0;
      const pal = ctx.gdiMap.get(hpal);
      if (!pal || !pal.entries) return 0;
      const view = new DataView(ctx.memory.buffer);
      for (let i = 0; i < cEntries; i++) {
        const offset = ppe + i * 4;
        pal.entries[iStart + i] = {
          r: view.getUint8(offset + 0),
          g: view.getUint8(offset + 1),
          b: view.getUint8(offset + 2),
          flags: view.getUint8(offset + 3),
        };
      }
      return 1;
    },

    UpdateColors: (_hdc: number) => 1,

    GetNearestPaletteIndex: (_hpal: number, cr: number) => {
      return (cr & 0xff);
    },

    GetDIBColorTable: (
      _hdcHandle: number,
      iStart: number,
      cEntries: number,
      prgb: number
    ) => {
      if (!ctx.memory || !prgb) return 0;
      const view = new DataView(ctx.memory.buffer);
      for (let i = 0; i < cEntries; i++) {
        const offset = prgb + i * 4;
        const val = iStart + i;
        view.setUint8(offset + 0, val);
        view.setUint8(offset + 1, val);
        view.setUint8(offset + 2, val);
        view.setUint8(offset + 3, 0);
      }
      return cEntries;
    },

    SetDIBColorTable: (
      _hdc: number,
      _iStart: number,
      cEntries: number,
      _prgb: number
    ) => cEntries,

    SetBrushOrgEx: (
      _hdc: number,
      _x: number,
      _y: number,
      lppt: number
    ) => {
      if (lppt && ctx.memory) {
        const view = new DataView(ctx.memory.buffer);
        view.setInt32(lppt + 0, 0, true);
        view.setInt32(lppt + 4, 0, true);
      }
      return 1;
    },
  };
}
