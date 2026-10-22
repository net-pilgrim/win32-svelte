import type { BridgeContext } from "./context";

export function textFontsApis(ctx: BridgeContext) {
  const mod: any = {

        ExtCreatePen: (
          iPenStyle: number,
          cWidth: number,
          plbrush: number,
          _cStyle: number,
          _pstyle: number
        ) => {
          let color = "#000000";
          if (ctx.memory && plbrush) {
            const dv = new DataView(ctx.memory.buffer);
            const lbColor = dv.getUint32(plbrush + 4, true);
            color = ctx.colorRefToRgb(lbColor);
          }
          let lineCap: CanvasLineCap = "round";
          const endcap = iPenStyle & 0x00000f00;
          if (endcap === 0x00000100) lineCap = "square";
          else if (endcap === 0x00000200) lineCap = "butt";

          let lineJoin: CanvasLineJoin = "round";
          const join = iPenStyle & 0x0000f000;
          if (join === 0x00001000) lineJoin = "bevel";
          else if (join === 0x00002000) lineJoin = "miter";

          const pen = {
            type: "pen" as const,
            style: iPenStyle,
            width: cWidth,
            color,
            lineCap,
            lineJoin,
          };
          const handle = ++ctx.nextGdiHandle;
          ctx.gdiMap.set(handle, pen);
          return handle;
        },

        BeginPath: (hdcHandle: number) => {
          const hdc = ctx.hdcMap.get(hdcHandle);
          if (hdc) {
            (hdc as any).pathActive = true;
            (hdc as any).pathText = [];
            hdc.ctx?.beginPath();
          }
          return 1;
        },

        EndPath: (hdcHandle: number) => {
          const hdc = ctx.hdcMap.get(hdcHandle);
          if (hdc) {
            (hdc as any).pathActive = false;
          }
          return 1;
        },

        StrokePath: (hdcHandle: number) => {
          const hdc = ctx.hdcMap.get(hdcHandle);
          if (hdc?.ctx) {
            hdc.ctx.save();
            if (hdc.currentPen) {
              hdc.ctx.strokeStyle = hdc.currentPen.color || "#000000";
              hdc.ctx.lineWidth = hdc.currentPen.width || 1;
              if ((hdc.currentPen as any).lineCap) hdc.ctx.lineCap = (hdc.currentPen as any).lineCap;
              if ((hdc.currentPen as any).lineJoin) hdc.ctx.lineJoin = (hdc.currentPen as any).lineJoin;
            }
            hdc.ctx.stroke();
            if ((hdc as any).pathText) {
              for (const item of (hdc as any).pathText) {
                hdc.ctx.save();
                const fontObj = (hdc as any).selectedFont;
                if (fontObj) {
                  const fontStyle = fontObj.italic ? "italic " : "";
                  const fontWeight = fontObj.weight >= 700 ? "bold " : "";
                  const fontSize = Math.abs(fontObj.height) || 12;
                  hdc.ctx.font = `${fontStyle}${fontWeight}${fontSize}px "${fontObj.faceName || "MS Sans Serif"}", sans-serif`;
                }
                hdc.ctx.strokeStyle = hdc.currentPen?.color || "#000000";
                hdc.ctx.lineWidth = hdc.currentPen?.width || 1;
                hdc.ctx.strokeText(item.text, item.x, item.y);
                hdc.ctx.restore();
              }
              (hdc as any).pathText = [];
            }
            hdc.ctx.restore();
          }
          return 1;
        },

        FillPath: (hdcHandle: number) => {
          const hdc = ctx.hdcMap.get(hdcHandle);
          if (hdc?.ctx) {
            hdc.ctx.save();
            if (hdc.currentBrush) {
              hdc.ctx.fillStyle = hdc.currentBrush.color || "#000000";
            }
            hdc.ctx.fill();
            if ((hdc as any).pathText) {
              for (const item of (hdc as any).pathText) {
                hdc.ctx.save();
                const fontObj = (hdc as any).selectedFont;
                if (fontObj) {
                  const fontStyle = fontObj.italic ? "italic " : "";
                  const fontWeight = fontObj.weight >= 700 ? "bold " : "";
                  const fontSize = Math.abs(fontObj.height) || 12;
                  hdc.ctx.font = `${fontStyle}${fontWeight}${fontSize}px "${fontObj.faceName || "MS Sans Serif"}", sans-serif`;
                }
                hdc.ctx.fillStyle = hdc.currentBrush?.color || "#000000";
                hdc.ctx.fillText(item.text, item.x, item.y);
                hdc.ctx.restore();
              }
              (hdc as any).pathText = [];
            }
            hdc.ctx.restore();
          }
          return 1;
        },

        StrokeAndFillPath: (hdcHandle: number) => {
          const hdc = ctx.hdcMap.get(hdcHandle);
          if (hdc?.ctx) {
            hdc.ctx.save();
            if (hdc.currentBrush) {
              hdc.ctx.fillStyle = hdc.currentBrush.color || "#000000";
            }
            hdc.ctx.fill();
            if (hdc.currentPen) {
              hdc.ctx.strokeStyle = hdc.currentPen.color || "#000000";
              hdc.ctx.lineWidth = hdc.currentPen.width || 1;
              if ((hdc.currentPen as any).lineCap) hdc.ctx.lineCap = (hdc.currentPen as any).lineCap;
              if ((hdc.currentPen as any).lineJoin) hdc.ctx.lineJoin = (hdc.currentPen as any).lineJoin;
            }
            hdc.ctx.stroke();
            if ((hdc as any).pathText) {
              for (const item of (hdc as any).pathText) {
                hdc.ctx.save();
                const fontObj = (hdc as any).selectedFont;
                if (fontObj) {
                  const fontStyle = fontObj.italic ? "italic " : "";
                  const fontWeight = fontObj.weight >= 700 ? "bold " : "";
                  const fontSize = Math.abs(fontObj.height) || 12;
                  hdc.ctx.font = `${fontStyle}${fontWeight}${fontSize}px "${fontObj.faceName || "MS Sans Serif"}", sans-serif`;
                }
                hdc.ctx.fillStyle = hdc.currentBrush?.color || "#000000";
                hdc.ctx.fillText(item.text, item.x, item.y);
                hdc.ctx.strokeStyle = hdc.currentPen?.color || "#000000";
                hdc.ctx.lineWidth = hdc.currentPen?.width || 1;
                hdc.ctx.strokeText(item.text, item.x, item.y);
                hdc.ctx.restore();
              }
              (hdc as any).pathText = [];
            }
            hdc.ctx.restore();
          }
          return 1;
        },

        SelectClipPath: (hdcHandle: number, _iMode: number) => {
          const hdc = ctx.hdcMap.get(hdcHandle);
          if (hdc?.ctx) {
            hdc.ctx.clip();
          }
          return 1;
        },

        SetGraphicsMode: (hdcHandle: number, iMode: number) => {
          const hdc = ctx.hdcMap.get(hdcHandle);
          const old = (hdc as any)?.graphicsMode || 1;
          if (hdc) (hdc as any).graphicsMode = iMode;
          return old;
        },

        ModifyWorldTransform: (hdcHandle: number, lpXform: number, iMode: number) => {
          const hdc = ctx.hdcMap.get(hdcHandle);
          if (!hdc?.ctx) return 1;
          if (iMode === 1 || !lpXform) {
            hdc.ctx.resetTransform ? hdc.ctx.resetTransform() : hdc.ctx.setTransform(1, 0, 0, 1, 0, 0);
          } else if (ctx.memory && lpXform) {
            const dv = new DataView(ctx.memory.buffer);
            const eM11 = dv.getFloat32(lpXform + 0, true);
            const eM12 = dv.getFloat32(lpXform + 4, true);
            const eM21 = dv.getFloat32(lpXform + 8, true);
            const eM22 = dv.getFloat32(lpXform + 12, true);
            const eDx = dv.getFloat32(lpXform + 16, true);
            const eDy = dv.getFloat32(lpXform + 20, true);
            hdc.ctx.transform(eM11, eM12, eM21, eM22, eDx, eDy);
          }
          return 1;
        },

        SetWorldTransform: (hdcHandle: number, lpXform: number) => {
          const hdc = ctx.hdcMap.get(hdcHandle);
          if (hdc?.ctx && ctx.memory && lpXform) {
            const dv = new DataView(ctx.memory.buffer);
            const eM11 = dv.getFloat32(lpXform + 0, true);
            const eM12 = dv.getFloat32(lpXform + 4, true);
            const eM21 = dv.getFloat32(lpXform + 8, true);
            const eM22 = dv.getFloat32(lpXform + 12, true);
            const eDx = dv.getFloat32(lpXform + 16, true);
            const eDy = dv.getFloat32(lpXform + 20, true);
            hdc.ctx.setTransform(eM11, eM12, eM21, eM22, eDx, eDy);
          }
          return 1;
        },

        GetWorldTransform: (_hdcHandle: number, lpXform: number) => {
          if (ctx.memory && lpXform) {
            const dv = new DataView(ctx.memory.buffer);
            dv.setFloat32(lpXform + 0, 1.0, true);
            dv.setFloat32(lpXform + 4, 0.0, true);
            dv.setFloat32(lpXform + 8, 0.0, true);
            dv.setFloat32(lpXform + 12, 1.0, true);
            dv.setFloat32(lpXform + 16, 0.0, true);
            dv.setFloat32(lpXform + 20, 0.0, true);
          }
          return 1;
        },

        SetTextJustification: (hdcHandle: number, nBreakExtra: number, nBreakCount: number) => {
          const hdc = ctx.hdcMap.get(hdcHandle);
          if (hdc) {
            (hdc as any).breakExtra = nBreakExtra;
            (hdc as any).breakCount = nBreakCount;
          }
          return 1;
        },

        GetCurrentObject: (hdcHandle: number, uObjectType: number) => {
          const hdc = ctx.hdcMap.get(hdcHandle);
          if (hdc) {
            if (uObjectType === 6) return (hdc as any).selectedFontHandle || 10;
            if (uObjectType === 1) return (hdc as any).selectedPenHandle || 6;
            if (uObjectType === 2) return (hdc as any).selectedBrushHandle || 0;
            if (uObjectType === 7) return (hdc as any).selectedBitmapHandle || 0;
          }
          return 0;
        },

        GetOutlineTextMetricsA: (_hdcHandle: number, _cjCopy: number, potm: number) => {
          if (!ctx.memory || !potm) return 204;
          const view = new DataView(ctx.memory.buffer);
          view.setUint32(potm + 0, 204, true);  // otmSize
          view.setInt32(potm + 4, 16, true);    // tmHeight
          view.setInt32(potm + 8, 13, true);    // tmAscent
          view.setInt32(potm + 12, 3, true);    // tmDescent
          view.setUint32(potm + 92, 2048, true);// otmEMSquare
          view.setInt32(potm + 96, 1854, true); // otmAscent
          view.setInt32(potm + 100, -434, true);// otmDescent
          view.setUint32(potm + 104, 0, true);  // otmLineGap
          view.setUint32(potm + 108, 1456, true);// otmsCapEmHeight
          view.setUint32(potm + 112, 1062, true);// otmsXHeight
          return 204;
        },
        GetOutlineTextMetrics: (...args: any[]) => mod.GetOutlineTextMetricsA(...args),

        GetCharWidthA: (_hdcHandle: number, uFirst: number, uLast: number, piWidths: number) => {
          if (!ctx.memory || !piWidths || uLast < uFirst) return 0;
          const dv = new DataView(ctx.memory.buffer);
          const count = uLast - uFirst + 1;
          for (let i = 0; i < count; i++) {
            const ch = uFirst + i;
            let width = 1000;
            if (ch === 32) width = 500;
            else if (ch === 105 || ch === 108 || ch === 106 || ch === 46 || ch === 44 || ch === 58 || ch === 59 || ch === 33) width = 500;
            else if (ch === 109 || ch === 119 || ch === 77 || ch === 87) width = 1600;
            else if (ch >= 65 && ch <= 90) width = 1200;
            dv.setInt32(piWidths + i * 4, width, true);
          }
          return 1;
        },
        GetCharWidth: (...args: any[]) => mod.GetCharWidthA(...args),

        SetMapperFlags: (hdcHandle: number, flags: number) => {
          const hdc = ctx.hdcMap.get(hdcHandle);
          const old = (hdc as any)?.mapperFlags || 0;
          if (hdc) (hdc as any).mapperFlags = flags;
          return old;
        },
  };
  return mod;
}
