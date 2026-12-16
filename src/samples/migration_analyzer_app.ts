import {
  RegisterClassEx,
  CreateWindowEx,
  ShowWindow,
  DefWindowProc,
  PostQuitMessage,
  RunMessageLoop,
  SendMessage,
  SetWindowText,
  GetWindowText,
  kernel,
} from "../win32/kernel.svelte";
import {
  WM_CREATE,
  WM_COMMAND,
  WM_DESTROY,
  WM_DROPFILES,
  WS_OVERLAPPEDWINDOW,
  WS_VISIBLE,
  WS_CHILD,
  WS_BORDER,
  WS_VSCROLL,
  WS_EX_ACCEPTFILES,
  BS_PUSHBUTTON,
  ES_MULTILINE,
  ES_AUTOVSCROLL,
  ES_READONLY,
  PBM_SETRANGE,
  PBM_SETPOS,
  LVM_INSERTCOLUMN,
  LVM_INSERTITEM,
  LVM_SETITEMTEXT,
  LVM_DELETEALLITEMS,
  LVS_REPORT,
  SB_SETPARTS,
  SB_SETTEXT,
  SW_SHOW,
  LOWORD,
} from "../win32/constants";
import type { HWND, UINT, WPARAM, LPARAM, LRESULT, HDROP } from "../win32/types";
import {
  analyzeBinary,
  analyzeSourceText,
  formatMigrationReportText,
  type MigrationReport,
} from "../win32/migration_analyzer";

const IDC_BTN_PRESET_ERP = 8101;
const IDC_BTN_PRESET_PAINT = 8102;
const IDC_BTN_PRESET_LEGACY = 8103;
const IDC_BTN_ANALYZE = 8104;
const IDC_BTN_SHOW_STUBS = 8105;
const IDC_EDIT_SOURCE = 8110;
const IDC_PROGRESS = 8111;
const IDC_LISTVIEW = 8112;
const IDC_EDIT_REPORT = 8113;
const IDC_STATUS = 8114;

const SAMPLE_ERP_SRC = `#include <afxwin.h>
#include <sql.h>
class CNorthwindWnd : public CFrameWnd {
  void LoadOrders() {
    SQLAllocHandle(SQL_HANDLE_STMT, hDbc, &hStmt);
    SQLExecDirectA(hStmt, (SQLCHAR*)"SELECT * FROM orders", SQL_NTS);
    while (SQLFetch(hStmt) == SQL_SUCCESS) SQLGetData(hStmt, 1, SQL_C_CHAR, buf, 64, &ind);
  }
  void OnDelete() {
    if (MessageBoxA(m_hWnd, "Delete order?", "Confirm", MB_YESNO) == IDYES) {
      SQLExecDirectA(hStmt, (SQLCHAR*)"DELETE FROM orders WHERE id = 10252", SQL_NTS);
    }
  }
  void OnExport() {
    OPENFILENAMEA ofn = {0};
    if (GetSaveFileNameA(&ofn)) { CreateFileA(ofn.lpstrFile, ...); WriteFile(...); CloseHandle(...); }
  }
};`;

const SAMPLE_LEGACY_GAPS_SRC = `#include <afxwin.h>
#include <sql.h>
class CLegacyClaimDlg : public CDialog {
  CRecordset m_rs;
  CListCtrl m_grid;
  void OnSave() {
    if (MessageBoxA(m_hWnd, "Submit claim?", "Claims 98", MB_YESNO) == IDYES) {
      SQLPrepareA(hStmt, "INSERT INTO claims VALUES (?)", SQL_NTS);
      SQLBindParameter(hStmt, 1, ...);
      SQLExecDirectA(hStmt, "SELECT * FROM claims", SQL_NTS);
      GetPrivateProfileStringA("App", "Server", "db01", buf, 64, "claims.ini");
      CreateProcessA("scanner.exe", ...);
      SHGetFolderPathA(NULL, 5, NULL, 0, path);
    }
  }
};`;

const SAMPLE_PAINT_SRC = `#include <afxwin.h>
class CPaintFrameWnd : public CFrameWnd {
  void OnPaint() { CPaintDC dc(this); StretchDIBits(dc, ...); FillRect(dc, ...); }
  void OnSaveAs() { OPENFILENAMEA ofn = {0}; GetSaveFileNameA(&ofn); CreateFileA(...); WriteFile(...); }
};`;

interface AnalyzerState {
  hEditSrc: HWND;
  hProgress: HWND;
  hList: HWND;
  hReport: HWND;
  hStatus: HWND;
  lastReport: MigrationReport | null;
}

const states = new Map<HWND, AnalyzerState>();

function renderReport(st: AnalyzerState, report: MigrationReport) {
  st.lastReport = report;
  SendMessage(st.hProgress, PBM_SETPOS, report.readinessScore, 0);
  SendMessage(st.hList, LVM_DELETEALLITEMS, 0, 0);

  const all = [...report.missing, ...report.jspiRecommended, ...report.supported.filter((s) => s.status === "supported")];
  all.forEach((sym, i) => {
    SendMessage(st.hList, LVM_INSERTITEM, i, { text: sym.name } as any);
    SendMessage(st.hList, LVM_SETITEMTEXT, i, { subItem: 1, text: sym.subsystem } as any);
    const badge =
      sym.status === "missing" ? "MISSING" : sym.status === "jspi-ready" ? "JSPI-READY" : "READY";
    SendMessage(st.hList, LVM_SETITEMTEXT, i, { subItem: 2, text: badge } as any);
    SendMessage(st.hList, LVM_SETITEMTEXT, i, { subItem: 3, text: sym.note } as any);
  });

  SetWindowText(st.hReport, formatMigrationReportText(report));
  SendMessage(st.hStatus, SB_SETTEXT, 0, `Target: ${report.sourceName} (${report.kind.toUpperCase()})` as any);
  SendMessage(st.hStatus, SB_SETTEXT, 1, `Score: ${report.readinessScore}% — ${report.effortTier}` as any);
}

function AnalyzerWndProc(hwnd: HWND, uMsg: UINT, wParam: WPARAM, lParam: LPARAM): LRESULT {
  const st = states.get(hwnd);

  switch (uMsg) {
    case WM_CREATE: {
      CreateWindowEx(
        0, "STATIC",
        "Drop a legacy .cpp / .rc / .wasm / .exe file here, or paste code & click Analyze:",
        WS_CHILD | WS_VISIBLE,
        10, 8, 590, 18, hwnd, null, null, null
      );

      CreateWindowEx(0, "BUTTON", "Analyze Code", WS_CHILD | WS_VISIBLE | BS_PUSHBUTTON, 10, 28, 100, 24, hwnd, IDC_BTN_ANALYZE, null, null);
      CreateWindowEx(0, "BUTTON", "Northwind ERP", WS_CHILD | WS_VISIBLE | BS_PUSHBUTTON, 116, 28, 110, 24, hwnd, IDC_BTN_PRESET_ERP, null, null);
      CreateWindowEx(0, "BUTTON", "MSPaint MFC", WS_CHILD | WS_VISIBLE | BS_PUSHBUTTON, 232, 28, 95, 24, hwnd, IDC_BTN_PRESET_PAINT, null, null);
      CreateWindowEx(0, "BUTTON", "Legacy w/ Gaps", WS_CHILD | WS_VISIBLE | BS_PUSHBUTTON, 333, 28, 110, 24, hwnd, IDC_BTN_PRESET_LEGACY, null, null);
      CreateWindowEx(0, "BUTTON", "Generate Stubs", WS_CHILD | WS_VISIBLE | BS_PUSHBUTTON, 449, 28, 110, 24, hwnd, IDC_BTN_SHOW_STUBS, null, null);

      const hEditSrc = CreateWindowEx(
        0, "EDIT", SAMPLE_LEGACY_GAPS_SRC,
        WS_CHILD | WS_VISIBLE | WS_BORDER | WS_VSCROLL | ES_MULTILINE | ES_AUTOVSCROLL,
        10, 58, 600, 105, hwnd, IDC_EDIT_SOURCE, null, null
      );

      const hProgress = CreateWindowEx(
        0, "msctls_progress32", "",
        WS_CHILD | WS_VISIBLE,
        10, 169, 600, 18, hwnd, IDC_PROGRESS, null, null
      );
      SendMessage(hProgress, PBM_SETRANGE, 0, (100 << 16) | 0);

      const hList = CreateWindowEx(
        0, "SysListView32", "",
        WS_CHILD | WS_VISIBLE | WS_BORDER | LVS_REPORT,
        10, 193, 600, 150, hwnd, IDC_LISTVIEW, null, null
      );
      SendMessage(hList, LVM_INSERTCOLUMN, 0, { text: "Symbol", cx: 155 } as any);
      SendMessage(hList, LVM_INSERTCOLUMN, 1, { text: "Subsystem", cx: 85 } as any);
      SendMessage(hList, LVM_INSERTCOLUMN, 2, { text: "Status", cx: 90 } as any);
      SendMessage(hList, LVM_INSERTCOLUMN, 3, { text: "Migration Note", cx: 250 } as any);

      const hReport = CreateWindowEx(
        0, "EDIT", "",
        WS_CHILD | WS_VISIBLE | WS_BORDER | WS_VSCROLL | ES_MULTILINE | ES_READONLY,
        10, 349, 600, 95, hwnd, IDC_EDIT_REPORT, null, null
      );

      const hStatus = CreateWindowEx(
        0, "msctls_statusbar32", "",
        WS_CHILD | WS_VISIBLE,
        0, 0, 0, 22, hwnd, IDC_STATUS, null, null
      );
      SendMessage(hStatus, SB_SETPARTS, 2, [280, -1] as any);

      const newState: AnalyzerState = {
        hEditSrc,
        hProgress,
        hList,
        hReport,
        hStatus,
        lastReport: null,
      };
      states.set(hwnd, newState);
      renderReport(newState, analyzeSourceText(SAMPLE_LEGACY_GAPS_SRC, "LegacyClaimDlg.cpp"));
      return 0;
    }

    case WM_COMMAND: {
      if (!st) return 0;
      const id = LOWORD(wParam);
      if (id === IDC_BTN_ANALYZE) {
        const src = GetWindowText(st.hEditSrc);
        renderReport(st, analyzeSourceText(src, "pasted_source.cpp"));
      } else if (id === IDC_BTN_PRESET_ERP) {
        SetWindowText(st.hEditSrc, SAMPLE_ERP_SRC);
        renderReport(st, analyzeSourceText(SAMPLE_ERP_SRC, "NorthwindERP.cpp"));
      } else if (id === IDC_BTN_PRESET_PAINT) {
        SetWindowText(st.hEditSrc, SAMPLE_PAINT_SRC);
        renderReport(st, analyzeSourceText(SAMPLE_PAINT_SRC, "MSPaint.cpp"));
      } else if (id === IDC_BTN_PRESET_LEGACY) {
        SetWindowText(st.hEditSrc, SAMPLE_LEGACY_GAPS_SRC);
        renderReport(st, analyzeSourceText(SAMPLE_LEGACY_GAPS_SRC, "LegacyClaimDlg.cpp"));
      } else if (id === IDC_BTN_SHOW_STUBS && st.lastReport) {
        SetWindowText(st.hReport, st.lastReport.stubHeader);
      }
      return 0;
    }

    case WM_DROPFILES: {
      if (!st) return 0;
      const hDrop = wParam as unknown as HDROP;
      const file = hDrop?.files?.[0];
      if (file) {
        if (file.content instanceof Uint8Array) {
          renderReport(st, analyzeBinary(file.content, file.name));
        } else {
          SetWindowText(st.hEditSrc, String(file.content || ""));
          renderReport(st, analyzeSourceText(String(file.content || ""), file.name));
        }
      }
      return 0;
    }

    case WM_DESTROY:
      states.delete(hwnd);
      PostQuitMessage(0);
      return 0;
  }

  return DefWindowProc(hwnd, uMsg, wParam, lParam);
}

export function StartMigrationAnalyzer(x = 120, y = 40): HWND {
  const CLASS_NAME = "Win32MigrationAnalyzer";
  RegisterClassEx({ className: CLASS_NAME, lpfnWndProc: AnalyzerWndProc });

  const hwnd = CreateWindowEx(
    WS_EX_ACCEPTFILES,
    CLASS_NAME,
    "Win32 / MFC Migration Readiness Analyzer",
    WS_OVERLAPPEDWINDOW | WS_VISIBLE,
    x,
    y,
    632,
    505,
    null,
    null,
    null,
    null
  );
  const win = kernel.getWindow(hwnd);
  if (win) win.customProps = { backgroundColor: "#c0c0c0" };
  ShowWindow(hwnd, SW_SHOW);
  RunMessageLoop();
  return hwnd;
}
