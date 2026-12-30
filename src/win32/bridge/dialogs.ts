import type { BridgeContext } from "./context";
import { kernel, PostQuitMessage, SendMessage } from "../kernel.svelte";
import { InvalidateRect } from "../gdi";
import {
  CreateDialogParam,
  CheckRadioButton,
  CheckDlgButton,
  IsDlgButtonChecked,
  GetDlgCtrlID,
  SetDlgItemInt,
  GetDlgItemInt,
  SetDlgItemText,
  GetDlgItemText,
  resolveResourceBundle,
} from "../dialog";
import { loadAccelerators, translateAccelerator } from "./menus_resources";

export function dialogsApis(ctx: BridgeContext) {
  const mod: any = {
    // --- Chapter 11: Dialog Boxes & Common Dialogs ---
    DialogBoxParamA: (
      hInstance: number,
      lpTemplateName: number,
      hWndParent: number,
      lpDialogFunc: number,
      dwInitParam: number
    ) => {
      const templateId = lpTemplateName > 0xffff && ctx.memory ? ctx.readCString(lpTemplateName) : lpTemplateName;
      const dlgProc = (hDlg: number, uMsg: number, wParam: number, lParam: number) => {
        if (lpDialogFunc) {
          return ctx.invokeWasmCallback(lpDialogFunc, hDlg, uMsg, wParam, lParam);
        }
        return 0;
      };
      const bundle = ctx.options.resourceBundle || resolveResourceBundle(hInstance) || (hWndParent ? resolveResourceBundle(hWndParent) : undefined) || resolveResourceBundle(ctx.hInstance);
      const hDlg = CreateDialogParam(
        hInstance,
        templateId,
        hWndParent === 0 ? null : hWndParent,
        dlgProc,
        dwInitParam,
        bundle
      );
      if (ctx.jspiEnabled && hDlg) {
        return new Promise<number>((resolve) => {
          ctx.dialogResolvers.set(hDlg, resolve);
        });
      }
      return hDlg ? 0 : 1;
    },
    DialogBoxParam: (...args: any[]) => mod.DialogBoxParamA(...args),
    DialogBoxA: (...args: any[]) => mod.DialogBoxParamA(...args),
    DialogBox: (...args: any[]) => mod.DialogBoxParamA(...args),

    DialogBoxParamW: (
      hInstance: number,
      lpTemplateName: number,
      hWndParent: number,
      lpDialogFunc: number,
      dwInitParam: number
    ) => {
      const templateId = lpTemplateName > 0xffff && ctx.memory ? ctx.readWideString(lpTemplateName) : lpTemplateName;
      const dlgProc = (hDlg: number, uMsg: number, wParam: number, lParam: number) => {
        if (lpDialogFunc) {
          return ctx.invokeWasmCallback(lpDialogFunc, hDlg, uMsg, wParam, lParam);
        }
        return 0;
      };
      const bundle = ctx.options.resourceBundle || resolveResourceBundle(hInstance) || (hWndParent ? resolveResourceBundle(hWndParent) : undefined) || resolveResourceBundle(ctx.hInstance);
      const hDlg = CreateDialogParam(
        hInstance,
        templateId,
        hWndParent === 0 ? null : hWndParent,
        dlgProc,
        dwInitParam,
        bundle
      );
      if (ctx.jspiEnabled && hDlg) {
        return new Promise<number>((resolve) => {
          ctx.dialogResolvers.set(hDlg, resolve);
        });
      }
      return hDlg ? 0 : 1;
    },

    CreateDialogParamA: (
      hInstance: number,
      lpTemplateName: number,
      hWndParent: number,
      lpDialogFunc: number,
      dwInitParam: number
    ) => {
      const templateId = lpTemplateName > 0xffff && ctx.memory ? ctx.readCString(lpTemplateName) : lpTemplateName;
      const dlgProc = (hDlg: number, uMsg: number, wParam: number, lParam: number) => {
        if (lpDialogFunc) {
          return ctx.invokeWasmCallback(lpDialogFunc, hDlg, uMsg, wParam, lParam);
        }
        return 0;
      };
      const bundle = ctx.options.resourceBundle || resolveResourceBundle(hInstance) || (hWndParent ? resolveResourceBundle(hWndParent) : undefined) || resolveResourceBundle(ctx.hInstance);
      return CreateDialogParam(
        hInstance,
        templateId,
        hWndParent === 0 ? null : hWndParent,
        dlgProc,
        dwInitParam,
        bundle
      );
    },
    CreateDialogParam: (...args: any[]) => mod.CreateDialogParamA(...args),
    CreateDialogA: (...args: any[]) => mod.CreateDialogParamA(...args),
    CreateDialog: (...args: any[]) => mod.CreateDialogParamA(...args),

    EndDialog: (hDlg: number, nResult: number) => {
      if (hDlg) {
        const resolver = ctx.dialogResolvers.get(hDlg);
        if (resolver) {
          ctx.dialogResolvers.delete(hDlg);
          resolver(nResult);
        }
        kernel.DestroyWindow(hDlg);
      }
      return 1;
    },

    IsDialogMessageA: (_hDlg: number, _lpMsg: number) => 0,
    IsDialogMessage: (...args: any[]) => mod.IsDialogMessageA(...args),

    CheckRadioButton: (
      hDlg: number,
      nIDFirstButton: number,
      nIDLastButton: number,
      nIDCheckButton: number
    ) => (CheckRadioButton(hDlg, nIDFirstButton, nIDLastButton, nIDCheckButton) ? 1 : 0),

    CheckDlgButton: (hDlg: number, nIDButton: number, uCheck: number) =>
      CheckDlgButton(hDlg, nIDButton, uCheck) ? 1 : 0,

    IsDlgButtonChecked: (hDlg: number, nIDButton: number) =>
      IsDlgButtonChecked(hDlg, nIDButton),

    GetDlgCtrlID: (hwnd: number) => GetDlgCtrlID(hwnd),

    SetDlgItemInt: (
      hDlg: number,
      nIDDlgItem: number,
      uValue: number,
      bSigned: number
    ) => {
      return SetDlgItemInt(hDlg, nIDDlgItem, uValue, bSigned !== 0) ? 1 : 0;
    },

    GetDlgItemInt: (
      hDlg: number,
      nIDDlgItem: number,
      lpTranslated: number,
      bSigned: number
    ) => {
      const trans = { val: false };
      const val = GetDlgItemInt(hDlg, nIDDlgItem, trans, bSigned !== 0);
      if (lpTranslated && ctx.memory) {
        new DataView(ctx.memory.buffer).setInt32(lpTranslated, trans.val ? 1 : 0, true);
      }
      return val;
    },

    SetDlgItemTextA: (hDlg: number, nIDDlgItem: number, lpString: number) => {
      const str = lpString ? ctx.readCString(lpString) : "";
      return SetDlgItemText(hDlg, nIDDlgItem, str) ? 1 : 0;
    },
    SetDlgItemTextW: (hDlg: number, nIDDlgItem: number, lpString: number) => {
      const str = lpString && ctx.memory ? ctx.readWideString(lpString) : "";
      return SetDlgItemText(hDlg, nIDDlgItem, str) ? 1 : 0;
    },
    SetDlgItemText: (...args: any[]) => mod.SetDlgItemTextA(...args),

    GetDlgItemTextA: (hDlg: number, nIDDlgItem: number, lpString: number, cchMax: number) => {
      const text = GetDlgItemText(hDlg, nIDDlgItem);
      return ctx.writeCString(lpString, text, cchMax);
    },
    GetDlgItemTextW: (hDlg: number, nIDDlgItem: number, lpString: number, cchMax: number) => {
      const text = GetDlgItemText(hDlg, nIDDlgItem);
      return ctx.writeWideString(lpString, text, cchMax);
    },
    GetDlgItemText: (...args: any[]) => mod.GetDlgItemTextA(...args),

    SendDlgItemMessageA: (
      hDlg: number,
      nIDDlgItem: number,
      Msg: number,
      wParam: number,
      lParam: number
    ) => {
      const child = kernel.windows.find((w) => w.parentHwnd === hDlg && w.menuId === nIDDlgItem);
      if (!child) return 0;
      const res = SendMessage(child.hwnd, Msg, wParam, lParam);
      return typeof res === "number" ? res : 0;
    },
    SendDlgItemMessage: (...args: any[]) => mod.SendDlgItemMessageA(...args),

    LoadAcceleratorsW: (hInstance: number, lpTableName: number) =>
      loadAccelerators(ctx, hInstance, lpTableName, true),
    TranslateAcceleratorW: (hWnd: number, hAccTable: number, lpMsg: number) =>
      translateAccelerator(ctx, hWnd, hAccTable, lpMsg),

    MonitorFromRect: (_lprc: number, _dwFlags: number) => 1,
    GetMonitorInfoW: (_hMonitor: number, lpmi: number) => {
      if (ctx.memory && lpmi) {
        const dv = new DataView(ctx.memory.buffer);
        dv.setInt32(lpmi + 4, 0, true);
        dv.setInt32(lpmi + 8, 0, true);
        dv.setInt32(lpmi + 12, 1024, true);
        dv.setInt32(lpmi + 16, 768, true);
        dv.setInt32(lpmi + 20, 0, true);
        dv.setInt32(lpmi + 24, 0, true);
        dv.setInt32(lpmi + 28, 1024, true);
        dv.setInt32(lpmi + 32, 740, true);
        dv.setUint32(lpmi + 36, 1, true); // MONITORINFOF_PRIMARY
      }
      return 1;
    },

    RedrawWindow: (hWnd: number, lprcUpdate: number, _hrgnUpdate: number, flags: number) => {
      InvalidateRect(hWnd, null, (flags & 4) !== 0);
      if ((flags & 0x0100) !== 0) {
        SendMessage(hWnd, 0x000F, 0, 0); // WM_PAINT
      }
      return 1;
    },

    ExitProcess: (uExitCode: number) => {
      PostQuitMessage(uExitCode);
    },
  };

  return mod;
}
