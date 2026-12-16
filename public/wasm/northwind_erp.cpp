/**
 * main.cpp - Northwind Order & Invoice Manager (Legacy MFC + .rc + ODBC + JSPI Showcase)
 *
 * Demonstrates zero-rewrite legacy enterprise app migration to WebAssembly:
 *  - Freestanding C++ MFC (CWinApp, CFrameWnd, message maps)
 *  - Win32 .rc resource bundle (menu + modal IDD_NEW_ORDER dialog)
 *  - Synchronous Win32 ODBC 3.0 queries (SQLAllocHandle, SQLConnectA, SQLExecDirectA, SQLFetch, SQLGetData)
 *  - Synchronous blocking Win32 modals via WebAssembly JSPI:
 *      if (MessageBoxA(...) == IDYES)
 *      if (DialogBoxParamA(...) == IDOK)
 *      if (GetSaveFileNameA(&ofn))
 *  - Live Classic Win98 <-> Modern Fluent theme switching via Win32 Registry (HKCU)
 */

#include "afxwin.h"
#include <commctrl.h>
#include <sql.h>
#include <sqlext.h>
#include "resource.h"

#define IDC_BTN_REFRESH  3001
#define IDC_BTN_NEW      3002
#define IDC_BTN_DELETE   3003
#define IDC_BTN_EXPORT   3004
#define IDC_BTN_PRINT    3005
#define IDC_BTN_THEME    3006
#define IDC_BTN_ORDERS   3010
#define IDC_BTN_CUST     3011
#define IDC_BTN_EMP      3012
#define IDC_BTN_PROD     3013
#define IDC_TREE         3020
#define IDC_LIST         3021
#define IDC_STATUS       3022

#ifndef HKEY_CURRENT_USER
#define HKEY_CURRENT_USER ((HKEY)0x80000001)
#endif
#ifndef REG_SZ
#define REG_SZ 1
#endif
#ifndef IDOK
#define IDOK 1
#endif
#ifndef IDCANCEL
#define IDCANCEL 2
#endif
#ifndef IDYES
#define IDYES 6
#endif

static char* append_str(char* p, const char* s) {
    while (s && *s) *p++ = *s++;
    *p = '\0';
    return p;
}

static char* append_int(char* p, int v) {
    if (v < 0) { *p++ = '-'; v = -v; }
    char tmp[16];
    int n = 0;
    if (v == 0) tmp[n++] = '0';
    while (v > 0) { tmp[n++] = (char)('0' + (v % 10)); v /= 10; }
    while (n > 0) *p++ = tmp[--n];
    *p = '\0';
    return p;
}

static int str_len(const char* s) {
    int n = 0;
    while (s && s[n]) n++;
    return n;
}

static void str_copy(char* dst, const char* src, int maxLen) {
    int i = 0;
    while (src && src[i] && i < maxLen - 1) { dst[i] = src[i]; i++; }
    dst[i] = '\0';
}

// Modal dialog transfer fields (populated by NewOrderDlgProc on IDOK)
static char g_newCust[64]   = "ALFKI";
static char g_newDate[32]   = "1998-07-15";
static char g_newAmount[32] = "1250.00";
static char g_newStatus[32] = "Processing";

static INT_PTR CALLBACK NewOrderDlgProc(HWND hDlg, UINT uMsg, WPARAM wParam, LPARAM) {
    switch (uMsg) {
    case WM_INITDIALOG:
        SetDlgItemTextA(hDlg, IDC_EDIT_CUST, g_newCust);
        SetDlgItemTextA(hDlg, IDC_EDIT_DATE, g_newDate);
        SetDlgItemTextA(hDlg, IDC_EDIT_AMOUNT, g_newAmount);
        SetDlgItemTextA(hDlg, IDC_EDIT_STATUS, g_newStatus);
        return TRUE;

    case WM_COMMAND: {
        WORD id = LOWORD(wParam);
        if (id == IDOK) {
            GetDlgItemTextA(hDlg, IDC_EDIT_CUST, g_newCust, sizeof(g_newCust));
            GetDlgItemTextA(hDlg, IDC_EDIT_DATE, g_newDate, sizeof(g_newDate));
            GetDlgItemTextA(hDlg, IDC_EDIT_AMOUNT, g_newAmount, sizeof(g_newAmount));
            GetDlgItemTextA(hDlg, IDC_EDIT_STATUS, g_newStatus, sizeof(g_newStatus));
            EndDialog(hDlg, IDOK);
            return TRUE;
        }
        if (id == IDCANCEL) {
            EndDialog(hDlg, IDCANCEL);
            return TRUE;
        }
        break;
    }
    }
    return FALSE;
}

// Cached active grid for CSV export & Print Invoice
static char g_colNames[8][32];
static int  g_colCount = 0;
static char g_rows[64][8][48];
static int  g_rowCount = 0;
static char g_csvBuf[32768];

class CNorthwindFrame : public CFrameWnd {
public:
    HINSTANCE m_hInst;
    HWND      m_hTree;
    HWND      m_hList;
    HWND      m_hStatus;
    SQLHENV   m_hEnv;
    SQLHDBC   m_hDbc;
    char      m_currentTable[32];
    int       m_lastOrderId;
    int       m_nextOrderId;
    BOOL      m_modernSkin;

    CNorthwindFrame()
        : m_hInst(0), m_hTree(0), m_hList(0), m_hStatus(0),
          m_hEnv(0), m_hDbc(0), m_lastOrderId(10252), m_nextOrderId(10253), m_modernSkin(FALSE) {
        str_copy(m_currentTable, "orders", sizeof(m_currentTable));
    }

    virtual const char* GetRuntimeClass() const override { return "CNorthwindFrame"; }

    void SetStatus(int part, const char* text) {
        if (m_hStatus) {
            ::SendMessageA(m_hStatus, SB_SETTEXT, (WPARAM)part, (LPARAM)text);
        }
    }

    BOOL ConnectOdbc() {
        if (m_hDbc) return TRUE;
        if (SQLAllocHandle(SQL_HANDLE_ENV, 0, &m_hEnv) != SQL_SUCCESS) return FALSE;
        SQLSetEnvAttr(m_hEnv, SQL_ATTR_ODBC_VERSION, (SQLPOINTER)SQL_OV_ODBC3, 0);
        if (SQLAllocHandle(SQL_HANDLE_DBC, m_hEnv, &m_hDbc) != SQL_SUCCESS) return FALSE;
        return SQLConnectA(m_hDbc, (SQLCHAR*)"Supabase_Demo", SQL_NTS, 0, 0, 0, 0) == SQL_SUCCESS;
    }

    void LoadTable(const char* tableName) {
        str_copy(m_currentTable, tableName, sizeof(m_currentTable));
        if (!ConnectOdbc()) {
            SetStatus(0, "ODBC connection failed");
            return;
        }

        SQLHSTMT hStmt = 0;
        if (SQLAllocHandle(SQL_HANDLE_STMT, m_hDbc, &hStmt) != SQL_SUCCESS) return;

        char sql[128];
        char* p = append_str(sql, "SELECT * FROM ");
        append_str(p, tableName);

        // Synchronous blocking ODBC call — powered by WebAssembly JSPI!
        if (SQLExecDirectA(hStmt, (SQLCHAR*)sql, SQL_NTS) != SQL_SUCCESS) {
            SQLFreeHandle(SQL_HANDLE_STMT, hStmt);
            SetStatus(0, "ODBC query error");
            return;
        }

        // Clear previous rows and columns
        ::SendMessageA(m_hList, LVM_DELETEALLITEMS, 0, 0);
        while (::SendMessageA(m_hList, LVM_DELETECOLUMN, 0, 0)) {}

        SQLSMALLINT nCols = 0;
        SQLNumResultCols(hStmt, &nCols);
        if (nCols > 8) nCols = 8;
        g_colCount = nCols;

        for (int c = 0; c < nCols; c++) {
            SQLSMALLINT nameLen = 0, dataType = 0, decDigits = 0, nullable = 0;
            SQLULEN colSize = 0;
            SQLDescribeColA(
                hStmt, (SQLUSMALLINT)(c + 1),
                (SQLCHAR*)g_colNames[c], sizeof(g_colNames[c]),
                &nameLen, &dataType, &colSize, &decDigits, &nullable
            );
            LVCOLUMNA lvc;
            ZeroMemory(&lvc, sizeof(lvc));
            lvc.mask = LVCF_TEXT | LVCF_WIDTH;
            lvc.cx = (c == 0) ? 70 : 105;
            lvc.pszText = g_colNames[c];
            ::SendMessageA(m_hList, LVM_INSERTCOLUMN, (WPARAM)c, (LPARAM)&lvc);
        }

        g_rowCount = 0;
        while (SQLFetch(hStmt) == SQL_SUCCESS && g_rowCount < 64) {
            int r = g_rowCount;
            for (int c = 0; c < nCols; c++) {
                SQLLEN ind = 0;
                g_rows[r][c][0] = '\0';
                SQLGetData(hStmt, (SQLUSMALLINT)(c + 1), SQL_C_CHAR, g_rows[r][c], sizeof(g_rows[r][c]), &ind);
            }

            LVITEMA lvi;
            ZeroMemory(&lvi, sizeof(lvi));
            lvi.mask = LVIF_TEXT;
            lvi.iItem = r;
            lvi.iSubItem = 0;
            lvi.pszText = g_rows[r][0];
            ::SendMessageA(m_hList, LVM_INSERTITEM, (WPARAM)r, (LPARAM)&lvi);

            for (int c = 1; c < nCols; c++) {
                lvi.iSubItem = c;
                lvi.pszText = g_rows[r][c];
                ::SendMessageA(m_hList, LVM_SETITEMTEXT, (WPARAM)r, (LPARAM)&lvi);
            }

            // Track highest numeric order id for Delete demo
            if (tableName[0] == 'o') {
                int idVal = 0;
                for (int k = 0; g_rows[r][0][k] >= '0' && g_rows[r][0][k] <= '9'; k++) {
                    idVal = idVal * 10 + (g_rows[r][0][k] - '0');
                }
                if (idVal > 0) {
                    m_lastOrderId = idVal;
                    if (idVal >= m_nextOrderId) m_nextOrderId = idVal + 1;
                }
            }
            g_rowCount++;
        }

        SQLFreeHandle(SQL_HANDLE_STMT, hStmt);

        SetStatus(0, "DSN: Supabase_Demo (ODBC 3.0 + JSPI)");
        char sbuf[96];
        char* sp = append_str(sbuf, "Table: ");
        sp = append_str(sp, tableName);
        sp = append_str(sp, " | ");
        sp = append_int(sp, g_rowCount);
        append_str(sp, " rows");
        SetStatus(1, sbuf);
    }

    void OnNewOrder() {
        // Pure 1998 synchronous DialogBoxParamA — suspends via WebAssembly JSPI!
        INT_PTR res = DialogBoxParamA(
            m_hInst,
            (LPCSTR)(UINT_PTR)IDD_NEW_ORDER,
            m_hWnd,
            NewOrderDlgProc,
            0
        );
        if (res != IDOK) return;

        if (!ConnectOdbc()) return;
        SQLHSTMT hStmt = 0;
        if (SQLAllocHandle(SQL_HANDLE_STMT, m_hDbc, &hStmt) != SQL_SUCCESS) return;

        char sql[256];
        char* p = append_str(sql, "INSERT INTO orders (id, customer_id, order_date, total_amount, status) VALUES (");
        p = append_int(p, m_nextOrderId++);
        p = append_str(p, ", '");
        p = append_str(p, g_newCust);
        p = append_str(p, "', '");
        p = append_str(p, g_newDate);
        p = append_str(p, "', ");
        p = append_str(p, g_newAmount[0] ? g_newAmount : "0");
        p = append_str(p, ", '");
        p = append_str(p, g_newStatus[0] ? g_newStatus : "Pending");
        append_str(p, "')");

        SQLExecDirectA(hStmt, (SQLCHAR*)sql, SQL_NTS);
        SQLFreeHandle(SQL_HANDLE_STMT, hStmt);
        LoadTable("orders");
    }

    void OnDeleteLastOrder() {
        if (g_rowCount == 0) return;
        char msg[128];
        char* mp = append_str(msg, "Delete order #");
        mp = append_int(mp, m_lastOrderId);
        append_str(mp, " from Northwind database?");

        // Pure 1998 synchronous MessageBoxA — suspends via WebAssembly JSPI!
        if (::MessageBoxA(m_hWnd, msg, "Confirm Delete", MB_YESNO | MB_ICONQUESTION) != IDYES) {
            SetStatus(1, "Delete canceled.");
            return;
        }

        if (!ConnectOdbc()) return;
        SQLHSTMT hStmt = 0;
        if (SQLAllocHandle(SQL_HANDLE_STMT, m_hDbc, &hStmt) != SQL_SUCCESS) return;
        char sql[128];
        char* p = append_str(sql, "DELETE FROM orders WHERE id = ");
        append_int(p, m_lastOrderId);
        SQLExecDirectA(hStmt, (SQLCHAR*)sql, SQL_NTS);
        SQLFreeHandle(SQL_HANDLE_STMT, hStmt);
        LoadTable("orders");
    }

    void OnExportCsv() {
        OPENFILENAMEA ofn;
        ZeroMemory(&ofn, sizeof(ofn));
        char pathBuf[260];
        char* dp = append_str(pathBuf, m_currentTable);
        append_str(dp, ".csv");

        static const char kFilter[] = "CSV Spreadsheet (*.csv)\0*.csv\0All Files (*.*)\0*.*\0";
        ofn.lStructSize     = sizeof(OPENFILENAMEA);
        ofn.hwndOwner       = m_hWnd;
        ofn.lpstrFilter     = kFilter;
        ofn.lpstrFile       = pathBuf;
        ofn.nMaxFile        = sizeof(pathBuf);
        ofn.lpstrInitialDir = "C:\\My Documents";
        ofn.lpstrTitle      = "Export Table as CSV";
        ofn.lpstrDefExt     = "csv";

        // ZERO OFN_ENABLEHOOK needed — pure synchronous Win32 GetSaveFileNameA via JSPI!
        if (!GetSaveFileNameA(&ofn)) return;

        char* p = g_csvBuf;
        for (int c = 0; c < g_colCount; c++) {
            if (c > 0) *p++ = ',';
            p = append_str(p, g_colNames[c]);
        }
        p = append_str(p, "\r\n");
        for (int r = 0; r < g_rowCount; r++) {
            for (int c = 0; c < g_colCount; c++) {
                if (c > 0) *p++ = ',';
                p = append_str(p, g_rows[r][c]);
            }
            p = append_str(p, "\r\n");
        }

        HANDLE hFile = CreateFileA(pathBuf, 0x40000000, 0, NULL, 2 /* CREATE_ALWAYS */, 0x80, NULL);
        if (hFile && hFile != (HANDLE)-1) {
            DWORD written = 0;
            WriteFile(hFile, g_csvBuf, (DWORD)(p - g_csvBuf), &written, NULL);
            CloseHandle(hFile);
            char st[128];
            char* sp = append_str(st, "Exported CSV: ");
            str_copy(sp, pathBuf, (int)(sizeof(st) - (sp - st)));
            SetStatus(1, st);
        }
    }

    void OnPrintInvoice() {
        PRINTDLGA pd;
        ZeroMemory(&pd, sizeof(pd));
        pd.lStructSize = sizeof(pd);
        pd.hwndOwner   = m_hWnd;
        pd.Flags       = 0x00000100 /* PD_RETURNDC */;
        if (!PrintDlgA(&pd) || !pd.hDC) return;

        DOCINFOA di;
        ZeroMemory(&di, sizeof(di));
        di.cbSize      = sizeof(di);
        di.lpszDocName = "Northwind Order Report";
        StartDocA(pd.hDC, &di);
        StartPage(pd.hDC);
        TextOutA(pd.hDC, 24, 24, "NORTHWIND TRADERS - ORDER REPORT", 32);
        EndPage(pd.hDC);
        EndDoc(pd.hDC);
        SetStatus(1, "Spooler: Sent Northwind Order Report to Print Queue");
    }

    void OnToggleTheme() {
        m_modernSkin = !m_modernSkin;
        const char* themeName = m_modernSkin ? "modern" : "classic";
        HKEY hKey = 0;
        DWORD disp = 0;
        if (RegCreateKeyExA(HKEY_CURRENT_USER, "Software\\win32-svelte", 0, NULL, 0, 0x20006, NULL, &hKey, &disp) == 0) {
            RegSetValueExA(hKey, "Theme", 0, REG_SZ, (const BYTE*)themeName, (DWORD)(str_len(themeName) + 1));
            RegCloseKey(hKey);
        }
        SetStatus(1, m_modernSkin ? "Skin: Modern Fluent (same .wasm!)" : "Skin: Classic Win98");
    }

    virtual int OnCreate(LPCREATESTRUCT) override {
        // Attach compiled .rc menu
        HMENU hMenu = LoadMenuA(m_hInst, (LPCSTR)(UINT_PTR)IDR_ERP_MENU);
        if (hMenu) ::SetMenu(m_hWnd, hMenu);

        // Top enterprise action toolbar
        CreateWindowExA(0, "BUTTON", "Refresh ODBC", WS_CHILD | WS_VISIBLE | BS_PUSHBUTTON, 8, 8, 92, 24, m_hWnd, (HMENU)IDC_BTN_REFRESH, m_hInst, NULL);
        CreateWindowExA(0, "BUTTON", "New Order...", WS_CHILD | WS_VISIBLE | BS_PUSHBUTTON, 104, 8, 92, 24, m_hWnd, (HMENU)IDC_BTN_NEW, m_hInst, NULL);
        CreateWindowExA(0, "BUTTON", "Delete Order", WS_CHILD | WS_VISIBLE | BS_PUSHBUTTON, 200, 8, 92, 24, m_hWnd, (HMENU)IDC_BTN_DELETE, m_hInst, NULL);
        CreateWindowExA(0, "BUTTON", "Export CSV...", WS_CHILD | WS_VISIBLE | BS_PUSHBUTTON, 296, 8, 92, 24, m_hWnd, (HMENU)IDC_BTN_EXPORT, m_hInst, NULL);
        CreateWindowExA(0, "BUTTON", "Print Report", WS_CHILD | WS_VISIBLE | BS_PUSHBUTTON, 392, 8, 88, 24, m_hWnd, (HMENU)IDC_BTN_PRINT, m_hInst, NULL);
        CreateWindowExA(0, "BUTTON", "Modern / 98", WS_CHILD | WS_VISIBLE | BS_PUSHBUTTON, 484, 8, 92, 24, m_hWnd, (HMENU)IDC_BTN_THEME, m_hInst, NULL);

        // Quick table selector buttons (left panel)
        CreateWindowExA(0, "BUTTON", "Orders",    WS_CHILD | WS_VISIBLE | BS_PUSHBUTTON, 8, 40, 118, 22, m_hWnd, (HMENU)IDC_BTN_ORDERS, m_hInst, NULL);
        CreateWindowExA(0, "BUTTON", "Customers", WS_CHILD | WS_VISIBLE | BS_PUSHBUTTON, 8, 66, 118, 22, m_hWnd, (HMENU)IDC_BTN_CUST,   m_hInst, NULL);
        CreateWindowExA(0, "BUTTON", "Employees", WS_CHILD | WS_VISIBLE | BS_PUSHBUTTON, 8, 92, 118, 22, m_hWnd, (HMENU)IDC_BTN_EMP,    m_hInst, NULL);
        CreateWindowExA(0, "BUTTON", "Products",  WS_CHILD | WS_VISIBLE | BS_PUSHBUTTON, 8, 118, 118, 22, m_hWnd, (HMENU)IDC_BTN_PROD,  m_hInst, NULL);

        // Left schema TreeView
        m_hTree = CreateWindowExA(
            0, WC_TREEVIEW, "",
            WS_CHILD | WS_VISIBLE | WS_BORDER | TVS_HASLINES | TVS_HASBUTTONS | TVS_LINESATROOT,
            8, 146, 118, 232, m_hWnd, (HMENU)IDC_TREE, m_hInst, NULL
        );
        TVINSERTSTRUCTA tvis;
        ZeroMemory(&tvis, sizeof(tvis));
        tvis.hParent = (HTREEITEM)TVI_ROOT;
        tvis.hInsertAfter = (HTREEITEM)TVI_LAST;
        tvis.item.mask = TVIF_TEXT;
        tvis.item.pszText = (LPSTR)"Supabase_Demo";
        HTREEITEM hRoot = (HTREEITEM)::SendMessageA(m_hTree, TVM_INSERTITEM, 0, (LPARAM)&tvis);
        const char* tbls[4] = { "orders", "customers", "employees", "products" };
        for (int i = 0; i < 4; i++) {
            tvis.hParent = hRoot;
            tvis.item.pszText = (LPSTR)tbls[i];
            ::SendMessageA(m_hTree, TVM_INSERTITEM, 0, (LPARAM)&tvis);
        }

        // Right master ODBC ListView
        m_hList = CreateWindowExA(
            0, WC_LISTVIEW, "",
            WS_CHILD | WS_VISIBLE | WS_BORDER | LVS_REPORT,
            134, 40, 446, 338, m_hWnd, (HMENU)IDC_LIST, m_hInst, NULL
        );

        // Bottom StatusBar
        m_hStatus = CreateWindowExA(
            0, STATUSCLASSNAME, "",
            WS_CHILD | WS_VISIBLE,
            0, 0, 0, 22, m_hWnd, (HMENU)IDC_STATUS, m_hInst, NULL
        );
        int parts[2] = { 260, -1 };
        ::SendMessageA(m_hStatus, SB_SETPARTS, 2, (LPARAM)parts);

        return 0;
    }

    virtual BOOL OnCommand(WPARAM wParam, LPARAM) override {
        switch (LOWORD(wParam)) {
        case IDC_BTN_REFRESH:
        case IDM_FILE_REFRESH: LoadTable(m_currentTable); return TRUE;
        case IDC_BTN_NEW:
        case IDM_ORD_NEW:      OnNewOrder(); return TRUE;
        case IDC_BTN_DELETE:
        case IDM_ORD_DELETE:   OnDeleteLastOrder(); return TRUE;
        case IDC_BTN_EXPORT:
        case IDM_FILE_EXPORT:  OnExportCsv(); return TRUE;
        case IDC_BTN_PRINT:
        case IDM_FILE_PRINT:   OnPrintInvoice(); return TRUE;
        case IDC_BTN_THEME:
        case IDM_VIEW_THEME:   OnToggleTheme(); return TRUE;
        case IDC_BTN_ORDERS:
        case IDM_VIEW_ORDERS:    LoadTable("orders"); return TRUE;
        case IDC_BTN_CUST:
        case IDM_VIEW_CUSTOMERS: LoadTable("customers"); return TRUE;
        case IDC_BTN_EMP:
        case IDM_VIEW_EMPLOYEES: LoadTable("employees"); return TRUE;
        case IDC_BTN_PROD:
        case IDM_VIEW_PRODUCTS:  LoadTable("products"); return TRUE;
        case IDM_FILE_EXIT:      ::DestroyWindow(m_hWnd); return TRUE;
        case IDM_HELP_ABOUT:
            ::MessageBoxA(
                m_hWnd,
                "Northwind Order & Invoice Manager (MFC + .rc + ODBC + JSPI)\n\n"
                "Recompiled from freestanding C++ MFC directly to WebAssembly:\n"
                "- Live ODBC 3.0 queries (SELECT / INSERT / DELETE)\n"
                "- Synchronous MessageBox, DialogBoxParam (.rc), and GetSaveFileName via JSPI\n"
                "- Live Classic Win98 <-> Modern Fluent skin toggle via Win32 Registry",
                "About Northwind ERP",
                MB_OK | MB_ICONINFORMATION
            );
            return TRUE;
        }
        return FALSE;
    }

    virtual LRESULT WindowProc(UINT message, WPARAM wParam, LPARAM lParam) override {
        if (message == WM_DESTROY) {
            if (m_hDbc) { SQLDisconnect(m_hDbc); SQLFreeHandle(SQL_HANDLE_DBC, m_hDbc); m_hDbc = 0; }
            if (m_hEnv) { SQLFreeHandle(SQL_HANDLE_ENV, m_hEnv); m_hEnv = 0; }
            PostQuitMessage(0);
            return 0;
        }
        return CFrameWnd::WindowProc(message, wParam, lParam);
    }

    DECLARE_MESSAGE_MAP()
};

BEGIN_MESSAGE_MAP(CNorthwindFrame, CFrameWnd)
    ON_WM_CREATE()
END_MESSAGE_MAP()

class CNorthwindApp : public CWinApp {
public:
    CNorthwindFrame m_frame;
    CNorthwindApp() : CWinApp("Northwind ERP") {}

    virtual BOOL InitInstance() override {
        WNDCLASSA wc;
        ZeroMemory(&wc, sizeof(wc));
        wc.style         = CS_HREDRAW | CS_VREDRAW;
        wc.lpfnWndProc   = AfxWndProc;
        wc.hInstance     = m_frame.m_hInst;
        wc.hCursor       = ::LoadCursorA(0, (LPCSTR)32512);
        wc.hbrBackground = (HBRUSH)GetStockObject(LTGRAY_BRUSH);
        wc.lpszClassName = "NorthwindErpMfcClass";
        if (!::RegisterClassA(&wc)) return FALSE;

        if (!m_frame.Create(
            "NorthwindErpMfcClass",
            "Northwind Order & Invoice Manager (MFC + ODBC + JSPI)",
            WS_OVERLAPPEDWINDOW | WS_VISIBLE,
            90, 45, 600, 455
        )) {
            return FALSE;
        }
        m_pMainWnd = &m_frame;
        m_frame.ShowWindow(SW_SHOW);
        m_frame.UpdateWindow();
        // Load initial orders table via synchronous JSPI ODBC query
        m_frame.LoadTable("orders");
        return TRUE;
    }
};

static CNorthwindApp theApp;

extern "C" void __wasm_call_ctors(void);

extern "C" __attribute__((export_name("WinMain")))
int WINAPI WinMain(HINSTANCE hInstance, HINSTANCE, LPSTR, int) {
    __wasm_call_ctors();
    theApp.m_frame.m_hInst = hInstance;
    if (!theApp.InitInstance()) return 1;
    return 0;
}
