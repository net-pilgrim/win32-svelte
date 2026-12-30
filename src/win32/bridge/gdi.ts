import type { BridgeContext } from "./context";
import { kernel } from "../kernel.svelte";
import {
  GetDC,
  ReleaseDC,
  BeginPaint,
  EndPaint,
  MoveToEx,
  LineTo,
  Rectangle,
  Ellipse,
  TextOut,
  SetTextColor,
  CreateSolidBrush,
  CreatePen,
  SelectObject as gdiSelectObject,
  FillRect,
  InvalidateRect,
} from "../gdi";
import type { RECT } from "../types";
import { renderDibToCanvas } from "./dib_utils";
import { getSysColor } from "./timers_display";

export function gdiApis(ctx: BridgeContext) {
  const scrollBars = new Map<
    string,
    { nMin: number; nMax: number; nPage: number; nPos: number; nTrackPos: number }
  >();
  const getScrollState = (hWnd: number, nBar: number) => {
    const key = `${hWnd}:${nBar}`;
    let state = scrollBars.get(key);
    if (!state) {
      state = { nMin: 0, nMax: 100, nPage: 0, nPos: 0, nTrackPos: 0 };
      scrollBars.set(key, state);
    }
    return state;
  };

  const mod: any = {
    // --- GDI APIs ---
    GetDC: (hWnd: number) => {
      try {
        const hdc = GetDC(hWnd);
        const handle = ++ctx.nextHdcHandle;
        ctx.hdcMap.set(handle, hdc);
        return handle;
      } catch {
        return ++ctx.nextHdcHandle;
      }
    },

    ReleaseDC: (hWnd: number, hdcHandle: number) => {
      const hdc = ctx.hdcMap.get(hdcHandle);
      if (hdc && (hdc as any).isClipped && hdc.ctx) {
        hdc.ctx.restore();
        (hdc as any).isClipped = false;
      }
      ctx.hdcMap.delete(hdcHandle);
      if (hdc) {
        ReleaseDC(hWnd, hdc);
      }
      if (ctx.currentThreadInfo) {
        ctx.currentThreadInfo.iterationCount = (ctx.currentThreadInfo.iterationCount || 0) + 1;
        if (ctx.currentThreadInfo.iterationCount >= 10) {
          ctx.currentThreadInfo.iterationCount = 0;
          throw { isThreadYield: true };
        }
      }
      return 1;
    },

    GetTextMetricsA: (hdcHandle: number, lpTm: number) => {
      if (!ctx.memory || !lpTm) return 0;
      const hdc = ctx.hdcMap.get(hdcHandle);
      const fontObj = (hdc as any)?.selectedFont;
      const height = fontObj && Math.abs(fontObj.height) ? Math.abs(fontObj.height) : 16;
      const ascent = Math.round(height * 0.8);
      const descent = height - ascent;
      const aveWidth = Math.round(height * 0.5);
      const maxWidth = height;
      const weight = fontObj?.weight || 400;
      const italic = fontObj?.italic ? 1 : 0;

      const view = new DataView(ctx.memory.buffer);
      view.setInt32(lpTm + 0, height, true);  // tmHeight
      view.setInt32(lpTm + 4, ascent, true);  // tmAscent
      view.setInt32(lpTm + 8, descent, true); // tmDescent
      view.setInt32(lpTm + 12, 3, true);  // tmInternalLeading
      view.setInt32(lpTm + 16, 0, true);  // tmExternalLeading
      view.setInt32(lpTm + 20, aveWidth, true);  // tmAveCharWidth
      view.setInt32(lpTm + 24, maxWidth, true); // tmMaxCharWidth
      view.setInt32(lpTm + 28, weight, true);// tmWeight (FW_NORMAL)
      view.setInt32(lpTm + 32, 0, true);  // tmOverhang
      view.setInt32(lpTm + 36, 96, true); // tmDigitizedAspectX
      view.setInt32(lpTm + 40, 96, true); // tmDigitizedAspectY
      view.setUint8(lpTm + 44, 32);       // tmFirstChar
      view.setUint8(lpTm + 45, 126);      // tmLastChar
      view.setUint8(lpTm + 46, 32);       // tmDefaultChar
      view.setUint8(lpTm + 47, 32);       // tmBreakChar
      view.setUint8(lpTm + 48, italic);   // tmItalic
      view.setUint8(lpTm + 49, 0);        // tmUnderlined
      view.setUint8(lpTm + 50, 0);        // tmStruckOut
      view.setUint8(lpTm + 51, 1);        // tmPitchAndFamily (variable pitch)
      view.setUint8(lpTm + 52, 0);        // tmCharSet (ANSI_CHARSET)
      return 1;
    },

    GetTextFaceA: (hdcHandle: number, c: number, lpName: number) => {
      if (ctx.memory && lpName && c > 0) {
        const hdc = ctx.hdcMap.get(hdcHandle);
        const face = (hdc as any)?.selectedFont?.faceName || "MS Sans Serif";
        const bytes = new TextEncoder().encode(face);
        const heap = new Uint8Array(ctx.memory.buffer);
        const toWrite = Math.min(bytes.length, c - 1);
        heap.set(bytes.subarray(0, toWrite), lpName);
        heap[lpName + toWrite] = 0;
        return toWrite;
      }
      return 0;
    },

    SetTextAlign: (hdcHandle: number, align: number) => {
      const hdc = ctx.hdcMap.get(hdcHandle);
      const old = (hdc as any)?.textAlign || 0;
      if (hdc) (hdc as any).textAlign = align;
      return old;
    },

    ScrollWindow: (hWnd: number, _xAmount: number, _yAmount: number, _lpRect: number, _lpClipRect: number) => {
      InvalidateRect(hWnd, null, true);
      return 1;
    },

    SetScrollInfo: (hwnd: number, nBar: number, lpsi: number, _redraw: number) => {
      if (!ctx.memory || !lpsi) return 0;
      const view = new DataView(ctx.memory.buffer);
      const fMask = view.getUint32(lpsi + 4, true);
      const state = getScrollState(hwnd, nBar);
      if (fMask & 0x0001 /* SIF_RANGE */) {
        state.nMin = view.getInt32(lpsi + 8, true);
        state.nMax = view.getInt32(lpsi + 12, true);
      }
      if (fMask & 0x0002 /* SIF_PAGE */) {
        state.nPage = view.getUint32(lpsi + 16, true);
      }
      if (fMask & 0x0004 /* SIF_POS */) {
        state.nPos = view.getInt32(lpsi + 20, true);
      }
      if (fMask & 0x0010 /* SIF_TRACKPOS */) {
        state.nTrackPos = view.getInt32(lpsi + 24, true);
      }
      if (state.nMin <= state.nMax) {
        state.nPos = Math.max(state.nMin, Math.min(state.nMax, state.nPos));
      }
      return state.nPos;
    },

    GetScrollInfo: (hwnd: number, nBar: number, lpsi: number) => {
      if (!ctx.memory || !lpsi) return 0;
      const view = new DataView(ctx.memory.buffer);
      const fMask = view.getUint32(lpsi + 4, true);
      const state = getScrollState(hwnd, nBar);
      if (fMask & 0x0001 /* SIF_RANGE */) {
        view.setInt32(lpsi + 8, state.nMin, true);
        view.setInt32(lpsi + 12, state.nMax, true);
      }
      if (fMask & 0x0002 /* SIF_PAGE */) {
        view.setUint32(lpsi + 16, state.nPage, true);
      }
      if (fMask & 0x0004 /* SIF_POS */) {
        view.setInt32(lpsi + 20, state.nPos, true);
      }
      if (fMask & 0x0010 /* SIF_TRACKPOS */) {
        view.setInt32(lpsi + 24, state.nTrackPos, true);
      }
      return 1;
    },

    SetScrollPos: (hWnd: number, nBar: number, nPos: number, _bRedraw: number) => {
      const state = getScrollState(hWnd, nBar);
      const prev = state.nPos;
      state.nPos = state.nMin <= state.nMax ? Math.max(state.nMin, Math.min(state.nMax, nPos)) : nPos;
      return prev;
    },

    GetScrollPos: (hWnd: number, nBar: number) => {
      return getScrollState(hWnd, nBar).nPos;
    },

    SetScrollRange: (hWnd: number, nBar: number, nMinPos: number, nMaxPos: number, _bRedraw: number) => {
      const state = getScrollState(hWnd, nBar);
      state.nMin = nMinPos;
      state.nMax = nMaxPos;
      if (state.nMin <= state.nMax) {
        state.nPos = Math.max(state.nMin, Math.min(state.nMax, state.nPos));
      }
      return 1;
    },

    GetScrollRange: (hWnd: number, nBar: number, lpMinPos: number, lpMaxPos: number) => {
      const state = getScrollState(hWnd, nBar);
      if (ctx.memory) {
        const view = new DataView(ctx.memory.buffer);
        if (lpMinPos) view.setInt32(lpMinPos, state.nMin, true);
        if (lpMaxPos) view.setInt32(lpMaxPos, state.nMax, true);
      }
      return 1;
    },

    BeginPaint: (hWnd: number, lpPaint: number) => {
      if (!ctx.memory) return 0;
      try {
        const hdc = BeginPaint(hWnd);
        const handle = ++ctx.nextHdcHandle;
        ctx.hdcMap.set(handle, hdc);

        const win = kernel.getWindow(hWnd);
        const canvas = hdc.canvas;
        const clientW = canvas?.width ?? Math.max(10, (win?.width ?? 300) - 16);
        const clientH = canvas?.height ?? Math.max(10, (win?.height ?? 250) - (win?.menuId ? 64 : 44));

        // Write PAINTSTRUCT (hdc, fErase, rcPaint[left, top, right, bottom])
        const view = new DataView(ctx.memory.buffer);
        view.setUint32(lpPaint, handle, true);
        view.setInt32(lpPaint + 4, 1, true); // fErase
        view.setInt32(lpPaint + 8, 0, true); // rcPaint.left
        view.setInt32(lpPaint + 12, 0, true); // rcPaint.top
        view.setInt32(lpPaint + 16, clientW, true); // rcPaint.right
        view.setInt32(lpPaint + 20, clientH, true); // rcPaint.bottom

        return handle;
      } catch {
        return 0;
      }
    },

    EndPaint: (hWnd: number, lpPaint: number) => {
      if (!ctx.memory) return 1;
      const view = new DataView(ctx.memory.buffer);
      const hdcHandle = view.getUint32(lpPaint, true);
      const hdc = ctx.hdcMap.get(hdcHandle);
      if (hdc && (hdc as any).isClipped && hdc.ctx) {
        hdc.ctx.restore();
        (hdc as any).isClipped = false;
      }
      ctx.hdcMap.delete(hdcHandle);
      EndPaint(hWnd, {} as any);
      return 1;
    },

    MoveToEx: (hdcHandle: number, x: number, y: number, lppt: number) => {
      const hdc = ctx.hdcMap.get(hdcHandle);
      if (!hdc) return 0;
      if (lppt && ctx.memory) {
        const view = new DataView(ctx.memory.buffer);
        view.setInt32(lppt, hdc.currentPoint.x, true);
        view.setInt32(lppt + 4, hdc.currentPoint.y, true);
      }
      if ((hdc as any).svgRecorder) {
        (hdc as any).svgRecorder.recordMoveTo(x, y);
      }
      if ((hdc as any).pathActive && hdc.ctx) {
        hdc.ctx.moveTo(x, y);
        hdc.currentPoint.x = x;
        hdc.currentPoint.y = y;
        return 1;
      }
      return MoveToEx(hdc, x, y) ? 1 : 0;
    },

    GetDeviceCaps: (_hdcHandle: number, nIndex: number): number => {
      switch (nIndex) {
        case 4: { // HORZSIZE (horizontal width in millimeters)
          const w = (typeof window !== "undefined" && window.innerWidth) || 1024;
          return Math.max(1, Math.floor((w * 254) / 960));
        }
        case 6: { // VERTSIZE (vertical height in millimeters)
          const h = (typeof window !== "undefined" && window.innerHeight) || 768;
          return Math.max(1, Math.floor((h * 254) / 960));
        }
        case 8: // HORZRES
          return (typeof window !== "undefined" && window.innerWidth) || 1024;
        case 10: // VERTRES
          return (typeof window !== "undefined" && window.innerHeight) || 768;
        case 12: // BITSPIXEL
          return 32;
        case 14: // PLANES
          return 1;
        case 24: // NUMCOLORS
          return -1; // True color
        case 38: // RASTERCAPS
          return 0x0100 | 0x0001; // RC_PALETTE | RC_BITBLT
        case 40: // ASPECTX
        case 42: // ASPECTY
          return 36;
        case 44: // ASPECTXY
          return 51;
        case 88: // LOGPIXELSX
        case 90: // LOGPIXELSY
          return 96;
        case 104: // SIZEPALETTE
          return 256;
        case 106: // NUMRESERVED
          return 20;
        case 108: // COLORRES
          return 24;
        case 110: // PHYSICALWIDTH
          return 2400;
        case 111: // PHYSICALHEIGHT
          return 3300;
        case 112: // PHYSICALOFFSETX
        case 113: // PHYSICALOFFSETY
          return 75;
        default:
          ctx.logWasmStub("GetDeviceCaps:unknown_index", nIndex);
          return 1;
      }
    },

    SetMapMode: (hdcHandle: number, iMode: number) => {
      const hdc = ctx.hdcMap.get(hdcHandle);
      const prev = (hdc as any)?.mapMode ?? 1;
      if (hdc) (hdc as any).mapMode = iMode;
      return prev;
    },
    GetMapMode: (hdcHandle: number) => {
      const hdc = ctx.hdcMap.get(hdcHandle);
      return (hdc as any)?.mapMode ?? 1;
    },
    SetWindowExtEx: (hdcHandle: number, x: number, y: number, lpsz: number) => {
      const hdc = ctx.hdcMap.get(hdcHandle);
      if (hdc) {
        if (ctx.memory && lpsz) {
          const dv = new DataView(ctx.memory.buffer);
          dv.setInt32(lpsz + 0, (hdc as any).windowExtX || 1, true);
          dv.setInt32(lpsz + 4, (hdc as any).windowExtY || 1, true);
        }
        (hdc as any).windowExtX = x;
        (hdc as any).windowExtY = y;
      }
      return 1;
    },
    SetViewportExtEx: (hdcHandle: number, x: number, y: number, lpsz: number) => {
      const hdc = ctx.hdcMap.get(hdcHandle);
      if (hdc) {
        if (ctx.memory && lpsz) {
          const dv = new DataView(ctx.memory.buffer);
          dv.setInt32(lpsz + 0, (hdc as any).viewportExtX || 1, true);
          dv.setInt32(lpsz + 4, (hdc as any).viewportExtY || 1, true);
        }
        (hdc as any).viewportExtX = x;
        (hdc as any).viewportExtY = y;
      }
      return 1;
    },
    SetWindowOrgEx: (hdcHandle: number, x: number, y: number, lppt: number) => {
      const hdc = ctx.hdcMap.get(hdcHandle);
      if (hdc) {
        if (ctx.memory && lppt) {
          const dv = new DataView(ctx.memory.buffer);
          dv.setInt32(lppt + 0, (hdc as any).windowOrgX || 0, true);
          dv.setInt32(lppt + 4, (hdc as any).windowOrgY || 0, true);
        }
        (hdc as any).windowOrgX = x;
        (hdc as any).windowOrgY = y;
      }
      return 1;
    },
    SetViewportOrgEx: (hdcHandle: number, x: number, y: number, lppt: number) => {
      const hdc = ctx.hdcMap.get(hdcHandle);
      if (hdc) {
        if (ctx.memory && lppt) {
          const dv = new DataView(ctx.memory.buffer);
          dv.setInt32(lppt + 0, (hdc as any).viewportOrgX || 0, true);
          dv.setInt32(lppt + 4, (hdc as any).viewportOrgY || 0, true);
        }
        (hdc as any).viewportOrgX = x;
        (hdc as any).viewportOrgY = y;
      }
      return 1;
    },
    DPtoLP: (hdcHandle: number, lppt: number, c: number) => {
      if (!ctx.memory || !lppt || c <= 0) return 1;
      const hdc = ctx.hdcMap.get(hdcHandle);
      if (!hdc) return 1;
      const wExtX = (hdc as any).windowExtX || 1;
      const wExtY = (hdc as any).windowExtY || 1;
      const vExtX = (hdc as any).viewportExtX || 1;
      const vExtY = (hdc as any).viewportExtY || 1;
      const wOrgX = (hdc as any).windowOrgX || 0;
      const wOrgY = (hdc as any).windowOrgY || 0;
      const vOrgX = (hdc as any).viewportOrgX || 0;
      const vOrgY = (hdc as any).viewportOrgY || 0;

      const dv = new DataView(ctx.memory.buffer);
      for (let i = 0; i < c; i++) {
        const x = dv.getInt32(lppt + i * 8, true);
        const y = dv.getInt32(lppt + i * 8 + 4, true);
        const lx = Math.round(((x - vOrgX) * wExtX) / vExtX + wOrgX);
        const ly = Math.round(((y - vOrgY) * wExtY) / vExtY + wOrgY);
        dv.setInt32(lppt + i * 8, lx, true);
        dv.setInt32(lppt + i * 8 + 4, ly, true);
      }
      return 1;
    },
    LPtoDP: (hdcHandle: number, lppt: number, c: number) => {
      if (!ctx.memory || !lppt || c <= 0) return 1;
      const hdc = ctx.hdcMap.get(hdcHandle);
      if (!hdc) return 1;
      const wExtX = (hdc as any).windowExtX || 1;
      const wExtY = (hdc as any).windowExtY || 1;
      const vExtX = (hdc as any).viewportExtX || 1;
      const vExtY = (hdc as any).viewportExtY || 1;
      const wOrgX = (hdc as any).windowOrgX || 0;
      const wOrgY = (hdc as any).windowOrgY || 0;
      const vOrgX = (hdc as any).viewportOrgX || 0;
      const vOrgY = (hdc as any).viewportOrgY || 0;

      const dv = new DataView(ctx.memory.buffer);
      for (let i = 0; i < c; i++) {
        const lx = dv.getInt32(lppt + i * 8, true);
        const ly = dv.getInt32(lppt + i * 8 + 4, true);
        const x = Math.round(((lx - wOrgX) * vExtX) / wExtX + vOrgX);
        const y = Math.round(((ly - wOrgY) * vExtY) / wExtY + vOrgY);
        dv.setInt32(lppt + i * 8, x, true);
        dv.setInt32(lppt + i * 8 + 4, y, true);
      }
      return 1;
    },

    Polyline: (hdcHandle: number, apt: number, cpt: number) => {
      if (!ctx.memory || cpt <= 1) return 0;
      const hdc = ctx.hdcMap.get(hdcHandle);
      const hdcCtx = hdc?.ctx;
      if (!hdcCtx) return 1;

      const view = new DataView(ctx.memory.buffer);
      if ((hdc as any).svgRecorder) {
        const pts: { x: number; y: number }[] = [];
        for (let i = 0; i < cpt; i++) {
          pts.push({ x: view.getInt32(apt + i * 8, true), y: view.getInt32(apt + i * 8 + 4, true) });
        }
        (hdc as any).svgRecorder.recordPolyline(pts);
      }

      hdcCtx.beginPath();
      const startX = view.getInt32(apt, true);
      const startY = view.getInt32(apt + 4, true);
      hdcCtx.moveTo(startX, startY);

      for (let i = 1; i < cpt; i++) {
        const x = view.getInt32(apt + i * 8, true);
        const y = view.getInt32(apt + i * 8 + 4, true);
        hdcCtx.lineTo(x, y);
      }
      hdcCtx.strokeStyle = hdc.penColor;
      hdcCtx.lineWidth = hdc.penWidth;
      hdcCtx.stroke();
      return 1;
    },

    Polygon: (hdcHandle: number, apt: number, cpt: number) => {
      if (!ctx.memory || cpt < 3) return 0;
      const hdc = ctx.hdcMap.get(hdcHandle);
      const hdcCtx = hdc?.ctx;
      if (!hdcCtx) return 1;

      const view = new DataView(ctx.memory.buffer);
      if ((hdc as any).svgRecorder) {
        const pts: { x: number; y: number }[] = [];
        for (let i = 0; i < cpt; i++) {
          pts.push({ x: view.getInt32(apt + i * 8, true), y: view.getInt32(apt + i * 8 + 4, true) });
        }
        (hdc as any).svgRecorder.recordPolygon(pts);
      }

      hdcCtx.beginPath();
      const startX = view.getInt32(apt, true);
      const startY = view.getInt32(apt + 4, true);
      hdcCtx.moveTo(startX, startY);

      for (let i = 1; i < cpt; i++) {
        const x = view.getInt32(apt + i * 8, true);
        const y = view.getInt32(apt + i * 8 + 4, true);
        hdcCtx.lineTo(x, y);
      }
      hdcCtx.closePath();
      if (hdc.brushColor !== "transparent") {
        hdcCtx.fillStyle = hdc.brushColor;
        hdcCtx.fill();
      }
      hdcCtx.strokeStyle = hdc.penColor;
      hdcCtx.lineWidth = hdc.penWidth;
      hdcCtx.stroke();
      return 1;
    },

    PolyPolygon: (hdcHandle: number, apt: number, asz: number, csz: number) => {
      if (!ctx.memory || csz <= 0) return 0;
      const view = new DataView(ctx.memory.buffer);
      let currentPt = apt;
      for (let i = 0; i < csz; i++) {
        const count = view.getInt32(asz + i * 4, true);
        currentPt += count * 8;
      }
      return 1;
    },

    PolyBezier: (hdcHandle: number, apt: number, cpt: number) => {
      if (!ctx.memory || cpt < 4) return 0;
      const hdc = ctx.hdcMap.get(hdcHandle);
      const hdcCtx = hdc?.ctx;
      if (!hdcCtx) return 1;

      const view = new DataView(ctx.memory.buffer);
      if ((hdc as any).svgRecorder) {
        const pts: { x: number; y: number }[] = [];
        for (let i = 0; i < cpt; i++) {
          pts.push({ x: view.getInt32(apt + i * 8, true), y: view.getInt32(apt + i * 8 + 4, true) });
        }
        (hdc as any).svgRecorder.recordPolyBezier(pts);
      }

      hdcCtx.beginPath();
      const startX = view.getInt32(apt, true);
      const startY = view.getInt32(apt + 4, true);
      hdcCtx.moveTo(startX, startY);

      for (let i = 1; i < cpt; i += 3) {
        const cp1x = view.getInt32(apt + i * 8, true);
        const cp1y = view.getInt32(apt + i * 8 + 4, true);
        const cp2x = view.getInt32(apt + (i + 1) * 8, true);
        const cp2y = view.getInt32(apt + (i + 1) * 8 + 4, true);
        const endx = view.getInt32(apt + (i + 2) * 8, true);
        const endy = view.getInt32(apt + (i + 2) * 8 + 4, true);
        hdcCtx.bezierCurveTo(cp1x, cp1y, cp2x, cp2y, endx, endy);
      }
      hdcCtx.strokeStyle = hdc.penColor;
      hdcCtx.lineWidth = hdc.penWidth;
      hdcCtx.stroke();
      return 1;
    },

    RoundRect: (
      hdcHandle: number,
      left: number,
      top: number,
      right: number,
      bottom: number,
      width: number,
      height: number
    ) => {
      const hdc = ctx.hdcMap.get(hdcHandle);
      const hdcCtx = hdc?.ctx;
      if (!hdcCtx) return 1;

      const w = right - left;
      const h = bottom - top;
      const r = Math.min(width, height) / 2;

      hdcCtx.beginPath();
      hdcCtx.roundRect ? hdcCtx.roundRect(left, top, w, h, r) : hdcCtx.rect(left, top, w, h);
      if (hdc.brushColor !== "transparent") {
        hdcCtx.fillStyle = hdc.brushColor;
        hdcCtx.fill();
      }
      hdcCtx.strokeStyle = hdc.penColor;
      hdcCtx.lineWidth = hdc.penWidth;
      hdcCtx.stroke();
      return 1;
    },

    Arc: (
      hdcHandle: number,
      x1: number,
      y1: number,
      x2: number,
      y2: number,
      _x3: number,
      _y3: number,
      _x4: number,
      _y4: number
    ) => {
      const hdc = ctx.hdcMap.get(hdcHandle);
      const hdcCtx = hdc?.ctx;
      if (!hdcCtx) return 1;

      const cx = (x1 + x2) / 2;
      const cy = (y1 + y2) / 2;
      const rx = Math.abs(x2 - x1) / 2;
      const ry = Math.abs(y2 - y1) / 2;

      hdcCtx.beginPath();
      hdcCtx.ellipse(cx, cy, rx, ry, 0, 0, Math.PI * 2);
      hdcCtx.strokeStyle = hdc.penColor;
      hdcCtx.lineWidth = hdc.penWidth;
      hdcCtx.stroke();
      return 1;
    },

    Chord: (hdcHandle: number, x1: number, y1: number, x2: number, y2: number) => {
      return Ellipse(ctx.hdcMap.get(hdcHandle)!, x1, y1, x2, y2) ? 1 : 0;
    },

    Pie: (hdcHandle: number, x1: number, y1: number, x2: number, y2: number) => {
      return Ellipse(ctx.hdcMap.get(hdcHandle)!, x1, y1, x2, y2) ? 1 : 0;
    },

    SetPolyFillMode: (_hdcHandle: number, _mode: number) => {
      ctx.logWasmStub("SetPolyFillMode", _hdcHandle, _mode);
      return 1;
    },
    CreateRectRgn: (x1: number, y1: number, x2: number, y2: number) => {
      const handle = ++ctx.nextGdiHandle;
      ctx.gdiMap.set(handle, {
        type: "region",
        rgnType: "rect",
        x1: Math.min(x1, x2),
        y1: Math.min(y1, y2),
        x2: Math.max(x1, x2),
        y2: Math.max(y1, y2),
      });
      return handle;
    },
    CreateEllipticRgn: (x1: number, y1: number, x2: number, y2: number) => {
      const handle = ++ctx.nextGdiHandle;
      ctx.gdiMap.set(handle, {
        type: "region",
        rgnType: "ellipse",
        x1: Math.min(x1, x2),
        y1: Math.min(y1, y2),
        x2: Math.max(x1, x2),
        y2: Math.max(y1, y2),
      });
      return handle;
    },
    CombineRgn: (hrgnDest: number, hrgnSrc1: number, hrgnSrc2: number, fnCombineMode: number) => {
      const src1 = ctx.gdiMap.get(hrgnSrc1);
      const src2 = ctx.gdiMap.get(hrgnSrc2);
      if (!src1 || src1.type !== "region") return 0;

      let x1 = src1.x1, y1 = src1.y1, x2 = src1.x2, y2 = src1.y2;
      let rgnType = src1.rgnType;

      if (fnCombineMode === 1 /* RGN_AND */ && src2 && src2.type === "region") {
        x1 = Math.max(src1.x1, src2.x1);
        y1 = Math.max(src1.y1, src2.y1);
        x2 = Math.min(src1.x2, src2.x2);
        y2 = Math.min(src1.y2, src2.y2);
        rgnType = "rect";
      } else if (fnCombineMode === 2 /* RGN_OR */ && src2 && src2.type === "region") {
        x1 = Math.min(src1.x1, src2.x1);
        y1 = Math.min(src1.y1, src2.y1);
        x2 = Math.max(src1.x2, src2.x2);
        y2 = Math.max(src1.y2, src2.y2);
        rgnType = "rect";
      }

      ctx.gdiMap.set(hrgnDest, {
        type: "region",
        rgnType,
        x1,
        y1,
        x2,
        y2,
      });
      return (x1 >= x2 || y1 >= y2) ? 1 /* NULLREGION */ : 2 /* SIMPLEREGION */;
    },
    SelectClipRgn: (hdcHandle: number, hrgn: number) => {
      const hdc = ctx.hdcMap.get(hdcHandle);
      if (!hdc) return 0;
      const c = hdc.ctx;

      if (!hrgn) {
        if ((hdc as any).isClipped && c) {
          c.restore();
          (hdc as any).isClipped = false;
        }
        (hdc as any).clipRegion = null;
        return 1 /* NULLREGION */;
      }

      const rgn = ctx.gdiMap.get(hrgn);
      if (!rgn || rgn.type !== "region") return 0;

      if (c) {
        if ((hdc as any).isClipped) {
          c.restore();
        }
        c.save();
        (hdc as any).isClipped = true;
        (hdc as any).clipRegion = rgn;

        c.beginPath();
        if (rgn.rgnType === "ellipse") {
          const rx = Math.max(0, (rgn.x2 - rgn.x1) / 2);
          const ry = Math.max(0, (rgn.y2 - rgn.y1) / 2);
          const cx = rgn.x1 + rx;
          const cy = rgn.y1 + ry;
          if (c.ellipse) {
            c.ellipse(cx, cy, rx, ry, 0, 0, Math.PI * 2);
          } else {
            c.arc(cx, cy, Math.min(rx, ry), 0, Math.PI * 2);
          }
        } else {
          c.rect(rgn.x1, rgn.y1, rgn.x2 - rgn.x1, rgn.y2 - rgn.y1);
        }
        c.clip();
      }

      return (rgn.x1 >= rgn.x2 || rgn.y1 >= rgn.y2) ? 1 /* NULLREGION */ : 2 /* SIMPLEREGION */;
    },

    OffsetRgn: (hrgn: number, x: number, y: number) => {
      const rgn = ctx.gdiMap.get(hrgn);
      if (rgn && rgn.type === "region") {
        rgn.x1 += x;
        rgn.x2 += x;
        rgn.y1 += y;
        rgn.y2 += y;
        return (rgn.x1 >= rgn.x2 || rgn.y1 >= rgn.y2) ? 1 /* NULLREGION */ : 2 /* SIMPLEREGION */;
      }
      return 0;
    },
    SetWindowRgn: (hWnd: number, hRgn: number, bRedraw: number) => {
      const win = kernel.getWindow(hWnd);
      if (!win) return 0;
      if (hRgn === 0) {
        delete win.customProps.clipPath;
      } else {
        const rgn = ctx.gdiMap.get(hRgn);
        if (!rgn || rgn.type !== "region") return 0;
        if (rgn.rgnType === "ellipse") {
          const rx = Math.max(0, (rgn.x2 - rgn.x1) / 2);
          const ry = Math.max(0, (rgn.y2 - rgn.y1) / 2);
          win.customProps.clipPath = `ellipse(${rx}px ${ry}px at ${rgn.x1 + rx}px ${rgn.y1 + ry}px)`;
        } else {
          win.customProps.clipPath = `polygon(${rgn.x1}px ${rgn.y1}px, ${rgn.x2}px ${rgn.y1}px, ${rgn.x2}px ${rgn.y2}px, ${rgn.x1}px ${rgn.y2}px)`;
        }
      }
      if (bRedraw) InvalidateRect(hWnd, null, true);
      return 1;
    },

    SaveDC: (hdcHandle: number) => {
      const hdc = ctx.hdcMap.get(hdcHandle);
      if (hdc) {
        hdc.ctx?.save();
        if (!(hdc as any).stateStack) (hdc as any).stateStack = [];
        (hdc as any).stateStack.push({
          isClipped: (hdc as any).isClipped,
          clipRegion: (hdc as any).clipRegion,
          selectedFontHandle: (hdc as any).selectedFontHandle,
          selectedFont: (hdc as any).selectedFont,
          selectedPenHandle: (hdc as any).selectedPenHandle,
          currentPen: hdc.currentPen,
          selectedBrushHandle: (hdc as any).selectedBrushHandle,
          currentBrush: hdc.currentBrush,
          textColor: hdc.textColor,
          bkColor: hdc.bkColor,
          textAlign: (hdc as any).textAlign,
          graphicsMode: (hdc as any).graphicsMode,
          windowExtX: (hdc as any).windowExtX,
          windowExtY: (hdc as any).windowExtY,
          viewportExtX: (hdc as any).viewportExtX,
          viewportExtY: (hdc as any).viewportExtY,
          windowOrgX: (hdc as any).windowOrgX,
          windowOrgY: (hdc as any).windowOrgY,
          viewportOrgX: (hdc as any).viewportOrgX,
          viewportOrgY: (hdc as any).viewportOrgY,
        });
        return (hdc as any).stateStack.length;
      }
      return 1;
    },

    RestoreDC: (hdcHandle: number, _nSavedDC: number) => {
      const hdc = ctx.hdcMap.get(hdcHandle);
      if (hdc) {
        hdc.ctx?.restore();
        if ((hdc as any).stateStack?.length > 0) {
          const state = (hdc as any).stateStack.pop();
          if (state) {
            Object.assign(hdc, state);
          }
        }
      }
      return 1;
    },

    CreateCaret: (hWnd: number, _hBitmap: number, nWidth: number, nHeight: number) => {
      const win = kernel.getWindow(hWnd || kernel.activeHwnd || 0);
      if (win) {
        if (!win.customProps) win.customProps = {};
        win.customProps.caret = {
          x: 0,
          y: 0,
          width: nWidth || 2,
          height: nHeight || 16,
          visible: false,
        };
      }
      return 1;
    },
    SetCaretPos: (x: number, y: number) => {
      const activeHwnd = kernel.activeHwnd;
      if (activeHwnd) {
        const win = kernel.getWindow(activeHwnd);
        if (win?.customProps?.caret) {
          win.customProps.caret.x = x;
          win.customProps.caret.y = y;
        }
      }
      return 1;
    },
    ShowCaret: (hWnd: number) => {
      const win = kernel.getWindow(hWnd || kernel.activeHwnd || 0);
      if (win?.customProps?.caret) {
        win.customProps.caret.visible = true;
      }
      return 1;
    },
    HideCaret: (hWnd: number) => {
      const win = kernel.getWindow(hWnd || kernel.activeHwnd || 0);
      if (win?.customProps?.caret) {
        win.customProps.caret.visible = false;
      }
      return 1;
    },
    DestroyCaret: () => {
      const activeHwnd = kernel.activeHwnd;
      if (activeHwnd) {
        const win = kernel.getWindow(activeHwnd);
        if (win?.customProps?.caret) {
          delete win.customProps.caret;
        }
      }
      return 1;
    },

    SetBkMode: (hdcHandle: number, mode: number) => {
      const hdc = ctx.hdcMap.get(hdcHandle);
      if (hdc) hdc.bkMode = mode;
      return mode;
    },

    GetKeyNameTextA: (lParam: number, lpString: number, cchSize: number) => {
      if (ctx.memory && lpString && cchSize > 0) {
        const scanCode = (lParam >> 16) & 0xff;
        const scanCodeNames: Record<number, string> = {
          1: "Esc", 2: "1", 3: "2", 4: "3", 5: "4", 6: "5", 7: "6", 8: "7", 9: "8", 10: "9", 11: "0",
          14: "Backspace", 15: "Tab",
          16: "Q", 17: "W", 18: "E", 19: "R", 20: "T", 21: "Y", 22: "U", 23: "I", 24: "O", 25: "P",
          28: "Enter", 29: "Ctrl", 30: "A", 31: "S", 32: "D", 33: "F", 34: "G", 35: "H", 36: "J", 37: "K", 38: "L",
          42: "Shift", 44: "Z", 45: "X", 46: "C", 47: "V", 48: "B", 49: "N", 50: "M",
          56: "Alt", 57: "Space", 58: "Caps Lock",
          59: "F1", 60: "F2", 61: "F3", 62: "F4", 63: "F5", 64: "F6", 65: "F7", 66: "F8", 67: "F9", 68: "F10",
          71: "Home", 72: "Up", 73: "Page Up", 75: "Left", 77: "Right", 79: "End", 80: "Down", 81: "Page Down", 82: "Insert", 83: "Delete"
        };
        const text = scanCodeNames[scanCode] || "Key";
        const bytes = new TextEncoder().encode(text);
        const heap = new Uint8Array(ctx.memory.buffer);
        const toWrite = Math.min(bytes.length, cchSize - 1);
        heap.set(bytes.subarray(0, toWrite), lpString);
        heap[lpString + toWrite] = 0;
        return toWrite;
      }
      return 0;
    },

    LineTo: (hdcHandle: number, x: number, y: number) => {
      const hdc = ctx.hdcMap.get(hdcHandle);
      if (!hdc) return 0;
      const odRow = (hdc as any)._ownerDrawRow;
      if (odRow) {
        const topOff = odRow._rcTop ?? 0;
        odRow.lines.push({
          x1: hdc.currentPoint.x,
          y1: hdc.currentPoint.y - topOff,
          x2: x,
          y2: y - topOff,
          color: hdc.currentPen?.color || "#808080",
        });
      }
      if ((hdc as any).svgRecorder) {
        (hdc as any).svgRecorder.recordLineTo(x, y);
      }
      if ((hdc as any).pathActive && hdc.ctx) {
        hdc.ctx.lineTo(x, y);
        hdc.currentPoint.x = x;
        hdc.currentPoint.y = y;
        return 1;
      }
      return LineTo(hdc, x, y) ? 1 : 0;
    },

    Rectangle: (
      hdcHandle: number,
      left: number,
      top: number,
      right: number,
      bottom: number
    ) => {
      const hdc = ctx.hdcMap.get(hdcHandle);
      if (!hdc) return 0;
      if ((hdc as any).svgRecorder) {
        (hdc as any).svgRecorder.recordRectangle(left, top, right, bottom);
      }
      return Rectangle(hdc, left, top, right, bottom) ? 1 : 0;
    },

    Ellipse: (
      hdcHandle: number,
      left: number,
      top: number,
      right: number,
      bottom: number
    ) => {
      const hdc = ctx.hdcMap.get(hdcHandle);
      if (!hdc) return 0;
      if ((hdc as any).svgRecorder) {
        (hdc as any).svgRecorder.recordEllipse(left, top, right, bottom);
      }
      return Ellipse(hdc, left, top, right, bottom) ? 1 : 0;
    },

    TextOutA: (
      hdcHandle: number,
      x: number,
      y: number,
      lpString: number,
      c: number
    ) => {
      const hdc = ctx.hdcMap.get(hdcHandle);
      if (!hdc) return 0;
      let text = ctx.readCString(lpString);
      if (c >= 0 && text.length > c) {
        text = text.substring(0, c);
      }
      if ((hdc as any).svgRecorder) {
        (hdc as any).svgRecorder.recordTextOut(x, y, text);
      }
      const odRowA = (hdc as any)._ownerDrawRow;
      if (odRowA && text.length > 0) {
        const topOff = odRowA._rcTop ?? 0;
        odRowA.texts.push({ x, y: y - topOff, text, color: hdc.textColor || "#000000", align: "left" });
      }
      if ((hdc as any).pathActive) {
        if (!(hdc as any).pathText) (hdc as any).pathText = [];
        (hdc as any).pathText.push({ text, x, y });
        return 1;
      }
      return TextOut(hdc, x, y, text) ? 1 : 0;
    },

    TextOutW: (
      hdcHandle: number,
      x: number,
      y: number,
      lpString: number,
      c: number
    ) => {
      const hdc = ctx.hdcMap.get(hdcHandle);
      if (!hdc) return 0;
      let text = ctx.readWideString(lpString, "TextOutW");
      if (c >= 0 && text.length > c) {
        text = text.substring(0, c);
      }
      if ((hdc as any).svgRecorder) {
        (hdc as any).svgRecorder.recordTextOut(x, y, text);
      }
      const odRowW = (hdc as any)._ownerDrawRow;
      if (odRowW && text.length > 0) {
        const topOff = odRowW._rcTop ?? 0;
        odRowW.texts.push({ x, y: y - topOff, text, color: hdc.textColor || "#000000", align: "left" });
      }
      if ((hdc as any).pathActive) {
        if (!(hdc as any).pathText) (hdc as any).pathText = [];
        (hdc as any).pathText.push({ text, x, y });
        return 1;
      }
      return TextOut(hdc, x, y, text) ? 1 : 0;
    },

    GetTextExtentPointW: (
      hdcHandle: number,
      lpString: number,
      c: number,
      lpSize: number
    ) => {
      if (!ctx.memory || !lpSize) return 1;
      const hdc = ctx.hdcMap.get(hdcHandle);
      const str = lpString && ctx.memory ? ctx.readWideString(lpString, "GetTextExtentPointW").slice(0, c >= 0 ? c : undefined) : "";
      const fontObj = (hdc as any)?.selectedFont;
      const height = fontObj && Math.abs(fontObj.height) ? Math.abs(fontObj.height) : 16;
      let width = Math.round(str.length * (height * 0.55));
      if (hdc?.ctx && str) {
        try {
          const fontStyle = fontObj?.italic ? "italic " : "";
          const fontWeight = (fontObj?.weight ?? 400) >= 700 ? "bold " : "";
          hdc.ctx.font = `${fontStyle}${fontWeight}${height}px "${fontObj?.faceName || "MS Sans Serif"}", "Pixelated MS Sans Serif", Tahoma, sans-serif`;
          width = Math.round(hdc.ctx.measureText(str).width);
        } catch {}
      }
      const dv = new DataView(ctx.memory.buffer);
      dv.setInt32(lpSize, width, true);
      dv.setInt32(lpSize + 4, height, true);
      return 1;
    },

    CreateFontIndirectW: (lplf: number) => {
      const handle = ++ctx.nextGdiHandle;
      let logFontBytes: Uint8Array | null = null;
      let faceName = "MS Sans Serif";
      let height = 16;
      let weight = 400;
      let italic = false;
      if (ctx.memory && lplf) {
        logFontBytes = new Uint8Array(60);
        logFontBytes.set(new Uint8Array(ctx.memory.buffer, lplf, Math.min(60, ctx.memory.buffer.byteLength - lplf)));
        const dv = new DataView(ctx.memory.buffer);
        height = dv.getInt32(lplf + 0, true);
        weight = dv.getInt32(lplf + 16, true);
        italic = dv.getUint8(lplf + 20) !== 0;
        faceName = ctx.readWideString(lplf + 28, "CreateFontIndirectW") || "MS Sans Serif";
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

    GetSysColorBrush: (nIndex: number) => {
      const handle = ++ctx.nextGdiHandle;
      const color = getSysColor(nIndex);
      ctx.gdiMap.set(handle, { type: "brush", color: ctx.colorRefToRgb(color) });
      return handle;
    },

    SetTextColor: (hdcHandle: number, color: number) => {
      const hdc = ctx.hdcMap.get(hdcHandle);
      if (!hdc) return 0;
      const rgb = ctx.colorRefToRgb(color);
      if ((hdc as any).svgRecorder) {
        (hdc as any).svgRecorder.setTextColor(rgb);
      }
      SetTextColor(hdc, rgb);
      return color;
    },

    CreateSolidBrush: (color: number) => {
      const brush = CreateSolidBrush(ctx.colorRefToRgb(color));
      const handle = ++ctx.nextGdiHandle;
      ctx.gdiMap.set(handle, brush);
      return handle;
    },

    CreateFontA: () => ++ctx.nextGdiHandle,

    CreatePen: (iStyle: number, cWidth: number, color: number) => {
      const pen = CreatePen(iStyle, cWidth, ctx.colorRefToRgb(color));
      const handle = ++ctx.nextGdiHandle;
      ctx.gdiMap.set(handle, pen);
      return handle;
    },

    GetStockObject: (i: number): number => {
      let obj: any;
      switch (i) {
        case 0: // WHITE_BRUSH
          obj = CreateSolidBrush("#ffffff");
          break;
        case 1: // LTGRAY_BRUSH
          obj = CreateSolidBrush("#c0c0c0");
          break;
        case 2: // GRAY_BRUSH
          obj = CreateSolidBrush("#808080");
          break;
        case 3: // DKGRAY_BRUSH
          obj = CreateSolidBrush("#404040");
          break;
        case 4: // BLACK_BRUSH
          obj = CreateSolidBrush("#000000");
          break;
        case 5: // NULL_BRUSH / HOLLOW_BRUSH
          obj = { type: "brush" as const, color: "transparent" };
          break;
        case 6: // WHITE_PEN
          obj = CreatePen(0, 1, "#ffffff");
          break;
        case 7: // BLACK_PEN
          obj = CreatePen(0, 1, "#000000");
          break;
        case 10: // OEM_FIXED_FONT
        case 11: // ANSI_FIXED_FONT
        case 12: // ANSI_VAR_FONT
        case 13: // SYSTEM_FONT
        case 14: // DEVICE_DEFAULT_FONT
        case 16: // SYSTEM_FIXED_FONT
        case 17: // DEFAULT_GUI_FONT
          obj = { type: "font" as const, faceName: "MS Sans Serif", height: i === 17 ? 13 : 16, weight: 400, italic: false };
          break;
        default:
          obj = CreateSolidBrush("#ffffff");
      }
      const handle = ++ctx.nextGdiHandle;
      ctx.gdiMap.set(handle, obj);
      return handle;
    },

    SelectObject: (hdcHandle: number, hObj: number) => {
      const hdc = ctx.hdcMap.get(hdcHandle);
      const obj = ctx.gdiMap.get(hObj);
      if (!hdc || !obj) return 0;
      if ((obj.type === "bitmap" || obj.type === "DIBSECTION") && obj.canvas) {
        if (obj.type === "DIBSECTION" && ctx.memory && obj.ctx) {
          const canvas = renderDibToCanvas(ctx.memory.buffer, obj.pbmiPtr, obj.pBits);
          if (canvas) {
            obj.ctx.drawImage(canvas, 0, 0);
          }
        }
        hdc.canvas = obj.canvas;
        hdc.ctx = obj.ctx;
      }
      if (obj.type === "font") {
        const prev = (hdc as any).selectedFontHandle || 10;
        (hdc as any).selectedFontHandle = hObj;
        (hdc as any).selectedFont = obj;
        if (hdc.ctx) {
          const fontStyle = obj.italic ? "italic " : "";
          const fontWeight = obj.weight >= 700 ? "bold " : "";
          const fontSize = Math.abs(obj.height) || 12;
          hdc.ctx.font = `${fontStyle}${fontWeight}${fontSize}px "${obj.faceName || "MS Sans Serif"}", "Pixelated MS Sans Serif", Tahoma, sans-serif`;
        }
        return prev;
      }
      if (obj.type === "pen") {
        const prev = (hdc as any).selectedPenHandle || 6;
        (hdc as any).selectedPenHandle = hObj;
        hdc.currentPen = obj;
        if ((hdc as any).svgRecorder) {
          (hdc as any).svgRecorder.setPen(obj.color || "#000000", obj.width || 1);
        }
        return prev;
      }
      if (obj.type === "brush") {
        const prev = (hdc as any).selectedBrushHandle || 0;
        (hdc as any).selectedBrushHandle = hObj;
        hdc.currentBrush = obj;
        if ((hdc as any).svgRecorder) {
          (hdc as any).svgRecorder.setBrush(obj.color || "#ffffff");
        }
        return prev;
      }
      if (obj.type === "region") {
        return mod.SelectClipRgn(hdcHandle, hObj);
      }
      gdiSelectObject(hdc, obj);
      return hObj;
    },

    DeleteObject: (ho: number) => {
      if (ctx.isRunningWinMain && ctx.hasExitedGetMessage) {
        return 1;
      }
      ctx.gdiMap.delete(ho);
      return 1;
    },

    FillRect: (hdcHandle: number, lpRect: number, hBrushHandle: number) => {
      if (!ctx.memory || !lpRect) return 0;
      const view = new DataView(ctx.memory.buffer);
      const left = view.getInt32(lpRect, true);
      const top = view.getInt32(lpRect + 4, true);
      const right = view.getInt32(lpRect + 8, true);
      const bottom = view.getInt32(lpRect + 12, true);
      const rc: RECT = { left, top, right, bottom };

      const hdc = ctx.hdcMap.get(hdcHandle);
      if (hdc) {
        const brush = ctx.gdiMap.get(hBrushHandle) ?? {
          type: "brush" as const,
          color: ctx.colorRefToRgb(hBrushHandle),
        };
        const odRow = (hdc as any)._ownerDrawRow;
        if (odRow) {
          odRow.bgColor = brush.color;
          odRow.bgLeft = left;
        }
        return FillRect(hdc, rc, brush) ? 1 : 0;
      }
      return 1;
    },

    DrawTextA: (
      hdcHandle: number,
      lpString: number,
      nCount: number,
      lpRect: number,
      uFormat: number
    ) => {
      if (!ctx.memory || !lpRect || !lpString) return 0;

      let text = ctx.readCString(lpString, "DrawTextA");
      if (nCount > 0 && nCount < text.length) {
        text = text.substring(0, nCount);
      }

      const view = new DataView(ctx.memory.buffer);
      const left = view.getInt32(lpRect, true);
      const top = view.getInt32(lpRect + 4, true);
      const right = view.getInt32(lpRect + 8, true);
      const bottom = view.getInt32(lpRect + 12, true);
      const rectWidth = right - left;
      const rectHeight = bottom - top;

      const hdc = ctx.hdcMap.get(hdcHandle);
      const hdcCtx = hdc?.ctx;
      if (hdcCtx) {
        hdcCtx.save();
        hdcCtx.font = '12px "MS Sans Serif", "Pixelated MS Sans Serif", Tahoma, sans-serif';
        hdcCtx.fillStyle = hdc.textColor;
      }

      const measureWidth = (str: string) => {
        if (hdcCtx) return hdcCtx.measureText(str).width;
        return str.length * 7;
      };

      const lineHeight = 16;
      const isSingleLine = !!(uFormat & 0x20); // DT_SINGLELINE
      const isCenter = !!(uFormat & 0x01); // DT_CENTER
      const isRight = !!(uFormat & 0x02); // DT_RIGHT
      const isVCenter = !!(uFormat & 0x04); // DT_VCENTER
      const isBottom = !!(uFormat & 0x08); // DT_BOTTOM
      const isWordBreak = !!(uFormat & 0x10); // DT_WORDBREAK
      const isCalcRect = !!(uFormat & 0x400); // DT_CALCRECT

      let lines: string[] = [];
      if (isSingleLine) {
        lines = [text.replace(/[\r\n]+/g, " ")];
      } else if (isWordBreak) {
        const words = text.split(/\s+/);
        let curLine = "";
        for (const w of words) {
          const testLine = curLine ? `${curLine} ${w}` : w;
          if (rectWidth > 0 && measureWidth(testLine) > rectWidth && curLine) {
            lines.push(curLine);
            curLine = w;
          } else {
            curLine = testLine;
          }
        }
        if (curLine) lines.push(curLine);
      } else {
        lines = text.split(/\r?\n/);
      }

      const totalHeight = lines.length * lineHeight;

      if (isCalcRect) {
        let maxW = 0;
        for (const l of lines) {
          const w = measureWidth(l);
          if (w > maxW) maxW = w;
        }
        view.setInt32(lpRect + 8, left + Math.ceil(maxW), true);
        view.setInt32(lpRect + 12, top + totalHeight, true);
        if (hdcCtx) hdcCtx.restore();
        return totalHeight;
      }

      if (hdcCtx) {
        let startY = top;
        if (isVCenter) {
          startY = top + Math.max(0, Math.floor((rectHeight - totalHeight) / 2));
        } else if (isBottom) {
          startY = bottom - totalHeight;
        }

        hdcCtx.textBaseline = "top";

        for (let i = 0; i < lines.length; i++) {
          const line = lines[i];
          const lineWidth = measureWidth(line);
          let x = left;
          if (isCenter) {
            x = left + Math.floor((rectWidth - lineWidth) / 2);
          } else if (isRight) {
            x = right - lineWidth;
          }
          hdcCtx.fillText(line, x, startY + i * lineHeight);
        }

        hdcCtx.restore();
      }

      return totalHeight;
    },
  };

  return mod;
}
