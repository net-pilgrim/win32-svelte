/**
 * mfc_entry.cpp - Entry point for Prosise MFC 2e apps in WebAssembly
 */

#include <afxwin.h>

extern "C" {
    void __wasm_call_ctors(void);
}

__attribute__((export_name("WinMain")))
int WINAPI WinMain(HINSTANCE hInstance, HINSTANCE hPrevInstance, LPSTR lpCmdLine, int nCmdShow) {
    __wasm_call_ctors();

    CWinApp* pApp = AfxGetApp();
    if (!pApp) {
        return -1;
    }

    pApp->m_nCmdShow = nCmdShow;
    if (!pApp->InitInstance()) {
        return -2;
    }

    MSG msg;
    while (GetMessage(&msg, NULL, 0, 0)) {
        TranslateMessage(&msg);
        DispatchMessage(&msg);
    }

    return (int)msg.wParam;
}
