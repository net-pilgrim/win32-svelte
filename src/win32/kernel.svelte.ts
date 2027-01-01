import {
  WM_NULL,
  WM_CREATE,
  WM_PAINT,
  WM_DESTROY,
  WM_MOVE,
  WM_SIZE,
  WM_CLOSE,
  WM_QUIT,
  WM_COMMAND,
  WM_SETTEXT,
  WM_GETTEXT,
  WM_LBUTTONDOWN,
  WM_LBUTTONUP,
  WM_RBUTTONDOWN,
  WM_RBUTTONUP,
  WM_TIMER,
  WM_DROPFILES,
  WS_VISIBLE,
  WS_CHILD,
  WS_EX_ACCEPTFILES,
  DRAGQUERY_ALLFILES,
  SW_HIDE,
  SW_SHOW,
  SW_MINIMIZE,
  SW_MAXIMIZE,
  SW_RESTORE,
  BS_CHECKBOX,
  BS_AUTOCHECKBOX,
  BS_RADIOBUTTON,
  BS_AUTORADIOBUTTON,
  BS_GROUPBOX,
  BN_CLICKED,
  BN_RIGHTCLICK,
  BM_GETCHECK,
  BM_SETCHECK,
  BST_UNCHECKED,
  BST_CHECKED,
  CB_ADDSTRING,
  CB_SETCURSEL,
  CB_GETCURSEL,
  CB_GETLBTEXT,
  CBN_SELCHANGE,
  PBM_SETRANGE,
  PBM_SETPOS,
  PBM_STEPIT,
  TBM_GETPOS,
  TBM_SETPOS,
  TBM_SETRANGE,
  EN_CHANGE,
  IDOK,
  IDCANCEL,
  IDYES,
  IDNO,
  MB_OK,
  MB_OKCANCEL,
  MB_YESNO,
  MAKEWPARAM,
  LOWORD,
  HIWORD,
  WM_NOTIFY,
  STATUSCLASSNAME,
  WC_TABCONTROL,
  WC_TREEVIEW,
  WC_LISTVIEW,
  WC_LINK,
  SB_SETTEXT,
  SB_GETTEXT,
  SB_SETPARTS,
  TCM_GETITEMCOUNT,
  TCM_INSERTITEM,
  TCM_DELETEITEM,
  TCM_DELETEALLITEMS,
  TCM_GETCURSEL,
  TCM_SETCURSEL,
  TVM_INSERTITEM,
  TVM_DELETEITEM,
  TVM_EXPAND,
  TVM_SELECTITEM,
  TVM_GETCOUNT,
  TVI_ROOT,
  LVM_GETITEMCOUNT,
  LVM_INSERTITEM,
  LVM_DELETEITEM,
  LVM_DELETEALLITEMS,
  LVM_GETITEMTEXT,
  LVM_SETITEMTEXT,
  LVM_INSERTCOLUMN,
  LVM_SETITEMSTATE,
} from "./constants";

import { MessageBeep } from "./audio";
import { registerBuiltInClasses, getRadioGroupName } from "./builtin_classes";
import { MenuManager, type MenuHost } from "./menu_manager";
export { MenuManager, type MenuHost } from "./menu_manager";

import type {
  HWND,
  HMENU,
  HANDLE,
  UINT,
  WPARAM,
  LPARAM,
  LRESULT,
  MSG,
  WndProc,
  WNDCLASSEX,
  WindowRecord,
  MenuRecord,
  MenuItem,
  MessageBoxOptions,
  OpenFileNameOptions,
  ActiveFileDialog,
  PrintDlgOptions,
  ActivePrintDialog,
  ChooseFontOptions,
  ChooseFontResult,
  ActiveFontDialog,
  ChooseColorOptions,
  ChooseColorResult,
  ActiveColorDialog,
  Win32Theme,
  DropFileInfo,
  HDROP,
  POINT,
  RECT,
} from "./types";
import type { ResourceBundle } from "../rc/types";

export class Win32Kernel {
  private nextHwnd = 100;
  private topZIndex = 10;
  private classes = new Map<string, WNDCLASSEX>();
  private messageQueue: MSG[] = [];
  private messageQueueWaiters: Array<(msg: MSG | null) => void> = [];
  private timers = new Map<string, { timerId: number; hwnd: HWND; interval: number; intervalId: ReturnType<typeof setInterval> }>();
  private nextTimerId = 1;
  private menuManager = new MenuManager(this);
  private isFlushingQueue = false;

  // Svelte 5 reactive state
  public windows = $state<WindowRecord[]>([]);
  public menus = $state<MenuRecord[]>([]);
  public activeHwnd = $state<HWND | null>(null);
  public activeMessageBox = $state<MessageBoxOptions | null>(null);
  public activeFileDialog = $state<ActiveFileDialog | null>(null);
  public activePrintDialog = $state<ActivePrintDialog | null>(null);
  public activeFontDialog = $state<ActiveFontDialog | null>(null);
  public activeColorDialog = $state<ActiveColorDialog | null>(null);
  public theme = $state<Win32Theme>("xp-blue");
  public moduleBundles = new Map<number, ResourceBundle>();
  public cbtCreateListeners = new Set<(hwnd: HWND) => void>();

  public registerModule(hInstance: number, bundle: ResourceBundle): void {
    this.moduleBundles.set(hInstance, bundle);
  }

  public getModuleBundle(hInstance: number): ResourceBundle | undefined {
    return this.moduleBundles.get(hInstance);
  }

  public getWindowResourceBundle(hwnd: HWND): ResourceBundle | undefined {
    let curr: HWND | null = hwnd;
    while (curr !== null) {
      const win = this.getWindow(curr);
      if (!win) break;
      if (win.resourceBundle) return win.resourceBundle;
      if (win.hInstance && this.moduleBundles.has(win.hInstance)) {
        return this.moduleBundles.get(win.hInstance);
      }
      curr = win.parentHwnd ?? win.ownerHwnd ?? null;
    }
    return undefined;
  }

  public setWindowResourceBundle(hwnd: HWND, bundle: ResourceBundle): void {
    const win = this.getWindow(hwnd);
    if (win) {
      win.resourceBundle = bundle;
    }
  }

  constructor() {
    registerBuiltInClasses(this);
  }

    public getWindow(hwnd: HWND): WindowRecord | undefined {
    return this.windows.find((w) => w.hwnd === hwnd);
  }

  public RegisterClassEx(wc: WNDCLASSEX): boolean {
    this.classes.set(wc.className.toUpperCase(), wc);
    return true;
  }

  public getClassWndProc(className: string): WndProc | undefined {
    return this.classes.get(className.toUpperCase())?.lpfnWndProc;
  }

  public CreateWindowEx(
    exStyle: number,
    className: string,
    title: string,
    style: number,
    x: number,
    y: number,
    width: number,
    height: number,
    parentHwnd: HWND | null = null,
    menuId: number | null = null,
    _instance: any = null,
    param: any = null,
    wndProc?: WndProc
  ): HWND {
    const classDef = this.classes.get(className.toUpperCase());
    if (!classDef) {
      console.error(`RegisterClassEx must be called before CreateWindowEx for "${className}"`);
      return 0;
    }

    const hwnd = ++this.nextHwnd;
    const isVisible = (style & WS_VISIBLE) !== 0;
    const isChild = (style & WS_CHILD) !== 0;
    const actualParent = isChild ? parentHwnd : null;
    const ownerHwnd = isChild ? null : parentHwnd;

    const parentWin =
      actualParent !== null
        ? this.getWindow(actualParent)
        : ownerHwnd !== null
        ? this.getWindow(ownerHwnd)
        : undefined;

    const resolvedInstance =
      (typeof _instance === "number" ? _instance : undefined) ?? parentWin?.hInstance;

    const resolvedBundle =
      (typeof _instance === "object" && _instance && "menus" in _instance
        ? (_instance as ResourceBundle)
        : undefined) ??
      (resolvedInstance ? this.moduleBundles.get(resolvedInstance) : undefined) ??
      parentWin?.resourceBundle;

    // Keep newly opened top-level windows reachable on narrow mobile viewports
    let initialX = x;
    let initialY = y;
    if (actualParent === null && typeof window !== "undefined" && window.innerWidth > 0 && window.innerWidth < 768) {
      const maxX = Math.max(4, window.innerWidth - Math.min(width, window.innerWidth - 8));
      const maxY = Math.max(4, (window.innerHeight - 36) - Math.min(height, window.innerHeight - 44));
      initialX = Math.max(4, Math.min(initialX, maxX));
      initialY = Math.max(4, Math.min(initialY, maxY));
    }

    const record: WindowRecord = {
      hwnd,
      parentHwnd: actualParent,
      ownerHwnd,
      hInstance: resolvedInstance,
      resourceBundle: resolvedBundle,
      className,
      wndProc: wndProc ?? classDef.lpfnWndProc,
      title,
      x: initialX,
      y: initialY,
      width,
      height,
      style,
      exStyle,
      menuId,
      hMenu: isChild ? null : (menuId ?? null),
      visible: isVisible,
      minimized: false,
      maximized: false,
      enabled: true,
      zIndex: ++this.topZIndex,
      controlState: {
        isPressed: false,
        value:
          className.toUpperCase() === "EDIT" ||
          className.toUpperCase() === "MONACO_EDIT" ||
          className.toUpperCase() === "MONACO"
            ? title
            : "",
      },
      customProps: (param && typeof param === "object" && !Array.isArray(param)) ? { ...param } : {},
    };

    this.windows.push(record);

    if (actualParent === null) {
      this.activeHwnd = hwnd;
    }

    for (const listener of [...this.cbtCreateListeners]) {
      listener(hwnd);
    }

    // WM_CREATE message (synchronous)
    const createStruct = {
      lpCreateParams: param,
      hwndParent: parentHwnd,
      cy: height,
      cx: width,
      y,
      x,
      style,
      lpszName: title,
      lpszClass: className,
      dwExStyle: exStyle,
    };

    this.SendMessage(hwnd, 0x0081 /* WM_NCCREATE */, 0, createStruct as any);

    const res = this.SendMessage(hwnd, WM_CREATE, 0, createStruct as any);
    if (res === -1) {
      this.DestroyWindow(hwnd);
      return 0;
    }

    const clientW = isChild ? width : Math.max(0, width - 16);
    const clientH = isChild ? height : Math.max(0, height - (menuId ? 64 : 44));
    this.SendMessage(hwnd, WM_SIZE, 0, (clientH << 16) | (clientW & 0xffff));

    return hwnd;
  }

  public ShowWindow(hwnd: HWND, nCmdShow: number): boolean {
    const win = this.getWindow(hwnd);
    if (!win) return false;

    switch (nCmdShow) {
      case SW_HIDE:
        win.visible = false;
        break;
      case SW_SHOW:
      case 1: // SW_SHOWNORMAL
        win.visible = true;
        win.minimized = false;
        this.BringToFront(hwnd);
        break;
      case SW_MINIMIZE:
        win.minimized = true;
        break;
      case SW_MAXIMIZE:
        win.maximized = true;
        win.minimized = false;
        this.BringToFront(hwnd);
        break;
      case SW_RESTORE:
        win.minimized = false;
        win.maximized = false;
        this.BringToFront(hwnd);
        break;
    }
    return true;
  }

  public BringToFront(hwnd: HWND) {
    const win = this.getWindow(hwnd);
    if (!win || win.parentHwnd !== null || !win.enabled) return;
    win.zIndex = ++this.topZIndex;
    this.activeHwnd = hwnd;
  }

  public FindWindow(className?: string | null, windowName?: string | null): HWND | null {
    const win = this.windows.find((w) => {
      if (w.parentHwnd !== null) return false;
      if (className && w.className !== className) return false;
      if (windowName && w.title !== windowName) return false;
      return true;
    });
    return win ? win.hwnd : null;
  }

  public FindWindowByAppId(appId: string): HWND | null {
    const win = this.windows.find(
      (w) => w.parentHwnd === null && (w.appId === appId || w.className === appId)
    );
    return win ? win.hwnd : null;
  }

  public SwitchToWindow(hwnd: HWND): boolean {
    const win = this.getWindow(hwnd);
    if (!win) return false;
    win.visible = true;
    if (win.minimized) {
      win.minimized = false;
    }
    this.BringToFront(hwnd);
    this.activeHwnd = hwnd;
    return true;
  }

  public EnableWindow(hwnd: HWND, enable: boolean): boolean {
    const win = this.getWindow(hwnd);
    if (!win) return false;
    const wasEnabled = win.enabled;
    win.enabled = enable;
    return wasEnabled;
  }

  public DestroyWindow(hwnd: HWND): boolean {
    const win = this.getWindow(hwnd);
    if (!win) return false;

    // Win32 order: send WM_DESTROY to parent before destroying children, then WM_NCDESTROY.
    this.SendMessage(hwnd, WM_DESTROY, 0, 0);

    // Recursively destroy children
    const children = this.windows.filter((w) => w.parentHwnd === hwnd);
    for (const child of children) {
      this.DestroyWindow(child.hwnd);
    }

    this.SendMessage(hwnd, 0x0082 /* WM_NCDESTROY */, 0, 0);

    // Clean up any timers registered for this window
    for (const [key, item] of this.timers.entries()) {
      if (item.hwnd === hwnd) {
        clearInterval(item.intervalId);
        this.timers.delete(key);
      }
    }

    // Clean up pending messages in queue for this window
    this.messageQueue = this.messageQueue.filter((m) => m.hwnd !== hwnd);

    // Clean up associated menu if attached
    if (win.hMenu) {
      this.DestroyMenu(win.hMenu);
      win.hMenu = null;
    }

    // Remove window
    const idx = this.windows.findIndex((w) => w.hwnd === hwnd);
    if (idx !== -1) {
      this.windows.splice(idx, 1);
    }

    if (this.activeHwnd === hwnd) {
      const topRemaining = this.windows
        .filter((w) => w.parentHwnd === null && w.visible && !w.minimized)
        .sort((a, b) => b.zIndex - a.zIndex)[0];
      this.activeHwnd = topRemaining ? topRemaining.hwnd : null;
    }

    return true;
  }

  public reset(): void {
    for (const [_, t] of this.timers.entries()) {
      clearInterval(t.intervalId);
    }
    this.timers.clear();
    this.messageQueue = [];
    this.messageQueueWaiters = [];
    while (this.windows.length > 0) {
      this.windows.pop();
    }
    this.activeHwnd = null;
  }

  public SendMessage(
    hwnd: HWND,
    uMsg: UINT,
    wParam: WPARAM,
    lParam: LPARAM
  ): LRESULT {
    const win = this.getWindow(hwnd);
    if (!win) return 0;
    return win.wndProc(hwnd, uMsg, wParam, lParam);
  }

  private scheduleQueueFlush() {
    if (this.isFlushingQueue) return;
    this.isFlushingQueue = true;
    queueMicrotask(() => {
      this.isFlushingQueue = false;
      while (this.messageQueue.length > 0 && this.messageQueueWaiters.length === 0) {
        const msg = this.messageQueue.shift()!;
        if (msg.message === WM_QUIT) {
          continue;
        }
        this.DispatchMessage(msg);
      }
    });
  }

  public PostMessage(
    hwnd: HWND,
    message: UINT,
    wParam: WPARAM,
    lParam: LPARAM
  ): boolean {
    const msg: MSG = {
      hwnd,
      message,
      wParam,
      lParam,
      time: Date.now(),
      pt: { x: 0, y: 0 },
    };

    if (this.messageQueueWaiters.length > 0) {
      const waiter = this.messageQueueWaiters.shift()!;
      waiter(msg);
    } else {
      if (this.messageQueue.length > 500) {
        this.messageQueue.shift();
      }
      this.messageQueue.push(msg);
      this.scheduleQueueFlush();
    }

    return true;
  }

  public PostQuitMessage(exitCode: number = 0): void {
    this.PostMessage(0, WM_QUIT, exitCode, 0);
  }

  public async GetMessage(outMsg: MSG): Promise<boolean> {
    const msg = await new Promise<MSG | null>((resolve) => {
      if (this.messageQueue.length > 0) {
        resolve(this.messageQueue.shift()!);
      } else {
        this.messageQueueWaiters.push(resolve);
      }
    });

    if (!msg || msg.message === WM_QUIT) {
      return false;
    }

    Object.assign(outMsg, msg);
    return true;
  }

  public TranslateMessage(_msg: MSG): boolean {
    // In full Win32 this translates virtual keys to character messages (WM_CHAR)
    return true;
  }

  public DispatchMessage(msg: MSG): LRESULT {
    return this.SendMessage(msg.hwnd, msg.message, msg.wParam, msg.lParam);
  }

  public DefWindowProc(
    hwnd: HWND,
    uMsg: UINT,
    wParam: WPARAM,
    lParam: LPARAM
  ): LRESULT {
    switch (uMsg) {
      case WM_CLOSE:
        this.DestroyWindow(hwnd);
        return 0;
      case 0x0011: // WM_QUERYENDSESSION
      case 0x0081: // WM_NCCREATE
        return 1;
      case WM_SETTEXT: {
        const win = this.getWindow(hwnd);
        if (!win) return 0;
        win.title = String(lParam ?? "");
        return 1;
      }
    }
    return 0;
  }

  public SetWindowText(hwnd: HWND, text: string): boolean {
    this.SendMessage(hwnd, WM_SETTEXT, 0, text as any);
    return true;
  }

  public GetWindowText(hwnd: HWND): string {
    const win = this.getWindow(hwnd);
    if (!win) return "";
    const cls = win.className.toUpperCase();
    if (cls === "EDIT" || cls === "MONACO_EDIT" || cls === "MONACO") {
      return win.controlState?.value ?? "";
    }
    return win.title;
  }

  public MoveWindow(
    hwnd: HWND,
    x: number,
    y: number,
    width: number,
    height: number,
    _repaint: boolean = true
  ): boolean {
    const win = this.getWindow(hwnd);
    if (!win) return false;

    win.x = x;
    win.y = y;
    win.width = width;
    win.height = height;

    const isChild = (win.style & WS_CHILD) !== 0 || !!win.parentHwnd;
    const clientW = isChild ? width : Math.max(0, width - 16);
    const clientH = isChild ? height : Math.max(0, height - (win.hMenu ? 64 : 44));

    this.SendMessage(hwnd, 0x0047 /* WM_WINDOWPOSCHANGED */, 0, {
      hwnd,
      hwndInsertAfter: 0,
      x,
      y,
      cx: width,
      cy: height,
      flags: 0,
    } as any);
    this.SendMessage(hwnd, WM_MOVE, 0, (y << 16) | (x & 0xffff));
    this.SendMessage(hwnd, WM_SIZE, 0, (clientH << 16) | (clientW & 0xffff));
    return true;
  }

  public SetWindowLongPtr(hwnd: HWND, index: number, newLong: any): any {
    const win = this.getWindow(hwnd);
    if (!win) return 0;
    if (index === -4) {
      // GWLP_WNDPROC
      const old = win.wndProc;
      win.wndProc = newLong;
      return old;
    }
    return 0;
  }

  public SetTimer(
    hwnd: HWND,
    nIDEvent: number,
    uElapse: number,
    lpTimerFunc: any = null
  ): number {
    const id = nIDEvent || this.nextTimerId++;
    const key = `${hwnd}:${id}`;

    const existing = this.timers.get(key);
    if (existing) {
      clearInterval(existing.intervalId);
    }

    const intervalId = setInterval(() => {
      if (hwnd !== 0 && !this.getWindow(hwnd)) {
        clearInterval(intervalId);
        this.timers.delete(key);
        return;
      }
      if (typeof lpTimerFunc === "function") {
        lpTimerFunc(hwnd, WM_TIMER, id, Date.now());
      } else {
        this.PostMessage(hwnd, WM_TIMER, id, 0);
      }
    }, uElapse);

    this.timers.set(key, { timerId: id, hwnd, interval: uElapse, intervalId });
    return id;
  }

  public KillTimer(hwnd: HWND, uIDEvent: number): boolean {
    const key = `${hwnd}:${uIDEvent}`;
    const item = this.timers.get(key);
    if (item) {
      clearInterval(item.intervalId);
      this.timers.delete(key);
      return true;
    }
    return false;
  }

  public MessageBox(
    hwndOwner: HWND | null,
    text: string,
    caption: string,
    type: number = MB_OK
  ): Promise<number> {
    MessageBeep(type & 0xf0);
    return new Promise<number>((resolve) => {
      this.activeMessageBox = {
        hwndOwner,
        text,
        caption,
        type,
        resolve: (result: number) => {
          this.activeMessageBox = null;
          resolve(result);
        },
      };
    });
  }

  public GetOpenFileName(options: OpenFileNameOptions = {}): Promise<string | null> {
    return new Promise((resolve) => {
      this.activeFileDialog = {
        options: { ...options, isSave: false },
        resolve: (result) => {
          this.activeFileDialog = null;
          resolve(result);
        },
      };
    });
  }

  public GetSaveFileName(options: OpenFileNameOptions = {}): Promise<string | null> {
    return new Promise((resolve) => {
      this.activeFileDialog = {
        options: { ...options, isSave: true },
        resolve: (result) => {
          this.activeFileDialog = null;
          resolve(result);
        },
      };
    });
  }

  public ShowPrintDialog(options: PrintDlgOptions = {}): Promise<{ confirmed: boolean; printerName: string; nCopies: number } | null> {
    return new Promise((resolve) => {
      this.activePrintDialog = {
        options,
        resolve: (result) => {
          this.activePrintDialog = null;
          resolve(result);
        },
      };
    });
  }

  public ChooseFont(options: ChooseFontOptions = {}): Promise<ChooseFontResult | null> {
    return new Promise((resolve) => {
      this.activeFontDialog = {
        options,
        resolve: (result) => {
          this.activeFontDialog = null;
          resolve(result);
        },
      };
    });
  }

  public ChooseColor(options: ChooseColorOptions = {}): Promise<ChooseColorResult | null> {
    return new Promise((resolve) => {
      this.activeColorDialog = {
        options,
        resolve: (result) => {
          this.activeColorDialog = null;
          resolve(result);
        },
      };
    });
  }

  public CreateMenu(): HMENU {
    return this.menuManager.CreateMenu();
  }

  public CreatePopupMenu(): HMENU {
    return this.menuManager.CreatePopupMenu();
  }

  public GetMenuRecord(hMenu: HMENU): MenuRecord | undefined {
    return this.menuManager.GetMenuRecord(hMenu);
  }

  public DestroyMenu(hMenu: HMENU): boolean {
    return this.menuManager.DestroyMenu(hMenu);
  }

  public AppendMenu(
    hMenu: HMENU,
    uFlags: number,
    uIDNewItem: number | HMENU,
    lpNewItem: string,
    shortcut?: string
  ): boolean {
    return this.menuManager.AppendMenu(hMenu, uFlags, uIDNewItem, lpNewItem, shortcut);
  }

  public SetMenu(hwnd: HWND, hMenu: HMENU | null): boolean {
    return this.menuManager.SetMenu(hwnd, hMenu);
  }

  public GetMenu(hwnd: HWND): HMENU | null {
    return this.menuManager.GetMenu(hwnd);
  }

  public InsertMenu(
    hMenu: HMENU,
    uPosition: number,
    uFlags: number,
    uIDNewItem: number | HMENU,
    lpNewItem: string,
    shortcut?: string
  ): boolean {
    return this.menuManager.InsertMenu(hMenu, uPosition, uFlags, uIDNewItem, lpNewItem, shortcut);
  }

  public ModifyMenu(
    hMenu: HMENU,
    uPosition: number,
    uFlags: number,
    uIDNewItem: number | HMENU,
    lpNewItem: string,
    shortcut?: string
  ): boolean {
    return this.menuManager.ModifyMenu(hMenu, uPosition, uFlags, uIDNewItem, lpNewItem, shortcut);
  }

  public DeleteMenu(hMenu: HMENU, uPosition: number, uFlags: number): boolean {
    return this.menuManager.DeleteMenu(hMenu, uPosition, uFlags);
  }

  public CheckMenuItem(hMenu: HMENU, uIDCheckItem: number, uCheck: number): boolean {
    return this.menuManager.CheckMenuItem(hMenu, uIDCheckItem, uCheck);
  }

  public EnableMenuItem(hMenu: HMENU, uIDEnableItem: number, uEnable: number): boolean {
    return this.menuManager.EnableMenuItem(hMenu, uIDEnableItem, uEnable);
  }

  public GetSubMenu(hMenu: HMENU, nPos: number): HMENU | null {
    return this.menuManager.GetSubMenu(hMenu, nPos);
  }

  public GetMenuItemCount(hMenu: HMENU): number {
    return this.menuManager.GetMenuItemCount(hMenu);
  }

  public GetMenuItemID(hMenu: HMENU, nPos: number): number {
    return this.menuManager.GetMenuItemID(hMenu, nPos);
  }

  // Shell Drag & Drop (shell32)
  public DragAcceptFiles(hwnd: HWND, accept: boolean): void {
    const win = this.getWindow(hwnd);
    if (!win) return;
    if (accept) {
      win.exStyle |= WS_EX_ACCEPTFILES;
      win.customProps.acceptDropFiles = true;
    } else {
      win.exStyle &= ~WS_EX_ACCEPTFILES;
      win.customProps.acceptDropFiles = false;
    }
  }

  public DragQueryFile(hDrop: HDROP, iFile: number): number | DropFileInfo | string {
    if (!hDrop || !hDrop.files) return 0;
    if (iFile === DRAGQUERY_ALLFILES || iFile === -1) {
      return hDrop.files.length;
    }
    const file = hDrop.files[iFile];
    return file || "";
  }

  public DragQueryPoint(hDrop: HDROP, lpPoint: POINT): boolean {
    if (!hDrop || !hDrop.pt) return false;
    lpPoint.x = hDrop.pt.x;
    lpPoint.y = hDrop.pt.y;
    return true;
  }

  public DragFinish(_hDrop: HDROP): void {
    // Release resources associated with drop operation
  }

  public ShellExecute(
    _hwnd: HWND | null,
    _operation: string | null,
    file: string,
    _parameters?: string,
    _directory?: string,
    _showCmd?: number
  ): number {
    if (typeof window !== "undefined" && file) {
      window.open(file, "_blank", "noopener,noreferrer");
      return 32; // SE_ERR_SUCCESS
    }
    return 0;
  }
}

export const kernel = new Win32Kernel();

// Export convenient global-like functions to mirror Win32 C API
export const ShellExecute = (
  hwnd: HWND | null,
  operation: string | null,
  file: string,
  parameters?: string,
  directory?: string,
  showCmd?: number
) => kernel.ShellExecute(hwnd, operation, file, parameters, directory, showCmd);
export const RegisterClassEx = (wc: WNDCLASSEX) => kernel.RegisterClassEx(wc);
export const RegisterClass = (wc: WNDCLASSEX) => kernel.RegisterClassEx(wc);
export const CreateWindowEx = (
  exStyle: number,
  className: string,
  title: string,
  style: number,
  x: number,
  y: number,
  w: number,
  h: number,
  parent: HWND | null,
  menuId: number | null,
  instance: any = null,
  param: any = null,
  wndProc?: WndProc
) => kernel.CreateWindowEx(exStyle, className, title, style, x, y, w, h, parent, menuId, instance, param, wndProc);

export const CreateWindow = (
  className: string,
  title: string,
  style: number,
  x: number,
  y: number,
  w: number,
  h: number,
  parent: HWND | null = null,
  menuId: number | null = null,
  instance: any = null,
  param: any = null,
  wndProc?: WndProc
) => kernel.CreateWindowEx(0, className, title, style, x, y, w, h, parent, menuId, instance, param, wndProc);

export const ShowWindow = (hwnd: HWND, cmd: number) => kernel.ShowWindow(hwnd, cmd);
export const UpdateWindow = (hwnd: HWND): boolean => {
  SendMessage(hwnd, WM_PAINT, 0, 0);
  return true;
};
export const DestroyWindow = (hwnd: HWND) => kernel.DestroyWindow(hwnd);
export const EnableWindow = (hwnd: HWND, enable: boolean) => kernel.EnableWindow(hwnd, enable);
export const IsWindow = (hwnd: HWND): boolean => kernel.getWindow(hwnd) !== undefined;
export const GetParent = (hwnd: HWND): HWND | null => kernel.getWindow(hwnd)?.parentHwnd ?? null;
export const GetDesktopWindow = (): HWND => 0;

export { getRadioGroupName } from "./builtin_classes";

export const GetClientRect = (hwnd: HWND, rect?: RECT): RECT => {
  const win = kernel.getWindow(hwnd);
  const w = win?.width ?? 800;
  const h = win?.height ?? 600;
  const r: RECT = { left: 0, top: 0, right: w, bottom: h };
  if (rect) {
    rect.left = 0;
    rect.top = 0;
    rect.right = w;
    rect.bottom = h;
  }
  return r;
};

export const GetWindowRect = (hwnd: HWND, rect?: RECT): RECT => {
  const win = kernel.getWindow(hwnd);
  const x = win?.x ?? 0;
  const y = win?.y ?? 0;
  const w = win?.width ?? 800;
  const h = win?.height ?? 600;
  const r: RECT = { left: x, top: y, right: x + w, bottom: y + h };
  if (rect) {
    rect.left = x;
    rect.top = y;
    rect.right = x + w;
    rect.bottom = y + h;
  }
  return r;
};

export const SetWindowPos = (
  hwnd: HWND,
  _hWndInsertAfter: HWND | null,
  x: number,
  y: number,
  cx: number,
  cy: number,
  uFlags = 0
): boolean => {
  const win = kernel.getWindow(hwnd);
  if (!win) return false;
  const SWP_NOSIZE = 0x0001;
  const SWP_NOMOVE = 0x0002;
  const newX = (uFlags & SWP_NOMOVE) ? win.x : x;
  const newY = (uFlags & SWP_NOMOVE) ? win.y : y;
  const newW = (uFlags & SWP_NOSIZE) ? win.width : cx;
  const newH = (uFlags & SWP_NOSIZE) ? win.height : cy;
  kernel.MoveWindow(hwnd, newX, newY, newW, newH, true);
  return true;
};

export const AdjustWindowRectEx = (
  lpRect: RECT,
  dwStyle: number,
  bMenu: boolean | number,
  _dwExStyle: number = 0
): boolean => {
  const isChild = (dwStyle & WS_CHILD) !== 0;
  if (!isChild) {
    const borderWidth = 8;
    const borderBottom = 8;
    const topBar = bMenu ? 56 : 36;
    lpRect.left -= borderWidth;
    lpRect.right += borderWidth;
    lpRect.top -= topBar;
    lpRect.bottom += borderBottom;
  }
  return true;
};

export const AdjustWindowRect = (
  lpRect: RECT,
  dwStyle: number,
  bMenu: boolean | number
): boolean => AdjustWindowRectEx(lpRect, dwStyle, bMenu, 0);

export const GetSystemMetrics = (nIndex: number): number => {
  switch (nIndex) {
    case 0: // SM_CXSCREEN
      return (typeof window !== "undefined" && window.innerWidth) || 1024;
    case 1: // SM_CYSCREEN
      return (typeof window !== "undefined" && window.innerHeight) || 768;
    case 2: // SM_CXVSCROLL
    case 3: // SM_CYHSCROLL
      return 16;
    case 4: // SM_CYCAPTION
      return 19;
    case 5: // SM_CXBORDER
    case 6: // SM_CYBORDER
      return 1;
    case 7: // SM_CXFIXEDFRAME
    case 8: // SM_CYFIXEDFRAME
      return 3;
    case 9: // SM_CYVTHUMB
    case 10: // SM_CXHTHUMB
      return 16;
    case 11: // SM_CXICON
    case 12: // SM_CYICON
      return 32;
    case 13: // SM_CXCURSOR
    case 14: // SM_CYCURSOR
      return 32;
    case 15: // SM_CYMENU
      return 19;
    case 16: // SM_CXFULLSCREEN
      return (typeof window !== "undefined" && window.innerWidth) || 1024;
    case 17: // SM_CYFULLSCREEN
      return (typeof window !== "undefined" && window.innerHeight ? window.innerHeight - 28 : 740);
    case 19: // SM_MOUSEPRESENT
      return 1;
    case 20: // SM_CYVSCROLL
    case 21: // SM_CXHSCROLL
      return 16;
    case 23: // SM_SWAPBUTTON
      return 0;
    case 28: // SM_CXMIN
    case 29: // SM_CYMIN
      return 100;
    case 30: // SM_CXSIZE
    case 31: // SM_CYSIZE
      return 16;
    case 32: // SM_CXSIZEFRAME
    case 33: // SM_CYSIZEFRAME
      return 4;
    case 43: // SM_CMOUSEBUTTONS
      return 2;
    case 45: // SM_CXEDGE
    case 46: // SM_CYEDGE
      return 2;
    case 49: // SM_CXSMICON
    case 50: // SM_CYSMICON
      return 16;
    case 51: // SM_CYSMCAPTION
      return 15;
    case 52: // SM_CXSMSIZE
    case 53: // SM_CYSMSIZE
      return 15;
    case 54: // SM_CXMENUSIZE
    case 55: // SM_CYMENUSIZE
      return 18;
    case 59: // SM_CXMAXTRACK
      return (typeof window !== "undefined" && window.innerWidth) || 1024;
    case 60: // SM_CYMAXTRACK
      return (typeof window !== "undefined" && window.innerHeight) || 768;
    case 61: // SM_CXMAXIMIZED
      return (typeof window !== "undefined" && window.innerWidth) || 1024;
    case 62: // SM_CYMAXIMIZED
      return (typeof window !== "undefined" && window.innerHeight ? window.innerHeight - 28 : 740);
    case 80: // SM_CMONITORS
      return 1;
    case 81: // SM_SAMEDISPLAYFORMAT
      return 1;
    default:
      return 0;
  }
};
export const SendMessage = (hwnd: HWND, msg: UINT, wParam: WPARAM = 0, lParam: LPARAM = 0) =>
  kernel.SendMessage(hwnd, msg, wParam, lParam);
export const PostMessage = (hwnd: HWND, msg: UINT, wParam: WPARAM = 0, lParam: LPARAM = 0) =>
  kernel.PostMessage(hwnd, msg, wParam, lParam);
export const GetMessage = (msg: MSG) => kernel.GetMessage(msg);
export const TranslateMessage = (msg: MSG) => kernel.TranslateMessage(msg);
export const DispatchMessage = (msg: MSG) => kernel.DispatchMessage(msg);
export const PostQuitMessage = (code: number = 0) => kernel.PostQuitMessage(code);
export const DefWindowProc = (hwnd: HWND, msg: UINT, wParam: WPARAM, lParam: LPARAM) =>
  kernel.DefWindowProc(hwnd, msg, wParam, lParam);
export const SetWindowText = (hwnd: HWND, text: string) => kernel.SetWindowText(hwnd, text);
export const GetWindowText = (hwnd: HWND) => kernel.GetWindowText(hwnd);
export const MoveWindow = (hwnd: HWND, x: number, y: number, w: number, h: number, repaint = true) =>
  kernel.MoveWindow(hwnd, x, y, w, h, repaint);
export const SetTimer = (hwnd: HWND, id: number, elapse: number, func?: any) =>
  kernel.SetTimer(hwnd, id, elapse, func);
export const KillTimer = (hwnd: HWND, id: number) => kernel.KillTimer(hwnd, id);
export const MessageBox = (hwnd: HWND | null, text: string, caption: string, type?: number) =>
  kernel.MessageBox(hwnd, text, caption, type);
export const GetOpenFileName = (options?: OpenFileNameOptions) =>
  kernel.GetOpenFileName(options);
export const GetSaveFileName = (options?: OpenFileNameOptions) =>
  kernel.GetSaveFileName(options);
export const ShowPrintDialog = (options?: PrintDlgOptions) =>
  kernel.ShowPrintDialog(options);
export const ChooseFont = (options?: ChooseFontOptions) => kernel.ChooseFont(options);
export const ChooseColor = (options?: ChooseColorOptions) => kernel.ChooseColor(options);
export const SetTheme = (theme: Win32Theme) => { kernel.theme = theme; };
export const GetTheme = (): Win32Theme => kernel.theme;
export type { Win32Theme };
export { MessageBeep, audio } from "./audio";
export const CreateMenu = () => kernel.CreateMenu();
export const CreatePopupMenu = () => kernel.CreatePopupMenu();
export const DestroyMenu = (hMenu: HMENU) => kernel.DestroyMenu(hMenu);
export const AppendMenu = (
  hMenu: HMENU,
  uFlags: number,
  uIDNewItem: number | HMENU,
  lpNewItem: string,
  shortcut?: string
) => kernel.AppendMenu(hMenu, uFlags, uIDNewItem, lpNewItem, shortcut);
export const InsertMenu = (
  hMenu: HMENU,
  uPosition: number,
  uFlags: number,
  uIDNewItem: number | HMENU,
  lpNewItem: string,
  shortcut?: string
) => kernel.InsertMenu(hMenu, uPosition, uFlags, uIDNewItem, lpNewItem, shortcut);
export const ModifyMenu = (
  hMenu: HMENU,
  uPosition: number,
  uFlags: number,
  uIDNewItem: number | HMENU,
  lpNewItem: string,
  shortcut?: string
) => kernel.ModifyMenu(hMenu, uPosition, uFlags, uIDNewItem, lpNewItem, shortcut);
export const DeleteMenu = (hMenu: HMENU, uPosition: number, uFlags: number) =>
  kernel.DeleteMenu(hMenu, uPosition, uFlags);
export const SetMenu = (hwnd: HWND, hMenu: HMENU | null) => kernel.SetMenu(hwnd, hMenu);
export const GetMenu = (hwnd: HWND) => kernel.GetMenu(hwnd);
export const CheckMenuItem = (hMenu: HMENU, id: number, check: number) =>
  kernel.CheckMenuItem(hMenu, id, check);
export const EnableMenuItem = (hMenu: HMENU, id: number, enable: number) =>
  kernel.EnableMenuItem(hMenu, id, enable);
export const GetSubMenu = (hMenu: HMENU, nPos: number) => kernel.GetSubMenu(hMenu, nPos);
export const GetMenuItemCount = (hMenu: HMENU) => kernel.GetMenuItemCount(hMenu);
export const GetMenuItemID = (hMenu: HMENU, nPos: number) => kernel.GetMenuItemID(hMenu, nPos);

export function InitCommonControlsEx(_initCtrls?: any): boolean {
  return true;
}

export const DragAcceptFiles = (hwnd: HWND, accept: boolean) => kernel.DragAcceptFiles(hwnd, accept);
export const DragQueryFile = (hDrop: HDROP, iFile: number) => kernel.DragQueryFile(hDrop, iFile);
export const DragQueryPoint = (hDrop: HDROP, lpPoint: POINT) => kernel.DragQueryPoint(hDrop, lpPoint);
export const DragFinish = (hDrop: HDROP) => kernel.DragFinish(hDrop);

/**
 * Standard message loop helper:
 * while (await GetMessage(msg)) {
 *   TranslateMessage(msg);
 *   DispatchMessage(msg);
 * }
 */
export async function RunMessageLoop(): Promise<void> {
  const msg: MSG = {
    hwnd: 0,
    message: WM_NULL,
    wParam: 0,
    lParam: 0,
    time: 0,
    pt: { x: 0, y: 0 },
  };

  while (await GetMessage(msg)) {
    TranslateMessage(msg);
    DispatchMessage(msg);
  }
}

export * from "./dialog.ts";
import { vfs, Win32VFS } from "./vfs";
export { vfs, Win32VFS } from "./vfs";


// Win32 File APIs (kernel32.dll) backed by OPFS
export const CreateFile = (
  lpFileName: string,
  dwDesiredAccess?: number,
  dwShareMode?: number,
  lpSecurityAttributes?: any,
  dwCreationDisposition?: number,
  dwFlagsAndAttributes?: number,
  hTemplateFile?: any
) =>
  vfs.CreateFile(
    lpFileName,
    dwDesiredAccess,
    dwShareMode,
    lpSecurityAttributes,
    dwCreationDisposition,
    dwFlagsAndAttributes,
    hTemplateFile
  );

export const ReadFile = (hFile: HANDLE, nNumberOfBytesToRead?: number) =>
  vfs.ReadFile(hFile, nNumberOfBytesToRead);

export const WriteFile = (hFile: HANDLE, lpBuffer: Uint8Array | string) =>
  vfs.WriteFile(hFile, lpBuffer);

export const SetFilePointer = (hFile: HANDLE, lDistanceToMove: number, dwMoveMethod?: number) =>
  vfs.SetFilePointer(hFile, lDistanceToMove, dwMoveMethod);

export const GetFileSize = (hFile: HANDLE) => vfs.GetFileSize(hFile);

export const CloseHandle = (hObject: HANDLE) => vfs.CloseHandle(hObject);

export const DeleteFile = (lpFileName: string) => vfs.DeleteFile(lpFileName);

export const MoveFile = (lpExistingFileName: string, lpNewFileName: string) =>
  vfs.MoveFile(lpExistingFileName, lpNewFileName);

export const CopyFile = (lpExistingFileName: string, lpNewFileName: string, bFailIfExists?: boolean) =>
  vfs.CopyFile(lpExistingFileName, lpNewFileName, bFailIfExists);

export const CreateDirectory = (lpPathName: string) => vfs.CreateDirectory(lpPathName);

export const RemoveDirectory = (lpPathName: string, recursive?: boolean) =>
  vfs.RemoveDirectory(lpPathName, recursive);

export const GetFileAttributes = (lpFileName: string) => vfs.GetFileAttributes(lpFileName);

export const FindFirstFile = (lpFileName: string) => vfs.FindFirstFile(lpFileName);

export const FindNextFile = (hFindFile: HANDLE) => vfs.FindNextFile(hFindFile);

export const FindClose = (hFindFile: HANDLE) => vfs.FindClose(hFindFile);

export const GetLogicalDrives = () => vfs.GetLogicalDrives();

// Win32 Print Spooler APIs (winspool.drv / gdi32.dll)
import { setPrintKernelBridge } from "./print";
export * from "./print";

setPrintKernelBridge({
  CreateWindowEx,
  ShowWindow,
  DestroyWindow,
  SendMessage,
  SetWindowText,
  GetWindowText,
  MessageBox,
  RegisterClassEx,
  DefWindowProc,
  kernel,
});

// Win32 ODBC Subsystem (odbc32.dll) & Supabase Driver
export * from "./odbc";

// Win32 Windows Registry Subsystem (advapi32.dll / winreg.h)
export * from "./registry";

export function FindWindow(className?: string | null, windowName?: string | null): HWND | null {
  return kernel.FindWindow(className, windowName);
}

export function FindWindowByAppId(appId: string): HWND | null {
  return kernel.FindWindowByAppId(appId);
}

export function SwitchToWindow(hwnd: HWND): boolean {
  return kernel.SwitchToWindow(hwnd);
}

export function activateExistingApp(appId: string): HWND | null {
  const existing = kernel.FindWindowByAppId(appId) || kernel.FindWindow(appId, null);
  if (existing) {
    kernel.SwitchToWindow(existing);
    return existing;
  }
  return null;
}





