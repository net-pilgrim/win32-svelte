import { CCmdTarget } from "./cmdtarget";
import type { CDocument } from "./doc";
import type { CFrameWnd } from "./framewnd";
import type { CView } from "./view";

export class CDocTemplate extends CCmdTarget {
  public m_nIDResource: number;

  public static override getClassName(): string {
    return "CDocTemplate";
  }

  constructor(nIDResource = 0) {
    super();
    this.m_nIDResource = nIDResource;
  }
}

export class CSingleDocTemplate extends CDocTemplate {
  public m_pOnlyDoc: CDocument | null = null;
  public m_pMainFrame: CFrameWnd | null = null;
  public m_pView: CView | null = null;

  public static override getClassName(): string {
    return "CSingleDocTemplate";
  }

  constructor(
    nIDResource = 0,
    public docFactory?: () => CDocument,
    public frameFactory?: () => CFrameWnd,
    public viewFactory?: () => CView
  ) {
    super(nIDResource);
  }

  public createNewDocument(): CDocument | null {
    if (this.docFactory) {
      this.m_pOnlyDoc = this.docFactory();
    }
    return this.m_pOnlyDoc;
  }

  public setDocument(doc: CDocument): void {
    this.m_pOnlyDoc = doc;
  }
}
