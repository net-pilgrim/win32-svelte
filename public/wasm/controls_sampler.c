/**
 * main.c - Win32 Controls Sampler WebAssembly App for win32-svelte (C99 Freestanding)
 */

#include "windows.h"
#include "commctrl.h"

// Control IDs
#define IDC_BTN_CLICK       101
#define IDC_BTN_RESET       102
#define IDC_BTN_DISABLED    103
#define IDC_CHK_AUTOADV     104
#define IDC_CHK_EXTRA       105
#define IDC_RADIO_A         106
#define IDC_RADIO_B         107
#define IDC_RADIO_C         108

#define IDC_EDIT_NAME       109
#define IDC_COMBO_THEME     110
#define IDC_LIST_MODULES    111

#define IDC_SLIDER          112
#define IDC_PROGRESS        113

#define IDC_TABCONTROL      114
#define IDC_VIEW_LISTVIEW   115
#define IDC_VIEW_TREEVIEW   116
#define IDC_VIEW_LOG        117

#define IDC_LISTVIEW        118
#define IDC_TREEVIEW        119
#define IDC_EDIT_LOG        120
#define IDC_STATUSBAR       121

#define ID_TIMER_AUTOADV    1

// Global App State
static HWND g_hMainWnd = NULL;
static HWND g_hBtnClick = NULL;
static HWND g_hSlider = NULL;
static HWND g_hProgress = NULL;
static HWND g_hStatus = NULL;
static HWND g_hChkAuto = NULL;
static HWND g_hTab = NULL;

static HWND g_hListView = NULL;
static HWND g_hTreeView = NULL;
static HWND g_hEditLog = NULL;

static int g_clicks = 0;
static int g_sliderVal = 45;
static int g_autoAdvActive = 0;
static char g_logBuffer[4096] = "[Init] Win32 Controls Sampler loaded successfully.\r\n";

// Tiny helpers
static void int_to_str(int val, char *buf) {
    char tmp[16];
    int i = 0, j = 0;
    if (val == 0) { buf[0] = '0'; buf[1] = '\0'; return; }
    if (val < 0) { buf[j++] = '-'; val = -val; }
    while (val > 0) { tmp[i++] = (char)('0' + (val % 10)); val /= 10; }
    while (i > 0) { buf[j++] = tmp[--i]; }
    buf[j] = '\0';
}

static void str_append(char *dest, const char *src) {
    while (*dest) dest++;
    while ((*dest++ = *src++));
}

static void append_log(const char *msg) {
    str_append(g_logBuffer, msg);
    str_append(g_logBuffer, "\r\n");
    if (g_hEditLog) {
        SetWindowText(g_hEditLog, g_logBuffer);
    }
}

static void update_statusbar(void) {
    if (!g_hStatus) return;
    char rightPart[64] = "Slider: ";
    char numBuf[16];
    int_to_str(g_sliderVal, numBuf);
    str_append(rightPart, numBuf);
    str_append(rightPart, "% | Clicks: ");
    int_to_str(g_clicks, numBuf);
    str_append(rightPart, numBuf);

    SendMessage(g_hStatus, SB_SETTEXT, 0, (LPARAM)"Ready \x97 Click any control!");
    SendMessage(g_hStatus, SB_SETTEXT, 1, (LPARAM)rightPart);
}

static void switch_tab(int tabIndex) {
    ShowWindow(g_hListView, (tabIndex == 0) ? SW_SHOW : SW_HIDE);
    ShowWindow(g_hTreeView, (tabIndex == 1) ? SW_SHOW : SW_HIDE);
    ShowWindow(g_hEditLog, (tabIndex == 2) ? SW_SHOW : SW_HIDE);
}

// Window Procedure
LRESULT CALLBACK WndProc(HWND hwnd, UINT uMsg, WPARAM wParam, LPARAM lParam) {
    switch (uMsg) {
        case WM_CREATE: {
            g_hMainWnd = hwnd;
            InitCommonControls();

            // --- Top-Left GroupBox: &Buttons && Choices (x:10, y:10, w:295, h:175) ---
            CreateWindowEx(0, "BUTTON", "&Buttons && Choices", WS_CHILD | WS_VISIBLE | BS_GROUPBOX, 10, 10, 295, 175, hwnd, NULL, NULL, NULL);

            g_hBtnClick = CreateWindowEx(0, "BUTTON", "&Click Me", WS_CHILD | WS_VISIBLE | BS_PUSHBUTTON, 20, 32, 130, 26, hwnd, (HMENU)IDC_BTN_CLICK, NULL, NULL);
            CreateWindowEx(0, "BUTTON", "&Reset", WS_CHILD | WS_VISIBLE | BS_PUSHBUTTON, 160, 32, 135, 26, hwnd, (HMENU)IDC_BTN_RESET, NULL, NULL);
            
            CreateWindowEx(0, "BUTTON", "&Disabled", WS_CHILD | WS_VISIBLE | BS_PUSHBUTTON | WS_DISABLED, 20, 64, 275, 24, hwnd, (HMENU)IDC_BTN_DISABLED, NULL, NULL);

            g_hChkAuto = CreateWindowEx(0, "BUTTON", "&Auto-advance progress", WS_CHILD | WS_VISIBLE | BS_AUTOCHECKBOX, 20, 94, 275, 20, hwnd, (HMENU)IDC_CHK_AUTOADV, NULL, NULL);
            HWND hChkExtra = CreateWindowEx(0, "BUTTON", "&Enable extra option", WS_CHILD | WS_VISIBLE | BS_AUTOCHECKBOX, 20, 118, 275, 20, hwnd, (HMENU)IDC_CHK_EXTRA, NULL, NULL);
            SendMessage(hChkExtra, BM_SETCHECK, BST_CHECKED, 0);

            HWND hRadA = CreateWindowEx(0, "BUTTON", "&Option A", WS_CHILD | WS_VISIBLE | BS_AUTORADIOBUTTON | WS_GROUP, 20, 144, 90, 20, hwnd, (HMENU)IDC_RADIO_A, NULL, NULL);
            CreateWindowEx(0, "BUTTON", "O&ption B", WS_CHILD | WS_VISIBLE | BS_AUTORADIOBUTTON, 115, 144, 90, 20, hwnd, (HMENU)IDC_RADIO_B, NULL, NULL);
            CreateWindowEx(0, "BUTTON", "Op&tion C", WS_CHILD | WS_VISIBLE | BS_AUTORADIOBUTTON, 210, 144, 85, 20, hwnd, (HMENU)IDC_RADIO_C, NULL, NULL);
            SendMessage(hRadA, BM_SETCHECK, BST_CHECKED, 0);

            // --- Top-Right GroupBox: &Text && Selection (x:315, y:10, w:305, h:175) ---
            CreateWindowEx(0, "BUTTON", "&Text && Selection", WS_CHILD | WS_VISIBLE | BS_GROUPBOX, 315, 10, 305, 175, hwnd, NULL, NULL, NULL);

            CreateWindowEx(0, "STATIC", "&Name:", WS_CHILD | WS_VISIBLE, 328, 35, 60, 20, hwnd, NULL, NULL, NULL);
            CreateWindowEx(WS_EX_CLIENTEDGE, "EDIT", "Win32 WASM", WS_CHILD | WS_VISIBLE | ES_AUTOHSCROLL, 395, 33, 212, 24, hwnd, (HMENU)IDC_EDIT_NAME, NULL, NULL);

            CreateWindowEx(0, "STATIC", "&Theme:", WS_CHILD | WS_VISIBLE, 328, 68, 60, 20, hwnd, NULL, NULL, NULL);
            HWND hCombo = CreateWindowEx(0, "COMBOBOX", "", WS_CHILD | WS_VISIBLE | CBS_DROPDOWNLIST | WS_VSCROLL, 395, 66, 212, 22, hwnd, (HMENU)IDC_COMBO_THEME, NULL, NULL);
            SendMessage(hCombo, CB_ADDSTRING, 0, (LPARAM)"Windows 98");
            SendMessage(hCombo, CB_ADDSTRING, 0, (LPARAM)"Windows XP Luna");
            SendMessage(hCombo, CB_ADDSTRING, 0, (LPARAM)"Windows 2000");
            SendMessage(hCombo, CB_ADDSTRING, 0, (LPARAM)"Windows NT 4.0");
            SendMessage(hCombo, CB_SETCURSEL, 1, 0);

            CreateWindowEx(0, "STATIC", "&Modules:", WS_CHILD | WS_VISIBLE, 328, 96, 60, 20, hwnd, NULL, NULL, NULL);
            HWND hListMod = CreateWindowEx(WS_EX_CLIENTEDGE, "LISTBOX", "", WS_CHILD | WS_VISIBLE | WS_VSCROLL | LBS_STANDARD | LBS_NOTIFY, 395, 120, 212, 56, hwnd, (HMENU)IDC_LIST_MODULES, NULL, NULL);
            SendMessage(hListMod, LB_ADDSTRING, 0, (LPARAM)"KERNEL32.DLL");
            SendMessage(hListMod, LB_ADDSTRING, 0, (LPARAM)"USER32.DLL");
            SendMessage(hListMod, LB_ADDSTRING, 0, (LPARAM)"GDI32.DLL");
            SendMessage(hListMod, LB_ADDSTRING, 0, (LPARAM)"COMCTL32.DLL");
            SendMessage(hListMod, LB_ADDSTRING, 0, (LPARAM)"SHELL32.DLL");
            SendMessage(hListMod, LB_SETCURSEL, 0, 0);

            // --- Middle GroupBox: &Range && Progress (x:10, y:192, w:610, h:82) ---
            CreateWindowEx(0, "BUTTON", "&Range && Progress", WS_CHILD | WS_VISIBLE | BS_GROUPBOX, 10, 192, 610, 82, hwnd, NULL, NULL, NULL);

            CreateWindowEx(0, "STATIC", "&Slider (0-100):", WS_CHILD | WS_VISIBLE, 20, 214, 110, 20, hwnd, NULL, NULL, NULL);
            g_hSlider = CreateWindowEx(0, TRACKBAR_CLASS, "", WS_CHILD | WS_VISIBLE | TBS_HORZ, 135, 212, 475, 28, hwnd, (HMENU)IDC_SLIDER, NULL, NULL);
            SendMessage(g_hSlider, TBM_SETRANGE, TRUE, MAKELONG(0, 100));
            SendMessage(g_hSlider, TBM_SETPOS, TRUE, 45);

            CreateWindowEx(0, "STATIC", "Progress:", WS_CHILD | WS_VISIBLE, 20, 246, 110, 20, hwnd, NULL, NULL, NULL);
            g_hProgress = CreateWindowEx(0, PROGRESS_CLASS, "", WS_CHILD | WS_VISIBLE, 135, 244, 475, 22, hwnd, (HMENU)IDC_PROGRESS, NULL, NULL);
            SendMessage(g_hProgress, PBM_SETRANGE, 0, MAKELONG(0, 100));
            SendMessage(g_hProgress, PBM_SETPOS, 45, 0);

            // --- Bottom Section: Tab Control & Child Views (x:10, y:282, w:610, h:160) ---
            g_hTab = CreateWindowEx(0, WC_TABCONTROL, "", WS_CHILD | WS_VISIBLE | WS_TABSTOP, 10, 282, 610, 160, hwnd, (HMENU)IDC_TABCONTROL, NULL, NULL);
            
            TCITEMA tie;
            tie.mask = TCIF_TEXT;
            tie.pszText = "ListView";
            SendMessage(g_hTab, TCM_INSERTITEMA, 0, (LPARAM)&tie);
            tie.pszText = "TreeView";
            SendMessage(g_hTab, TCM_INSERTITEMA, 1, (LPARAM)&tie);
            tie.pszText = "Event Log";
            SendMessage(g_hTab, TCM_INSERTITEMA, 2, (LPARAM)&tie);

            // Tab 0: ListView
            g_hListView = CreateWindowEx(WS_EX_CLIENTEDGE, WC_LISTVIEW, "", WS_CHILD | WS_VISIBLE | LVS_REPORT, 18, 312, 594, 122, hwnd, (HMENU)IDC_LISTVIEW, NULL, NULL);
            
            LVCOLUMNA lvc;
            lvc.mask = LVCF_TEXT | LVCF_WIDTH | LVCF_SUBITEM;
            lvc.pszText = "Control";
            lvc.cx = 160;
            SendMessage(g_hListView, LVM_INSERTCOLUMNA, 0, (LPARAM)&lvc);
            lvc.pszText = "Win32 Class";
            lvc.cx = 180;
            SendMessage(g_hListView, LVM_INSERTCOLUMNA, 1, (LPARAM)&lvc);
            lvc.pszText = "Notes";
            lvc.cx = 230;
            SendMessage(g_hListView, LVM_INSERTCOLUMNA, 2, (LPARAM)&lvc);

            const char *rows[5][3] = {
                {"PushButton", "BUTTON", "Standard action button"},
                {"CheckBox", "BUTTON", "Auto-checkbox & toggles"},
                {"ComboBox", "COMBOBOX", "Dropdown selection list"},
                {"TrackBar", "TRACKBAR_CLASS", "Draggable range slider"},
                {"ListView", "WC_LISTVIEW", "Multi-column report view"}
            };
            for (int i = 0; i < 5; i++) {
                LVITEMA lvi;
                lvi.mask = LVIF_TEXT;
                lvi.iItem = i;
                lvi.iSubItem = 0;
                lvi.pszText = (LPSTR)rows[i][0];
                SendMessage(g_hListView, LVM_INSERTITEMA, 0, (LPARAM)&lvi);
                
                lvi.iSubItem = 1; lvi.pszText = (LPSTR)rows[i][1];
                SendMessage(g_hListView, LVM_SETITEMTEXT, i, (LPARAM)&lvi);
                lvi.iSubItem = 2; lvi.pszText = (LPSTR)rows[i][2];
                SendMessage(g_hListView, LVM_SETITEMTEXT, i, (LPARAM)&lvi);
            }

            // Tab 1: TreeView
            g_hTreeView = CreateWindowEx(WS_EX_CLIENTEDGE, WC_TREEVIEW, "", WS_CHILD | TVS_HASLINES | TVS_HASBUTTONS | TVS_LINESATROOT, 18, 312, 594, 122, hwnd, (HMENU)IDC_TREEVIEW, NULL, NULL);
            
            TVINSERTSTRUCTA tvis;
            ZeroMemory(&tvis, sizeof(tvis));
            tvis.hParent = TVI_ROOT;
            tvis.hInsertAfter = TVI_LAST;
            tvis.item.mask = TVIF_TEXT;
            tvis.item.pszText = "Win32 API";
            HTREEITEM hRoot = (HTREEITEM)SendMessage(g_hTreeView, TVM_INSERTITEMA, 0, (LPARAM)&tvis);

            tvis.hParent = hRoot;
            tvis.item.pszText = "USER32.DLL";
            SendMessage(g_hTreeView, TVM_INSERTITEMA, 0, (LPARAM)&tvis);
            tvis.item.pszText = "GDI32.DLL";
            SendMessage(g_hTreeView, TVM_INSERTITEMA, 0, (LPARAM)&tvis);
            tvis.item.pszText = "COMCTL32.DLL";
            SendMessage(g_hTreeView, TVM_INSERTITEMA, 0, (LPARAM)&tvis);

            // Tab 2: Event Log
            g_hEditLog = CreateWindowEx(WS_EX_CLIENTEDGE, "EDIT", g_logBuffer, WS_CHILD | ES_MULTILINE | ES_AUTOVSCROLL | WS_VSCROLL | ES_READONLY, 18, 312, 594, 122, hwnd, (HMENU)IDC_EDIT_LOG, NULL, NULL);

            // --- Status Bar ---
            g_hStatus = CreateWindowEx(0, STATUSCLASSNAME, "", WS_CHILD | WS_VISIBLE | SBARS_SIZEGRIP, 0, 0, 0, 0, hwnd, (HMENU)IDC_STATUSBAR, NULL, NULL);
            int parts[2] = { 320, -1 };
            SendMessage(g_hStatus, SB_SETPARTS, 2, (LPARAM)parts);
            update_statusbar();

            return 0;
        }

        case WM_HSCROLL: {
            if ((HWND)lParam == g_hSlider) {
                int pos = (int)SendMessage(g_hSlider, TBM_GETPOS, 0, 0);
                g_sliderVal = pos;
                SendMessage(g_hProgress, PBM_SETPOS, pos, 0);
                update_statusbar();
            }
            return 0;
        }

        case WM_TIMER: {
            if (wParam == ID_TIMER_AUTOADV) {
                g_sliderVal = (g_sliderVal + 5) % 101;
                SendMessage(g_hSlider, TBM_SETPOS, TRUE, g_sliderVal);
                SendMessage(g_hProgress, PBM_SETPOS, g_sliderVal, 0);
                update_statusbar();
            }
            return 0;
        }

        case WM_COMMAND: {
            WORD id = LOWORD(wParam);
            WORD code = HIWORD(wParam);

            if (id == IDC_BTN_CLICK) {
                g_clicks++;
                char msg[64] = "Clicked 'Click Me'! Total clicks: ";
                char num[16];
                int_to_str(g_clicks, num);
                str_append(msg, num);
                append_log(msg);
                update_statusbar();
                MessageBeep(0xFFFFFFFF);
                return 0;
            }

            if (id == IDC_BTN_RESET) {
                g_clicks = 0;
                g_sliderVal = 45;
                g_autoAdvActive = 0;
                KillTimer(hwnd, ID_TIMER_AUTOADV);
                SendMessage(g_hChkAuto, BM_SETCHECK, BST_UNCHECKED, 0);
                SendMessage(g_hSlider, TBM_SETPOS, TRUE, 45);
                SendMessage(g_hProgress, PBM_SETPOS, 45, 0);
                update_statusbar();
                append_log("Reset application state to defaults.");
                return 0;
            }

            if (id == IDC_CHK_AUTOADV) {
                int checked = (SendMessage(g_hChkAuto, BM_GETCHECK, 0, 0) == BST_CHECKED);
                if (checked) {
                    g_autoAdvActive = 1;
                    SetTimer(hwnd, ID_TIMER_AUTOADV, 400, NULL);
                    append_log("Auto-advance progress timer started (400ms).");
                } else {
                    g_autoAdvActive = 0;
                    KillTimer(hwnd, ID_TIMER_AUTOADV);
                    append_log("Auto-advance progress timer stopped.");
                }
                return 0;
            }

            if (id == IDC_COMBO_THEME && code == CBN_SELCHANGE) {
                HWND hCombo = (HWND)lParam;
                int sel = (int)SendMessage(hCombo, CB_GETCURSEL, 0, 0);
                char buf[64] = "Theme selected index: ";
                char num[16];
                int_to_str(sel, num);
                str_append(buf, num);
                append_log(buf);
                return 0;
            }

            if (id == IDC_LIST_MODULES && code == LBN_SELCHANGE) {
                HWND hList = (HWND)lParam;
                int sel = (int)SendMessage(hList, LB_GETCURSEL, 0, 0);
                char buf[64] = "Module selected index: ";
                char num[16];
                int_to_str(sel, num);
                str_append(buf, num);
                append_log(buf);
                return 0;
            }

            return 0;
        }

        case WM_NOTIFY: {
            LPNMHDR lpnm = (LPNMHDR)lParam;
            if (lpnm->hwndFrom == g_hTab && lpnm->code == TCN_SELCHANGE) {
                int sel = (int)TabCtrl_GetCurSel(g_hTab);
                switch_tab(sel);
                char buf[48] = "Switched to tab index: ";
                char num[16];
                int_to_str(sel, num);
                str_append(buf, num);
                append_log(buf);
            }
            return 0;
        }

        case WM_SIZE: {
            if (g_hStatus) {
                SendMessage(g_hStatus, WM_SIZE, 0, 0);
            }
            return 0;
        }

        case WM_DESTROY: {
            PostQuitMessage(0);
            return 0;
        }
    }
    return DefWindowProc(hwnd, uMsg, wParam, lParam);
}

int WINAPI WinMain(HINSTANCE hInstance, HINSTANCE hPrevInstance, LPSTR lpCmdLine, int nCmdShow) {
    (void)hPrevInstance;
    (void)lpCmdLine;
    (void)nCmdShow;

    WNDCLASSEX wc;
    wc.cbSize = sizeof(WNDCLASSEX);
    wc.style = CS_HREDRAW | CS_VREDRAW;
    wc.lpfnWndProc = WndProc;
    wc.cbClsExtra = 0;
    wc.cbWndExtra = 0;
    wc.hInstance = hInstance;
    wc.hIcon = NULL;
    wc.hCursor = NULL;
    wc.hbrBackground = (HBRUSH)(COLOR_BTNFACE + 1);
    wc.lpszMenuName = NULL;
    wc.lpszClassName = "ControlsSamplerClass";
    wc.hIconSm = NULL;

    RegisterClassEx(&wc);

    HWND hwnd = CreateWindowEx(
        0,
        "ControlsSamplerClass",
        "Win32 Controls Sampler (WASM C99)",
        WS_OVERLAPPEDWINDOW | WS_VISIBLE,
        CW_USEDEFAULT, CW_USEDEFAULT, 640, 500,
        NULL, NULL, hInstance, NULL
    );

    if (!hwnd) return 0;

    MSG msg;
    while (GetMessage(&msg, NULL, 0, 0)) {
        TranslateMessage(&msg);
        DispatchMessage(&msg);
    }

    return (int)msg.wParam;
}
