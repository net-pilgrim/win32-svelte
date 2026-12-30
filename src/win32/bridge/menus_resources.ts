import type { BridgeContext } from "./context";
import { kernel, DestroyWindow, MessageBox, SendMessage } from "../kernel.svelte";
import {
  LoadString as LoadStringFromBundle,
  LoadMenu as LoadMenuFromBundle,
  resolveResourceBundle,
} from "../dialog";

export function loadAccelerators(
  ctx: BridgeContext,
  hInstance: number,
  lpTableName: number,
  wide: boolean
): number {
  const nameKey =
    lpTableName > 0xffff && ctx.memory
      ? (wide ? ctx.readWideString(lpTableName) : ctx.readCString(lpTableName))
      : String(lpTableName);
  const bundle =
    ctx.options.resourceBundle ||
    resolveResourceBundle(hInstance) ||
    resolveResourceBundle(ctx.hInstance);
  const table =
    bundle?.accelerators?.[nameKey] ??
    bundle?.accelerators?.[nameKey.toUpperCase()] ??
    Object.values(bundle?.accelerators ?? {}).find(
      (t) => String(t.id) === nameKey || t.name?.toUpperCase() === nameKey.toUpperCase()
    );
  return ctx.accelMap.allocate(table?.items ?? []);
}

export function translateAccelerator(
  ctx: BridgeContext,
  hWnd: number,
  hAccTable: number,
  lpMsg: number
): number {
  if (!ctx.memory || !lpMsg || !hAccTable) return 0;
  const items = ctx.accelMap.get(hAccTable);
  if (!Array.isArray(items) || items.length === 0) return 0;
  const view = new DataView(ctx.memory.buffer);
  const msg = view.getUint32(lpMsg + 4, true);
  if (msg !== 0x0100 /* WM_KEYDOWN */ && msg !== 0x0104 /* WM_SYSKEYDOWN */ && msg !== 0x0102 /* WM_CHAR */) {
    return 0;
  }
  const key = view.getUint32(lpMsg + 8, true);
  const ctrlDown = ((ctx.keyStates.get(0x11 /* VK_CONTROL */) ?? 0) & 0x8000) !== 0;
  const shiftDown = ((ctx.keyStates.get(0x10 /* VK_SHIFT */) ?? 0) & 0x8000) !== 0;
  const altDown = ((ctx.keyStates.get(0x12 /* VK_MENU */) ?? 0) & 0x8000) !== 0 || msg === 0x0104;

  for (const item of items) {
    const isVirt = (item.flags & 0x01 /* FVIRTKEY */) !== 0;
    const reqShift = (item.flags & 0x04 /* FSHIFT */) !== 0;
    const reqCtrl = (item.flags & 0x08 /* FCONTROL */) !== 0;
    const reqAlt = (item.flags & 0x10 /* FALT */) !== 0;
    const targetCode =
      typeof item.event === "number"
        ? item.event
        : item.event.length === 1
          ? item.event.toUpperCase().charCodeAt(0)
          : 0;
    if (isVirt) {
      if (msg === 0x0102) continue;
      if (key === targetCode && ctrlDown === reqCtrl && shiftDown === reqShift && altDown === reqAlt) {
        SendMessage(hWnd, 0x0111 /* WM_COMMAND */, (1 << 16) | (item.id & 0xffff), 0);
        return 1;
      }
    } else if (msg === 0x0102 && key === (typeof item.event === "number" ? item.event : item.event.charCodeAt(0))) {
      SendMessage(hWnd, 0x0111 /* WM_COMMAND */, (1 << 16) | (item.id & 0xffff), 0);
      return 1;
    }
  }
  return 0;
}

export function loadMenuA(ctx: BridgeContext, hInstance: number, lpMenuName: any): number {
  let nameStr = "";
  if (typeof lpMenuName === "string") {
    nameStr = lpMenuName.toUpperCase();
  } else if (typeof lpMenuName === "number") {
    nameStr =
      lpMenuName > 0xffff && ctx.memory
        ? ctx.readCString(lpMenuName).toUpperCase()
        : String(lpMenuName).toUpperCase();
  }

  const bundle =
    ctx.options.resourceBundle ||
    resolveResourceBundle(hInstance) ||
    resolveResourceBundle(ctx.hInstance);

  const bundleMenu = LoadMenuFromBundle(bundle, nameStr);
  if (bundleMenu) {
    return bundleMenu;
  }

  if (nameStr === "MDIMENUINIT") {
    const hMenu = kernel.CreateMenu();
    const hSubFile = kernel.CreatePopupMenu();
    kernel.AppendMenu(hSubFile, 0, 40001 /* IDM_FILE_NEWHELLO */, "New &Hello");
    kernel.AppendMenu(hSubFile, 0, 40002 /* IDM_FILE_NEWRECT */, "New &Rectangle");
    kernel.AppendMenu(hSubFile, 0x0800 /* MF_SEPARATOR */, 0, "");
    kernel.AppendMenu(hSubFile, 0, 40003 /* IDM_APP_EXIT */, "E&xit");
    kernel.AppendMenu(hMenu, 0x0010 /* MF_POPUP */, hSubFile, "&File");
    return hMenu;
  }

  if (nameStr === "MDIMENUHELLO") {
    const hMenu = kernel.CreateMenu();
    const hSubFile = kernel.CreatePopupMenu();
    kernel.AppendMenu(hSubFile, 0, 40001, "New &Hello");
    kernel.AppendMenu(hSubFile, 0, 40002, "New &Rectangle");
    kernel.AppendMenu(hSubFile, 0, 40004 /* IDM_FILE_CLOSE */, "&Close");
    kernel.AppendMenu(hSubFile, 0x0800, 0, "");
    kernel.AppendMenu(hSubFile, 0, 40003, "E&xit");
    kernel.AppendMenu(hMenu, 0x0010, hSubFile, "&File");

    const hSubColor = kernel.CreatePopupMenu();
    kernel.AppendMenu(hSubColor, 0x0008 /* MF_CHECKED */, 40005 /* IDM_COLOR_BLACK */, "&Black");
    kernel.AppendMenu(hSubColor, 0, 40006 /* IDM_COLOR_RED */, "&Red");
    kernel.AppendMenu(hSubColor, 0, 40007 /* IDM_COLOR_GREEN */, "&Green");
    kernel.AppendMenu(hSubColor, 0, 40008 /* IDM_COLOR_BLUE */, "B&lue");
    kernel.AppendMenu(hSubColor, 0, 40009 /* IDM_COLOR_WHITE */, "&White");
    kernel.AppendMenu(hMenu, 0x0010, hSubColor, "&Color");

    const hSubWindow = kernel.CreatePopupMenu();
    kernel.AppendMenu(hSubWindow, 0, 40010 /* IDM_WINDOW_CASCADE */, "&Cascade\tShift+F5");
    kernel.AppendMenu(hSubWindow, 0, 40011 /* IDM_WINDOW_TILE */, "&Tile\tShift+F4");
    kernel.AppendMenu(hSubWindow, 0, 40012 /* IDM_WINDOW_ARRANGE */, "Arrange &Icons");
    kernel.AppendMenu(hSubWindow, 0, 40013 /* IDM_WINDOW_CLOSEALL */, "Close &All");
    kernel.AppendMenu(hMenu, 0x0010, hSubWindow, "&Window");
    return hMenu;
  }

  if (nameStr === "MDIMENURECT") {
    const hMenu = kernel.CreateMenu();
    const hSubFile = kernel.CreatePopupMenu();
    kernel.AppendMenu(hSubFile, 0, 40001, "New &Hello");
    kernel.AppendMenu(hSubFile, 0, 40002, "New &Rectangle");
    kernel.AppendMenu(hSubFile, 0, 40004, "&Close");
    kernel.AppendMenu(hSubFile, 0x0800, 0, "");
    kernel.AppendMenu(hSubFile, 0, 40003, "E&xit");
    kernel.AppendMenu(hMenu, 0x0010, hSubFile, "&File");

    const hSubWindow = kernel.CreatePopupMenu();
    kernel.AppendMenu(hSubWindow, 0, 40010, "&Cascade\tShift+F5");
    kernel.AppendMenu(hSubWindow, 0, 40011, "&Tile\tShift+F4");
    kernel.AppendMenu(hSubWindow, 0, 40012, "Arrange &Icons");
    kernel.AppendMenu(hSubWindow, 0, 40013, "Close &All");
    kernel.AppendMenu(hMenu, 0x0010, hSubWindow, "&Window");
    return hMenu;
  }

  if (nameStr.startsWith("SHOWDIB")) {
    const hMenu = kernel.CreateMenu();
    const hSubFile = kernel.CreatePopupMenu();
    kernel.AppendMenu(hSubFile, 0, 40001 /* IDM_FILE_OPEN */, "&Open...");
    kernel.AppendMenu(hSubFile, 0, 40002 /* IDM_FILE_SAVE */, "&Save...");
    kernel.AppendMenu(hMenu, 0x0010 /* MF_POPUP */, hSubFile, "&File");
    return hMenu;
  }

  if (nameStr === "MENUDEMO") {
    const hMenu = kernel.CreateMenu();

    const hSubFile = kernel.CreatePopupMenu();
    kernel.AppendMenu(hSubFile, 0, 40001 /* IDM_FILE_NEW */, "&New");
    kernel.AppendMenu(hSubFile, 0, 40002 /* IDM_FILE_OPEN */, "&Open");
    kernel.AppendMenu(hSubFile, 0, 40003 /* IDM_FILE_SAVE */, "&Save");
    kernel.AppendMenu(hSubFile, 0, 40004 /* IDM_FILE_SAVE_AS */, "Save &As...");
    kernel.AppendMenu(hSubFile, 0x0800 /* MF_SEPARATOR */, 0, "");
    kernel.AppendMenu(hSubFile, 0, 40005 /* IDM_APP_EXIT */, "E&xit");
    kernel.AppendMenu(hMenu, 0x0010 /* MF_POPUP */, hSubFile, "&File");

    const hSubEdit = kernel.CreatePopupMenu();
    kernel.AppendMenu(hSubEdit, 0, 40006 /* IDM_EDIT_UNDO */, "&Undo");
    kernel.AppendMenu(hSubEdit, 0x0800 /* MF_SEPARATOR */, 0, "");
    kernel.AppendMenu(hSubEdit, 0, 40007 /* IDM_EDIT_CUT */, "C&ut");
    kernel.AppendMenu(hSubEdit, 0, 40008 /* IDM_EDIT_COPY */, "&Copy");
    kernel.AppendMenu(hSubEdit, 0, 40009 /* IDM_EDIT_PASTE */, "&Paste");
    kernel.AppendMenu(hSubEdit, 0, 40010 /* IDM_EDIT_CLEAR */, "De&lete");
    kernel.AppendMenu(hMenu, 0x0010 /* MF_POPUP */, hSubEdit, "&Edit");

    const hSubBkgnd = kernel.CreatePopupMenu();
    kernel.AppendMenu(hSubBkgnd, 0x0008 /* MF_CHECKED */, 40011 /* IDM_BKGND_WHITE */, "&White");
    kernel.AppendMenu(hSubBkgnd, 0, 40012 /* IDM_BKGND_LTGRAY */, "&Light Gray");
    kernel.AppendMenu(hSubBkgnd, 0, 40013 /* IDM_BKGND_GRAY */, "&Gray");
    kernel.AppendMenu(hSubBkgnd, 0, 40014 /* IDM_BKGND_DKGRAY */, "&Dark Gray");
    kernel.AppendMenu(hSubBkgnd, 0, 40015 /* IDM_BKGND_BLACK */, "&Black");
    kernel.AppendMenu(hMenu, 0x0010 /* MF_POPUP */, hSubBkgnd, "&Background");

    const hSubTimer = kernel.CreatePopupMenu();
    kernel.AppendMenu(hSubTimer, 0, 40016 /* IDM_TIMER_START */, "&Start");
    kernel.AppendMenu(hSubTimer, 0x0001 /* MF_GRAYED */, 40017 /* IDM_TIMER_STOP */, "S&top");
    kernel.AppendMenu(hMenu, 0x0010 /* MF_POPUP */, hSubTimer, "&Timer");

    const hSubHelp = kernel.CreatePopupMenu();
    kernel.AppendMenu(hSubHelp, 0, 40018 /* IDM_APP_HELP */, "&Help...");
    kernel.AppendMenu(hSubHelp, 0, 40019 /* IDM_APP_ABOUT */, "&About MenuDemo...");
    kernel.AppendMenu(hMenu, 0x0010 /* MF_POPUP */, hSubHelp, "&Help");

    return hMenu;
  }

  if (nameStr === "POPMENU") {
    const hMenu = kernel.CreateMenu();
    const hSubMyMenu = kernel.CreatePopupMenu();

    const hSubFile = kernel.CreatePopupMenu();
    kernel.AppendMenu(hSubFile, 0, 40001, "&New");
    kernel.AppendMenu(hSubFile, 0, 40002, "&Open");
    kernel.AppendMenu(hSubFile, 0, 40003, "&Save");
    kernel.AppendMenu(hSubFile, 0, 40004, "Save &As");
    kernel.AppendMenu(hSubFile, 0x0800, 0, "");
    kernel.AppendMenu(hSubFile, 0, 40005, "E&xit");
    kernel.AppendMenu(hSubMyMenu, 0x0010, hSubFile, "&File");

    const hSubEdit = kernel.CreatePopupMenu();
    kernel.AppendMenu(hSubEdit, 0, 40006, "&Undo");
    kernel.AppendMenu(hSubEdit, 0x0800, 0, "");
    kernel.AppendMenu(hSubEdit, 0, 40007, "Cu&t");
    kernel.AppendMenu(hSubEdit, 0, 40008, "&Copy");
    kernel.AppendMenu(hSubEdit, 0, 40009, "&Paste");
    kernel.AppendMenu(hSubEdit, 0, 40010, "De&lete");
    kernel.AppendMenu(hSubMyMenu, 0x0010, hSubEdit, "&Edit");

    const hSubBkgnd = kernel.CreatePopupMenu();
    kernel.AppendMenu(hSubBkgnd, 0x0008, 40011, "&White");
    kernel.AppendMenu(hSubBkgnd, 0, 40012, "&Light Gray");
    kernel.AppendMenu(hSubBkgnd, 0, 40013, "&Gray");
    kernel.AppendMenu(hSubBkgnd, 0, 40014, "&Dark Gray");
    kernel.AppendMenu(hSubBkgnd, 0, 40015, "&Black");
    kernel.AppendMenu(hSubMyMenu, 0x0010, hSubBkgnd, "&Background");

    const hSubHelp = kernel.CreatePopupMenu();
    kernel.AppendMenu(hSubHelp, 0, 40016, "&Help...");
    kernel.AppendMenu(hSubHelp, 0, 40017, "&About PopMenu...");
    kernel.AppendMenu(hSubMyMenu, 0x0010, hSubHelp, "&Help");

    kernel.AppendMenu(hMenu, 0x0010, hSubMyMenu, "MyMenu");
    return hMenu;
  }

  if (nameStr === "POPPAD2") {
    const hMenu = kernel.CreateMenu();

    const hSubFile = kernel.CreatePopupMenu();
    kernel.AppendMenu(hSubFile, 0, 40001, "&New");
    kernel.AppendMenu(hSubFile, 0, 40002, "&Open...");
    kernel.AppendMenu(hSubFile, 0, 40003, "&Save");
    kernel.AppendMenu(hSubFile, 0, 40004, "Save &As...");
    kernel.AppendMenu(hSubFile, 0x0800, 0, "");
    kernel.AppendMenu(hSubFile, 0, 40005, "&Print");
    kernel.AppendMenu(hSubFile, 0x0800, 0, "");
    kernel.AppendMenu(hSubFile, 0, 40006, "E&xit");
    kernel.AppendMenu(hMenu, 0x0010, hSubFile, "&File");

    const hSubEdit = kernel.CreatePopupMenu();
    kernel.AppendMenu(hSubEdit, 0, 40007, "&Undo\tCtrl+Z");
    kernel.AppendMenu(hSubEdit, 0x0800, 0, "");
    kernel.AppendMenu(hSubEdit, 0, 40008, "Cu&t\tCtrl+X");
    kernel.AppendMenu(hSubEdit, 0, 40009, "&Copy\tCtrl+C");
    kernel.AppendMenu(hSubEdit, 0, 40010, "&Paste\tCtrl+V");
    kernel.AppendMenu(hSubEdit, 0, 40011, "De&lete\tDel");
    kernel.AppendMenu(hSubEdit, 0x0800, 0, "");
    kernel.AppendMenu(hSubEdit, 0, 40012, "&Select All");
    kernel.AppendMenu(hMenu, 0x0010, hSubEdit, "&Edit");

    const hSubHelp = kernel.CreatePopupMenu();
    kernel.AppendMenu(hSubHelp, 0, 40013, "&Help...");
    kernel.AppendMenu(hSubHelp, 0, 40014, "&About PopPad2...");
    kernel.AppendMenu(hMenu, 0x0010, hSubHelp, "&Help");

    return hMenu;
  }

  return kernel.CreateMenu();
}

export function loadMenuW(ctx: BridgeContext, hInstance: number, lpMenuName: any): number {
  let nameStr = "";
  if (typeof lpMenuName === "string") {
    nameStr = lpMenuName.toUpperCase();
  } else if (typeof lpMenuName === "number") {
    nameStr =
      lpMenuName > 0xffff && ctx.memory
        ? ctx.readWideString(lpMenuName).toUpperCase()
        : String(lpMenuName).toUpperCase();
  }

  const bundle =
    ctx.options.resourceBundle ||
    resolveResourceBundle(hInstance) ||
    resolveResourceBundle(ctx.hInstance);

  const bundleMenu = LoadMenuFromBundle(bundle, nameStr);
  if (bundleMenu) {
    return bundleMenu;
  }
  return loadMenuA(ctx, hInstance, nameStr);
}

export function menusResourcesApis(ctx: BridgeContext) {
  const mod: any = {
    // --- Chapter 10: Menus, Accelerators & Resources ---
    DestroyWindow: (hWnd: number) => (DestroyWindow(hWnd) ? 1 : 0),

    CreateMenu: () => kernel.CreateMenu(),
    CreatePopupMenu: () => kernel.CreatePopupMenu(),

    AppendMenuA: (
      hMenu: number,
      uFlags: number,
      uIDNewItem: number,
      lpNewItem: number
    ) => {
      const MF_BITMAP = 0x00000004;
      let text = "";
      if (!(uFlags & MF_BITMAP) && lpNewItem && ctx.memory) {
        text = ctx.readCString(lpNewItem);
      }
      return kernel.AppendMenu(hMenu, uFlags, uIDNewItem, text) ? 1 : 0;
    },
    AppendMenuW: (
      hMenu: number,
      uFlags: number,
      uIDNewItem: number,
      lpNewItem: number
    ) => {
      const MF_BITMAP = 0x00000004;
      let text = "";
      if (!(uFlags & MF_BITMAP) && lpNewItem && ctx.memory) {
        text = ctx.readWideString(lpNewItem);
      }
      return kernel.AppendMenu(hMenu, uFlags, uIDNewItem, text) ? 1 : 0;
    },
    AppendMenu: (...args: any[]) => mod.AppendMenuA(...args),

    InsertMenuA: (
      hMenu: number,
      uPosition: number,
      uFlags: number,
      uIDNewItem: number,
      lpNewItem: number
    ) => {
      const MF_BITMAP = 0x00000004;
      let text = "";
      if (!(uFlags & MF_BITMAP) && lpNewItem && ctx.memory) {
        text = ctx.readCString(lpNewItem);
      }
      return kernel.InsertMenu(hMenu, uPosition, uFlags, uIDNewItem, text) ? 1 : 0;
    },
    InsertMenuW: (
      hMenu: number,
      uPosition: number,
      uFlags: number,
      uIDNewItem: number,
      lpNewItem: number
    ) => {
      const MF_BITMAP = 0x00000004;
      let text = "";
      if (!(uFlags & MF_BITMAP) && lpNewItem && ctx.memory) {
        text = ctx.readWideString(lpNewItem);
      }
      return kernel.InsertMenu(hMenu, uPosition, uFlags, uIDNewItem, text) ? 1 : 0;
    },
    InsertMenu: (...args: any[]) => mod.InsertMenuA(...args),

    ModifyMenuA: (
      hMenu: number,
      uPosition: number,
      uFlags: number,
      uIDNewItem: number,
      lpItem: number
    ) => {
      const MF_BITMAP = 0x00000004;
      let text = "";
      if (!(uFlags & MF_BITMAP) && lpItem && ctx.memory) {
        text = ctx.readCString(lpItem);
      }
      return kernel.ModifyMenu(hMenu, uPosition, uFlags, uIDNewItem, text) ? 1 : 0;
    },
    ModifyMenuW: (
      hMenu: number,
      uPosition: number,
      uFlags: number,
      uIDNewItem: number,
      lpItem: number
    ) => {
      const MF_BITMAP = 0x00000004;
      let text = "";
      if (!(uFlags & MF_BITMAP) && lpItem && ctx.memory) {
        text = ctx.readWideString(lpItem);
      }
      return kernel.ModifyMenu(hMenu, uPosition, uFlags, uIDNewItem, text) ? 1 : 0;
    },
    ModifyMenu: (...args: any[]) => mod.ModifyMenuA(...args),

    DeleteMenu: (hMenu: number, uPosition: number, uFlags: number) =>
      kernel.DeleteMenu(hMenu, uPosition, uFlags) ? 1 : 0,
    DestroyMenu: (hMenu: number) => (kernel.DestroyMenu(hMenu) ? 1 : 0),

    SetMenu: (hWnd: number, hMenu: number) => {
      kernel.SetMenu(hWnd, hMenu);
      return 1;
    },
    GetMenu: (hWnd: number) => kernel.GetMenu(hWnd) ?? 0,
    GetSubMenu: (hMenu: number, nPos: number) => {
      const rec = kernel.GetMenuRecord(hMenu);
      if (!rec || !rec.items || nPos < 0 || nPos >= rec.items.length) {
        return ++ctx.nextGdiHandle;
      }
      return rec.items[nPos]?.hSubMenu ?? ++ctx.nextGdiHandle;
    },
    GetSystemMenu: (_hWnd: number, _bRevert: number) => ++ctx.nextGdiHandle,

    TrackPopupMenu: (
      _hMenu: number,
      _uFlags: number,
      _x: number,
      _y: number,
      _nReserved: number,
      _hWnd: number,
      _prcRect: number
    ) => 1,

    EnableMenuItem: (hMenu: number, uIDEnableItem: number, uEnable: number) => {
      kernel.EnableMenuItem(hMenu, uIDEnableItem, uEnable);
      return 1;
    },
    CheckMenuItem: (hMenu: number, uIDCheckItem: number, uCheck: number) => {
      kernel.CheckMenuItem(hMenu, uIDCheckItem, uCheck);
      return 1;
    },

    LoadMenuA: (hInstance: number, lpMenuName: any) => loadMenuA(ctx, hInstance, lpMenuName),
    LoadMenu: (...args: any[]) => mod.LoadMenuA(...args),
    LoadMenuW: (hInstance: number, lpMenuName: any) => loadMenuW(ctx, hInstance, lpMenuName),

    CheckMenuRadioItem: (
      hMenu: number,
      first: number,
      last: number,
      check: number,
      _flags: number
    ) => {
      for (let id = first; id <= last; id++) {
        kernel.CheckMenuItem(hMenu, id, id === check ? 8 /* MF_CHECKED */ : 0);
      }
      return 1;
    },

    ShellAboutW: (hWnd: number, szApp: number, szOtherStuff: number, _hIcon: number) => {
      const app = szApp > 0xffff && ctx.memory ? ctx.readWideString(szApp) : "Clock";
      const other = szOtherStuff > 0xffff && ctx.memory ? ctx.readWideString(szOtherStuff) : "";
      return MessageBox(hWnd, `${app}\n\n${other}`, `About ${app}`, 0x0040 /* MB_ICONINFORMATION */);
    },

    MessageBoxW: (hWnd: number, lpText: number, lpCaption: number, uType: number) => {
      const text = lpText > 0xffff && ctx.memory ? ctx.readWideString(lpText) : "";
      const cap = lpCaption > 0xffff && ctx.memory ? ctx.readWideString(lpCaption) : "";
      const promise = MessageBox(hWnd === 0 ? null : hWnd, text, cap, uType);
      return ctx.jspiEnabled ? promise : 1;
    },

    LoadAcceleratorsA: (hInstance: number, lpTableName: number) =>
      loadAccelerators(ctx, hInstance, lpTableName, false),
    LoadAccelerators: (...args: any[]) => mod.LoadAcceleratorsA(...args),

    TranslateAcceleratorA: (hWnd: number, hAccTable: number, lpMsg: number) =>
      translateAccelerator(ctx, hWnd, hAccTable, lpMsg),
    TranslateAccelerator: (...args: any[]) => mod.TranslateAcceleratorA(...args),

    FindResourceA: (_hModule: number, _lpName: number, _lpType: number) => ++ctx.nextGdiHandle,
    FindResource: (...args: any[]) => mod.FindResourceA(...args),

    LoadResource: (_hModule: number, hResInfo: number) => {
      if (ctx.gdiMap.get(hResInfo)?.type === "res_block") return hResInfo;
      return ++ctx.nextGdiHandle;
    },

    LockResource: (hResData: number) => {
      const resObj = ctx.gdiMap.get(hResData);
      if (resObj?.type === "res_block") return resObj.ptr;
      if (!ctx.poePoemPtr) {
        const poem =
          "It was many and many a year ago,\n" +
          "   In a kingdom by the sea,\n" +
          "That a maiden there lived whom you may know\n" +
          "   By the name of Annabel Lee;\n" +
          "And this maiden she lived with no other thought\n" +
          "   Than to love and be loved by me.\n" +
          " \n" +
          "I was a child and she was a child\n" +
          "   In this kingdom by the sea,\n" +
          "But we loved with a love that was more than love --\n" +
          "   I and my Annabel Lee --\n" +
          "With a love that the winged seraphs of Heaven\n" +
          "   Coveted her and me.\n" +
          " \n" +
          "And this was the reason that, long ago,\n" +
          "   In this kingdom by the sea,\n" +
          "A wind blew out of a cloud, chilling\n" +
          "   My beautiful Annabel Lee;\n" +
          "So that her highborn kinsmen came\n" +
          "   And bore her away from me,\n" +
          "To shut her up in a sepulchre\n" +
          "   In this kingdom by the sea.\n" +
          " \n" +
          "The angels, not half so happy in Heaven,\n" +
          "   Went envying her and me --\n" +
          "Yes! that was the reason (as all men know,\n" +
          "   In this kingdom by the sea)\n" +
          "That the wind came out of the cloud by night,\n" +
          "   Chilling and killing my Annabel Lee.\n" +
          " \n" +
          "But our love it was stronger by far than the love\n" +
          "   Of those who were older than we --\n" +
          "   Of many far wiser than we --\n" +
          "And neither the angels in Heaven above\n" +
          "   Nor the demons down under the sea\n" +
          "Can ever dissever my soul from the soul\n" +
          "   Of the beautiful Annabel Lee:\n" +
          " \n" +
          "For the moon never beams, without bringing me dreams\n" +
          "   Of the beautiful Annabel Lee;\n" +
          "And the stars never rise, but I feel the bright eyes\n" +
          "   Of the beautiful Annabel Lee:\n" +
          "And so, all the night-tide, I lie down by the side\n" +
          "Of my darling -- my darling -- my life and my bride,\n" +
          "   In her sepulchre there by the sea --\n" +
          "   In her tomb by the sounding sea.\n" +
          " \n" +
          "                                        [May, 1849]\n" +
          "\\\n";
        const bytes = new TextEncoder().encode(poem);
        ctx.poePoemPtr = ctx.allocateMemory(bytes.length + 1);
        if (ctx.memory && ctx.poePoemPtr) {
          const u8 = new Uint8Array(ctx.memory.buffer);
          u8.set(bytes, ctx.poePoemPtr);
          u8[ctx.poePoemPtr + bytes.length] = 0;
        }
      }
      return ctx.poePoemPtr;
    },

    SizeofResource: (_hModule: number, hResInfo: number) => {
      const resObj = ctx.gdiMap.get(hResInfo);
      if (resObj?.type === "res_block") return resObj.size;
      return 1024;
    },
    FreeResource: (_hResData: number) => 1,

    LoadStringA: (
      hInstance: number,
      uID: number,
      lpBuffer: number,
      cchBufferMax: number
    ) => {
      const bundle = ctx.options.resourceBundle || resolveResourceBundle(hInstance) || resolveResourceBundle(ctx.hInstance);
      let str = LoadStringFromBundle(hInstance || ctx.hInstance || bundle, uID, bundle);
      if (!str) {
        if (uID === 1) str = "PoePoem";
        else if (uID === 2) str = "\"Annabel Lee\" by Edgar Allan Poe";
        else if (uID === 3) str = "This program requires Windows NT!";
      }
      if (str !== undefined && str !== null) {
        if (cchBufferMax === 0 && lpBuffer && ctx.memory) {
          const ptr = ctx.allocateMemory(str.length + 1);
          ctx.writeCString(ptr, str, str.length + 1);
          new DataView(ctx.memory.buffer).setUint32(lpBuffer, ptr, true);
          return str.length;
        }
        if (lpBuffer) {
          return ctx.writeCString(lpBuffer, str, cchBufferMax);
        }
      }
      return 0;
    },
    LoadStringW: (
      hInstance: number,
      uID: number,
      lpBuffer: number,
      cchBufferMax: number
    ) => {
      const bundle = ctx.options.resourceBundle || resolveResourceBundle(hInstance) || resolveResourceBundle(ctx.hInstance);
      const str = LoadStringFromBundle(hInstance || ctx.hInstance || bundle, uID, bundle);
      if (str !== undefined && str !== null) {
        if (cchBufferMax === 0 && lpBuffer && ctx.memory) {
          const ptr = ctx.allocateMemory((str.length + 1) * 2);
          ctx.writeWideString(ptr, str);
          new DataView(ctx.memory.buffer).setUint32(lpBuffer, ptr, true);
          return str.length;
        }
        if (lpBuffer) {
          return ctx.writeWideString(lpBuffer, str, cchBufferMax);
        }
      }
      return 0;
    },
    LoadString: (...args: any[]) => mod.LoadStringA(...args),

    lstrcpyW: (dst: number, src: number) => {
      if (!ctx.memory || !dst || !src) return dst;
      const str = ctx.readWideString(src);
      ctx.writeWideString(dst, str);
      return dst;
    },

    GetDateFormatW: (
      _locale: number,
      dwFlags: number,
      _lpDate: number,
      _lpFormat: number,
      lpDateStr: number,
      cchDate: number
    ) => {
      const d = new Date();
      const options: Intl.DateTimeFormatOptions = (dwFlags & 0x00000002 /* DATE_LONGDATE */)
        ? { weekday: "long", year: "numeric", month: "long", day: "numeric" }
        : { year: "numeric", month: "numeric", day: "numeric" };
      const s = d.toLocaleDateString(undefined, options);
      if (lpDateStr && cchDate > 0) {
        const written = ctx.writeWideString(lpDateStr, s, cchDate);
        return written > 0 ? written + 1 : 0;
      }
      return s.length + 1;
    },

    GetTimeFormatW: (
      _locale: number,
      dwFlags: number,
      _lpTime: number,
      _lpFormat: number,
      lpTimeStr: number,
      cchTime: number
    ) => {
      const d = new Date();
      const options: Intl.DateTimeFormatOptions = (dwFlags & 0x00000002 /* TIME_NOSECONDS */)
        ? { hour: "numeric", minute: "2-digit" }
        : { hour: "numeric", minute: "2-digit", second: "2-digit" };
      const s = d.toLocaleTimeString([], options);
      if (lpTimeStr && cchTime > 0) {
        const written = ctx.writeWideString(lpTimeStr, s, cchTime);
        return written > 0 ? written + 1 : 0;
      }
      return s.length + 1;
    },

    DrawIcon: (hdcHandle: number, x: number, y: number, _hIcon: number) => {
      const hdc = ctx.hdcMap.get(hdcHandle);
      const hdcCtx = hdc?.ctx;
      if (hdcCtx) {
        hdcCtx.save();
        hdcCtx.fillStyle = "#008080";
        hdcCtx.fillRect(x + 2, y + 2, 28, 28);
        hdcCtx.strokeStyle = "#ffffff";
        hdcCtx.strokeRect(x + 2, y + 2, 28, 28);
        hdcCtx.restore();
      }
      return 1;
    },
  };

  return mod;
}
