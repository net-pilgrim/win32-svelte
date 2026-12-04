/*
 * afxwin.h - Freestanding C++ Microsoft Foundation Classes (MFC) Header for WebAssembly (WASM32)
 *
 * Provides minimal object-oriented MFC class hierarchy for freestanding C++:
 * - CObject: Basic RTTI and runtime class helpers
 * - CCmdTarget: Command target base class
 * - CWnd: HWND encapsulation, ShowWindow, UpdateWindow, SetWindowText, Invalidate
 * - CFrameWnd: Single-document interface (SDI) frame window creation
 * - CPaintDC: Scoped BeginPaint / EndPaint device context wrapper
 * - CWinApp: Application object lifecycle (InitInstance)
 */

#ifndef _AFXWIN_H
#define _AFXWIN_H

#include "windows.h"

// Freestanding C++ runtime stubs
#ifdef __cplusplus
extern "C" {
#ifndef memset
    inline void* memset(void* dest, int c, unsigned long n) {
        char* d = (char*)dest;
        while (n--) *d++ = (char)c;
        return dest;
    }
#endif
    inline int __cxa_atexit(void (*)(void*), void*, void*) {
        return 0;
    }
}

void operator delete(void*) noexcept {}
void operator delete(void*, unsigned long) noexcept {}
#endif

#ifdef __cplusplus

class CObject {
public:
    virtual ~CObject() {}
    virtual const char* GetRuntimeClass() const { return "CObject"; }
    virtual BOOL IsKindOf(const char* className) const {
        return className && className[0] == 'C' && className[1] == 'O';
    }
};

class CCmdTarget : public CObject {
public:
    virtual const char* GetRuntimeClass() const { return "CCmdTarget"; }
};

class CWnd : public CCmdTarget {
public:
    HWND m_hWnd;

    CWnd() : m_hWnd(NULL) {}
    virtual ~CWnd() {}

    virtual const char* GetRuntimeClass() const { return "CWnd"; }

    BOOL Attach(HWND hWnd) {
        m_hWnd = hWnd;
        return m_hWnd != NULL;
    }

    HWND Detach() {
        HWND hWnd = m_hWnd;
        m_hWnd = NULL;
        return hWnd;
    }

    BOOL ShowWindow(int nCmdShow = SW_SHOW) {
        return ::ShowWindow(m_hWnd, nCmdShow);
    }

    BOOL UpdateWindow() {
        return ::UpdateWindow(m_hWnd);
    }

    BOOL SetWindowText(LPCSTR lpszString) {
        return ::SetWindowTextA(m_hWnd, lpszString);
    }

    int GetWindowText(LPSTR lpString, int nMaxCount) {
        return ::GetWindowTextA(m_hWnd, lpString, nMaxCount);
    }

    BOOL Invalidate(BOOL bErase = TRUE) {
        return ::InvalidateRect(m_hWnd, NULL, bErase);
    }

    BOOL InvalidateRect(LPCRECT lpRect, BOOL bErase = TRUE) {
        return ::InvalidateRect(m_hWnd, lpRect, bErase);
    }

    BOOL GetClientRect(LPRECT lpRect) {
        return ::GetClientRect(m_hWnd, lpRect);
    }

    LRESULT SendMessage(UINT message, WPARAM wParam = 0, LPARAM lParam = 0) {
        return ::SendMessageA(m_hWnd, message, wParam, lParam);
    }

    BOOL PostMessage(UINT message, WPARAM wParam = 0, LPARAM lParam = 0) {
        return ::PostMessageA(m_hWnd, message, wParam, lParam);
    }

    UINT_PTR SetTimer(UINT_PTR nIDEvent, UINT nElapse) {
        return ::SetTimer(m_hWnd, nIDEvent, nElapse, NULL);
    }

    BOOL KillTimer(UINT_PTR nIDEvent) {
        return ::KillTimer(m_hWnd, nIDEvent);
    }
};

class CFrameWnd : public CWnd {
public:
    virtual const char* GetRuntimeClass() const { return "CFrameWnd"; }

    BOOL Create(
        LPCSTR lpszClassName,
        LPCSTR lpszWindowName,
        DWORD dwStyle = WS_OVERLAPPEDWINDOW | WS_VISIBLE,
        int x = 140,
        int y = 100,
        int nWidth = 380,
        int nHeight = 280,
        HWND hWndParent = NULL,
        HMENU hMenu = NULL,
        HINSTANCE hInstance = NULL
    ) {
        m_hWnd = ::CreateWindowExA(
            0,
            lpszClassName,
            lpszWindowName,
            dwStyle,
            x, y, nWidth, nHeight,
            hWndParent,
            hMenu,
            hInstance,
            NULL
        );
        return m_hWnd != NULL;
    }
};

class CDC : public CObject {
public:
    HDC m_hDC;

    CDC() : m_hDC(NULL) {}
    virtual ~CDC() {}

    virtual const char* GetRuntimeClass() const { return "CDC"; }

    BOOL Rectangle(int left, int top, int right, int bottom) {
        return ::Rectangle(m_hDC, left, top, right, bottom);
    }

    BOOL Ellipse(int left, int top, int right, int bottom) {
        return ::Ellipse(m_hDC, left, top, right, bottom);
    }

    BOOL TextOut(int x, int y, LPCSTR lpString, int nCount) {
        return ::TextOutA(m_hDC, x, y, lpString, nCount);
    }

    COLORREF SetTextColor(COLORREF crColor) {
        return ::SetTextColor(m_hDC, crColor);
    }

    int DrawText(LPCSTR lpchText, int nCount, LPRECT lpRect, UINT uFormat) {
        return ::DrawTextA(m_hDC, lpchText, nCount, lpRect, uFormat);
    }

    BOOL FillRect(LPCRECT lpRect, HBRUSH hbr) {
        return ::FillRect(m_hDC, lpRect, hbr);
    }

    HGDIOBJ SelectObject(HGDIOBJ h) {
        return ::SelectObject(m_hDC, h);
    }
};

class CPaintDC : public CDC {
public:
    PAINTSTRUCT m_ps;
    HWND m_hWnd;

    CPaintDC(CWnd* pWnd) : m_hWnd(pWnd ? pWnd->m_hWnd : NULL) {
        m_hDC = ::BeginPaint(m_hWnd, &m_ps);
    }

    CPaintDC(HWND hWnd) : m_hWnd(hWnd) {
        m_hDC = ::BeginPaint(m_hWnd, &m_ps);
    }

    ~CPaintDC() {
        if (m_hWnd) {
            ::EndPaint(m_hWnd, &m_ps);
        }
    }
};

class CArchive {
public:
    BOOL m_bStoring;

    CArchive(BOOL bStoring = FALSE) : m_bStoring(bStoring) {}
    BOOL IsStoring() const { return m_bStoring; }
    BOOL IsLoading() const { return !m_bStoring; }

    CArchive& operator<<(int) { return *this; }
    CArchive& operator>>(int&) { return *this; }
    CArchive& operator<<(unsigned int) { return *this; }
    CArchive& operator>>(unsigned int&) { return *this; }
    CArchive& operator<<(long) { return *this; }
    CArchive& operator>>(long&) { return *this; }
    CArchive& operator<<(float) { return *this; }
    CArchive& operator>>(float&) { return *this; }
    CArchive& operator<<(double) { return *this; }
    CArchive& operator>>(double&) { return *this; }
    CArchive& operator<<(const char*) { return *this; }
};

class CDocument;

class CView : public CWnd {
public:
    CDocument* m_pDocument;

    CView() : m_pDocument(NULL) {}
    virtual ~CView() {}

    virtual const char* GetRuntimeClass() const { return "CView"; }

    CDocument* GetDocument() const { return m_pDocument; }

    virtual void OnDraw(CDC* pDC) = 0;

    virtual void OnInitialUpdate() {}

    virtual void OnUpdate(CView* pSender = NULL, LPARAM lHint = 0, CObject* pHint = NULL) {
        Invalidate(TRUE);
    }
};

class CDocument : public CCmdTarget {
public:
    CView* m_pView;
    BOOL m_bModified;
    char m_szTitle[64];

    CDocument() : m_pView(NULL), m_bModified(FALSE) {
        m_szTitle[0] = '\0';
    }
    virtual ~CDocument() {
        DeleteContents();
    }

    virtual const char* GetRuntimeClass() const { return "CDocument"; }

    virtual BOOL OnNewDocument() {
        DeleteContents();
        m_bModified = FALSE;
        return TRUE;
    }

    virtual BOOL OnOpenDocument(LPCSTR lpszPathName) {
        DeleteContents();
        m_bModified = FALSE;
        return TRUE;
    }

    virtual BOOL OnSaveDocument(LPCSTR lpszPathName) {
        m_bModified = FALSE;
        return TRUE;
    }

    virtual void DeleteContents() {}

    virtual void Serialize(CArchive& ar) {}

    void SetModifiedFlag(BOOL bModified = TRUE) {
        m_bModified = bModified;
    }

    BOOL IsModified() const {
        return m_bModified;
    }

    void SetTitle(LPCSTR lpszTitle) {
        if (!lpszTitle) return;
        int i = 0;
        while (i < 63 && lpszTitle[i]) {
            m_szTitle[i] = lpszTitle[i];
            i++;
        }
        m_szTitle[i] = '\0';
    }

    LPCSTR GetTitle() const {
        return m_szTitle;
    }

    void AddView(CView* pView) {
        m_pView = pView;
        if (pView) pView->m_pDocument = this;
    }

    void RemoveView(CView* pView) {
        if (m_pView == pView) {
            if (pView) pView->m_pDocument = NULL;
            m_pView = NULL;
        }
    }

    void UpdateAllViews(CView* pSender = NULL, LPARAM lHint = 0, CObject* pHint = NULL) {
        if (m_pView) {
            m_pView->OnUpdate(pSender, lHint, pHint);
        }
    }
};

class CDocTemplate : public CCmdTarget {
public:
    UINT m_nIDResource;
    CDocument* m_pOnlyDoc;

    CDocTemplate(UINT nIDResource = 0) : m_nIDResource(nIDResource), m_pOnlyDoc(NULL) {}
    virtual ~CDocTemplate() {}

    virtual const char* GetRuntimeClass() const { return "CDocTemplate"; }
};

class CSingleDocTemplate : public CDocTemplate {
public:
    CSingleDocTemplate(
        UINT nIDResource = 0,
        const char* pDocClass = NULL,
        const char* pFrameClass = NULL,
        const char* pViewClass = NULL
    ) : CDocTemplate(nIDResource) {}

    virtual const char* GetRuntimeClass() const { return "CSingleDocTemplate"; }
};

class CWinApp : public CCmdTarget {
public:
    CWnd* m_pMainWnd;
    LPCSTR m_pszAppName;
    CDocTemplate* m_pDocTemplate;

    CWinApp(LPCSTR appName = "MFC Application")
        : m_pMainWnd(NULL), m_pszAppName(appName), m_pDocTemplate(NULL) {}
    virtual ~CWinApp() {}

    virtual const char* GetRuntimeClass() const { return "CWinApp"; }

    virtual BOOL InitInstance() {
        return TRUE;
    }

    virtual int ExitInstance() {
        return 0;
    }

    void AddDocTemplate(CDocTemplate* pTemplate) {
        m_pDocTemplate = pTemplate;
    }
};

#endif // __cplusplus

#endif // _AFXWIN_H
