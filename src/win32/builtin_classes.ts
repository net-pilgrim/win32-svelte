import {
  WM_SIZE,
  WM_COMMAND,
  WM_SETTEXT,
  WM_GETTEXT,
  WM_LBUTTONDOWN,
  WM_LBUTTONUP,
  WM_RBUTTONDOWN,
  WM_RBUTTONUP,
  BS_CHECKBOX,
  BS_AUTOCHECKBOX,
  BS_RADIOBUTTON,
  BS_AUTORADIOBUTTON,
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
  PBM_SETRANGE,
  PBM_SETPOS,
  PBM_STEPIT,
  TBM_GETPOS,
  TBM_SETPOS,
  TBM_SETRANGE,
  EN_CHANGE,
  MAKEWPARAM,
  LOWORD,
  HIWORD,
  STATUSCLASSNAME,
  WC_TABCONTROL,
  WC_TREEVIEW,
  WC_LISTVIEW,
  WC_LINK,
  WC_MONACO,
  MCM_SETLANGUAGE,
  MCM_GETLANGUAGE,
  MCM_SETTHEME,
  MCM_GETTHEME,
  MCM_SETWORDWRAP,
  MCM_SETMINIMAP,
  MCM_SETFONTSIZE,
  MCM_SETREADONLY,
  MCM_TRIGGERACTION,
  MCM_GOTOLINE,
  MCM_FORMATDOCUMENT,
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
  LVM_DELETECOLUMN,
  LVM_SETITEMSTATE,
} from "./constants";
import type { WndProc, WindowRecord } from "./types";
import type { Win32Kernel } from "./kernel.svelte";

export function getRadioGroupName(win: WindowRecord): string {
  if (win.customProps?.groupName) return win.customProps.groupName;
  if (win.menuId !== null && win.menuId !== undefined && win.menuId > 0) {
    return `rad_grp_${win.parentHwnd}_${Math.floor(win.menuId / 10)}`;
  }
  return `rad_grp_${win.parentHwnd}`;
}

export function registerBuiltInClasses(kernel: Win32Kernel): void {
    // BUTTON window class (handles Pushbuttons, Checkboxes, Radio buttons, Groupboxes)
    kernel.RegisterClassEx({
      className: "BUTTON",
      lpfnWndProc: (hwnd, msg, wParam, lParam) => {
        const win = kernel.getWindow(hwnd);
        if (!win) return 0;

        switch (msg) {
          case WM_LBUTTONDOWN:
            if (win.controlState) {
              win.controlState.isPressed = true;
            }
            return 0;

          case WM_LBUTTONUP:
            if (win.controlState) {
              win.controlState.isPressed = false;

              const btnType = win.style & 0x0f;
              // Checkbox auto-toggle
              if (btnType === BS_AUTOCHECKBOX || btnType === BS_CHECKBOX || btnType === 5 || btnType === 6) {
                win.controlState.checked = win.controlState.checked === BST_CHECKED ? BST_UNCHECKED : BST_CHECKED;
              }

              // Radio button auto-select
              if (btnType === BS_AUTORADIOBUTTON || btnType === BS_RADIOBUTTON) {
                win.controlState.checked = BST_CHECKED;
                // Uncheck sibling radio buttons with same parent in the same group
                if (win.parentHwnd !== null) {
                  const myGroup = getRadioGroupName(win);
                  const siblings = kernel.windows.filter(
                    (w) => w.parentHwnd === win.parentHwnd &&
                           w.hwnd !== win.hwnd &&
                           w.className.toUpperCase() === "BUTTON" &&
                           ((w.style & 0x0f) === BS_AUTORADIOBUTTON || (w.style & 0x0f) === BS_RADIOBUTTON) &&
                           getRadioGroupName(w) === myGroup
                  );
                  for (const s of siblings) {
                    if (s.controlState) s.controlState.checked = BST_UNCHECKED;
                  }
                }
              }

              if (win.parentHwnd !== null) {
                const cmdWParam = MAKEWPARAM(win.menuId ?? 0, BN_CLICKED);
                kernel.SendMessage(win.parentHwnd, WM_COMMAND, cmdWParam, hwnd);
              }
            }
            return 0;

          case WM_RBUTTONDOWN:
            return 0;

          case WM_RBUTTONUP:
            if (win.parentHwnd !== null) {
              const cmdWParam = MAKEWPARAM(win.menuId ?? 0, BN_RIGHTCLICK);
              kernel.SendMessage(win.parentHwnd, WM_COMMAND, cmdWParam, hwnd);
            }
            return 0;

          case BM_GETCHECK:
            return (win.controlState?.checked ?? BST_UNCHECKED) as any;

          case BM_SETCHECK:
            if (!win.controlState) win.controlState = {};
            win.controlState.checked = wParam;
            return 0;

          case WM_SETTEXT: {
            win.title = String(lParam);
            return 1;
          }

          case WM_GETTEXT: {
            return win.title as any;
          }
        }
        return kernel.DefWindowProc(hwnd, msg, wParam, lParam);
      },
    });

    // STATIC window class
    kernel.RegisterClassEx({
      className: "STATIC",
      lpfnWndProc: (hwnd, msg, wParam, lParam) => {
        const win = kernel.getWindow(hwnd);
        if (!win) return 0;

        switch (msg) {
          case WM_SETTEXT:
            win.title = String(lParam);
            return 1;
          case WM_GETTEXT:
            return win.title as any;
        }
        return kernel.DefWindowProc(hwnd, msg, wParam, lParam);
      },
    });

    // EDIT window class
    kernel.RegisterClassEx({
      className: "EDIT",
      lpfnWndProc: (hwnd, msg, wParam, lParam) => {
        const win = kernel.getWindow(hwnd);
        if (!win) return 0;

        switch (msg) {
          case WM_SETTEXT:
            if (!win.controlState) win.controlState = {};
            win.controlState.value = String(lParam);
            return 1;

          case WM_GETTEXT:
            return (win.controlState?.value ?? "") as any;

          case WM_COMMAND:
            if (win.parentHwnd !== null) {
              const cmdWParam = MAKEWPARAM(win.menuId ?? 0, EN_CHANGE);
              kernel.SendMessage(win.parentHwnd, WM_COMMAND, cmdWParam, hwnd);
            }
            return 0;
        }
        return kernel.DefWindowProc(hwnd, msg, wParam, lParam);
      },
    });

    // COMBOBOX window class
    const comboboxProc: WndProc = (hwnd, msg, wParam, lParam) => {
      const win = kernel.getWindow(hwnd);
      if (!win) return 0;
      if (!win.controlState) {
        win.controlState = { items: [], selectedIndex: 0 };
      }
      if (!win.controlState.items) {
        win.controlState.items = [];
      }

      switch (msg) {
        case CB_ADDSTRING: {
          const str = String(lParam);
          win.controlState.items.push(str);
          return win.controlState.items.length - 1;
        }
        case CB_SETCURSEL: {
          win.controlState.selectedIndex = wParam;
          return wParam;
        }
        case CB_GETCURSEL: {
          return win.controlState.selectedIndex ?? 0;
        }
        case CB_GETLBTEXT: {
          return (win.controlState.items[wParam] ?? "") as any;
        }
      }
      return kernel.DefWindowProc(hwnd, msg, wParam, lParam);
    };
    kernel.RegisterClassEx({ className: "COMBOBOX", lpfnWndProc: comboboxProc });

    // LISTBOX window class
    const listboxProc: WndProc = (hwnd, msg, wParam, lParam) => {
      const win = kernel.getWindow(hwnd);
      if (!win) return 0;
      if (!win.controlState) {
        win.controlState = { items: [], selectedIndex: -1 };
      }
      if (!win.controlState.items) {
        win.controlState.items = [];
      }
      const cs = win.controlState as any;
      if (!Array.isArray(cs.itemData)) cs.itemData = [];
      const isOwnerDrawNoStrings = (win.style & 0x0030) !== 0 && (win.style & 0x0040) === 0;
      switch (msg) {
        case 0x0180: /* LB_ADDSTRING */ {
          const str = isOwnerDrawNoStrings ? "" : String(lParam);
          win.controlState.items.push(str);
          cs.itemData.push(isOwnerDrawNoStrings ? Number(lParam) : 0);
          return win.controlState.items.length - 1;
        }
        case 0x0181: /* LB_INSERTSTRING */ {
          const idx = wParam < 0 || wParam > win.controlState.items.length ? win.controlState.items.length : wParam;
          const str = isOwnerDrawNoStrings ? "" : String(lParam);
          win.controlState.items.splice(idx, 0, str);
          cs.itemData.splice(idx, 0, isOwnerDrawNoStrings ? Number(lParam) : 0);
          return idx;
        }
        case 0x0182: /* LB_DELETESTRING */ {
          if (wParam >= 0 && wParam < win.controlState.items.length) {
            win.controlState.items.splice(wParam, 1);
            cs.itemData.splice(wParam, 1);
            return win.controlState.items.length;
          }
          return -1;
        }
        case 0x0184: /* LB_RESETCONTENT */ {
          win.controlState.items = [];
          cs.itemData = [];
          win.controlState.selectedIndex = -1;
          return 0;
        }
        case 0x0185: /* LB_SETSEL */ {
          win.controlState.selectedIndex = wParam ? lParam : -1;
          return 0;
        }
        case 0x0186: /* LB_SETCURSEL */ {
          win.controlState.selectedIndex = wParam;
          return wParam;
        }
        case 0x0188: /* LB_GETCURSEL */ {
          return win.controlState.selectedIndex ?? -1;
        }
        case 0x0189: /* LB_GETTEXT */ {
          return (win.controlState.items[wParam] ?? "") as any;
        }
        case 0x018b: /* LB_GETCOUNT */ {
          return win.controlState.items.length;
        }
        case 0x018f: /* LB_FINDSTRING */ {
          const start = typeof wParam === "number" && wParam >= 0 ? wParam : 0;
          if (isOwnerDrawNoStrings) {
            const target = Number(lParam);
            for (let i = start; i < cs.itemData.length; i++) {
              if (cs.itemData[i] === target) return i;
            }
            for (let i = 0; i < Math.min(start, cs.itemData.length); i++) {
              if (cs.itemData[i] === target) return i;
            }
            return -1;
          }
          const needle = String(lParam ?? "").toLowerCase();
          for (let i = start; i < win.controlState.items.length; i++) {
            if (win.controlState.items[i].toLowerCase().startsWith(needle)) return i;
          }
          return -1;
        }
        case 0x0194: /* LB_SETHORIZONTALEXTENT */ {
          cs.horizontalExtent = wParam;
          return 0;
        }
        case 0x0199: /* LB_GETITEMDATA */ {
          if (wParam < 0 || wParam >= cs.itemData.length) return -1;
          return cs.itemData[wParam] ?? 0;
        }
        case 0x019a: /* LB_SETITEMDATA */ {
          if (wParam >= 0 && wParam < win.controlState.items.length) {
            cs.itemData[wParam] = Number(lParam);
            return 1;
          }
          return -1;
        }
        case 0x01a0: /* LB_SETITEMHEIGHT */ {
          cs.itemHeight = Math.max(12, Number(lParam) || 16);
          return 0;
        }
        case 0x01a1: /* LB_GETITEMHEIGHT */ {
          return cs.itemHeight ?? 16;
        }
        case 0x000f: /* WM_PAINT */ {
          if ((win.style & 0x0030) !== 0 && win.parentHwnd) {
            const itemH = cs.itemHeight ?? 16;
            const count = win.controlState.items.length;
            const rows: any[] = [];
            for (let i = 0; i < count; i++) {
              const isSelected = i === win.controlState.selectedIndex;
              const row: any = {
                index: i,
                height: itemH,
                selected: isSelected,
                lines: [],
                icons: [],
                texts: [],
                _rcTop: i * itemH,
              };
              kernel.SendMessage(win.parentHwnd, 0x002b /* WM_DRAWITEM */, win.menuId ?? 0, {
                CtlType: 2 /* ODT_LISTBOX */,
                CtlID: win.menuId ?? 0,
                itemID: i,
                itemAction: 1 /* ODA_DRAWENTIRE */,
                itemState: isSelected ? 0x0011 /* ODS_SELECTED | ODS_FOCUS */ : 0,
                hwndItem: hwnd,
                rcItem: { left: 0, top: i * itemH, right: win.width || 240, bottom: (i + 1) * itemH },
                itemData: cs.itemData[i] ?? 0,
                _recordRow: row,
              } as any);
              rows.push(row);
            }
            cs.ownerDrawRows = rows;
            return 0;
          }
          break;
        }
      }
      return kernel.DefWindowProc(hwnd, msg, wParam, lParam);
    };
    kernel.RegisterClassEx({ className: "LISTBOX", lpfnWndProc: listboxProc });

    // SysHeader32 window class
    const headerProc: WndProc = (hwnd, msg, wParam, lParam) => {
      const win = kernel.getWindow(hwnd);
      if (!win) return 0;
      const cs = (win.controlState ??= {}) as any;
      if (!Array.isArray(cs.headerColumns)) cs.headerColumns = [];
      if (msg === 0x1200 /* HDM_GETITEMCOUNT */) return cs.headerColumns.length;
      if (msg === 0x1201 || msg === 0x120a /* HDM_INSERTITEMA/W */) {
        const col =
          typeof lParam === "object" && lParam !== null
            ? { text: String(lParam.text ?? ""), width: Number(lParam.width ?? 80), fmt: Number(lParam.fmt ?? 0) }
            : { text: "", width: 80, fmt: 0 };
        const idx = Math.max(0, Math.min(Number(wParam) || 0, cs.headerColumns.length));
        cs.headerColumns.splice(idx, 0, col);
        return idx;
      }
      if (msg === 0x1204 || msg === 0x120c /* HDM_SETITEMA/W */) {
        const idx = Number(wParam);
        if (idx >= 0 && idx < cs.headerColumns.length && typeof lParam === "object" && lParam !== null) {
          const cur = cs.headerColumns[idx];
          cs.headerColumns[idx] = {
            text: lParam.text !== undefined ? String(lParam.text) : cur.text,
            width: lParam.width !== undefined ? Number(lParam.width) : cur.width,
            fmt: lParam.fmt !== undefined ? Number(lParam.fmt) : cur.fmt,
          };
          return 1;
        }
        return 0;
      }
      return kernel.DefWindowProc(hwnd, msg, wParam, lParam);
    };
    kernel.RegisterClassEx({ className: "SysHeader32", lpfnWndProc: headerProc });

    // SCROLLBAR window class
    const scrollbarProc: WndProc = (hwnd, msg, wParam, lParam) => {
      const win = kernel.getWindow(hwnd);
      if (!win) return 0;
      if (!win.controlState) {
        win.controlState = { scrollPos: 0, scrollMin: 0, scrollMax: 100 };
      }
      const cs = win.controlState;
      switch (msg) {
        case 0x00e0: /* SBM_SETPOS */ {
          cs.scrollPos = wParam;
          return wParam;
        }
        case 0x00e1: /* SBM_GETPOS */ {
          return cs.scrollPos ?? 0;
        }
        case 0x00e2: /* SBM_SETRANGE */ {
          cs.scrollMin = wParam;
          cs.scrollMax = lParam;
          return 0;
        }
      }
      return kernel.DefWindowProc(hwnd, msg, wParam, lParam);
    };
    kernel.RegisterClassEx({ className: "SCROLLBAR", lpfnWndProc: scrollbarProc });

    // PROGRESS window class (msctls_progress32)
    const progressProc: WndProc = (hwnd, msg, wParam, lParam) => {
      const win = kernel.getWindow(hwnd);
      if (!win) return 0;
      if (!win.controlState) {
        win.controlState = { progressPos: 0, rangeMin: 0, rangeMax: 100 };
      }

      switch (msg) {
        case PBM_SETPOS: {
          const old = win.controlState.progressPos ?? 0;
          win.controlState.progressPos = Math.max(0, Math.min(100, wParam));
          return old;
        }
        case PBM_SETRANGE: {
          win.controlState.rangeMin = LOWORD(lParam);
          win.controlState.rangeMax = HIWORD(lParam);
          return 0;
        }
        case PBM_STEPIT: {
          const pos = (win.controlState.progressPos ?? 0) + 10;
          win.controlState.progressPos = Math.min(100, pos);
          return win.controlState.progressPos;
        }
      }
      return kernel.DefWindowProc(hwnd, msg, wParam, lParam);
    };
    kernel.RegisterClassEx({ className: "PROGRESS", lpfnWndProc: progressProc });
    kernel.RegisterClassEx({ className: "MSCTLS_PROGRESS32", lpfnWndProc: progressProc });

    // TRACKBAR / Slider window class (msctls_trackbar32)
    const trackbarProc: WndProc = (hwnd, msg, wParam, lParam) => {
      const win = kernel.getWindow(hwnd);
      if (!win) return 0;
      if (!win.controlState) {
        win.controlState = { progressPos: 50, rangeMin: 0, rangeMax: 100 };
      }

      switch (msg) {
        case TBM_SETPOS: {
          win.controlState.progressPos = lParam;
          return 0;
        }
        case TBM_GETPOS: {
          return win.controlState.progressPos ?? 0;
        }
        case TBM_SETRANGE: {
          win.controlState.rangeMin = LOWORD(lParam);
          win.controlState.rangeMax = HIWORD(lParam);
          return 0;
        }
      }
      return kernel.DefWindowProc(hwnd, msg, wParam, lParam);
    };
    kernel.RegisterClassEx({ className: "TRACKBAR", lpfnWndProc: trackbarProc });
    kernel.RegisterClassEx({ className: "MSCTLS_TRACKBAR32", lpfnWndProc: trackbarProc });

    // STATUS BAR window class (msctls_statusbar32)
    const statusProc: WndProc = (hwnd, msg, wParam, lParam) => {
      const win = kernel.getWindow(hwnd);
      if (!win) return 0;
      if (!win.controlState) {
        win.controlState = { statusParts: [{ text: win.title || "Ready" }] };
      }
      if (!win.controlState.statusParts) {
        win.controlState.statusParts = [{ text: win.title || "Ready" }];
      }

      switch (msg) {
        case SB_SETTEXT: {
          const partIndex = typeof wParam === "number" ? wParam : 0;
          const text = String(lParam ?? "");
          while (win.controlState.statusParts.length <= partIndex) {
            win.controlState.statusParts.push({ text: "" });
          }
          win.controlState.statusParts[partIndex] = {
            ...win.controlState.statusParts[partIndex],
            text,
          };
          return 1;
        }
        case SB_GETTEXT: {
          const partIndex = typeof wParam === "number" ? wParam : 0;
          return (win.controlState.statusParts[partIndex]?.text ?? "") as any;
        }
        case SB_SETPARTS: {
          const numParts = wParam || 1;
          const widths = Array.isArray(lParam) ? lParam : [];
          win.controlState.statusParts = Array.from({ length: numParts }, (_, idx) => ({
            text: win.controlState?.statusParts?.[idx]?.text ?? "",
            width: widths[idx] === -1 ? undefined : widths[idx],
          }));
          return 1;
        }
        case WM_SETTEXT: {
          win.title = String(lParam);
          if (win.controlState.statusParts.length === 0) {
            win.controlState.statusParts = [{ text: win.title }];
          } else {
            win.controlState.statusParts[0].text = win.title;
          }
          return 1;
        }
        case WM_GETTEXT: {
          return (win.controlState.statusParts[0]?.text ?? win.title) as any;
        }
        case WM_SIZE: {
          win.height = 20;
          return 0;
        }
      }
      return kernel.DefWindowProc(hwnd, msg, wParam, lParam);
    };
    kernel.RegisterClassEx({ className: STATUSCLASSNAME, lpfnWndProc: statusProc });
    kernel.RegisterClassEx({ className: "STATUSBAR", lpfnWndProc: statusProc });

    // TAB CONTROL window class (SysTabControl32)
    const tabProc: WndProc = (hwnd, msg, wParam, lParam) => {
      const win = kernel.getWindow(hwnd);
      if (!win) return 0;
      if (!win.controlState) {
        win.controlState = { tabs: [], selectedTab: 0 };
      }
      if (!win.controlState.tabs) {
        win.controlState.tabs = [];
      }

      switch (msg) {
        case TCM_INSERTITEM: {
          const idx = wParam;
          const tabItem = typeof lParam === "object" && lParam !== null
            ? { text: lParam.pszText ?? lParam.text ?? "Tab", id: lParam.id ?? idx }
            : { text: String(lParam ?? "Tab"), id: idx };
          if (idx >= win.controlState.tabs.length) {
            win.controlState.tabs.push(tabItem);
          } else {
            win.controlState.tabs.splice(idx, 0, tabItem);
          }
          return win.controlState.tabs.length - 1;
        }
        case TCM_GETCURSEL: {
          return win.controlState.selectedTab ?? 0;
        }
        case TCM_SETCURSEL: {
          const old = win.controlState.selectedTab ?? 0;
          win.controlState.selectedTab = wParam;
          return old;
        }
        case TCM_GETITEMCOUNT: {
          return win.controlState.tabs.length;
        }
        case TCM_DELETEITEM: {
          win.controlState.tabs.splice(wParam, 1);
          if ((win.controlState.selectedTab ?? 0) >= win.controlState.tabs.length) {
            win.controlState.selectedTab = Math.max(0, win.controlState.tabs.length - 1);
          }
          return 1;
        }
        case TCM_DELETEALLITEMS: {
          win.controlState.tabs = [];
          win.controlState.selectedTab = 0;
          return 1;
        }
      }
      return kernel.DefWindowProc(hwnd, msg, wParam, lParam);
    };
    kernel.RegisterClassEx({ className: WC_TABCONTROL, lpfnWndProc: tabProc });
    kernel.RegisterClassEx({ className: "TABCONTROL", lpfnWndProc: tabProc });

    // TREE VIEW window class (SysTreeView32)
    const treeProc: WndProc = (hwnd, msg, wParam, lParam) => {
      const win = kernel.getWindow(hwnd);
      if (!win) return 0;
      if (!win.controlState) {
        win.controlState = { treeNodes: [], selectedNodeId: null };
      }
      if (!win.controlState.treeNodes) {
        win.controlState.treeNodes = [];
      }

      switch (msg) {
        case TVM_INSERTITEM: {
          const item = typeof lParam === "object" && lParam !== null
            ? {
                id: lParam.id ?? "node_" + Math.random().toString(36).substring(2, 9),
                text: lParam.text ?? lParam.pszText ?? "Item",
                icon: lParam.icon,
                expanded: lParam.expanded ?? true,
                children: lParam.children ?? [],
                parentId: lParam.parentId ?? null,
              }
            : {
                id: "node_" + Math.random().toString(36).substring(2, 9),
                text: String(lParam),
                expanded: true,
                children: [],
                parentId: null,
              };

          if (item.parentId) {
            const findAndInsert = (nodes: any[]): boolean => {
              for (const n of nodes) {
                if (n.id === item.parentId) {
                  if (!n.children) n.children = [];
                  n.children.push(item);
                  return true;
                }
                if (n.children && findAndInsert(n.children)) return true;
              }
              return false;
            };
            if (!findAndInsert(win.controlState.treeNodes)) {
              win.controlState.treeNodes.push(item);
            }
          } else {
            win.controlState.treeNodes.push(item);
          }
          return item.id as any;
        }
        case TVM_DELETEITEM: {
          if (lParam === TVI_ROOT) {
            win.controlState.treeNodes = [];
            win.controlState.selectedNodeId = null;
            return 1;
          }
          const deleteNode = (nodes: any[]): boolean => {
            const idx = nodes.findIndex((n) => n.id === lParam);
            if (idx !== -1) {
              nodes.splice(idx, 1);
              return true;
            }
            for (const n of nodes) {
              if (n.children && deleteNode(n.children)) return true;
            }
            return false;
          };
          deleteNode(win.controlState.treeNodes);
          return 1;
        }
        case TVM_SELECTITEM: {
          win.controlState.selectedNodeId = lParam ? String(lParam) : null;
          return 1;
        }
        case TVM_EXPAND: {
          const nodeId = lParam;
          const findAndToggle = (nodes: any[]): boolean => {
            for (const n of nodes) {
              if (n.id === nodeId) {
                n.expanded = !n.expanded;
                return true;
              }
              if (n.children && findAndToggle(n.children)) return true;
            }
            return false;
          };
          findAndToggle(win.controlState.treeNodes);
          return 1;
        }
        case TVM_GETCOUNT: {
          const countNodes = (nodes: any[]): number =>
            nodes.reduce((acc, n) => acc + 1 + (n.children ? countNodes(n.children) : 0), 0);
          return countNodes(win.controlState.treeNodes);
        }
      }
      return kernel.DefWindowProc(hwnd, msg, wParam, lParam);
    };
    kernel.RegisterClassEx({ className: WC_TREEVIEW, lpfnWndProc: treeProc });
    kernel.RegisterClassEx({ className: "TREEVIEW", lpfnWndProc: treeProc });

    // LIST VIEW window class (SysListView32)
    const listProc: WndProc = (hwnd, msg, wParam, lParam) => {
      const win = kernel.getWindow(hwnd);
      if (!win) return 0;
      if (!win.controlState) {
        win.controlState = { listColumns: [], listRows: [], selectedRowIndex: -1 };
      }
      if (!win.controlState.listColumns) win.controlState.listColumns = [];
      if (!win.controlState.listRows) win.controlState.listRows = [];

      switch (msg) {
        case LVM_INSERTCOLUMN: {
          const idx = wParam;
          const col = typeof lParam === "object" && lParam !== null
            ? { text: lParam.text ?? lParam.pszText ?? "Column", width: lParam.width ?? lParam.cx }
            : { text: String(lParam ?? "Column"), width: undefined };
          if (idx >= win.controlState.listColumns.length) {
            win.controlState.listColumns.push(col);
          } else {
            win.controlState.listColumns.splice(idx, 0, col);
          }
          return idx;
        }
        case LVM_INSERTITEM: {
          const idx = wParam;
          const row = typeof lParam === "object" && lParam !== null
            ? {
                id: lParam.id ?? idx,
                text: lParam.text ?? lParam.pszText ?? "",
                subItems: lParam.subItems ?? [],
                selected: false,
                icon: lParam.icon,
                content: lParam.content,
              }
            : { id: idx, text: String(lParam ?? ""), subItems: [], selected: false };

          if (idx >= win.controlState.listRows.length) {
            win.controlState.listRows.push(row);
          } else {
            win.controlState.listRows.splice(idx, 0, row);
          }
          return idx;
        }
        case LVM_SETITEMTEXT: {
          const rowIndex = wParam;
          const subItem = typeof lParam === "object" && lParam !== null ? (lParam.subItem ?? 0) : 0;
          const text = typeof lParam === "object" && lParam !== null ? String(lParam.text ?? "") : String(lParam ?? "");
          const row = win.controlState.listRows[rowIndex];
          if (row) {
            if (subItem === 0) {
              row.text = text;
            } else {
              if (!row.subItems) row.subItems = [];
              while (row.subItems.length < subItem) {
                row.subItems.push("");
              }
              row.subItems[subItem - 1] = text;
            }
            return 1;
          }
          return 0;
        }
        case LVM_GETITEMTEXT: {
          const rowIndex = wParam;
          const subItem = typeof lParam === "object" && lParam !== null ? (lParam.subItem ?? 0) : Number(lParam ?? 0);
          const row = win.controlState.listRows[rowIndex];
          if (!row) return "" as any;
          if (subItem === 0) return row.text as any;
          return (row.subItems?.[subItem - 1] ?? "") as any;
        }
        case LVM_GETITEMCOUNT: {
          return win.controlState.listRows.length;
        }
        case LVM_DELETEITEM: {
          win.controlState.listRows.splice(wParam, 1);
          return 1;
        }
        case LVM_DELETECOLUMN: {
          if (wParam >= 0 && wParam < win.controlState.listColumns.length) {
            win.controlState.listColumns.splice(wParam, 1);
            return 1;
          }
          return 0;
        }
        case LVM_DELETEALLITEMS: {
          win.controlState.listRows = [];
          win.controlState.selectedRowIndex = -1;
          return 1;
        }
        case LVM_SETITEMSTATE: {
          const rowIndex = wParam;
          win.controlState.selectedRowIndex = rowIndex;
          win.controlState.listRows.forEach((r, idx) => {
            r.selected = idx === rowIndex;
          });
          return 1;
        }
      }
      return kernel.DefWindowProc(hwnd, msg, wParam, lParam);
    };
    kernel.RegisterClassEx({ className: WC_LISTVIEW, lpfnWndProc: listProc });
    kernel.RegisterClassEx({ className: "LISTVIEW", lpfnWndProc: listProc });

    // SYSLINK window class (SysLink, WC_LINK)
    const linkProc: WndProc = (hwnd, msg, wParam, lParam) => {
      const win = kernel.getWindow(hwnd);
      if (!win) return 0;
      switch (msg) {
        case WM_SETTEXT: {
          win.title = String(lParam);
          return 1;
        }
        case WM_GETTEXT: {
          return win.title as any;
        }
      }
      return kernel.DefWindowProc(hwnd, msg, wParam, lParam);
    };
    kernel.RegisterClassEx({ className: WC_LINK, lpfnWndProc: linkProc });
    kernel.RegisterClassEx({ className: "SYSLINK", lpfnWndProc: linkProc });
    kernel.RegisterClassEx({ className: "LINK", lpfnWndProc: linkProc });

    // DIALOG window class (CDialog, DIALOG, #32770)
    const dialogProc: WndProc = (hwnd, msg, wParam, lParam) => {
      return kernel.DefWindowProc(hwnd, msg, wParam, lParam);
    };
    kernel.RegisterClassEx({ className: "CDIALOG", lpfnWndProc: dialogProc });
    kernel.RegisterClassEx({ className: "DIALOG", lpfnWndProc: dialogProc });
    kernel.RegisterClassEx({ className: "#32770", lpfnWndProc: dialogProc });

    // MDICLIENT window class
    const mdiClientProc: WndProc = (hwnd, msg, wParam, lParam) => {
      const win = kernel.getWindow(hwnd);
      if (!win) return 0;
      switch (msg) {
        case 0x0229: /* WM_MDIGETACTIVE */
          return (win.customProps?.activeChild ?? 0) as any;
        case 0x0222: /* WM_MDIACTIVATE */
          if (!win.customProps) win.customProps = {};
          win.customProps.activeChild = wParam;
          return 0;
      }
      return kernel.DefWindowProc(hwnd, msg, wParam, lParam);
    };
    kernel.RegisterClassEx({ className: "MDICLIENT", lpfnWndProc: mdiClientProc });

    // MONACO_EDIT window class (Reusable Monaco Code Editor Control)
    let monacoActionSeq = 0;
    const monacoProc: WndProc = (hwnd, msg, wParam, lParam) => {
      const win = kernel.getWindow(hwnd);
      if (!win) return 0;
      if (!win.controlState) {
        win.controlState = { value: "" };
      }
      const cs = win.controlState;
      if (cs.monacoLanguage === undefined) {
        cs.monacoLanguage = win.customProps?.language ?? "plaintext";
      }
      if (cs.monacoTheme === undefined) {
        cs.monacoTheme = win.customProps?.theme ?? "vs";
      }
      if (cs.monacoWordWrap === undefined) {
        cs.monacoWordWrap = win.customProps?.wordWrap ?? "off";
      }
      if (cs.monacoMinimap === undefined) {
        cs.monacoMinimap = win.customProps?.minimap ?? true;
      }
      if (cs.monacoFontSize === undefined) {
        cs.monacoFontSize = win.customProps?.fontSize ?? 13;
      }
      if (cs.monacoReadOnly === undefined) {
        cs.monacoReadOnly = win.customProps?.readOnly ?? false;
      }
      if (cs.monacoTabSize === undefined) {
        cs.monacoTabSize = win.customProps?.tabSize ?? 2;
      }
      if (cs.monacoLine === undefined) cs.monacoLine = 1;
      if (cs.monacoColumn === undefined) cs.monacoColumn = 1;

      switch (msg) {
        case WM_SETTEXT: {
          cs.value = String(lParam ?? "");
          return 1;
        }
        case WM_GETTEXT: {
          return (cs.value ?? "") as any;
        }
        case MCM_SETLANGUAGE: {
          cs.monacoLanguage = String(lParam || wParam || "plaintext");
          return 1;
        }
        case MCM_GETLANGUAGE: {
          return (cs.monacoLanguage ?? "plaintext") as any;
        }
        case MCM_SETTHEME: {
          const theme = String(lParam || wParam || "vs");
          if (theme === "vs" || theme === "vs-dark" || theme === "hc-black") {
            cs.monacoTheme = theme;
          }
          return 1;
        }
        case MCM_GETTHEME: {
          return (cs.monacoTheme ?? "vs") as any;
        }
        case MCM_SETWORDWRAP: {
          cs.monacoWordWrap = wParam ? "on" : "off";
          return 1;
        }
        case MCM_SETMINIMAP: {
          cs.monacoMinimap = Boolean(wParam);
          return 1;
        }
        case MCM_SETFONTSIZE: {
          const size = Number(wParam || lParam);
          if (!Number.isNaN(size) && size >= 8 && size <= 36) {
            cs.monacoFontSize = size;
          }
          return 1;
        }
        case MCM_SETREADONLY: {
          cs.monacoReadOnly = Boolean(wParam);
          return 1;
        }
        case MCM_TRIGGERACTION: {
          cs.monacoPendingAction = {
            id: String(lParam || wParam || ""),
            seq: ++monacoActionSeq,
          };
          return 1;
        }
        case MCM_GOTOLINE: {
          const line = Math.max(1, Number(wParam) || 1);
          const col = Math.max(1, Number(lParam) || 1);
          cs.monacoPendingAction = {
            id: "__win32_goto_line__",
            seq: ++monacoActionSeq,
            payload: { line, col },
          };
          return 1;
        }
        case MCM_FORMATDOCUMENT: {
          cs.monacoPendingAction = {
            id: "editor.action.formatDocument",
            seq: ++monacoActionSeq,
          };
          return 1;
        }
        case WM_COMMAND: {
          if (win.parentHwnd !== null) {
            const cmdWParam = MAKEWPARAM(win.menuId ?? 0, EN_CHANGE);
            kernel.SendMessage(win.parentHwnd, WM_COMMAND, cmdWParam, hwnd);
          }
          return 0;
        }
      }
      return kernel.DefWindowProc(hwnd, msg, wParam, lParam);
    };
    kernel.RegisterClassEx({ className: WC_MONACO, lpfnWndProc: monacoProc });
    kernel.RegisterClassEx({ className: "MONACO", lpfnWndProc: monacoProc });
  }

