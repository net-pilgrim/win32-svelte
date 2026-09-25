import { CWnd } from "./wnd";
import type { CDocument } from "./doc";
import type { CDC } from "./dc";
import { CPaintDC } from "./dc";
import { WM_PAINT } from "../constants";
import type { UINT, WPARAM, LPARAM, LRESULT } from "../types";

export abstract class CView extends CWnd {
  public m_pDocument: CDocument | null = null;

  public static override getClassName(): string {
    return "CView";
  }

  public getDocument<T extends CDocument = CDocument>(): T | null {
    return this.m_pDocument as T | null;
  }

  public abstract onDraw(pDC: CDC): void;

  public onInitialUpdate(): void {}

  public onUpdate(_pSender: CView | null = null, _lHint = 0, _pHint: any = null): void {
    this.invalidate(true);
  }

  protected override onWndMsg(
    uMsg: UINT,
    wParam: WPARAM,
    lParam: LPARAM
  ): { handled: boolean; result: LRESULT } {
    if (uMsg === WM_PAINT && this.m_hWnd) {
      const dc = new CPaintDC(this);
      this.onDraw(dc);
      dc.dispose();
      return { handled: true, result: 0 };
    }
    return super.onWndMsg(uMsg, wParam, lParam);
  }
}
