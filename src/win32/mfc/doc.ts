import { CCmdTarget } from "./cmdtarget";
import type { CView } from "./view";

export class CDocument extends CCmdTarget {
  public m_pView: CView | null = null;
  public m_bModified = false;
  public m_title = "Untitled";

  public static override getClassName(): string {
    return "CDocument";
  }

  public async onNewDocument(): Promise<boolean> {
    this.deleteContents();
    this.m_bModified = false;
    return true;
  }

  public async onOpenDocument(path: string): Promise<boolean> {
    this.deleteContents();
    this.m_bModified = false;
    this.m_title = path.split("\\").pop() || path;
    return true;
  }

  public async onSaveDocument(_path: string): Promise<boolean> {
    this.m_bModified = false;
    return true;
  }

  public deleteContents(): void {}

  public setModifiedFlag(modified = true): void {
    this.m_bModified = modified;
  }

  public isModified(): boolean {
    return this.m_bModified;
  }

  public setTitle(title: string): void {
    this.m_title = title;
  }

  public getTitle(): string {
    return this.m_title;
  }

  public addView(pView: CView): void {
    this.m_pView = pView;
    pView.m_pDocument = this;
  }

  public removeView(pView: CView): void {
    if (this.m_pView === pView) {
      pView.m_pDocument = null;
      this.m_pView = null;
    }
  }

  public updateAllViews(pSender: CView | null = null, lHint = 0, pHint: any = null): void {
    if (this.m_pView) {
      this.m_pView.onUpdate(pSender, lHint, pHint);
    }
  }
}
