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
import { GetDC, GetWindowCanvas, InvalidateRect } from "../gdi";
import { MessageBeep, audio } from "../audio";
import { WM_DESTROY } from "../constants";
import { StartNotepad } from "../../samples/notepad";
import { FindIconResource, resolveResourceBundle } from "../dialog";
import { loadMenuA, loadMenuW } from "./menus_resources";
import type { HWND, UINT, WPARAM, LPARAM, LRESULT } from "../types";

export function userCoreApis(
  ctx: BridgeContext,
  logWasmStub: (api: string, ...args: any[]) => void = () => {}
): Record<string, any> {
  const cursorCssById: Record<number, string> = {
    32512: "default",
    32513: "text",
    32514: "wait",
    32515: "crosshair",
    32516: "n-resize",
    32642: "nwse-resize",
    32643: "nesw-resize",
    32644: "ew-resize",
    32645: "ns-resize",
    32646: "move",
    32648: "not-allowed",
    32649: "pointer",
    32650: "progress",
    32651: "help",
  };
  let currentCursor = 32512;
  let cursorShowCount = 0;

  const findHandles = new Map<
    number,
    { entries: Array<{ name: string; size: number; isDirectory?: boolean; modified?: number }>; index: number }
  >();
  let nextFindHandle = 1;

  const wildcardToRegex = (pattern: string): RegExp => {
    const escaped = pattern.replace(/[.+^${}()|[\]\\]/g, "\\$&").replace(/\*/g, ".*").replace(/\?/g, ".");
    return new RegExp(`^${escaped}$`, "i");
  };

  const writeFindData = (
    lpFindFileData: number,
    entry: { name: string; size: number; isDirectory?: boolean; modified?: number },
    wide: boolean
  ) => {
    if (!ctx.memory || !lpFindFileData) return;
    const view = new DataView(ctx.memory.buffer);
    const attrs = entry.isDirectory ? 0x10 /* FILE_ATTRIBUTE_DIRECTORY */ : 0x80 /* FILE_ATTRIBUTE_NORMAL */;
    view.setUint32(lpFindFileData + 0, attrs, true);
    // Convert ms timestamp to Windows FILETIME (100ns ticks since 1601-01-01)
    const ft = BigInt(Math.max(0, Math.floor(entry.modified ?? Date.now()))) * 10000n + 116444736000000000n;
    const lo = Number(ft & 0xffffffffn);
    const hi = Number((ft >> 32n) & 0xffffffffn);
    view.setUint32(lpFindFileData + 4, lo, true);
    view.setUint32(lpFindFileData + 8, hi, true);
    view.setUint32(lpFindFileData + 12, lo, true);
    view.setUint32(lpFindFileData + 16, hi, true);
    view.setUint32(lpFindFileData + 20, lo, true);
    view.setUint32(lpFindFileData + 24, hi, true);
    view.setUint32(lpFindFileData + 28, 0, true); // nFileSizeHigh
    view.setUint32(lpFindFileData + 32, entry.isDirectory ? 0 : (entry.size >>> 0), true); // nFileSizeLow
    if (wide) {
      ctx.writeWideString(lpFindFileData + 44, entry.name, 260);
      ctx.writeWideString(lpFindFileData + 564, "", 14);
    } else {
      ctx.writeCString(lpFindFileData + 44, entry.name, 260);
      ctx.writeCString(lpFindFileData + 304, "", 14);
    }
  };

  const findFirst = (patternRaw: string, lpFindFileData: number, wide: boolean): number => {
    if (!patternRaw || !lpFindFileData || !ctx.memory) {
      ctx.lastError = 2;
      return -1;
    }
    const normPattern = patternRaw.replace(/\//g, "\\").replace(/\\\\+/g, "\\");
    const lastSlash = normPattern.lastIndexOf("\\");
    const dirPrefix = lastSlash >= 0 ? normPattern.slice(0, lastSlash + 1).toLowerCase() : "";
    const fileMask = lastSlash >= 0 ? normPattern.slice(lastSlash + 1) : normPattern;
    const rx = wildcardToRegex(fileMask || "*");
    const matches: Array<{ name: string; size: number; isDirectory?: boolean; modified?: number }> = [];
    const seen = new Set<string>();

    // First include live VFS directory entries (both subdirectories and files)
    const vfsEntries = ctx.vfsDirCache.get(dirPrefix || "c:\\");
    if (vfsEntries) {
      for (const e of vfsEntries) {
        if (rx.test(e.name)) {
          seen.add(e.name.toLowerCase());
          matches.push(e);
        }
      }
    }

    // Merge any runtime-cached files (e.g. test-seeded fileDataCache entries)
    for (const [key, bytes] of ctx.fileDataCache.entries()) {
      const normKey = key.replace(/\//g, "\\");
      const kSlash = normKey.lastIndexOf("\\");
      const kDir = kSlash >= 0 ? normKey.slice(0, kSlash + 1).toLowerCase() : "";
      const kName = kSlash >= 0 ? normKey.slice(kSlash + 1) : normKey;
      if ((!dirPrefix || kDir === dirPrefix) && rx.test(kName) && !seen.has(kName.toLowerCase())) {
        seen.add(kName.toLowerCase());
        matches.push({ name: kName, size: bytes.byteLength, isDirectory: false });
      }
    }

    if (matches.length === 0) {
      ctx.lastError = 2; // ERROR_FILE_NOT_FOUND
      return -1;
    }
    const handle = nextFindHandle++;
    findHandles.set(handle, { entries: matches, index: 1 });
    writeFindData(lpFindFileData, matches[0], wide);
    return handle;
  };

  let windowPosBuf = 0;
  let drawItemBuf = 0;
  let nextClassAtom = 0xc001;

  const registerWasmClass = (ptr: number, wide: boolean, ex: boolean): number => {
    if (!ctx.memory || !ctx.table) return 0;
    const view = new DataView(ctx.memory.buffer);
    const fnIdx = view.getUint32(ptr + (ex ? 8 : 4), true);
    ctx.registeredWndProcIndices.push(fnIdx);
    const hbrBg = view.getUint32(ptr + (ex ? 32 : 28), true);
    const menuNamePtr = view.getUint32(ptr + (ex ? 36 : 32), true);
    const classNamePtr = view.getUint32(ptr + (ex ? 40 : 36), true);
    const readStr = (p: number, tag?: string) =>
      wide ? ctx.readWideString(p, tag) : ctx.readCString(p, tag);
    const apiName = `RegisterClass${ex ? "Ex" : ""}${wide ? "W" : "A"}`;
    const className = readStr(classNamePtr, `${apiName}:lpszClassName`);

    if (hbrBg) {
      ctx.registeredClassBgColors.set(className.toUpperCase(), ctx.resolveBrushColor(hbrBg));
    }
    if (menuNamePtr) {
      const menuName = menuNamePtr > 0xffff ? readStr(menuNamePtr) : String(menuNamePtr);
      ctx.registeredClassMenuNames.set(className.toUpperCase(), menuName);
    }

    const wndProc = (
      hwnd: HWND,
      uMsg: UINT,
      wParam: WPARAM,
      lParam: LPARAM
    ): LRESULT => {
      if (!ctx.table) return 0;
      let finalWParam: any = wParam;
      if (uMsg === 0x0100 /* WM_KEYDOWN */ && typeof wParam === "number") {
        const vk = wParam & 0xff;
        const prev = ctx.keyStates.get(vk) ?? 0;
        ctx.keyStates.set(vk, 0x8000 | ((prev ^ 1) & 1));
      } else if (uMsg === 0x0101 /* WM_KEYUP */ && typeof wParam === "number") {
        const vk = wParam & 0xff;
        const prev = ctx.keyStates.get(vk) ?? 0;
        ctx.keyStates.set(vk, prev & 1);
      } else if (uMsg === 0x0233 /* WM_DROPFILES */ && typeof wParam === "object" && wParam !== null) {
        finalWParam = ctx.dropMap.allocate(wParam);
      }
      let finalLParam = lParam;
      if (uMsg === 0x0047 /* WM_WINDOWPOSCHANGED */ && typeof lParam === "object" && lParam !== null && ctx.memory) {
        const wp = lParam as any;
        if (!windowPosBuf) windowPosBuf = ctx.allocateMemory(28);
        const dv = new DataView(ctx.memory.buffer);
        dv.setUint32(windowPosBuf + 0, Number(wp.hwnd ?? hwnd), true);
        dv.setUint32(windowPosBuf + 4, Number(wp.hwndInsertAfter ?? 0), true);
        dv.setInt32(windowPosBuf + 8, Number(wp.x ?? 0), true);
        dv.setInt32(windowPosBuf + 12, Number(wp.y ?? 0), true);
        dv.setInt32(windowPosBuf + 16, Number(wp.cx ?? 0), true);
        dv.setInt32(windowPosBuf + 20, Number(wp.cy ?? 0), true);
        dv.setUint32(windowPosBuf + 24, Number(wp.flags ?? 0), true);
        finalLParam = windowPosBuf;
      } else if (uMsg === 0x002b /* WM_DRAWITEM */ && typeof lParam === "object" && lParam !== null && ctx.memory) {
        const dis = lParam as any;
        if (!drawItemBuf) drawItemBuf = ctx.allocateMemory(48);
        const dv = new DataView(ctx.memory.buffer);
        const itemHwnd = Number(dis.hwndItem ?? hwnd);
        const hdc = GetDC(itemHwnd);
        if (dis._recordRow) {
          (hdc as any)._ownerDrawRow = dis._recordRow;
        }
        const hdcHandle = ++ctx.nextHdcHandle;
        ctx.hdcMap.set(hdcHandle, hdc);
        const rc = dis.rcItem ?? { left: 0, top: 0, right: 200, bottom: 16 };
        dv.setUint32(drawItemBuf + 0, Number(dis.CtlType ?? 2), true);
        dv.setUint32(drawItemBuf + 4, Number(dis.CtlID ?? 0), true);
        dv.setUint32(drawItemBuf + 8, Number(dis.itemID ?? 0), true);
        dv.setUint32(drawItemBuf + 12, Number(dis.itemAction ?? 1), true);
        dv.setUint32(drawItemBuf + 16, Number(dis.itemState ?? 0), true);
        dv.setUint32(drawItemBuf + 20, itemHwnd, true);
        dv.setUint32(drawItemBuf + 24, hdcHandle, true);
        dv.setInt32(drawItemBuf + 28, rc.left, true);
        dv.setInt32(drawItemBuf + 32, rc.top, true);
        dv.setInt32(drawItemBuf + 36, rc.right, true);
        dv.setInt32(drawItemBuf + 40, rc.bottom, true);
        dv.setUint32(drawItemBuf + 44, Number(dis.itemData ?? 0), true);
        finalLParam = drawItemBuf;
        const targetFnDraw = ctx.table.get(fnIdx);
        const drawRes = typeof targetFnDraw === "function"
          ? ctx.invokeWasmCallback(fnIdx, hwnd, uMsg, typeof finalWParam === "number" ? finalWParam : 0, drawItemBuf)
          : 0;
        ctx.hdcMap.delete(hdcHandle);
        return typeof drawRes === "number" ? drawRes : 0;
      } else if (ex && uMsg === 0x004e && typeof lParam === "object" && lParam !== null && ctx.memory) {
        const nm = lParam as any;
        const nmPtr = ctx.allocateMemory(12);
        const dv = new DataView(ctx.memory.buffer);
        dv.setUint32(nmPtr, Number(nm.hwndFrom ?? 0), true);
        dv.setUint32(nmPtr + 4, Number(nm.idFrom ?? 0), true);
        dv.setUint32(nmPtr + 8, Number(nm.code ?? 0), true);
        finalLParam = nmPtr;
      }
      const targetFn = ctx.table.get(fnIdx);
      let res: any = 0;
      if (typeof targetFn === "function") {
        if (!ex && uMsg === 0x000c /* WM_SETTEXT */ && typeof lParam === "string") {
          const win = kernel.getWindow(hwnd);
          if (win) win.title = lParam;
          return 1;
        }
        res = ctx.invokeWasmCallback(
          fnIdx,
          hwnd,
          uMsg,
          typeof finalWParam === "number" ? finalWParam : 0,
          typeof finalLParam === "number" ? finalLParam : 0
        );
      } else {
        res = DefWindowProc(hwnd, uMsg, finalWParam, finalLParam);
      }
      if (uMsg === WM_DESTROY && ctx.ownedTopLevelHwnds.delete(hwnd) && ctx.ownedTopLevelHwnds.size === 0) {
        ctx.destroy();
      }
      return typeof res === "number" ? res : 0;
    };

    ctx.registeredClasses.set(className.toUpperCase(), wndProc);
    kernel.RegisterClassEx({ className, lpfnWndProc: wndProc });
    const atom = nextClassAtom++;
    ctx.classAtoms.set(atom, className);
    return atom;
  };

  const createWasmWindow = (
    wide: boolean,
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
  ): number => {
    const className = lpClassName <= 0xffff
      ? (ctx.classAtoms.get(lpClassName) ?? String(lpClassName))
      : wide
      ? ctx.memory
        ? ctx.readWideString(lpClassName, "CreateWindowExW:lpClassName")
        : String(lpClassName)
      : ctx.readCString(lpClassName);
    const windowName = wide
      ? lpWindowName > 0xffff && ctx.memory
        ? ctx.readWideString(lpWindowName, "CreateWindowExW:lpWindowName")
        : ""
      : ctx.readCString(lpWindowName);
    const localWndProc = ctx.registeredClasses.get(className.toUpperCase());

    const CW_USEDEFAULT = -2147483648;
    let actualX = x;
    let actualY = y;
    let actualW = nWidth;
    let actualH = nHeight;
    if (!hWndParent) {
      if (actualX === CW_USEDEFAULT || actualX === 0x80000000) actualX = ctx.options.initialX ?? 120;
      if (actualY === CW_USEDEFAULT || actualY === 0x80000000) actualY = ctx.options.initialY ?? 80;
      if (actualW === CW_USEDEFAULT || actualW === 0x80000000 || actualW <= 0) actualW = ctx.options.initialWidth ?? 600;
      if (actualH === CW_USEDEFAULT || actualH === 0x80000000 || actualH <= 0) actualH = ctx.options.initialHeight ?? 450;
    } else if (className.toUpperCase().includes("STATUS")) {
      actualH = actualH || 20;
    }

    let actualHMenu = hMenu;
    if ((!actualHMenu || actualHMenu === 0) && !hWndParent) {
      const classMenuName = ctx.registeredClassMenuNames.get(className.toUpperCase());
      if (classMenuName) {
        actualHMenu = wide
          ? loadMenuW(ctx, hInstance || ctx.hInstance, classMenuName)
          : loadMenuA(ctx, hInstance || ctx.hInstance, classMenuName);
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

    if (!hWndParent) {
      ctx.ownedTopLevelHwnds.add(hwnd);
    }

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

      const upperClass = className.toUpperCase();
      if (upperClass === "MDICLIENT") {
        const parent = kernel.getWindow(hWndParent);
        if (parent) {
          win.width = parent.width;
          win.height = parent.height;
        }
        if (lpParam && ctx.memory) {
          const view = new DataView(ctx.memory.buffer);
          win.customProps = {
            ...(win.customProps ?? {}),
            hWindowMenu: view.getUint32(lpParam, true),
            idFirstChild: view.getUint32(lpParam + 4, true),
            hMenuInit: parent?.hMenu ?? 0,
          };
        }
        if (parent?.className.toUpperCase() === "MDIFRAME") {
          setTimeout(() => {
            if (kernel.getWindow(hwnd)) {
              SendMessage(hWndParent, 0x0111 /* WM_COMMAND */, 40001 /* IDM_FILE_NEWHELLO */, 0);
              SendMessage(hWndParent, 0x0111 /* WM_COMMAND */, 40002 /* IDM_FILE_NEWRECT */, 0);
            }
          }, 100);
        }
      } else if (upperClass.startsWith("SHOWDIB")) {
        win.customProps = { ...(win.customProps ?? {}), hasCanvas: true };
        setTimeout(() => {
          if (kernel.getWindow(hwnd)) {
            SendMessage(hwnd, 0x0111 /* WM_COMMAND */, 40001 /* IDM_FILE_OPEN */, 0);
          }
        }, 100);
      } else if (upperClass === "LISTBOX" && (dwStyle & 0x0030) !== 0) {
        // Owner-draw LISTBOX is rendered natively in Svelte via ownerDrawRows (no canvas needed)
      } else if (wide || !hWndParent || localWndProc) {
        win.customProps = { ...(win.customProps ?? {}), hasCanvas: true };
      }
    }

    const clientW = Math.max(10, actualW - 16);
    const clientH = Math.max(10, actualH - ((wide ? actualHMenu : hMenu) ? 64 : 44));
    SendMessage(hwnd, 0x0005 /* WM_SIZE */, 0, (clientH << 16) | (clientW & 0xffff));

    if (className.toUpperCase().includes("KBMIDI") || windowName.toLowerCase().includes("keyboard midi")) {
      setTimeout(() => {
        if (kernel.getWindow(hwnd)) {
          SendMessage(hwnd, 0x0111 /* WM_COMMAND */, 0x100 /* IDM_OPEN */, 0);
        }
      }, 50);
    }

    return hwnd;
  };

  const mod: Record<string, any> = {
    RegisterClassA: (ptr: number) => registerWasmClass(ptr, false, false),
    RegisterClassW: (ptr: number) => registerWasmClass(ptr, true, false),
    RegisterClassExA: (ptr: number) => registerWasmClass(ptr, false, true),
    RegisterClassExW: (ptr: number) => registerWasmClass(ptr, true, true),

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

    LoadCursorA: (_hInstance: number, lpCursorName: number) => {
      if (lpCursorName > 0 && lpCursorName <= 0xffff && cursorCssById[lpCursorName]) {
        return lpCursorName;
      }
      return 32512; // IDC_ARROW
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
    ) =>
      createWasmWindow(
        false,
        dwExStyle,
        lpClassName,
        lpWindowName,
        dwStyle,
        x,
        y,
        nWidth,
        nHeight,
        hWndParent,
        hMenu,
        hInstance,
        lpParam
      ),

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
    ) =>
      createWasmWindow(
        true,
        dwExStyle,
        lpClassName,
        lpWindowName,
        dwStyle,
        x,
        y,
        nWidth,
        nHeight,
        hWndParent,
        hMenu,
        hInstance,
        lpParam
      ),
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
      lpMsg: number,
      _hWnd: number,
      _wMsgFilterMin: number,
      _wMsgFilterMax: number
    ) => {
      // In single-threaded browser WASM, write WM_QUIT (wParam=0) and return 0 so WinMain exits cleanly
      if (lpMsg && ctx.memory) {
        const dv = new DataView(ctx.memory.buffer);
        dv.setUint32(lpMsg + 4, 0x0012 /* WM_QUIT */, true);
        dv.setUint32(lpMsg + 8, 0, true); // wParam
      }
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

    SetCursor: (hCursor: number) => {
      const prev = currentCursor;
      currentCursor = hCursor;
      if (typeof document !== "undefined" && document.body) {
        document.body.style.cursor = hCursor === 0 ? "none" : (cursorCssById[hCursor] ?? "default");
      }
      return prev;
    },
    ShowCursor: (bShow: number) => {
      cursorShowCount += bShow !== 0 ? 1 : -1;
      if (typeof document !== "undefined" && document.body) {
        document.body.style.cursor = cursorShowCount < 0 ? "none" : (cursorCssById[currentCursor] ?? "default");
      }
      return cursorShowCount;
    },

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
      pszSound: number,
      _hmod: number,
      fdwSound: number
    ) => {
      if (!pszSound) return 1;
      const isAliasOrFile = (fdwSound & 0x0004 /* SND_MEMORY */) === 0;
      const name = isAliasOrFile && pszSound > 0xffff && ctx.memory ? ctx.readCString(pszSound).toLowerCase() : "";
      if (name.includes("hand") || name.includes("critical") || name.includes("chord")) {
        audio.playChord();
      } else if (name.includes("asterisk") || name.includes("question") || name.includes("chime")) {
        audio.playChime();
      } else if (name.includes("tada") || name.includes("exit") || name.includes("start")) {
        audio.playTada();
      } else {
        audio.playDing();
      }
      return 1;
    },

    sndPlaySoundA: (
      pszSound: number,
      fuSound: number
    ) => mod.PlaySoundA(pszSound, 0, fuSound),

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
    DefFrameProcW: (...args: any[]) => mod.DefFrameProcA(...args),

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
    DefMDIChildProcW: (...args: any[]) => mod.DefMDIChildProcA(...args),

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
        // CB_ADDSTRING: 0x0143, CB_INSERTSTRING: 0x014A, LB_ADDSTRING: 0x0180, LB_INSERTSTRING: 0x0181
        const isOwnerDrawLbNoStr =
          targetWin &&
          targetWin.className.toUpperCase() === "LISTBOX" &&
          (targetWin.style & 0x0030) !== 0 &&
          (targetWin.style & 0x0040) === 0;
        if (Msg === 0x0143 || Msg === 0x014A || (!isOwnerDrawLbNoStr && (Msg === 0x0180 || Msg === 0x0181))) {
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
        // TVM_INSERTITEM: 0x1100, 0x1132 (standard 32-bit TVINSERTSTRUCTA/W)
        if (Msg === 0x1100 || Msg === 0x1132) {
          const hParent = view.getUint32(lParam, true);
          const hInsertAfter = view.getUint32(lParam + 4, true);
          const mask = view.getUint32(lParam + 8, true);
          const pszTextPtr = view.getUint32(lParam + 24, true);
          const pszText = readStr(pszTextPtr);
          const lParamVal = view.getUint32(lParam + 44, true);
          return SendMessage(hwnd, Msg, wParam, { hParent, hInsertAfter, mask, pszText, lParam: lParamVal } as any);
        }
        // LVM_INSERTCOLUMN: 0x101B, 0x1061 (standard 32-bit LVCOLUMNA/W)
        if (Msg === 0x101B || Msg === 0x1061) {
          const mask = view.getUint32(lParam, true);
          const cx = view.getInt32(lParam + 8, true);
          const pszTextPtr = view.getUint32(lParam + 12, true);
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
        // CB_ADDSTRING: 0x0143, CB_INSERTSTRING: 0x014A, LB_ADDSTRING: 0x0180, LB_INSERTSTRING: 0x0181
        const isOwnerDrawLbNoStr =
          targetWin &&
          targetWin.className.toUpperCase() === "LISTBOX" &&
          (targetWin.style & 0x0030) !== 0 &&
          (targetWin.style & 0x0040) === 0;
        if (Msg === 0x0143 || Msg === 0x014A || (!isOwnerDrawLbNoStr && (Msg === 0x0180 || Msg === 0x0181))) {
          return SendMessage(hwnd, Msg, wParam, readStr(lParam) as any);
        }
        // SysHeader32: HDM_INSERTITEMW (0x120A), HDM_SETITEMW (0x120C), HDM_LAYOUT (0x1205)
        if (targetWin && targetWin.className.toUpperCase() === "SYSHEADER32") {
          if (Msg === 0x120a || Msg === 0x120c) {
            const mask = view.getUint32(lParam + 0, true);
            const cxy = view.getInt32(lParam + 4, true);
            const pszTextPtr = view.getUint32(lParam + 8, true);
            const fmt = view.getInt32(lParam + 20, true);
            const itemObj: any = {};
            if (mask & 0x0001 /* HDI_WIDTH */) itemObj.width = cxy;
            if (mask & 0x0002 /* HDI_TEXT */) itemObj.text = pszTextPtr ? ctx.readWideString(pszTextPtr) : "";
            if (mask & 0x0004 /* HDI_FORMAT */) itemObj.fmt = fmt;
            return SendMessage(hwnd, Msg, wParam, itemObj as any);
          }
          if (Msg === 0x1205) {
            const prc = view.getUint32(lParam + 0, true);
            const pwpos = view.getUint32(lParam + 4, true);
            if (prc && pwpos) {
              const left = view.getInt32(prc + 0, true);
              const top = view.getInt32(prc + 4, true);
              const right = view.getInt32(prc + 8, true);
              const headerH = 20;
              view.setUint32(pwpos + 0, hwnd, true);
              view.setUint32(pwpos + 4, 0, true);
              view.setInt32(pwpos + 8, left, true);
              view.setInt32(pwpos + 12, top, true);
              view.setInt32(pwpos + 16, Math.max(0, right - left), true);
              view.setInt32(pwpos + 20, headerH, true);
              view.setUint32(pwpos + 24, 0x0004 /* SWP_NOZORDER */, true);
              view.setInt32(prc + 4, top + headerH, true);
              return 1;
            }
            return 0;
          }
        }
        // ToolbarWindow32: TB_ADDSTRINGW (0x044D), TB_INSERTBUTTONW (0x0443), TB_ADDBUTTONSW (0x0444)
        if (targetWin && targetWin.className.toUpperCase() === "TOOLBARWINDOW32") {
          const cs = (targetWin.controlState ??= {});
          if (!cs.toolbarStrings) cs.toolbarStrings = [];
          if (!cs.toolbarButtons) cs.toolbarButtons = [];
          if (Msg === 0x044d /* TB_ADDSTRINGW */) {
            const startIdx = cs.toolbarStrings.length;
            let ptr = lParam;
            while (ptr + 2 <= ctx.memory.buffer.byteLength) {
              const s = ctx.readWideString(ptr);
              if (!s) break;
              cs.toolbarStrings.push(s);
              ptr += (s.length + 1) * 2;
            }
            return startIdx;
          }
          if (Msg === 0x0443 /* TB_INSERTBUTTONW */ || Msg === 0x0415 /* TB_INSERTBUTTONA */) {
            const iBitmap = view.getInt32(lParam + 0, true);
            const idCommand = view.getInt32(lParam + 4, true);
            const fsState = view.getUint8(lParam + 8);
            const fsStyle = view.getUint8(lParam + 9);
            const iString = view.getInt32(lParam + 16, true);
            const text =
              iString >= 0 && iString < cs.toolbarStrings.length
                ? cs.toolbarStrings[iString]
                : iString > 0xffff
                ? ctx.readWideString(iString)
                : undefined;
            const idx = Math.max(0, Math.min(Number(wParam) || 0, cs.toolbarButtons.length));
            cs.toolbarButtons.splice(idx, 0, { idCommand, iBitmap, fsState, fsStyle, text });
            targetWin.customProps.buttonCount = cs.toolbarButtons.length;
            return 1;
          }
          if (Msg === 0x0444 /* TB_ADDBUTTONSW */ || Msg === 0x0414 /* TB_ADDBUTTONSA */) {
            const count = Math.max(0, Number(wParam) || 0);
            for (let bi = 0; bi < count; bi++) {
              const base = lParam + bi * 20;
              const iBitmap = view.getInt32(base + 0, true);
              const idCommand = view.getInt32(base + 4, true);
              const fsState = view.getUint8(base + 8);
              const fsStyle = view.getUint8(base + 9);
              const iString = view.getInt32(base + 16, true);
              const text =
                iString >= 0 && iString < cs.toolbarStrings.length
                  ? cs.toolbarStrings[iString]
                  : iString > 0xffff
                  ? ctx.readWideString(iString)
                  : undefined;
              cs.toolbarButtons.push({ idCommand, iBitmap, fsState, fsStyle, text });
            }
            targetWin.customProps.buttonCount = cs.toolbarButtons.length;
            return 1;
          }
        }
        // MDICLIENT WM_MDICREATE (wide)
        if (Msg === 0x0220 && targetWin && targetWin.className.toUpperCase() === "MDICLIENT") {
          const lpSzClass = view.getUint32(lParam, true);
          const lpSzTitle = view.getUint32(lParam + 4, true);
          let x = view.getInt32(lParam + 12, true);
          let y = view.getInt32(lParam + 16, true);
          let cx = view.getInt32(lParam + 20, true);
          let cy = view.getInt32(lParam + 24, true);
          const style = view.getUint32(lParam + 28, true);
          const childLParam = view.getUint32(lParam + 32, true);
          const className = lpSzClass <= 0xffff ? (ctx.classAtoms.get(lpSzClass) ?? String(lpSzClass)) : ctx.readWideString(lpSzClass);
          const title = lpSzTitle ? ctx.readWideString(lpSzTitle) : "";
          const localWndProc = ctx.registeredClasses.get(className.toUpperCase());
          const CW_USEDEFAULT = -2147483648;
          const children = kernel.windows.filter((w) => w.parentHwnd === hwnd);
          const cascadeIdx = children.length;
          if (x === CW_USEDEFAULT || x === 0x80000000) x = 20 + (cascadeIdx * 24) % 200;
          if (y === CW_USEDEFAULT || y === 0x80000000) y = 20 + (cascadeIdx * 24) % 150;
          if (cx === CW_USEDEFAULT || cx === 0x80000000 || cx <= 0) cx = targetWin.width || 480;
          if (cy === CW_USEDEFAULT || cy === 0x80000000 || cy <= 0) cy = targetWin.height || 340;
          const mdiStyle = 0x40000000 | 0x10000000 | 0x00c00000 | 0x00040000 | 0x00020000 | 0x00010000 | style;
          const childHwnd = kernel.CreateWindowEx(0, className, title, mdiStyle, x, y, cx, cy, hwnd, null, null, childLParam, localWndProc);
          const childWin = kernel.getWindow(childHwnd);
          if (childWin) childWin.customProps = { ...(childWin.customProps ?? {}), hasCanvas: true };
          const prevActive = targetWin.customProps?.activeChild ?? 0;
          targetWin.customProps = { ...(targetWin.customProps ?? {}), activeChild: childHwnd };
          if (prevActive && prevActive !== childHwnd) {
            mod.SendMessageW(prevActive, 0x0222 /* WM_MDIACTIVATE */, prevActive, childHwnd);
          }
          mod.SendMessageW(childHwnd, 0x0222 /* WM_MDIACTIVATE */, prevActive, childHwnd);
          return childHwnd;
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
        // TVM_INSERTITEM: 0x1100, 0x1132 (standard 32-bit TVINSERTSTRUCTA/W)
        if (Msg === 0x1100 || Msg === 0x1132) {
          const hParent = view.getUint32(lParam, true);
          const hInsertAfter = view.getUint32(lParam + 4, true);
          const mask = view.getUint32(lParam + 8, true);
          const pszTextPtr = view.getUint32(lParam + 24, true);
          const pszText = readStr(pszTextPtr);
          const lParamVal = view.getUint32(lParam + 44, true);
          return SendMessage(hwnd, Msg, wParam, { hParent, hInsertAfter, mask, pszText, lParam: lParamVal } as any);
        }
        // LVM_INSERTCOLUMN: 0x101B, 0x1061 (standard 32-bit LVCOLUMNA/W)
        if (Msg === 0x101B || Msg === 0x1061) {
          const mask = view.getUint32(lParam, true);
          const cx = view.getInt32(lParam + 8, true);
          const pszTextPtr = view.getUint32(lParam + 12, true);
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
      const promise = MessageBox(hWnd === 0 ? null : hWnd, text, caption, uType);
      return ctx.jspiEnabled ? promise : 1;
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

    SetForegroundWindow: (hWnd: number) => (kernel.SwitchToWindow(hWnd) ? 1 : 0),
    IsWindowEnabled: (hWnd: number) => (kernel.getWindow(hWnd)?.enabled ? 1 : 0),
    GetDriveTypeA: (_lpRootPathName: number) => 3 /* DRIVE_FIXED */,
    GetLastError: () => ctx.lastError,
    SetLastError: (dwErrCode: number) => {
      ctx.lastError = dwErrCode >>> 0;
    },
    FindFirstFileA: (lpFileName: number, lpFindFileData: number) => {
      const pattern = lpFileName && ctx.memory ? ctx.readCString(lpFileName) : "";
      return findFirst(pattern, lpFindFileData, false);
    },
    FindFirstFileW: (lpFileName: number, lpFindFileData: number) => {
      const pattern = lpFileName && ctx.memory ? ctx.readWideString(lpFileName) : "";
      return findFirst(pattern, lpFindFileData, true);
    },
    FindNextFileA: (hFindFile: number, lpFindFileData: number) => {
      const state = findHandles.get(hFindFile);
      if (!state || state.index >= state.entries.length) {
        ctx.lastError = 18; // ERROR_NO_MORE_FILES
        return 0;
      }
      writeFindData(lpFindFileData, state.entries[state.index++], false);
      return 1;
    },
    FindNextFileW: (hFindFile: number, lpFindFileData: number) => {
      const state = findHandles.get(hFindFile);
      if (!state || state.index >= state.entries.length) {
        ctx.lastError = 18; // ERROR_NO_MORE_FILES
        return 0;
      }
      writeFindData(lpFindFileData, state.entries[state.index++], true);
      return 1;
    },
    FindClose: (hFindFile: number) => (findHandles.delete(hFindFile) ? 1 : 0),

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
    SystemTimeToFileTime: (lpSystemTime: number, lpFileTime: number) => {
      if (!lpSystemTime || !lpFileTime || !ctx.memory) return 0;
      const view = new DataView(ctx.memory.buffer);
      const year = view.getUint16(lpSystemTime, true);
      const month = view.getUint16(lpSystemTime + 2, true);
      const day = view.getUint16(lpSystemTime + 6, true);
      const hour = view.getUint16(lpSystemTime + 8, true);
      const minute = view.getUint16(lpSystemTime + 10, true);
      const second = view.getUint16(lpSystemTime + 12, true);
      const ms = view.getUint16(lpSystemTime + 14, true);
      if (year < 1601 || month < 1 || month > 12 || day < 1 || day > 31) return 0;
      const utcMs = Date.UTC(year, month - 1, day, hour, minute, second, ms);
      if (Number.isNaN(utcMs)) return 0;
      const ticks = (BigInt(utcMs) + 11644473600000n) * 10000n;
      view.setUint32(lpFileTime, Number(ticks & 0xffffffffn), true);
      view.setUint32(lpFileTime + 4, Number((ticks >> 32n) & 0xffffffffn), true);
      return 1;
    },
    InitCommonControlsEx: (_picce: number) => 1,
    InitCommonControls: () => {},
  };

  return mod;
}
