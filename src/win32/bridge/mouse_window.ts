import type { BridgeContext } from "./context";
import { kernel } from "../kernel.svelte";

export function mouseWindowApis(ctx: BridgeContext) {
  const mod: any = {
    // --- Chapter 07: Mouse Input & Window Helpers ---
    SetROP2: (hdcHandle: number, rop2: number) => {
      const prev = ctx.hdcRop2.get(hdcHandle) ?? 13;
      ctx.hdcRop2.set(hdcHandle, rop2);
      const hdc = ctx.hdcMap.get(hdcHandle);
      if (hdc?.ctx) {
        if (rop2 === 6 || rop2 === 7) {
          hdc.ctx.globalCompositeOperation = "difference";
        } else {
          hdc.ctx.globalCompositeOperation = "source-over";
        }
      }
      return prev;
    },

    GetROP2: (hdcHandle: number) => {
      return ctx.hdcRop2.get(hdcHandle) ?? 13;
    },

    SetCapture: (hWnd: number) => {
      const prev = ctx.capturedHwnd;
      ctx.capturedHwnd = hWnd;
      return prev ?? 0;
    },

    ReleaseCapture: () => {
      ctx.capturedHwnd = null;
      return 1;
    },

    GetCapture: () => {
      return ctx.capturedHwnd ?? 0;
    },

    GetCursorPos: (lpPoint: number) => {
      if (!ctx.memory || !lpPoint) return 0;
      const view = new DataView(ctx.memory.buffer);
      view.setInt32(lpPoint, ctx.cursorPos.x, true);
      view.setInt32(lpPoint + 4, ctx.cursorPos.y, true);
      return 1;
    },

    SetCursorPos: (x: number, y: number) => {
      ctx.cursorPos = { x, y };
      return 1;
    },

    ScreenToClient: (hWnd: number, lpPoint: number) => {
      if (!ctx.memory || !lpPoint) return 0;
      const win = kernel.getWindow(hWnd);
      const view = new DataView(ctx.memory.buffer);
      const x = view.getInt32(lpPoint, true);
      const y = view.getInt32(lpPoint + 4, true);
      const offsetX = win ? win.x : 0;
      const offsetY = win ? win.y : 0;
      view.setInt32(lpPoint, x - offsetX, true);
      view.setInt32(lpPoint + 4, y - offsetY, true);
      return 1;
    },

    ClientToScreen: (hWnd: number, lpPoint: number) => {
      if (!ctx.memory || !lpPoint) return 0;
      const win = kernel.getWindow(hWnd);
      const view = new DataView(ctx.memory.buffer);
      const x = view.getInt32(lpPoint, true);
      const y = view.getInt32(lpPoint + 4, true);
      const offsetX = win ? win.x : 0;
      const offsetY = win ? win.y : 0;
      view.setInt32(lpPoint, x + offsetX, true);
      view.setInt32(lpPoint + 4, y + offsetY, true);
      return 1;
    },

    GetWindowLongA: (hWnd: number, nIndex: number) => {
      const win = kernel.getWindow(hWnd);
      if (nIndex === -16) {
        return win ? win.style : 0;
      }
      if (nIndex === -20) {
        return win ? win.exStyle : 0;
      }
      if (nIndex === -12) {
        return win ? (win.menuId ?? 0) : 0;
      }
      if (nIndex === -6) {
        return 0x400000;
      }
      if (nIndex === -8) {
        return win ? (win.parentHwnd ?? win.ownerHwnd ?? 0) : 0;
      }
      return ctx.windowLongs.get(`${hWnd}:${nIndex}`) ?? 0;
    },

    SetWindowLongA: (hWnd: number, nIndex: number, dwNewLong: number) => {
      const win = kernel.getWindow(hWnd);
      const oldVal = mod.GetWindowLongA(hWnd, nIndex);
      if (nIndex === -16 && win) {
        win.style = dwNewLong;
      } else if (nIndex === -20 && win) {
        win.exStyle = dwNewLong;
      } else if (nIndex === -12 && win) {
        win.menuId = dwNewLong;
      } else if (nIndex === -8 && win) {
        win.parentHwnd = dwNewLong;
      } else {
        ctx.windowLongs.set(`${hWnd}:${nIndex}`, dwNewLong);
      }
      return oldVal;
    },

    GetWindowLong: (hWnd: number, nIndex: number) => mod.GetWindowLongA(hWnd, nIndex),
    SetWindowLong: (hWnd: number, nIndex: number, dwNewLong: number) => mod.SetWindowLongA(hWnd, nIndex, dwNewLong),
    GetWindowLongW: (hWnd: number, nIndex: number) => mod.GetWindowLongA(hWnd, nIndex),
    SetWindowLongW: (hWnd: number, nIndex: number, dwNewLong: number) => mod.SetWindowLongA(hWnd, nIndex, dwNewLong),
    MapWindowPoints: (hWndFrom: number, hWndTo: number, lpPoints: number, cPoints: number) => {
      if (!ctx.memory || !lpPoints || cPoints <= 0) return 0;
      const fromWin = hWndFrom ? kernel.getWindow(hWndFrom) : undefined;
      const toWin = hWndTo ? kernel.getWindow(hWndTo) : undefined;
      const dx = (fromWin ? fromWin.x : 0) - (toWin ? toWin.x : 0);
      const dy = (fromWin ? fromWin.y : 0) - (toWin ? toWin.y : 0);
      const view = new DataView(ctx.memory.buffer);
      for (let i = 0; i < cPoints; i++) {
        const off = lpPoints + i * 8;
        view.setInt32(off, view.getInt32(off, true) + dx, true);
        view.setInt32(off + 4, view.getInt32(off + 4, true) + dy, true);
      }
      return ((dy & 0xffff) << 16) | (dx & 0xffff);
    },

    MoveWindow: (
      hWnd: number,
      x: number,
      y: number,
      nWidth: number,
      nHeight: number,
      bRepaint: number
    ) => {
      return kernel.MoveWindow(hWnd, x, y, nWidth, nHeight, Boolean(bRepaint)) ? 1 : 0;
    },

    SetFocus: (hWnd: number) => {
      const prev = kernel.activeHwnd;
      if (prev === hWnd) return prev ?? 0;
      kernel.activeHwnd = hWnd;
      if (prev && prev !== hWnd) {
        kernel.SendMessage(prev, 0x0008, hWnd, 0); // WM_KILLFOCUS
      }
      kernel.SendMessage(hWnd, 0x0007, prev ?? 0, 0); // WM_SETFOCUS
      return prev ?? 0;
    },

    GetFocus: () => {
      return kernel.activeHwnd ?? 0;
    },

    GetDlgItem: (hDlg: number, nIDDlgItem: number) => {
      const child = kernel.windows.find(
        (w) => w.parentHwnd === hDlg && w.menuId === nIDDlgItem
      );
      return child ? child.hwnd : 0;
    },

    GetParent: (hWnd: number) => {
      const win = kernel.getWindow(hWnd);
      return win ? (win.parentHwnd ?? win.ownerHwnd ?? 0) : 0;
    },

    GetWindow: (hWnd: number, uCmd: number) => {
      const win = kernel.getWindow(hWnd);
      if (!win) return 0;
      if (uCmd === 5 /* GW_CHILD */) {
        const child = kernel.windows.find((w) => w.parentHwnd === hWnd);
        return child ? child.hwnd : 0;
      }
      if (uCmd === 4 /* GW_OWNER */) {
        return win.ownerHwnd ?? 0;
      }
      const siblings = kernel.windows.filter((w) => w.parentHwnd === win.parentHwnd);
      if (uCmd === 0 /* GW_HWNDFIRST */) {
        return siblings[0]?.hwnd ?? 0;
      }
      if (uCmd === 1 /* GW_HWNDLAST */) {
        return siblings[siblings.length - 1]?.hwnd ?? 0;
      }
      if (uCmd === 2 /* GW_HWNDNEXT */) {
        const idx = siblings.findIndex((w) => w.hwnd === hWnd);
        return idx >= 0 && idx + 1 < siblings.length ? siblings[idx + 1].hwnd : 0;
      }
      if (uCmd === 3 /* GW_HWNDPREV */) {
        const idx = siblings.findIndex((w) => w.hwnd === hWnd);
        return idx > 0 ? siblings[idx - 1].hwnd : 0;
      }
      return 0;
    },

    IsWindow: (hWnd: number) => (kernel.getWindow(hWnd) ? 1 : 0),

    EnumChildWindows: (hWndParent: number, lpEnumFunc: number, lParam: number) => {
      if (!lpEnumFunc || !ctx.table) return 0;
      const cb = ctx.table.get(lpEnumFunc);
      if (!cb) return 0;
      const children = kernel.windows.filter((w) => w.parentHwnd === hWndParent);
      for (const child of [...children]) {
        if (kernel.getWindow(child.hwnd)) {
          const res = cb(child.hwnd, lParam);
          if (!res) break;
        }
      }
      return 1;
    },

    TranslateMDISysAccel: (_hWndClient: number, _lpMsg: number) => 0,

    DrawMenuBar: (_hWnd: number) => 1,

    SetPixel: (hdcHandle: number, x: number, y: number, crColor: number) => {
      const hdc = ctx.hdcMap.get(hdcHandle);
      if (hdc?.ctx) {
        hdc.ctx.fillStyle = ctx.colorRefToRgb(crColor);
        hdc.ctx.fillRect(x, y, 1, 1);
      }
      return crColor;
    },

    InvertRect: (hdcHandle: number, lprc: number) => {
      if (!ctx.memory || !lprc) return 0;
      const hdc = ctx.hdcMap.get(hdcHandle);
      const hdcCtx = hdc?.ctx;
      if (!hdcCtx) return 1;
      const view = new DataView(ctx.memory.buffer);
      const left = view.getInt32(lprc, true);
      const top = view.getInt32(lprc + 4, true);
      const right = view.getInt32(lprc + 8, true);
      const bottom = view.getInt32(lprc + 12, true);
      hdcCtx.save();
      hdcCtx.globalCompositeOperation = "difference";
      hdcCtx.fillStyle = "#ffffff";
      hdcCtx.fillRect(left, top, right - left, bottom - top);
      hdcCtx.restore();
      return 1;
    },

    DrawFocusRect: (hdcHandle: number, lprc: number) => {
      if (!ctx.memory || !lprc) return 0;
      const hdc = ctx.hdcMap.get(hdcHandle);
      const hdcCtx = hdc?.ctx;
      if (!hdcCtx) return 1;
      const view = new DataView(ctx.memory.buffer);
      const left = view.getInt32(lprc, true);
      const top = view.getInt32(lprc + 4, true);
      const right = view.getInt32(lprc + 8, true);
      const bottom = view.getInt32(lprc + 12, true);
      hdcCtx.save();
      hdcCtx.setLineDash([1, 1]);
      hdcCtx.strokeStyle = "#000000";
      hdcCtx.lineWidth = 1;
      hdcCtx.strokeRect(left + 0.5, top + 0.5, right - left - 1, bottom - top - 1);
      hdcCtx.restore();
      return 1;
    },

    SystemParametersInfoA: (
      uiAction: number,
      _uiParam: number,
      pvParam: number,
      _fWinIni: number
    ) => {
      if (uiAction === 104) { // SPI_GETWHEELSCROLLLINES
        if (ctx.memory && pvParam) {
          const view = new DataView(ctx.memory.buffer);
          view.setUint32(pvParam, 3, true);
        }
        return 1;
      }
      return 1;
    },

    SystemParametersInfo: (
      uiAction: number,
      uiParam: number,
      pvParam: number,
      fWinIni: number
    ) => mod.SystemParametersInfoA(uiAction, uiParam, pvParam, fWinIni),
  };

  return mod;
}
