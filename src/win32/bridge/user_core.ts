import type { BridgeContext } from "./context";
import {
  kernel,
  DefWindowProc,
  SendMessage,
  PostMessage,
  PostQuitMessage,
  SetWindowText,
  GetWindowText,
  ShowWindow,
  MessageBox,
  SetTimer,
  KillTimer,
  GetSystemMetrics,
} from "../kernel.svelte";
import { GetWindowCanvas, InvalidateRect } from "../gdi";
import { MessageBeep } from "../audio";
import { WM_DESTROY } from "../constants";
import { StartNotepad } from "../../samples/notepad";
import { FindIconResource, resolveResourceBundle } from "../dialog";
import { loadMenuA, loadMenuW } from "./menus_resources";
import type { HWND, UINT, WPARAM, LPARAM, LRESULT } from "../types";

export function userCoreApis(
  ctx: BridgeContext,
  logWasmStub: (api: string, ...args: any[]) => void = () => {}
): Record<string, any> {
  const mod: Record<string, any> = {
    RegisterClassA: (ptr: number) => {
      if (!ctx.memory || !ctx.table) return 0;
      const view = new DataView(ctx.memory.buffer);
      const fnIdx = view.getUint32(ptr + 4, true);
      ctx.registeredWndProcIndices.push(fnIdx);
      const menuNamePtr = view.getUint32(ptr + 32, true);
      const classNamePtr = view.getUint32(ptr + 36, true);
      const className = ctx.readCString(classNamePtr, "RegisterClassA:lpszClassName");
      const hbrBg = view.getUint32(ptr + 28, true);
      if (hbrBg) {
        ctx.registeredClassBgColors.set(className.toUpperCase(), ctx.resolveBrushColor(hbrBg));
      }
      if (menuNamePtr) {
        const menuName = menuNamePtr > 0xffff ? ctx.readCString(menuNamePtr) : String(menuNamePtr);
        ctx.registeredClassMenuNames.set(className.toUpperCase(), menuName);
      }

      const wndProc = (
        hwnd: HWND,
        uMsg: UINT,
        wParam: WPARAM,
        lParam: LPARAM
      ): LRESULT => {
        if (!ctx.table) return 0;
        const targetFn = ctx.table.get(fnIdx);
        let res: any = 0;
        if (typeof targetFn === "function") {
          if (uMsg === 0x000c /* WM_SETTEXT */ && typeof lParam === "string") {
            const win = kernel.getWindow(hwnd);
            if (win) win.title = lParam;
            return 1;
          }
          res = targetFn(
            hwnd,
            uMsg,
            typeof wParam === "number" ? wParam : 0,
            typeof lParam === "number" ? lParam : 0
          );
        } else {
          res = DefWindowProc(hwnd, uMsg, wParam, lParam);
        }
        if (uMsg === WM_DESTROY) {
          ctx.destroy();
        }
        return typeof res === "number" ? res : 0;
      };

      ctx.registeredClasses.set(className.toUpperCase(), wndProc);

      kernel.RegisterClassEx({
        className,
        lpfnWndProc: wndProc,
      });
      return 1;
    },

    RegisterClassW: (ptr: number) => {
      if (!ctx.memory || !ctx.table) return 0;
      const view = new DataView(ctx.memory.buffer);
      const fnIdx = view.getUint32(ptr + 4, true);
      ctx.registeredWndProcIndices.push(fnIdx);
      const menuNamePtr = view.getUint32(ptr + 32, true);
      const classNamePtr = view.getUint32(ptr + 36, true);
      const className = ctx.readWideString(classNamePtr, "RegisterClassW:lpszClassName");
      const hbrBg = view.getUint32(ptr + 28, true);
      if (hbrBg) {
        ctx.registeredClassBgColors.set(className.toUpperCase(), ctx.resolveBrushColor(hbrBg));
      }
      if (menuNamePtr) {
        const menuName = menuNamePtr > 0xffff ? ctx.readWideString(menuNamePtr) : String(menuNamePtr);
        ctx.registeredClassMenuNames.set(className.toUpperCase(), menuName);
      }

      const wndProc = (
        hwnd: HWND,
        uMsg: UINT,
        wParam: WPARAM,
        lParam: LPARAM
      ): LRESULT => {
        if (!ctx.table) return 0;
        const targetFn = ctx.table.get(fnIdx);
        let res: any = 0;
        if (typeof targetFn === "function") {
          if (uMsg === 0x000c /* WM_SETTEXT */ && typeof lParam === "string") {
            const win = kernel.getWindow(hwnd);
            if (win) win.title = lParam;
            return 1;
          }
          res = targetFn(
            hwnd,
            uMsg,
            typeof wParam === "number" ? wParam : 0,
            typeof lParam === "number" ? lParam : 0
          );
        } else {
          res = DefWindowProc(hwnd, uMsg, wParam, lParam);
        }
        if (uMsg === WM_DESTROY) {
          ctx.destroy();
        }
        return typeof res === "number" ? res : 0;
      };

      ctx.registeredClasses.set(className.toUpperCase(), wndProc);

      kernel.RegisterClassEx({
        className,
        lpfnWndProc: wndProc,
      });
      return 1;
    },

    RegisterClassExA: (ptr: number) => {
      if (!ctx.memory || !ctx.table) return 0;
      const view = new DataView(ctx.memory.buffer);
      const fnIdx = view.getUint32(ptr + 8, true);
      ctx.registeredWndProcIndices.push(fnIdx);
      const menuNamePtr = view.getUint32(ptr + 36, true);
      const classNamePtr = view.getUint32(ptr + 40, true);
      const className = ctx.readCString(classNamePtr, "RegisterClassExA:lpszClassName");
      const hbrBg = view.getUint32(ptr + 32, true);
      if (hbrBg) {
        ctx.registeredClassBgColors.set(className.toUpperCase(), ctx.resolveBrushColor(hbrBg));
      }
      if (menuNamePtr) {
        const menuName = menuNamePtr > 0xffff ? ctx.readCString(menuNamePtr) : String(menuNamePtr);
        ctx.registeredClassMenuNames.set(className.toUpperCase(), menuName);
      }

      const wndProc = (
        hwnd: HWND,
        uMsg: UINT,
        wParam: WPARAM,
        lParam: LPARAM
      ): LRESULT => {
        if (!ctx.table) return 0;
        let finalLParam = lParam;
        if (uMsg === 0x004E && typeof lParam === "object" && lParam !== null && ctx.memory) {
          const nm = lParam as any;
          const ptr = ctx.allocateMemory(12);
          const view = new DataView(ctx.memory.buffer);
          view.setUint32(ptr, Number(nm.hwndFrom ?? 0), true);
          view.setUint32(ptr + 4, Number(nm.idFrom ?? 0), true);
          view.setUint32(ptr + 8, Number(nm.code ?? 0), true);
          finalLParam = ptr;
        }
        const targetFn = ctx.table.get(fnIdx);
        let res: any = 0;
        if (typeof targetFn === "function") {
          res = targetFn(
            hwnd,
            uMsg,
            typeof wParam === "number" ? wParam : 0,
            typeof finalLParam === "number" ? finalLParam : 0
          );
        } else {
          res = DefWindowProc(hwnd, uMsg, wParam, finalLParam);
        }
        if (uMsg === WM_DESTROY) {
          ctx.destroy();
        }
        return typeof res === "number" ? res : 0;
      };

      ctx.registeredClasses.set(className.toUpperCase(), wndProc);

      kernel.RegisterClassEx({
        className,
        lpfnWndProc: wndProc,
      });
      return 1;
    },

    RegisterClassExW: (ptr: number) => {
      if (!ctx.memory || !ctx.table) return 0;
      const view = new DataView(ctx.memory.buffer);
      const fnIdx = view.getUint32(ptr + 8, true);
      ctx.registeredWndProcIndices.push(fnIdx);
      const menuNamePtr = view.getUint32(ptr + 36, true);
      const classNamePtr = view.getUint32(ptr + 40, true);
      const className = ctx.readWideString(classNamePtr, "RegisterClassExW:lpszClassName");
      const hbrBg = view.getUint32(ptr + 32, true);
      if (hbrBg) {
        ctx.registeredClassBgColors.set(className.toUpperCase(), ctx.resolveBrushColor(hbrBg));
      }
      if (menuNamePtr) {
        const menuName = menuNamePtr > 0xffff ? ctx.readWideString(menuNamePtr) : String(menuNamePtr);
        ctx.registeredClassMenuNames.set(className.toUpperCase(), menuName);
      }

      const wndProc = (
        hwnd: HWND,
        uMsg: UINT,
        wParam: WPARAM,
        lParam: LPARAM
      ): LRESULT => {
        if (!ctx.table) return 0;
        let finalLParam = lParam;
        if (uMsg === 0x004E && typeof lParam === "object" && lParam !== null && ctx.memory) {
          const nm = lParam as any;
          const ptr = ctx.allocateMemory(12);
          const view = new DataView(ctx.memory.buffer);
          view.setUint32(ptr, Number(nm.hwndFrom ?? 0), true);
          view.setUint32(ptr + 4, Number(nm.idFrom ?? 0), true);
          view.setUint32(ptr + 8, Number(nm.code ?? 0), true);
          finalLParam = ptr;
        }
        const targetFn = ctx.table.get(fnIdx);
        let res: any = 0;
        if (typeof targetFn === "function") {
          res = targetFn(
            hwnd,
            uMsg,
            typeof wParam === "number" ? wParam : 0,
            typeof finalLParam === "number" ? finalLParam : 0
          );
        } else {
          res = DefWindowProc(hwnd, uMsg, wParam, finalLParam);
        }
        if (uMsg === WM_DESTROY) {
          ctx.destroy();
        }
        return typeof res === "number" ? res : 0;
      };

      ctx.registeredClasses.set(className.toUpperCase(), wndProc);

      kernel.RegisterClassEx({
        className,
        lpfnWndProc: wndProc,
      });
      return 1;
    },

    LoadIconA: (hInstance: number, lpIconName: number) => {
      const resId = lpIconName > 0xffff && ctx.memory ? (ctx.readCString(lpIconName) || 0) : lpIconName;
      const bundle = ctx.options.resourceBundle || resolveResourceBundle(hInstance) || resolveResourceBundle(ctx.hInstance);
      const iconRes = FindIconResource(resId, bundle);
      if (iconRes) {
        const handle = ++ctx.nextGdiHandle;
        ctx.gdiMap.set(handle, {
          type: "icon",
          width: iconRes.width || 32,
          height: iconRes.height || 32,
          canvas: iconRes.canvas,
          ctx: iconRes.ctx,
        });
        return handle;
      }
      return 1; // Standard icon handle
    },
    LoadIconW: (hInstance: number, lpIconName: number) => mod.LoadIconA(hInstance, lpIconName),

    LoadCursorA: (_hInstance: number, _lpCursorName: number) => {
      return 1; // Standard cursor handle
    },
    LoadCursorW: (hInstance: number, lpCursorName: number) => mod.LoadCursorA(hInstance, lpCursorName),

    CreateWindowExA: (
      dwExStyle: number,
      lpClassName: number,
      lpWindowName: number,
      dwStyle: number,
      x: number,
      y: number,
      nWidth: number,
      nHeight: number,
      hWndParent: number,
      hMenu: number,
      hInstance: number,
      lpParam: number
    ) => {
      const className = ctx.readCString(lpClassName);
      const windowName = ctx.readCString(lpWindowName);
      const localWndProc = ctx.registeredClasses.get(className.toUpperCase());

      const CW_USEDEFAULT = -2147483648;
      let actualX = x;
      let actualY = y;
      let actualW = nWidth;
      let actualH = nHeight;
      if (!hWndParent) {
        if (actualX === CW_USEDEFAULT || actualX === 0x80000000) {
          actualX = ctx.options.initialX ?? 120;
        }
        if (actualY === CW_USEDEFAULT || actualY === 0x80000000) {
          actualY = ctx.options.initialY ?? 80;
        }
        if (actualW === CW_USEDEFAULT || actualW === 0x80000000 || actualW <= 0) {
          actualW = ctx.options.initialWidth ?? 600;
        }
        if (actualH === CW_USEDEFAULT || actualH === 0x80000000 || actualH <= 0) {
          actualH = ctx.options.initialHeight ?? 450;
        }
      } else {
        if (className.toUpperCase().includes("STATUS")) {
          actualH = actualH || 20;
        }
      }

      let actualHMenu = hMenu;
      if ((!actualHMenu || actualHMenu === 0) && !hWndParent) {
        const classMenuName = ctx.registeredClassMenuNames.get(className.toUpperCase());
        if (classMenuName) {
          actualHMenu = loadMenuA(ctx, hInstance || ctx.hInstance, classMenuName);
        }
      }

      const hwnd = kernel.CreateWindowEx(
        dwExStyle,
        className,
        windowName,
        dwStyle,
        actualX,
        actualY,
        actualW,
        actualH,
        hWndParent === 0 ? null : hWndParent,
        actualHMenu === 0 ? null : actualHMenu,
        ctx.options.resourceBundle || hInstance || ctx.hInstance,
        null,
        localWndProc
      );

      // For top-level C windows or custom child windows, attach canvas support for GDI drawing
      const win = kernel.getWindow(hwnd);
      if (win) {
        if (ctx.options.appId && win.parentHwnd === null) {
          win.appId = ctx.options.appId;
        }
        if (ctx.options.resourceBundle) {
          win.resourceBundle = ctx.options.resourceBundle;
        }
        const defaultBg = ctx.registeredClassBgColors.get(className.toUpperCase()) ?? "#ffffff";
        win.customProps = {
          ...(win.customProps ?? {}),
          backgroundColor: defaultBg,
        };
        win.menuId = actualHMenu;
        if (!hWndParent && actualHMenu) {
          win.hMenu = actualHMenu;
        }
        if (className.toUpperCase() === "MDICLIENT") {
          const parent = kernel.getWindow(hWndParent);
          if (parent) {
            win.width = parent.width;
            win.height = parent.height;
          }
          if (lpParam && ctx.memory) {
            const view = new DataView(ctx.memory.buffer);
            const hWindowMenu = view.getUint32(lpParam, true);
            const idFirstChild = view.getUint32(lpParam + 4, true);
            win.customProps = {
              ...(win.customProps ?? {}),
              hWindowMenu,
              idFirstChild,
              hMenuInit: parent?.hMenu ?? 0,
            };
          }
          // Automatically spawn initial demo documents so workspace is not empty on launch
          setTimeout(() => {
            if (kernel.getWindow(hwnd)) {
              SendMessage(hWndParent, 0x0111 /* WM_COMMAND */, 40001 /* IDM_FILE_NEWHELLO */, 0);
              SendMessage(hWndParent, 0x0111 /* WM_COMMAND */, 40002 /* IDM_FILE_NEWRECT */, 0);
            }
          }, 100);
        } else if (className.toUpperCase().startsWith("SHOWDIB")) {
          win.customProps = {
            ...(win.customProps ?? {}),
            hasCanvas: true,
          };
          // Automatically open sample DIB on launch
          setTimeout(() => {
            if (kernel.getWindow(hwnd)) {
              SendMessage(hwnd, 0x0111 /* WM_COMMAND */, 40001 /* IDM_FILE_OPEN */, 0);
            }
          }, 100);
        } else if (!hWndParent || localWndProc) {
          win.customProps = {
            ...(win.customProps ?? {}),
            hasCanvas: true,
          };
        }
      }

      // Dispatch initial WM_SIZE so C static variables (cxClient, cyClient) receive initial dimensions
      const clientW = Math.max(10, actualW - 16);
      const clientH = Math.max(10, actualH - (hMenu ? 64 : 44));
      SendMessage(hwnd, 0x0005 /* WM_SIZE */, 0, (clientH << 16) | (clientW & 0xffff));

      if (className.toUpperCase().includes("KBMIDI") || windowName.toLowerCase().includes("keyboard midi")) {
        setTimeout(() => {
          if (kernel.getWindow(hwnd)) {
            SendMessage(hwnd, 0x0111 /* WM_COMMAND */, 0x100 /* IDM_OPEN */, 0);
          }
        }, 50);
      }

      return hwnd;
    },

    CreateWindowExW: (
      dwExStyle: number,
      lpClassName: number,
      lpWindowName: number,
      dwStyle: number,
      x: number,
      y: number,
      nWidth: number,
      nHeight: number,
      hWndParent: number,
      hMenu: number,
      hInstance: number,
      lpParam: number
    ) => {
      const className =
        lpClassName > 0xffff && ctx.memory
          ? ctx.readWideString(lpClassName, "CreateWindowExW:lpClassName")
          : String(lpClassName);
      const windowName =
        lpWindowName > 0xffff && ctx.memory
          ? ctx.readWideString(lpWindowName, "CreateWindowExW:lpWindowName")
          : "";
      const localWndProc = ctx.registeredClasses.get(className.toUpperCase());

      const CW_USEDEFAULT = -2147483648;
      let actualX = x;
      let actualY = y;
      let actualW = nWidth;
      let actualH = nHeight;
      if (!hWndParent) {
        if (actualX === CW_USEDEFAULT || actualX === 0x80000000) {
          actualX = ctx.options.initialX ?? 120;
        }
        if (actualY === CW_USEDEFAULT || actualY === 0x80000000) {
          actualY = ctx.options.initialY ?? 80;
        }
        if (actualW === CW_USEDEFAULT || actualW === 0x80000000 || actualW <= 0) {
          actualW = ctx.options.initialWidth ?? 600;
        }
        if (actualH === CW_USEDEFAULT || actualH === 0x80000000 || actualH <= 0) {
          actualH = ctx.options.initialHeight ?? 450;
        }
      } else {
        if (className.toUpperCase().includes("STATUS")) {
          actualH = actualH || 20;
        }
      }

      let actualHMenu = hMenu;
      if ((!actualHMenu || actualHMenu === 0) && !hWndParent) {
        const classMenuName = ctx.registeredClassMenuNames.get(className.toUpperCase());
        if (classMenuName) {
          actualHMenu = loadMenuW(ctx, hInstance || ctx.hInstance, classMenuName);
        }
      }

      const hwnd = kernel.CreateWindowEx(
        dwExStyle,
        className,
        windowName,
        dwStyle,
        actualX,
        actualY,
        actualW,
        actualH,
        hWndParent === 0 ? null : hWndParent,
        actualHMenu === 0 ? null : actualHMenu,
        ctx.options.resourceBundle || hInstance || ctx.hInstance,
        null,
        localWndProc
      );

      const win = kernel.getWindow(hwnd);
      if (win) {
        if (ctx.options.appId && win.parentHwnd === null) {
          win.appId = ctx.options.appId;
        }
        if (ctx.options.resourceBundle) {
          win.resourceBundle = ctx.options.resourceBundle;
        }
        const defaultBg = ctx.registeredClassBgColors.get(className.toUpperCase()) ?? "#ffffff";
        win.customProps = {
          ...(win.customProps ?? {}),
          backgroundColor: defaultBg,
          hasCanvas: true,
        };
        win.menuId = actualHMenu;
        if (!hWndParent && actualHMenu) {
          win.hMenu = actualHMenu;
        }
      }

      const clientW = Math.max(10, actualW - 16);
      const clientH = Math.max(10, actualH - (actualHMenu ? 64 : 44));
      SendMessage(hwnd, 0x0005 /* WM_SIZE */, 0, (clientH << 16) | (clientW & 0xffff));

      if (className.toUpperCase().includes("KBMIDI") || windowName.toLowerCase().includes("keyboard midi")) {
        setTimeout(() => {
          if (kernel.getWindow(hwnd)) {
            SendMessage(hwnd, 0x0111 /* WM_COMMAND */, 0x100 /* IDM_OPEN */, 0);
          }
        }, 50);
      }

      return hwnd;
    },
    CreateWindowW: (...args: any[]) => mod.CreateWindowExW(0, ...args),

    ShowWindow: (hwnd: number, nCmdShow: number) => {
      ShowWindow(hwnd, nCmdShow);
      const win = kernel.getWindow(hwnd);
      if (win) {
        const clientW = Math.max(10, win.width - 16);
        const clientH = Math.max(10, win.height - (win.menuId ? 64 : 44));
        SendMessage(hwnd, 0x0005 /* WM_SIZE */, 0, (clientH << 16) | (clientW & 0xffff));
      }
      return 1;
    },

    UpdateWindow: (hwnd: number) => {
      SendMessage(hwnd, 0x000F, 0, 0); // WM_PAINT
      return 1;
    },

    GetMessageA: (
      _lpMsg: number,
      _hWnd: number,
      _wMsgFilterMin: number,
      _wMsgFilterMax: number
    ) => {
      // In single-threaded browser WASM, return 0 (FALSE) so WinMain cleanly returns to event loop
      ctx.hasExitedGetMessage = true;
      return 0;
    },
    GetMessageW: (...args: any[]) => mod.GetMessageA(...args),

    PeekMessageA: (
      lpMsg: number,
      _hWnd: number,
      _wMsgFilterMin: number,
      _wMsgFilterMax: number,
      _wRemoveMsg: number
    ) => {
      ctx.peekMessageCount = (ctx.peekMessageCount || 0) + 1;
      if (ctx.peekMessageCount > 25) {
        ctx.peekMessageCount = 0;
        if (ctx.memory && lpMsg) {
          const dv = new DataView(ctx.memory.buffer);
          dv.setUint32(lpMsg + 4, 0x0012 /* WM_QUIT */, true);
          return 1;
        }
      }
      return 0;
    },

    SetCursor: (_hCursor: number) => 1,
    ShowCursor: (_bShow: number) => 1,

    TranslateMessage: (_lpMsg: number) => {
      logWasmStub("TranslateMessage", _lpMsg);
      return 0;
    },

    DispatchMessageA: (_lpMsg: number) => {
      logWasmStub("DispatchMessageA", _lpMsg);
      return 0;
    },
    DispatchMessageW: (...args: any[]) => mod.DispatchMessageA(...args),

    PlaySoundA: (
      _pszSound: number,
      _hmod: number,
      _fdwSound: number
    ) => {
      return 1;
    },

    sndPlaySoundA: (
      _pszSound: number,
      _fuSound: number
    ) => {
      return 1;
    },

    DefWindowProcA: (
      hwnd: number,
      Msg: number,
      wParam: number,
      lParam: number
    ) => {
      if (Msg === 15 /* WM_PAINT */ || Msg === 20 /* WM_ERASEBKGND */) {
        const canvas = GetWindowCanvas(hwnd);
        if (canvas) {
          const ctx2d = canvas.getContext ? canvas.getContext("2d") : null;
          if (ctx2d && typeof (ctx2d as any).fillRect === "function") {
            const win = kernel.getWindow(hwnd);
            const bg = win?.customProps?.backgroundColor ?? "#ffffff";
            ctx2d.fillStyle = bg;
            ctx2d.fillRect(0, 0, canvas.width, canvas.height);
          }
        }
        if (Msg === 20) return 1;
      }
      return DefWindowProc(hwnd, Msg, wParam, lParam);
    },

    DefWindowProcW: (
      hwnd: number,
      Msg: number,
      wParam: number,
      lParam: number
    ) => {
      if (Msg === 0x000c /* WM_SETTEXT */) {
        if (lParam && ctx.memory) {
          const title = ctx.readWideString(lParam);
          const win = kernel.getWindow(hwnd);
          if (win) win.title = title;
        }
        return 1;
      }
      return mod.DefWindowProcA(hwnd, Msg, wParam, lParam);
    },

    DefFrameProcA: (
      hWnd: number,
      hWndMDIClient: number,
      uMsg: number,
      wParam: number,
      lParam: number
    ) => {
      if (uMsg === 0x0005 /* WM_SIZE */) {
        const frame = kernel.getWindow(hWnd);
        if (frame && hWndMDIClient) {
          kernel.MoveWindow(hWndMDIClient, 0, 0, frame.width, frame.height, true);
        }
        return 0;
      }
      if (uMsg === 0x0111 /* WM_COMMAND */) {
        const cmdId = wParam & 0xffff;
        const clientWin = kernel.getWindow(hWndMDIClient);
        const idFirstChild = clientWin?.customProps?.idFirstChild ?? 50000;
        if (cmdId >= idFirstChild) {
          const children = kernel.windows.filter((w) => w.parentHwnd === hWndMDIClient);
          const child = children[cmdId - idFirstChild];
          if (child) {
            mod.SendMessageA(hWndMDIClient, 0x0222 /* WM_MDIACTIVATE */, child.hwnd, 0);
          }
          return 0;
        }
      }
      return mod.DefWindowProcA(hWnd, uMsg, wParam, lParam);
    },
    DefFrameProc: (...args: any[]) => mod.DefFrameProcA(...args),

    DefMDIChildProcA: (
      hWnd: number,
      uMsg: number,
      wParam: number,
      lParam: number
    ) => {
      if (uMsg === 0x0010 /* WM_CLOSE */) {
        const child = kernel.getWindow(hWnd);
        if (child?.parentHwnd) {
          mod.SendMessageA(child.parentHwnd, 0x0221 /* WM_MDIDESTROY */, hWnd, 0);
          return 0;
        }
      }
      if (uMsg === 0x0011 /* WM_QUERYENDSESSION */) {
        return 1;
      }
      if (uMsg === 0x0222 /* WM_MDIACTIVATE */) {
        return 0;
      }
      return mod.DefWindowProcA(hWnd, uMsg, wParam, lParam);
    },
    DefMDIChildProc: (...args: any[]) => mod.DefMDIChildProcA(...args),

    PostQuitMessage: (nExitCode: number) => {
      PostQuitMessage(nExitCode);
    },

    SendMessageA: (
      hwnd: number,
      Msg: number,
      wParam: number,
      lParam: number
    ) => {
      const readStr = (ptr: number) => ptr ? ctx.readCString(ptr) : "";
      const targetWin = kernel.getWindow(hwnd);
      if (lParam && ctx.memory) {
        const view = new DataView(ctx.memory.buffer);
        // WM_SETTEXT: 0x000C
        if (Msg === 0x000C) {
          return SendMessage(hwnd, Msg, wParam, readStr(lParam) as any);
        }
        // CB_ADDSTRING: 0x0143, CB_INSERTSTRING: 0x014A, LB_ADDSTRING: 0x0180, LB_INSERTSTRING: 0x0181, 0x0182
        if (Msg === 0x0143 || Msg === 0x014A || Msg === 0x0180 || Msg === 0x0181 || Msg === 0x0182) {
          return SendMessage(hwnd, Msg, wParam, readStr(lParam) as any);
        }
        if (targetWin && (targetWin.className.toUpperCase() === "STATUSBAR" || targetWin.className.toUpperCase() === "MSCTLS_STATUSBAR32")) {
          // SB_SETTEXT: 0x0401, 0x040B
          if (Msg === 0x0401 || Msg === 0x040B) {
            const text = (Msg === 0x040B) ? ctx.readWideString(lParam) : ctx.readCString(lParam);
            return SendMessage(hwnd, Msg, wParam, text as any);
          }
          // SB_SETPARTS: 0x0404
          if (Msg === 0x0404) {
            const parts: number[] = [];
            for (let i = 0; i < wParam; i++) {
              parts.push(view.getInt32(lParam + i * 4, true));
            }
            return SendMessage(hwnd, Msg, wParam, parts as any);
          }
        }
        // TCM_INSERTITEM: 0x1307, 0x133E
        if (Msg === 0x1307 || Msg === 0x133E) {
          const mask = view.getUint32(lParam, true);
          const pszTextPtr = view.getUint32(lParam + 12, true);
          const pszText = readStr(pszTextPtr);
          return SendMessage(hwnd, Msg, wParam, { mask, pszText } as any);
        }
        // TVM_INSERTITEM: 0x1100, 0x1132
        if (Msg === 0x1100 || Msg === 0x1132) {
          const hParent = view.getUint32(lParam, true);
          const hInsertAfter = view.getUint32(lParam + 4, true);
          const mask = view.getUint32(lParam + 8, true);
          const pszTextPtr = view.getUint32(lParam + 12, true);
          const pszText = readStr(pszTextPtr);
          const lParamVal = view.getUint32(lParam + 32, true);
          return SendMessage(hwnd, Msg, wParam, { hParent, hInsertAfter, mask, pszText, lParam: lParamVal } as any);
        }
        // LVM_INSERTCOLUMN: 0x101B, 0x1061
        if (Msg === 0x101B || Msg === 0x1061) {
          const mask = view.getUint32(lParam, true);
          const cx = view.getInt32(lParam + 4, true);
          const pszTextPtr = view.getUint32(lParam + 8, true);
          const pszText = readStr(pszTextPtr);
          return SendMessage(hwnd, Msg, wParam, { mask, cx, pszText } as any);
        }
        // LVM_INSERTITEM: 0x1007, 0x104D, LVM_SETITEMTEXT: 0x102E, 0x1026, 0x1074, LVM_SETITEMA: 0x1006
        if (Msg === 0x1007 || Msg === 0x104D || Msg === 0x102E || Msg === 0x1026 || Msg === 0x1074 || Msg === 0x1006) {
          const mask = view.getUint32(lParam, true);
          const iItem = view.getInt32(lParam + 4, true);
          const iSubItem = view.getInt32(lParam + 8, true);
          const pszTextPtr = view.getUint32(lParam + 20, true);
          const pszText = readStr(pszTextPtr);
          const actualMsg = (Msg === 0x1006) ? 0x102E : Msg;
          return SendMessage(hwnd, actualMsg, iItem, { mask, iItem, iSubItem, pszText, text: pszText, subItem: iSubItem } as any);
        }
      }
      const win = kernel.getWindow(hwnd);
      if (win && win.className.toUpperCase() === "MDICLIENT") {
        if (Msg === 0x0220 /* WM_MDICREATE */) {
          if (ctx.memory && lParam) {
            const view = new DataView(ctx.memory.buffer);
            const lpSzClass = view.getUint32(lParam, true);
            const lpSzTitle = view.getUint32(lParam + 4, true);
            const _hOwner = view.getUint32(lParam + 8, true);
            let x = view.getInt32(lParam + 12, true);
            let y = view.getInt32(lParam + 16, true);
            let cx = view.getInt32(lParam + 20, true);
            let cy = view.getInt32(lParam + 24, true);
            const style = view.getUint32(lParam + 28, true);
            const childLParam = view.getUint32(lParam + 32, true);

            const className = ctx.readCString(lpSzClass);
            const title = ctx.readCString(lpSzTitle);
            const localWndProc = ctx.registeredClasses.get(className.toUpperCase());

            const CW_USEDEFAULT = -2147483648;
            const children = kernel.windows.filter((w) => w.parentHwnd === hwnd);
            const cascadeIdx = children.length;
            if (x === CW_USEDEFAULT || x === 0x80000000) x = 20 + (cascadeIdx * 24) % 200;
            if (y === CW_USEDEFAULT || y === 0x80000000) y = 20 + (cascadeIdx * 24) % 150;
            if (cx === CW_USEDEFAULT || cx === 0x80000000 || cx <= 0) cx = ctx.options.initialWidth ?? 400;
            if (cy === CW_USEDEFAULT || cy === 0x80000000 || cy <= 0) cy = ctx.options.initialHeight ?? 300;

            const mdiStyle =
              0x40000000 /* WS_CHILD */ |
              0x10000000 /* WS_VISIBLE */ |
              0x00c00000 /* WS_CAPTION */ |
              0x00040000 /* WS_THICKFRAME */ |
              0x00020000 /* WS_MINIMIZEBOX */ |
              0x00010000 /* WS_MAXIMIZEBOX */ |
              style;

            const childHwnd = kernel.CreateWindowEx(
              0,
              className,
              title,
              mdiStyle,
              x,
              y,
              cx,
              cy,
              hwnd,
              null,
              null,
              childLParam,
              localWndProc
            );

            const childWin = kernel.getWindow(childHwnd);
            if (childWin) {
              childWin.customProps = {
                ...(childWin.customProps ?? {}),
                hasCanvas: true,
              };
            }

            // Activate new child
            const prevActive = win.customProps?.activeChild ?? 0;
            win.customProps = {
              ...(win.customProps ?? {}),
              activeChild: childHwnd,
            };
            if (prevActive && prevActive !== childHwnd) {
              mod.SendMessageA(prevActive, 0x0222 /* WM_MDIACTIVATE */, prevActive, childHwnd);
            }
            mod.SendMessageA(childHwnd, 0x0222 /* WM_MDIACTIVATE */, prevActive, childHwnd);

            return childHwnd;
          }
          return 0;
        } else if (Msg === 0x0221 /* WM_MDIDESTROY */) {
          const childToDestroy = wParam;
          mod.SendMessageA(childToDestroy, 0x0222 /* WM_MDIACTIVATE */, childToDestroy, 0);
          kernel.DestroyWindow(childToDestroy);
          const remaining = kernel.windows.filter((w) => w.parentHwnd === hwnd && w.hwnd !== childToDestroy);
          const nextChild = remaining[remaining.length - 1]?.hwnd ?? 0;
          win.customProps = {
            ...(win.customProps ?? {}),
            activeChild: nextChild,
          };
          if (nextChild) {
            mod.SendMessageA(nextChild, 0x0222 /* WM_MDIACTIVATE */, 0, nextChild);
          } else {
            const frameHwnd = win.parentHwnd;
            if (frameHwnd) {
              const hMenuInit = win.customProps?.hMenuInit;
              if (hMenuInit) {
                kernel.SetMenu(frameHwnd, hMenuInit);
              }
            }
          }
          return 0;
        } else if (Msg === 0x0222 /* WM_MDIACTIVATE */) {
          const targetChild = wParam;
          const prev = win.customProps?.activeChild ?? 0;
          win.customProps = {
            ...(win.customProps ?? {}),
            activeChild: targetChild,
          };
          if (prev && prev !== targetChild) {
            mod.SendMessageA(prev, 0x0222 /* WM_MDIACTIVATE */, prev, targetChild);
          }
          if (targetChild) {
            const targetWin = kernel.getWindow(targetChild);
            if (targetWin) targetWin.zIndex = ++(kernel as any).topZIndex;
            mod.SendMessageA(targetChild, 0x0222 /* WM_MDIACTIVATE */, prev, targetChild);
          }
          return 0;
        } else if (Msg === 0x0229 /* WM_MDIGETACTIVE */) {
          if (lParam && ctx.memory) {
            const view = new DataView(ctx.memory.buffer);
            view.setUint32(lParam, 0, true);
          }
          return win.customProps?.activeChild ?? 0;
        } else if (Msg === 0x0226 /* WM_MDITILE */) {
          const children = kernel.windows.filter((w) => w.parentHwnd === hwnd && w.visible);
          if (children.length > 0) {
            const cols = Math.ceil(Math.sqrt(children.length));
            const rows = Math.ceil(children.length / cols);
            const tileW = Math.floor(win.width / cols);
            const tileH = Math.floor(win.height / rows);
            children.forEach((c, i) => {
              const col = i % cols;
              const row = Math.floor(i / cols);
              kernel.MoveWindow(c.hwnd, col * tileW, row * tileH, tileW, tileH, true);
            });
          }
          return 1;
        } else if (Msg === 0x0227 /* WM_MDICASCADE */) {
          const children = kernel.windows.filter((w) => w.parentHwnd === hwnd && w.visible);
          if (children.length > 0) {
            const cascadeW = Math.floor(win.width * 0.75);
            const cascadeH = Math.floor(win.height * 0.75);
            children.forEach((c, i) => {
              const offset = (i * 24) % Math.max(1, (win.width - cascadeW));
              kernel.MoveWindow(c.hwnd, offset, offset, cascadeW, cascadeH, true);
            });
          }
          return 1;
        } else if (Msg === 0x0223 /* WM_MDIRESTORE */) {
          return 0;
        } else if (Msg === 0x0230 /* WM_MDISETMENU */) {
          const frameHwnd = win.parentHwnd;
          if (frameHwnd && wParam) {
            kernel.SetMenu(frameHwnd, wParam);
          }
          return wParam;
        }
      }
      return SendMessage(hwnd, Msg, wParam, lParam);
    },
    SendMessageW: (
      hwnd: number,
      Msg: number,
      wParam: number,
      lParam: number
    ) => {
      const readStr = (ptr: number) => ptr ? ctx.readWideString(ptr) : "";
      const targetWin = kernel.getWindow(hwnd);
      if (lParam && ctx.memory) {
        const view = new DataView(ctx.memory.buffer);
        // WM_SETTEXT: 0x000C
        if (Msg === 0x000C) {
          return SendMessage(hwnd, Msg, wParam, readStr(lParam) as any);
        }
        // CB_ADDSTRING: 0x0143, CB_INSERTSTRING: 0x014A, LB_ADDSTRING: 0x0180, LB_INSERTSTRING: 0x0181, 0x0182
        if (Msg === 0x0143 || Msg === 0x014A || Msg === 0x0180 || Msg === 0x0181 || Msg === 0x0182) {
          return SendMessage(hwnd, Msg, wParam, readStr(lParam) as any);
        }
        if (targetWin && (targetWin.className.toUpperCase() === "STATUSBAR" || targetWin.className.toUpperCase() === "MSCTLS_STATUSBAR32")) {
          // SB_SETTEXT: 0x0401, 0x040B
          if (Msg === 0x0401 || Msg === 0x040B) {
            const text = ctx.readWideString(lParam);
            return SendMessage(hwnd, Msg, wParam, text as any);
          }
          // SB_SETPARTS: 0x0404
          if (Msg === 0x0404) {
            const parts: number[] = [];
            for (let i = 0; i < wParam; i++) {
              parts.push(view.getInt32(lParam + i * 4, true));
            }
            return SendMessage(hwnd, Msg, wParam, parts as any);
          }
        }
        // TCM_INSERTITEM: 0x1307, 0x133E
        if (Msg === 0x1307 || Msg === 0x133E) {
          const mask = view.getUint32(lParam, true);
          const pszTextPtr = view.getUint32(lParam + 12, true);
          const pszText = readStr(pszTextPtr);
          return SendMessage(hwnd, Msg, wParam, { mask, pszText } as any);
        }
        // TVM_INSERTITEM: 0x1100, 0x1132
        if (Msg === 0x1100 || Msg === 0x1132) {
          const hParent = view.getUint32(lParam, true);
          const hInsertAfter = view.getUint32(lParam + 4, true);
          const mask = view.getUint32(lParam + 8, true);
          const pszTextPtr = view.getUint32(lParam + 12, true);
          const pszText = readStr(pszTextPtr);
          const lParamVal = view.getUint32(lParam + 32, true);
          return SendMessage(hwnd, Msg, wParam, { hParent, hInsertAfter, mask, pszText, lParam: lParamVal } as any);
        }
        // LVM_INSERTCOLUMN: 0x101B, 0x1061
        if (Msg === 0x101B || Msg === 0x1061) {
          const mask = view.getUint32(lParam, true);
          const cx = view.getInt32(lParam + 4, true);
          const pszTextPtr = view.getUint32(lParam + 8, true);
          const pszText = readStr(pszTextPtr);
          return SendMessage(hwnd, Msg, wParam, { mask, cx, pszText } as any);
        }
        // LVM_INSERTITEM: 0x1007, 0x104D, LVM_SETITEMTEXT: 0x102E, 0x1026, 0x1074, LVM_SETITEMA: 0x1006
        if (Msg === 0x1007 || Msg === 0x104D || Msg === 0x102E || Msg === 0x1026 || Msg === 0x1074 || Msg === 0x1006) {
          const mask = view.getUint32(lParam, true);
          const iItem = view.getInt32(lParam + 4, true);
          const iSubItem = view.getInt32(lParam + 8, true);
          const pszTextPtr = view.getUint32(lParam + 20, true);
          const pszText = readStr(pszTextPtr);
          const actualMsg = (Msg === 0x1006) ? 0x102E : Msg;
          return SendMessage(hwnd, actualMsg, iItem, { mask, iItem, iSubItem, pszText, text: pszText, subItem: iSubItem } as any);
        }
      }
      return mod.SendMessageA(hwnd, Msg, wParam, lParam);
    },

    PostMessageA: (
      hwnd: number,
      Msg: number,
      wParam: number,
      lParam: number
    ) => {
      return PostMessage(hwnd, Msg, wParam, lParam) ? 1 : 0;
    },
    PostMessageW: (
      hwnd: number,
      Msg: number,
      wParam: number,
      lParam: number
    ) => {
      return PostMessage(hwnd, Msg, wParam, lParam) ? 1 : 0;
    },

    SetActiveWindow: (hwnd: number) => {
      kernel.BringToFront(hwnd);
      return hwnd;
    },

    FindWindowA: (lpClassName: number, lpWindowName: number) => {
      const className = lpClassName ? ctx.readCString(lpClassName, "FindWindowA:className") : null;
      const windowName = lpWindowName ? ctx.readCString(lpWindowName, "FindWindowA:windowName") : null;
      return kernel.FindWindow(className, windowName) || 0;
    },
    FindWindowW: (lpClassName: number, lpWindowName: number) => {
      const className = lpClassName ? ctx.readWideString(lpClassName, "FindWindowW:className") : null;
      const windowName = lpWindowName ? ctx.readWideString(lpWindowName, "FindWindowW:windowName") : null;
      return kernel.FindWindow(className, windowName) || 0;
    },

    SetWindowTextA: (hwnd: number, lpString: number) => {
      const text = ctx.readCString(lpString);
      SetWindowText(hwnd, text);
      return 1;
    },
    SetWindowTextW: (hwnd: number, lpString: number) => {
      const text = ctx.readWideString(lpString, "SetWindowTextW");
      SetWindowText(hwnd, text);
      return 1;
    },

    GetWindowTextA: (hwnd: number, lpString: number, nMaxCount: number) => {
      const text = GetWindowText(hwnd) ?? "";
      return ctx.writeCString(lpString, text, nMaxCount);
    },
    GetWindowTextW: (hwnd: number, lpString: number, nMaxCount: number) => {
      const text = GetWindowText(hwnd) ?? "";
      return ctx.writeWideString(lpString, text, nMaxCount);
    },

    InvalidateRect: (hwnd: number, _lpRect: number, bErase: number) => {
      InvalidateRect(hwnd, null, !!bErase);
      return 1;
    },

    GetClientRect: (hwnd: number, lpRect: number) => {
      if (!ctx.memory || !lpRect) return 0;
      const win = kernel.getWindow(hwnd);
      const canvas = GetWindowCanvas(hwnd);
      const w = canvas ? canvas.width : (win?.width ?? 0);
      const h = canvas ? canvas.height : (win?.height ?? 0);
      const view = new DataView(ctx.memory.buffer);
      view.setInt32(lpRect, 0, true);
      view.setInt32(lpRect + 4, 0, true);
      view.setInt32(lpRect + 8, w, true);
      view.setInt32(lpRect + 12, h, true);
      return 1;
    },

    MessageBoxA: (
      hWnd: number,
      lpText: number,
      lpCaption: number,
      uType: number
    ) => {
      const text = ctx.readCString(lpText, "MessageBoxA:lpText");
      const caption = ctx.readCString(lpCaption, "MessageBoxA:lpCaption");
      MessageBox(hWnd === 0 ? null : hWnd, text, caption, uType);
      return 1;
    },

    GetSystemMetrics: (nIndex: number): number => {
      const res = GetSystemMetrics(nIndex);
      if (res === 0) {
        logWasmStub("GetSystemMetrics:unknown_index", nIndex);
      }
      return res;
    },

    MessageBeep: (uType: number) => {
      MessageBeep(uType);
      return 1;
    },

    SetTimer: (
      hWnd: number,
      nIDEvent: number,
      uElapse: number,
      lpTimerFunc: number
    ) => {
      if (lpTimerFunc && ctx.table) {
        const callback = ctx.table.get(lpTimerFunc);
        if (typeof callback === "function") {
          return SetTimer(hWnd, nIDEvent, uElapse, (h: number, msg: number, id: number, time: number) => {
            callback(h, msg, id, time);
          });
        }
      }
      return SetTimer(hWnd, nIDEvent, uElapse);
    },

    KillTimer: (hWnd: number, uIDEvent: number) => {
      if (ctx.isRunningWinMain && ctx.hasExitedGetMessage && kernel.getWindow(hWnd)) {
        return 1;
      }
      return KillTimer(hWnd, uIDEvent) ? 1 : 0;
    },

    ShellExecuteA: (
      _hWnd: number,
      _lpOperation: number,
      lpFile: number,
      _lpParameters: number,
      _lpDirectory: number,
      _nShowCmd: number
    ) => {
      const file = ctx.readCString(lpFile);
      if (file === "sample_app.c" || file.endsWith("sample_app.c")) {
        StartNotepad(480, 70, "C:\\wasm_application\\sample_app.c");
        return 32;
      }
      if (file === "windows.h" || file.endsWith("windows.h")) {
        StartNotepad(510, 100, "C:\\wasm_application\\windows.h");
        return 32;
      }
      if (file.startsWith("http://") || file.startsWith("https://")) {
        if (typeof window !== "undefined") {
          window.open(file, "_blank", "noopener,noreferrer");
        }
        return 32;
      }
      StartNotepad(480, 80, file);
      return 32;
    },

    FileTimeToSystemTime: (lpFileTime: number, lpSystemTime: number) => {
      if (!lpFileTime || !lpSystemTime || !ctx.memory) return 0;
      const view = new DataView(ctx.memory.buffer);
      const low = view.getUint32(lpFileTime, true);
      const high = view.getUint32(lpFileTime + 4, true);
      const fileTimeMs = (BigInt(high) << 32n | BigInt(low)) / 10000n - 11644473600000n;
      const d = new Date(Number(fileTimeMs));
      view.setUint16(lpSystemTime, d.getUTCFullYear(), true);
      view.setUint16(lpSystemTime + 2, d.getUTCMonth() + 1, true);
      view.setUint16(lpSystemTime + 4, d.getUTCDay(), true);
      view.setUint16(lpSystemTime + 6, d.getUTCDate(), true);
      view.setUint16(lpSystemTime + 8, d.getUTCHours(), true);
      view.setUint16(lpSystemTime + 10, d.getUTCMinutes(), true);
      view.setUint16(lpSystemTime + 12, d.getUTCSeconds(), true);
      view.setUint16(lpSystemTime + 14, d.getUTCMilliseconds(), true);
      return 1;
    },

    SetSystemTime: (_lpSystemTime: number) => 1,

    GetDateFormatA: (_Locale: number, _dwFlags: number, _lpDate: number, _lpFormat: number, lpDateStr: number, cchDate: number) => {
      const str = new Date().toLocaleDateString();
      if (lpDateStr && cchDate > 0) {
        ctx.writeCString(lpDateStr, str, cchDate);
      }
      return str.length + 1;
    },

    GetTimeFormatA: (_Locale: number, _dwFlags: number, _lpTime: number, _lpFormat: number, lpTimeStr: number, cchTime: number) => {
      const str = new Date().toLocaleTimeString();
      if (lpTimeStr && cchTime > 0) {
        ctx.writeCString(lpTimeStr, str, cchTime);
      }
      return str.length + 1;
    },

    SetForegroundWindow: (_hWnd: number) => 1,
    IsWindowEnabled: (_hWnd: number) => 1,
    GetDriveTypeA: (_lpRootPathName: number) => 3 /* DRIVE_FIXED */,
    GetLastError: () => 0,
    FindFirstFileA: (_lpFileName: number, _lpFindFileData: number) => 0,
    FindNextFileA: (_hFindFile: number, _lpFindFileData: number) => 0,
    FindClose: (_hFindFile: number) => 1,

    GetCurrentPositionEx: (hdc: number, lppt: number) => {
      if (lppt && ctx.memory) {
        const info = ctx.hdcMap.get(hdc);
        const view = new DataView(ctx.memory.buffer);
        view.setInt32(lppt, info ? info.currentPoint.x : 0, true);
        view.setInt32(lppt + 4, info ? info.currentPoint.y : 0, true);
      }
      return 1;
    },

    SetWindowPos: (hWnd: number, _hWndInsertAfter: number, X: number, Y: number, cx: number, cy: number, uFlags: number) => {
      const win = kernel.getWindow(hWnd);
      if (!win) return 0;
      const SWP_NOSIZE = 0x0001;
      const SWP_NOMOVE = 0x0002;
      const newX = (uFlags & SWP_NOMOVE) ? win.x : X;
      const newY = (uFlags & SWP_NOMOVE) ? win.y : Y;
      const newW = (uFlags & SWP_NOSIZE) ? win.width : cx;
      const newH = (uFlags & SWP_NOSIZE) ? win.height : cy;
      kernel.MoveWindow(hWnd, newX, newY, newW, newH, true);
      return 1;
    },

    AdjustWindowRect: (lpRect: number, dwStyle: number, bMenu: number) => {
      if (!ctx.memory || !lpRect) return 0;
      const view = new DataView(ctx.memory.buffer);
      let left = view.getInt32(lpRect, true);
      let top = view.getInt32(lpRect + 4, true);
      let right = view.getInt32(lpRect + 8, true);
      let bottom = view.getInt32(lpRect + 12, true);

      const isChild = (dwStyle & 0x40000000 /* WS_CHILD */) !== 0;
      if (!isChild) {
        const borderWidth = 8;
        const borderBottom = 8;
        const topBar = bMenu ? 56 : 36;

        left -= borderWidth;
        right += borderWidth;
        top -= topBar;
        bottom += borderBottom;
      }

      view.setInt32(lpRect, left, true);
      view.setInt32(lpRect + 4, top, true);
      view.setInt32(lpRect + 8, right, true);
      view.setInt32(lpRect + 12, bottom, true);
      return 1;
    },

    AdjustWindowRectEx: (lpRect: number, dwStyle: number, bMenu: number, _dwExStyle: number = 0) => {
      if (!ctx.memory || !lpRect) return 0;
      const view = new DataView(ctx.memory.buffer);
      let left = view.getInt32(lpRect, true);
      let top = view.getInt32(lpRect + 4, true);
      let right = view.getInt32(lpRect + 8, true);
      let bottom = view.getInt32(lpRect + 12, true);

      const isChild = (dwStyle & 0x40000000 /* WS_CHILD */) !== 0;
      if (!isChild) {
        const borderWidth = 8;
        const borderBottom = 8;
        const topBar = bMenu ? 56 : 36;

        left -= borderWidth;
        right += borderWidth;
        top -= topBar;
        bottom += borderBottom;
      }

      view.setInt32(lpRect, left, true);
      view.setInt32(lpRect + 4, top, true);
      view.setInt32(lpRect + 8, right, true);
      view.setInt32(lpRect + 12, bottom, true);
      return 1;
    },

    GetFileAttributesA: (_lpFileName: number) => 0x80 /* FILE_ATTRIBUTE_NORMAL */,
    SystemTimeToFileTime: (_lpSystemTime: number, _lpFileTime: number) => 1,
    InitCommonControlsEx: (_picce: number) => 1,
    InitCommonControls: () => {},
  };

  return mod;
}
