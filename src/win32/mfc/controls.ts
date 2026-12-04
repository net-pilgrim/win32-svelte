import { CWnd } from "./wnd";
import {
  WS_CHILD,
  WS_VISIBLE,
  BM_GETCHECK,
  BM_SETCHECK,
  CB_ADDSTRING,
  CB_SETCURSEL,
  CB_GETCURSEL,
  CB_GETLBTEXT,
  LB_ADDSTRING,
  LB_INSERTSTRING,
  LB_RESETCONTENT,
  LB_SETCURSEL,
  LB_GETCURSEL,
  LB_GETTEXT,
  LB_GETCOUNT,
  PBM_SETPOS,
  PBM_SETRANGE,
  PBM_STEPIT,
  PBM_SETSTEP,
  PBM_DELTAPOS,
  TBM_GETPOS,
  TBM_SETPOS,
  TBM_SETRANGE,
  MAKELPARAM,
  TVM_INSERTITEM,
  TVM_DELETEITEM,
  TVM_EXPAND,
  TVM_SELECTITEM,
  TVM_GETCOUNT,
  LVM_INSERTCOLUMN,
  LVM_INSERTITEM,
  LVM_DELETEITEM,
  LVM_DELETEALLITEMS,
  LVM_SETITEMTEXT,
  LVM_GETITEMCOUNT,
  STATUSCLASSNAME,
  WC_TABCONTROL,
  WC_TREEVIEW,
  WC_LISTVIEW,
  PROGRESS_CLASS,
  TRACKBAR_CLASS,
  WC_LINK,
  SB_SETPARTS,
  SB_SETTEXT,
  SB_GETTEXT,
  TCM_INSERTITEM,
  TCM_GETCURSEL,
  TCM_SETCURSEL,
  TCM_GETITEMCOUNT,
  TCM_DELETEITEM,
  TCM_DELETEALLITEMS,
} from "../constants";

export class CButton extends CWnd {
  public static override getClassName(): string {
    return "CButton";
  }

  public createButton(
    lpszCaption: string,
    dwStyle: number = WS_CHILD | WS_VISIBLE,
    x = 0,
    y = 0,
    nWidth = 80,
    nHeight = 24,
    pParentWnd: CWnd | null = null,
    nID: number = 0
  ): boolean {
    return this.create("BUTTON", lpszCaption, dwStyle, x, y, nWidth, nHeight, pParentWnd, nID);
  }

  public getCheck(): number {
    return this.sendMessage(BM_GETCHECK, 0, 0);
  }

  public setCheck(nCheck: number): void {
    this.sendMessage(BM_SETCHECK, nCheck, 0);
  }
}

export class CEdit extends CWnd {
  public static override getClassName(): string {
    return "CEdit";
  }

  public createEdit(
    lpszText = "",
    dwStyle: number = WS_CHILD | WS_VISIBLE,
    x = 0,
    y = 0,
    nWidth = 140,
    nHeight = 22,
    pParentWnd: CWnd | null = null,
    nID: number = 0
  ): boolean {
    return this.create("EDIT", lpszText, dwStyle, x, y, nWidth, nHeight, pParentWnd, nID);
  }
}

export class CStatic extends CWnd {
  public static override getClassName(): string {
    return "CStatic";
  }

  public createStatic(
    lpszText: string,
    dwStyle: number = WS_CHILD | WS_VISIBLE,
    x = 0,
    y = 0,
    nWidth = 100,
    nHeight = 18,
    pParentWnd: CWnd | null = null,
    nID: number = 0
  ): boolean {
    return this.create("STATIC", lpszText, dwStyle, x, y, nWidth, nHeight, pParentWnd, nID);
  }
}

export class CComboBox extends CWnd {
  public static override getClassName(): string {
    return "CComboBox";
  }

  public createComboBox(
    dwStyle: number = WS_CHILD | WS_VISIBLE,
    x = 0,
    y = 0,
    nWidth = 140,
    nHeight = 24,
    pParentWnd: CWnd | null = null,
    nID: number = 0
  ): boolean {
    return this.create("COMBOBOX", "", dwStyle, x, y, nWidth, nHeight, pParentWnd, nID);
  }

  public addString(str: string): number {
    return this.sendMessage(CB_ADDSTRING, 0, str as any);
  }

  public setCurSel(nSelect: number): number {
    return this.sendMessage(CB_SETCURSEL, nSelect, 0);
  }

  public getCurSel(): number {
    return this.sendMessage(CB_GETCURSEL, 0, 0);
  }

  public getLBText(nIndex: number): string {
    return this.sendMessage(CB_GETLBTEXT, nIndex, 0);
  }
}

export class CProgressCtrl extends CWnd {
  public static override getClassName(): string {
    return "CProgressCtrl";
  }

  public createProgress(
    dwStyle: number = WS_CHILD | WS_VISIBLE,
    x = 0,
    y = 0,
    nWidth = 160,
    nHeight = 20,
    pParentWnd: CWnd | null = null,
    nID: number = 0
  ): boolean {
    return this.create(PROGRESS_CLASS, "", dwStyle, x, y, nWidth, nHeight, pParentWnd, nID);
  }

  public setRange(nLower: number, nUpper: number): void {
    this.sendMessage(PBM_SETRANGE, 0, MAKELPARAM(nLower, nUpper));
  }

  public setPos(nPos: number): number {
    return this.sendMessage(PBM_SETPOS, nPos, 0);
  }

  public stepIt(): number {
    return this.sendMessage(PBM_STEPIT, 0, 0);
  }

  public setStep(nStep: number): number {
    return this.sendMessage(PBM_SETSTEP, nStep, 0);
  }

  public deltaPos(nPos: number): number {
    return this.sendMessage(PBM_DELTAPOS, nPos, 0);
  }
}

export class CSliderCtrl extends CWnd {
  public static override getClassName(): string {
    return "CSliderCtrl";
  }

  public createSlider(
    dwStyle: number = WS_CHILD | WS_VISIBLE,
    x = 0,
    y = 0,
    nWidth = 160,
    nHeight = 22,
    pParentWnd: CWnd | null = null,
    nID: number = 0
  ): boolean {
    return this.create(TRACKBAR_CLASS, "", dwStyle, x, y, nWidth, nHeight, pParentWnd, nID);
  }

  public setRange(nMin: number, nMax: number): void {
    this.sendMessage(TBM_SETRANGE, 0, MAKELPARAM(nMin, nMax));
  }

  public setPos(nPos: number): void {
    this.sendMessage(TBM_SETPOS, 0, nPos);
  }

  public getPos(): number {
    return this.sendMessage(TBM_GETPOS, 0, 0);
  }
}

export class CTreeCtrl extends CWnd {
  public static override getClassName(): string {
    return "CTreeCtrl";
  }

  public createTree(
    dwStyle: number = WS_CHILD | WS_VISIBLE,
    x = 0,
    y = 0,
    nWidth = 180,
    nHeight = 200,
    pParentWnd: CWnd | null = null,
    nID: number = 0
  ): boolean {
    return this.create(WC_TREEVIEW, "", dwStyle, x, y, nWidth, nHeight, pParentWnd, nID);
  }

  public insertItem(itemData: any): any {
    return this.sendMessage(TVM_INSERTITEM, 0, itemData);
  }

  public deleteItem(hItem: any): boolean {
    return this.sendMessage(TVM_DELETEITEM, 0, hItem) === 1;
  }

  public expand(hItem: any, nCode: number): boolean {
    return this.sendMessage(TVM_EXPAND, nCode, hItem) === 1;
  }

  public selectItem(hItem: any): boolean {
    return this.sendMessage(TVM_SELECTITEM, 0, hItem) === 1;
  }

  public getCount(): number {
    return this.sendMessage(TVM_GETCOUNT, 0, 0);
  }
}

export class CListCtrl extends CWnd {
  public static override getClassName(): string {
    return "CListCtrl";
  }

  public createList(
    dwStyle: number = WS_CHILD | WS_VISIBLE,
    x = 0,
    y = 0,
    nWidth = 240,
    nHeight = 200,
    pParentWnd: CWnd | null = null,
    nID: number = 0
  ): boolean {
    return this.create(WC_LISTVIEW, "", dwStyle, x, y, nWidth, nHeight, pParentWnd, nID);
  }

  public insertColumn(nCol: number, text: string, width?: number): number {
    return this.sendMessage(LVM_INSERTCOLUMN, nCol, { text, width });
  }

  public insertItem(nItem: number, text: string, icon?: string, subItems?: string[]): number {
    return this.sendMessage(LVM_INSERTITEM, nItem, { id: nItem, text, icon, subItems });
  }

  public setItemText(nItem: number, nSubItem: number, text: string): boolean {
    return this.sendMessage(LVM_SETITEMTEXT, nItem, { subItem: nSubItem, text }) === 1;
  }

  public getItemCount(): number {
    return this.sendMessage(LVM_GETITEMCOUNT, 0, 0);
  }

  public deleteItem(nItem: number): boolean {
    return this.sendMessage(LVM_DELETEITEM, nItem, 0) === 1;
  }

  public deleteAllItems(): boolean {
    return this.sendMessage(LVM_DELETEALLITEMS, 0, 0) === 1;
  }
}

export class CListBox extends CWnd {
  public static override getClassName(): string {
    return "CListBox";
  }

  public createListBox(
    dwStyle: number = WS_CHILD | WS_VISIBLE,
    x = 0,
    y = 0,
    nWidth = 140,
    nHeight = 100,
    pParentWnd: CWnd | null = null,
    nID: number = 0
  ): boolean {
    return this.create("LISTBOX", "", dwStyle, x, y, nWidth, nHeight, pParentWnd, nID);
  }

  public addString(text: string): number {
    return this.sendMessage(LB_ADDSTRING, 0, text as any);
  }

  public insertString(nIndex: number, text: string): number {
    return this.sendMessage(LB_INSERTSTRING, nIndex, text as any);
  }

  public setCurSel(nSelect: number): number {
    return this.sendMessage(LB_SETCURSEL, nSelect, 0);
  }

  public getCurSel(): number {
    return this.sendMessage(LB_GETCURSEL, 0, 0);
  }

  public getText(nIndex: number): string {
    return this.sendMessage(LB_GETTEXT, nIndex, 0);
  }

  public getCount(): number {
    return this.sendMessage(LB_GETCOUNT, 0, 0);
  }

  public resetContent(): void {
    this.sendMessage(LB_RESETCONTENT, 0, 0);
  }
}

export class CTabCtrl extends CWnd {
  public static override getClassName(): string {
    return "CTabCtrl";
  }

  public createTab(
    dwStyle: number = WS_CHILD | WS_VISIBLE,
    x = 0,
    y = 0,
    nWidth = 300,
    nHeight = 200,
    pParentWnd: CWnd | null = null,
    nID: number = 0
  ): boolean {
    return this.create(WC_TABCONTROL, "", dwStyle, x, y, nWidth, nHeight, pParentWnd, nID);
  }

  public insertItem(nItem: number, text: string): number {
    return this.sendMessage(TCM_INSERTITEM, nItem, { text });
  }

  public getCurSel(): number {
    return this.sendMessage(TCM_GETCURSEL, 0, 0);
  }

  public setCurSel(nItem: number): number {
    return this.sendMessage(TCM_SETCURSEL, nItem, 0);
  }

  public getItemCount(): number {
    return this.sendMessage(TCM_GETITEMCOUNT, 0, 0);
  }

  public deleteItem(nItem: number): boolean {
    return this.sendMessage(TCM_DELETEITEM, nItem, 0) === 1;
  }

  public deleteAllItems(): boolean {
    return this.sendMessage(TCM_DELETEALLITEMS, 0, 0) === 1;
  }
}

export class CStatusBarCtrl extends CWnd {
  public static override getClassName(): string {
    return "CStatusBarCtrl";
  }

  public createStatusBar(
    dwStyle: number = WS_CHILD | WS_VISIBLE,
    x = 0,
    y = 0,
    nWidth = 0,
    nHeight = 0,
    pParentWnd: CWnd | null = null,
    nID: number = 0
  ): boolean {
    return this.create(STATUSCLASSNAME, "", dwStyle, x, y, nWidth, nHeight, pParentWnd, nID);
  }

  public setParts(widths: number[]): boolean {
    return this.sendMessage(SB_SETPARTS, widths.length, widths) === 1;
  }

  public setText(text: string, nPane = 0, nType = 0): boolean {
    return this.sendMessage(SB_SETTEXT, nPane | nType, text as any) === 1;
  }

  public getText(nPane = 0): string {
    return this.sendMessage(SB_GETTEXT, nPane, 0);
  }
}

export class CScrollBar extends CWnd {
  public static override getClassName(): string {
    return "CScrollBar";
  }

  public createScrollBar(
    dwStyle: number = WS_CHILD | WS_VISIBLE,
    x = 0,
    y = 0,
    nWidth = 160,
    nHeight = 18,
    pParentWnd: CWnd | null = null,
    nID: number = 0
  ): boolean {
    return this.create("SCROLLBAR", "", dwStyle, x, y, nWidth, nHeight, pParentWnd, nID);
  }

  public setScrollRange(nMinPos: number, nMaxPos: number, bRedraw = true): void {
    this.sendMessage(0x00e2, nMinPos, nMaxPos);
  }

  public setScrollPos(nPos: number, bRedraw = true): number {
    return this.sendMessage(0x00e0, nPos, 0);
  }

  public getScrollPos(): number {
    return this.sendMessage(0x00e1, 0, 0);
  }
}

export class CLinkCtrl extends CWnd {
  public static override getClassName(): string {
    return "CLinkCtrl";
  }

  public createLink(
    lpszText: string,
    dwStyle: number = WS_CHILD | WS_VISIBLE,
    x = 0,
    y = 0,
    nWidth = 140,
    nHeight = 20,
    pParentWnd: CWnd | null = null,
    nID: number = 0
  ): boolean {
    return this.create(WC_LINK, lpszText, dwStyle, x, y, nWidth, nHeight, pParentWnd, nID);
  }
}
