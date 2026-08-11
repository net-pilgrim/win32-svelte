import type { HWND, HMENU, MenuItem, MenuRecord, WindowRecord } from "./types";
import {
  MF_BYPOSITION,
  MF_CHECKED,
  MF_DISABLED,
  MF_GRAYED,
  MF_POPUP,
  MF_SEPARATOR,
} from "./constants";

export interface MenuHost {
  menus: MenuRecord[];
  getWindow?(hwnd: HWND): WindowRecord | undefined;
}

export class MenuManager {
  private nextHmenu = 500;

  constructor(private host: MenuHost) {}

  public CreateMenu(): HMENU {
    const hMenu = ++this.nextHmenu;
    this.host.menus.push({ hMenu, items: [] });
    return hMenu;
  }

  public CreatePopupMenu(): HMENU {
    return this.CreateMenu();
  }

  public GetMenuRecord(hMenu: HMENU): MenuRecord | undefined {
    return this.host.menus.find((m) => m.hMenu === hMenu);
  }

  public DestroyMenu(hMenu: HMENU): boolean {
    const rec = this.GetMenuRecord(hMenu);
    if (!rec) return false;
    for (const item of rec.items) {
      if (item.hSubMenu) {
        this.DestroyMenu(item.hSubMenu);
      }
    }
    const idx = this.host.menus.findIndex((m) => m.hMenu === hMenu);
    if (idx !== -1) {
      this.host.menus.splice(idx, 1);
    }
    return true;
  }

  public AppendMenu(
    hMenu: HMENU,
    uFlags: number,
    uIDNewItem: number | HMENU,
    lpNewItem: string,
    shortcut?: string
  ): boolean {
    const record = this.GetMenuRecord(hMenu);
    if (!record) return false;

    const isSeparator = (uFlags & MF_SEPARATOR) === MF_SEPARATOR;
    const isPopup = (uFlags & MF_POPUP) === MF_POPUP;

    const item: MenuItem = {
      id: isPopup ? 0 : (uIDNewItem as number),
      text: lpNewItem,
      flags: uFlags,
      shortcut,
      checked: (uFlags & MF_CHECKED) === MF_CHECKED,
      disabled: (uFlags & MF_DISABLED) === MF_DISABLED || (uFlags & MF_GRAYED) === MF_GRAYED,
      isSeparator,
      hSubMenu: isPopup ? (uIDNewItem as HMENU) : undefined,
    };

    record.items.push(item);
    return true;
  }

  public SetMenu(hwnd: HWND, hMenu: HMENU | null): boolean {
    const win = this.host.getWindow ? this.host.getWindow(hwnd) : undefined;
    if (!win) return false;
    win.hMenu = hMenu;
    return true;
  }

  public GetMenu(hwnd: HWND): HMENU | null {
    const win = this.host.getWindow ? this.host.getWindow(hwnd) : undefined;
    return win?.hMenu ?? null;
  }

  public InsertMenu(
    hMenu: HMENU,
    uPosition: number,
    uFlags: number,
    uIDNewItem: number | HMENU,
    lpNewItem: string,
    shortcut?: string
  ): boolean {
    const record = this.GetMenuRecord(hMenu);
    if (!record) return false;

    const isSeparator = (uFlags & MF_SEPARATOR) === MF_SEPARATOR;
    const isPopup = (uFlags & MF_POPUP) === MF_POPUP;

    const item: MenuItem = {
      id: isPopup ? 0 : (uIDNewItem as number),
      text: lpNewItem,
      flags: uFlags,
      shortcut,
      checked: (uFlags & MF_CHECKED) === MF_CHECKED,
      disabled: (uFlags & MF_DISABLED) === MF_DISABLED || (uFlags & MF_GRAYED) === MF_GRAYED,
      isSeparator,
      hSubMenu: isPopup ? (uIDNewItem as HMENU) : undefined,
    };

    if ((uFlags & MF_BYPOSITION) === MF_BYPOSITION) {
      if (uPosition >= 0 && uPosition < record.items.length) {
        record.items.splice(uPosition, 0, item);
      } else {
        record.items.push(item);
      }
    } else {
      const idx = record.items.findIndex((i) => i.id === uPosition);
      if (idx !== -1) {
        record.items.splice(idx, 0, item);
      } else {
        record.items.push(item);
      }
    }
    return true;
  }

  public ModifyMenu(
    hMenu: HMENU,
    uPosition: number,
    uFlags: number,
    uIDNewItem: number | HMENU,
    lpNewItem: string,
    shortcut?: string
  ): boolean {
    const record = this.GetMenuRecord(hMenu);
    if (!record) return false;

    const isSeparator = (uFlags & MF_SEPARATOR) === MF_SEPARATOR;
    const isPopup = (uFlags & MF_POPUP) === MF_POPUP;

    let targetItem: MenuItem | undefined;
    if ((uFlags & MF_BYPOSITION) === MF_BYPOSITION) {
      targetItem = record.items[uPosition];
    } else {
      targetItem = record.items.find((i) => i.id === uPosition);
    }

    if (!targetItem) return false;
    targetItem.id = isPopup ? 0 : (uIDNewItem as number);
    targetItem.text = lpNewItem;
    targetItem.flags = uFlags;
    if (shortcut !== undefined) targetItem.shortcut = shortcut;
    targetItem.checked = (uFlags & MF_CHECKED) === MF_CHECKED;
    targetItem.disabled = (uFlags & MF_DISABLED) === MF_DISABLED || (uFlags & MF_GRAYED) === MF_GRAYED;
    targetItem.isSeparator = isSeparator;
    targetItem.hSubMenu = isPopup ? (uIDNewItem as HMENU) : undefined;
    return true;
  }

  public DeleteMenu(hMenu: HMENU, uPosition: number, uFlags: number): boolean {
    const record = this.GetMenuRecord(hMenu);
    if (!record) return false;

    let idx = -1;
    if ((uFlags & MF_BYPOSITION) === MF_BYPOSITION) {
      idx = uPosition;
    } else {
      idx = record.items.findIndex((i) => i.id === uPosition);
    }

    if (idx >= 0 && idx < record.items.length) {
      const removed = record.items.splice(idx, 1)[0];
      if (removed?.hSubMenu) {
        this.DestroyMenu(removed.hSubMenu);
      }
      return true;
    }
    return false;
  }

  public CheckMenuItem(hMenu: HMENU, uIDCheckItem: number, uCheck: number): boolean {
    const record = this.GetMenuRecord(hMenu);
    if (!record) return false;

    const isByPosition = (uCheck & MF_BYPOSITION) === MF_BYPOSITION;
    if (isByPosition) {
      const item = record.items[uIDCheckItem];
      if (item) {
        item.checked = (uCheck & MF_CHECKED) === MF_CHECKED;
        return true;
      }
      return false;
    }

    const item = record.items.find((i) => i.id === uIDCheckItem);
    if (item) {
      item.checked = (uCheck & MF_CHECKED) === MF_CHECKED;
      return true;
    }
    for (const it of record.items) {
      if (it.hSubMenu && this.CheckMenuItem(it.hSubMenu, uIDCheckItem, uCheck)) {
        return true;
      }
    }
    return false;
  }

  public EnableMenuItem(hMenu: HMENU, uIDEnableItem: number, uEnable: number): boolean {
    const record = this.GetMenuRecord(hMenu);
    if (!record) return false;

    const isByPosition = (uEnable & MF_BYPOSITION) === MF_BYPOSITION;
    if (isByPosition) {
      const item = record.items[uIDEnableItem];
      if (item) {
        item.disabled = (uEnable & MF_DISABLED) === MF_DISABLED || (uEnable & MF_GRAYED) === MF_GRAYED;
        return true;
      }
      return false;
    }

    const item = record.items.find((i) => i.id === uIDEnableItem);
    if (item) {
      item.disabled = (uEnable & MF_DISABLED) === MF_DISABLED || (uEnable & MF_GRAYED) === MF_GRAYED;
      return true;
    }
    for (const it of record.items) {
      if (it.hSubMenu && this.EnableMenuItem(it.hSubMenu, uIDEnableItem, uEnable)) {
        return true;
      }
    }
    return false;
  }

  public GetSubMenu(hMenu: HMENU, nPos: number): HMENU | null {
    const record = this.GetMenuRecord(hMenu);
    if (!record || nPos < 0 || nPos >= record.items.length) return null;
    return record.items[nPos]?.hSubMenu ?? null;
  }

  public GetMenuItemCount(hMenu: HMENU): number {
    const record = this.GetMenuRecord(hMenu);
    return record ? record.items.length : -1;
  }

  public GetMenuItemID(hMenu: HMENU, nPos: number): number {
    const record = this.GetMenuRecord(hMenu);
    if (!record || nPos < 0 || nPos >= record.items.length) return -1;
    const item = record.items[nPos];
    if (item.hSubMenu) return -1;
    return item.id;
  }
}
