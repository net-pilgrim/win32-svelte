import type { BridgeContext } from "./context";
import { kernel } from "../kernel.svelte";
import {
  PrinterHDC,
  StartDoc as spoolStartDoc,
  StartPage as spoolStartPage,
  EndPage as spoolEndPage,
  EndDoc as spoolEndDoc,
  AbortDoc as spoolAbortDoc,
  TriggerBrowserPrint,
} from "../print";

export function printingApis(ctx: BridgeContext) {
  const print: any = {
    GetVersion: () => 0xc0000004, // Windows 98 (bit 31 set)
    EnableWindow: (hWnd: number, bEnable: number) => {
      const win = kernel.getWindow(hWnd);
      if (!win) return 0;
      const wasDisabled = !win.enabled;
      kernel.EnableWindow(hWnd, bEnable !== 0);
      return wasDisabled ? 1 : 0;
    },
    GetMenuItemCount: (hMenu: number) => kernel.GetMenuItemCount(hMenu),
    GetMenuStringA: (
      _hMenu: number,
      _uIDItem: number,
      lpString: number,
      cchMax: number,
      _flags: number
    ) => {
      return ctx.writeCString(lpString, "Generic / Text Only", cchMax);
    },
    GetMenuString: (...args: any[]) => print.GetMenuStringA(...args),

    EnumPrintersA: (
      _Flags: number,
      _Name: number,
      Level: number,
      pPrinterEnum: number,
      cbBuf: number,
      pcbNeeded: number,
      pcReturned: number
    ) => {
      if (!ctx.memory) return 0;
      const printerName = "Generic / Text Only";
      const portName = "LPT1:";
      const headerSize = Level === 5 ? 20 : 12;
      const nameBytes = printerName.length + 1;
      const portBytes = portName.length + 1;
      const needed = headerSize + nameBytes + portBytes;

      if (pcbNeeded) {
        new DataView(ctx.memory.buffer).setUint32(pcbNeeded, needed, true);
      }

      if (!pPrinterEnum || cbBuf < needed) {
        if (pcReturned) {
          new DataView(ctx.memory.buffer).setUint32(pcReturned, 0, true);
        }
        return 0;
      }

      const dv = new DataView(ctx.memory.buffer);
      const strOffsetName = pPrinterEnum + headerSize;
      const strOffsetPort = strOffsetName + nameBytes;

      ctx.writeCString(strOffsetName, printerName, nameBytes);
      ctx.writeCString(strOffsetPort, portName, portBytes);

      if (Level === 5) {
        dv.setUint32(pPrinterEnum + 0, strOffsetName, true); // pPrinterName
        dv.setUint32(pPrinterEnum + 4, strOffsetPort, true); // pPortName
        dv.setUint32(pPrinterEnum + 8, 0, true);            // Attributes
        dv.setUint32(pPrinterEnum + 12, 0, true);           // DeviceNotSelectedTimeout
        dv.setUint32(pPrinterEnum + 16, 0, true);           // TransmissionRetryTimeout
      } else {
        dv.setUint32(pPrinterEnum + 0, strOffsetName, true); // pPrinterName
        dv.setUint32(pPrinterEnum + 4, 0, true);             // pServerName
        dv.setUint32(pPrinterEnum + 8, 0, true);             // Attributes
      }

      if (pcReturned) {
        dv.setUint32(pcReturned, 1, true);
      }
      return 1;
    },
    EnumPrinters: (...args: any[]) => print.EnumPrintersA(...args),

    OpenPrinterA: (_pPrinterName: number, phPrinter: number, _pDefault: number) => {
      if (ctx.memory && phPrinter) {
        new DataView(ctx.memory.buffer).setUint32(phPrinter, ++ctx.nextGdiHandle, true);
      }
      return 1;
    },
    OpenPrinter: (...args: any[]) => print.OpenPrinterA(...args),

    ClosePrinter: (_hPrinter: number) => 1,
    PrinterProperties: (_hWnd: number, _hPrinter: number) => 1,

    PrintDlgA: (lppd: number) => {
      if (!ctx.memory || !lppd) return 1;
      const dv = new DataView(ctx.memory.buffer);
      const hwndOwner = dv.getUint32(lppd + 4, true);
      const flags = dv.getUint32(lppd + 20, true);
      if ((flags & 0x00000100 /* PD_RETURNDC */) || (flags & 0x00000200 /* PD_RETURNIC */)) {
        const hdc = new PrinterHDC("Generic / Text Only");
        const printerHdc = ctx.hdcMap.allocate(hdc);
        dv.setUint32(lppd + 16, printerHdc, true);
      }
      dv.setUint16(lppd + 32, 1, true); // nCopies = 1
      if (typeof document !== "undefined") {
        kernel.ShowPrintDialog({
          hwndOwner: hwndOwner || null,
          nCopies: 1,
          flags,
        });
      }
      return 1;
    },
    PrintDlg: (...args: any[]) => print.PrintDlgA(...args),

    StartDocA: (hdcHandle: number, lpdi: number) => {
      const hdc = ctx.hdcMap.get(hdcHandle);
      if (!(hdc instanceof PrinterHDC)) return 1;
      let docName = "Document";
      if (lpdi && ctx.memory) {
        const namePtr = new DataView(ctx.memory.buffer).getUint32(lpdi + 4, true);
        if (namePtr) docName = ctx.readCString(namePtr) || docName;
      }
      return spoolStartDoc(hdc, { lpszDocName: docName });
    },
    StartDocW: (hdcHandle: number, lpdi: number) => {
      const hdc = ctx.hdcMap.get(hdcHandle);
      if (!(hdc instanceof PrinterHDC)) return 1;
      let docName = "Document";
      if (lpdi && ctx.memory) {
        const namePtr = new DataView(ctx.memory.buffer).getUint32(lpdi + 4, true);
        if (namePtr) docName = ctx.readWideString(namePtr) || docName;
      }
      return spoolStartDoc(hdc, { lpszDocName: docName });
    },
    StartDoc: (...args: any[]) => print.StartDocA(...args),

    StartPage: (hdcHandle: number) => {
      const hdc = ctx.hdcMap.get(hdcHandle);
      return hdc instanceof PrinterHDC ? (spoolStartPage(hdc) ? 1 : -1) : 1;
    },
    EndPage: (hdcHandle: number) => {
      const hdc = ctx.hdcMap.get(hdcHandle);
      return hdc instanceof PrinterHDC ? (spoolEndPage(hdc) ? 1 : -1) : 1;
    },
    EndDoc: (hdcHandle: number) => {
      const hdc = ctx.hdcMap.get(hdcHandle);
      if (!(hdc instanceof PrinterHDC)) return 1;
      const pages = hdc.pages.map((p) => p.canvas);
      const ok = spoolEndDoc(hdc);
      if (
        ok &&
        pages.length > 0 &&
        typeof document !== "undefined" &&
        typeof window !== "undefined" &&
        typeof window.print === "function"
      ) {
        TriggerBrowserPrint(pages).catch(() => {});
      }
      return ok ? 1 : -1;
    },
    AbortDoc: (hdcHandle: number) => {
      const hdc = ctx.hdcMap.get(hdcHandle);
      return hdc instanceof PrinterHDC ? (spoolAbortDoc(hdc) ? 1 : -1) : 1;
    },
    SetAbortProc: (_hdcHandle: number, _lpAbortProc: number) => 1,
  };
  return print;
}
