/*
 * afxwin.h - Freestanding C++ Microsoft Foundation Classes (MFC) Header for WebAssembly & Win32 Tests
 */

#ifndef _AFXWIN_H
#define _AFXWIN_H

#include "windows.h"
#include <stdlib.h>
#include <stdio.h>
#include <string.h>

#ifdef __cplusplus
__attribute__((weak)) void* operator new(size_t size) {
    return malloc(size ? size : 1);
}

__attribute__((weak)) void* operator new[](size_t size) {
    return malloc(size ? size : 1);
}

__attribute__((weak)) void operator delete(void* ptr) noexcept { free(ptr); }
__attribute__((weak)) void operator delete(void* ptr, size_t) noexcept { free(ptr); }
__attribute__((weak)) void operator delete[](void* ptr) noexcept { free(ptr); }
__attribute__((weak)) void operator delete[](void* ptr, size_t) noexcept { free(ptr); }
#endif // __cplusplus

#ifndef _T
#define _T(x) x
#endif
#define afx_msg
#ifndef ZeroMemory
#define ZeroMemory(d, l) memset((d), 0, (l))
#endif

#ifndef WM_SETCURSOR
#define WM_SETCURSOR 0x0020
#endif

#ifdef __cplusplus

// Forward declarations
class CWnd;
class CWinApp;
class CScrollBar;
class CDC;
class CCreateContext;

inline CWnd* g_pCreatingWnd = 0;
inline CWinApp* g_pTheApp = 0;
inline LRESULT CALLBACK AfxWndProc(HWND hWnd, UINT msg, WPARAM wParam, LPARAM lParam);

// Geometry classes
class CSize : public SIZE {
public:
    CSize() { cx = 0; cy = 0; }
    CSize(int initCX, int initCY) { cx = initCX; cy = initCY; }
    CSize(SIZE initSize) { *(SIZE*)this = initSize; }
    CSize(POINT initPt) { cx = initPt.x; cy = initPt.y; }
    CSize(DWORD dwSize) { cx = (short)LOWORD(dwSize); cy = (short)HIWORD(dwSize); }
    BOOL operator==(SIZE size) const { return cx == size.cx && cy == size.cy; }
    BOOL operator!=(SIZE size) const { return cx != size.cx || cy != size.cy; }
    void operator+=(SIZE size) { cx += size.cx; cy += size.cy; }
    void operator-=(SIZE size) { cx -= size.cx; cy -= size.cy; }
    CSize operator+(SIZE size) const { return CSize(cx + size.cx, cy + size.cy); }
    CSize operator-(SIZE size) const { return CSize(cx - size.cx, cy - size.cy); }
    CSize operator-() const { return CSize(-cx, -cy); }
};

class CPoint : public POINT {
public:
    CPoint() { x = 0; y = 0; }
    CPoint(int initX, int initY) { x = initX; y = initY; }
    CPoint(POINT initPt) { *(POINT*)this = initPt; }
    CPoint(SIZE initSize) { x = initSize.cx; y = initSize.cy; }
    CPoint(DWORD dwPoint) { x = (short)LOWORD(dwPoint); y = (short)HIWORD(dwPoint); }
    void Offset(int xOffset, int yOffset) { x += xOffset; y += yOffset; }
    void Offset(POINT point) { x += point.x; y += point.y; }
    void Offset(SIZE size) { x += size.cx; y += size.cy; }
    BOOL operator==(POINT point) const { return x == point.x && y == point.y; }
    BOOL operator!=(POINT point) const { return x != point.x || y != point.y; }
    void operator+=(SIZE size) { x += size.cx; y += size.cy; }
    void operator-=(SIZE size) { x -= size.cx; y -= size.cy; }
    void operator+=(POINT point) { x += point.x; y += point.y; }
    void operator-=(POINT point) { x -= point.x; y -= point.y; }
    CPoint operator+(SIZE size) const { return CPoint(x + size.cx, y + size.cy); }
    CPoint operator-(SIZE size) const { return CPoint(x - size.cx, y - size.cy); }
    CPoint operator-() const { return CPoint(-x, -y); }
    CPoint operator+(POINT point) const { return CPoint(x + point.x, y + point.y); }
    CSize operator-(POINT point) const { return CSize(x - point.x, y - point.y); }
    class CRect operator+(const RECT* lpRect) const;
    class CRect operator-(const RECT* lpRect) const;
};

class CRect : public RECT {
public:
    CRect() { left = 0; top = 0; right = 0; bottom = 0; }
    CRect(int l, int t, int r, int b) { left = l; top = t; right = r; bottom = b; }
    CRect(const RECT& srcRect) { *(RECT*)this = srcRect; }
    CRect(LPCRECT lpSrcRect) { if (lpSrcRect) *(RECT*)this = *lpSrcRect; else SetRectEmpty(); }
    CRect(POINT point, SIZE size) { left = point.x; top = point.y; right = point.x + size.cx; bottom = point.y + size.cy; }
    CRect(POINT topLeft, POINT bottomRight) { left = topLeft.x; top = topLeft.y; right = bottomRight.x; bottom = bottomRight.y; }

    int Width() const { return right - left; }
    int Height() const { return bottom - top; }
    CSize Size() const { return CSize(Width(), Height()); }
    CPoint TopLeft() const { return CPoint(left, top); }
    CPoint BottomRight() const { return CPoint(right, bottom); }
    BOOL IsRectEmpty() const { return (left >= right || top >= bottom); }
    BOOL IsRectNull() const { return (left == 0 && top == 0 && right == 0 && bottom == 0); }
    BOOL PtInRect(POINT point) const {
        return point.x >= left && point.x < right && point.y >= top && point.y < bottom;
    }
    void SetRect(int l, int t, int r, int b) { left = l; top = t; right = r; bottom = b; }
    void SetRect(POINT topLeft, POINT bottomRight) { left = topLeft.x; top = topLeft.y; right = bottomRight.x; bottom = bottomRight.y; }
    void SetRectEmpty() { left = top = right = bottom = 0; }
    void CopyRect(LPCRECT lpSrcRect) { if (lpSrcRect) *(RECT*)this = *lpSrcRect; else SetRectEmpty(); }
    BOOL EqualRect(LPCRECT lpRect) const {
        if (!lpRect) return IsRectEmpty();
        return left == lpRect->left && top == lpRect->top && right == lpRect->right && bottom == lpRect->bottom;
    }
    void InflateRect(int l, int t, int r, int b) { left -= l; top -= t; right += r; bottom += b; }
    void InflateRect(SIZE size) { left -= size.cx; top -= size.cy; right += size.cx; bottom += size.cy; }
    void InflateRect(const RECT& rect) { left -= rect.left; top -= rect.top; right += rect.right; bottom += rect.bottom; }
    void InflateRect(int x, int y) { left -= x; top -= y; right += x; bottom += y; }
    void DeflateRect(int l, int t, int r, int b) { left += l; top += t; right -= r; bottom -= b; }
    void DeflateRect(SIZE size) { left += size.cx; top += size.cy; right -= size.cx; bottom -= size.cy; }
    void DeflateRect(const RECT& rect) { left += rect.left; top += rect.top; right -= rect.right; bottom -= rect.bottom; }
    void DeflateRect(int x, int y) { left += x; top += y; right -= x; bottom -= y; }
    void OffsetRect(int x, int y) { left += x; top += y; right += x; bottom += y; }
    void OffsetRect(POINT point) { left += point.x; top += point.y; right += point.x; bottom += point.y; }
    void OffsetRect(SIZE size) { left += size.cx; top += size.cy; right += size.cx; bottom += size.cy; }
    void NormalizeRect() {
        int nTemp;
        if (left > right) { nTemp = left; left = right; right = nTemp; }
        if (top > bottom) { nTemp = top; top = bottom; bottom = nTemp; }
    }
    int IntersectRect(LPCRECT lpRect1, LPCRECT lpRect2) {
        if (!lpRect1 || !lpRect2) { SetRectEmpty(); return FALSE; }
        left = lpRect1->left > lpRect2->left ? lpRect1->left : lpRect2->left;
        top = lpRect1->top > lpRect2->top ? lpRect1->top : lpRect2->top;
        right = lpRect1->right < lpRect2->right ? lpRect1->right : lpRect2->right;
        bottom = lpRect1->bottom < lpRect2->bottom ? lpRect1->bottom : lpRect2->bottom;
        if (IsRectEmpty()) { SetRectEmpty(); return FALSE; }
        return TRUE;
    }
    int UnionRect(LPCRECT lpRect1, LPCRECT lpRect2) {
        if (!lpRect1) { if (!lpRect2) { SetRectEmpty(); return FALSE; } *this = *lpRect2; return !IsRectEmpty(); }
        if (!lpRect2) { *this = *lpRect1; return !IsRectEmpty(); }
        left = lpRect1->left < lpRect2->left ? lpRect1->left : lpRect2->left;
        top = lpRect1->top < lpRect2->top ? lpRect1->top : lpRect2->top;
        right = lpRect1->right > lpRect2->right ? lpRect1->right : lpRect2->right;
        bottom = lpRect1->bottom > lpRect2->bottom ? lpRect1->bottom : lpRect2->bottom;
        return !IsRectEmpty();
    }

    operator LPCRECT() const { return this; }
    operator LPRECT() { return this; }

    BOOL operator==(const RECT& rect) const { return EqualRect(&rect); }
    BOOL operator!=(const RECT& rect) const { return !EqualRect(&rect); }
    void operator+=(POINT point) { OffsetRect(point); }
    void operator+=(SIZE size) { OffsetRect(size); }
    void operator+=(LPCRECT lpRect) { InflateRect(*lpRect); }
    void operator-=(POINT point) { OffsetRect(-point.x, -point.y); }
    void operator-=(SIZE size) { OffsetRect(-size.cx, -size.cy); }
    void operator-=(LPCRECT lpRect) { DeflateRect(*lpRect); }
    void operator&=(const RECT& rect) { IntersectRect(this, &rect); }
    void operator|=(const RECT& rect) { UnionRect(this, &rect); }

    CRect operator+(POINT point) const { CRect rect(*this); rect.OffsetRect(point); return rect; }
    CRect operator-(POINT point) const { CRect rect(*this); rect.OffsetRect(-point.x, -point.y); return rect; }
    CRect operator+(SIZE size) const { CRect rect(*this); rect.OffsetRect(size); return rect; }
    CRect operator-(SIZE size) const { CRect rect(*this); rect.OffsetRect(-size.cx, -size.cy); return rect; }
    CRect operator+(LPCRECT lpRect) const { CRect rect(*this); rect.InflateRect(*lpRect); return rect; }
    CRect operator-(LPCRECT lpRect) const { CRect rect(*this); rect.DeflateRect(*lpRect); return rect; }
    CRect operator&(const RECT& rect) const { CRect rectResult; rectResult.IntersectRect(this, &rect); return rectResult; }
    CRect operator|(const RECT& rect) const { CRect rectResult; rectResult.UnionRect(this, &rect); return rectResult; }
};

inline CRect CPoint::operator+(const RECT* lpRect) const { return CRect(lpRect) + *this; }
inline CRect CPoint::operator-(const RECT* lpRect) const { return CRect(-lpRect->left, -lpRect->top, -lpRect->right, -lpRect->bottom) + *this; }

// Minimal freestanding CString
class CString {
private:
    char* m_pszData;

    void Init() {
        m_pszData = new char[1];
        m_pszData[0] = '\0';
    }

    void Copy(const char* src) {
        if (!src) src = "";
        unsigned long len = 0;
        while (src[len]) len++;
        m_pszData = new char[len + 1];
        for (unsigned long i = 0; i <= len; i++) m_pszData[i] = src[i];
    }

public:
    CString() { Init(); }
    CString(const CString& stringSrc) { Copy(stringSrc.m_pszData); }
    CString(char ch, int nRepeat = 1) {
        if (nRepeat < 0) nRepeat = 0;
        m_pszData = new char[nRepeat + 1];
        for (int i = 0; i < nRepeat; i++) m_pszData[i] = ch;
        m_pszData[nRepeat] = '\0';
    }
    CString(LPCSTR lpsz) { Copy(lpsz); }
    CString(LPCSTR lpch, int nLength) {
        if (!lpch) lpch = "";
        if (nLength < 0) nLength = 0;
        m_pszData = new char[nLength + 1];
        for (int i = 0; i < nLength; i++) m_pszData[i] = lpch[i];
        m_pszData[nLength] = '\0';
    }

    ~CString() {
        if (m_pszData) {
            delete[] m_pszData;
            m_pszData = 0;
        }
    }

    int GetLength() const {
        if (!m_pszData) return 0;
        int len = 0;
        while (m_pszData[len]) len++;
        return len;
    }

    BOOL IsEmpty() const { return !m_pszData || m_pszData[0] == '\0'; }
    void Empty() {
        if (m_pszData) delete[] m_pszData;
        Init();
    }

    char GetAt(int nIndex) const { return m_pszData[nIndex]; }
    char operator[](int nIndex) const { return m_pszData[nIndex]; }
    void SetAt(int nIndex, char ch) { if (m_pszData && nIndex >= 0 && nIndex < GetLength()) m_pszData[nIndex] = ch; }

    operator LPCSTR() const { return m_pszData ? m_pszData : ""; }

    const CString& operator=(const CString& stringSrc) {
        if (this != &stringSrc) {
            delete[] m_pszData;
            Copy(stringSrc.m_pszData);
        }
        return *this;
    }

    const CString& operator=(LPCSTR lpsz) {
        delete[] m_pszData;
        Copy(lpsz);
        return *this;
    }

    const CString& operator=(char ch) {
        delete[] m_pszData;
        m_pszData = new char[2];
        m_pszData[0] = ch;
        m_pszData[1] = '\0';
        return *this;
    }

    const CString& operator+=(const CString& string) {
        int len1 = GetLength();
        int len2 = string.GetLength();
        char* newData = new char[len1 + len2 + 1];
        for (int i = 0; i < len1; i++) newData[i] = m_pszData[i];
        for (int i = 0; i <= len2; i++) newData[len1 + i] = string.m_pszData[i];
        delete[] m_pszData;
        m_pszData = newData;
        return *this;
    }

    const CString& operator+=(char ch) {
        char buf[2] = { ch, '\0' };
        return *this += buf;
    }

    const CString& operator+=(LPCSTR lpsz) {
        if (!lpsz) return *this;
        int len1 = GetLength();
        int len2 = 0;
        while (lpsz[len2]) len2++;
        char* newData = new char[len1 + len2 + 1];
        for (int i = 0; i < len1; i++) newData[i] = m_pszData[i];
        for (int i = 0; i <= len2; i++) newData[len1 + i] = lpsz[i];
        delete[] m_pszData;
        m_pszData = newData;
        return *this;
    }

    friend CString operator+(const CString& string1, const CString& string2) {
        CString s(string1);
        s += string2;
        return s;
    }
    friend CString operator+(const CString& string, LPCSTR lpsz) {
        CString s(string);
        s += lpsz;
        return s;
    }
    friend CString operator+(LPCSTR lpsz, const CString& string) {
        CString s(lpsz);
        s += string;
        return s;
    }
    friend CString operator+(const CString& string, char ch) {
        CString s(string);
        s += ch;
        return s;
    }
    friend CString operator+(char ch, const CString& string) {
        CString s(ch);
        s += string;
        return s;
    }

    int Compare(LPCSTR lpsz) const {
        const char* s1 = m_pszData ? m_pszData : "";
        const char* s2 = lpsz ? lpsz : "";
        while (*s1 && *s1 == *s2) { s1++; s2++; }
        return *(unsigned char*)s1 - *(unsigned char*)s2;
    }

    int CompareNoCase(LPCSTR lpsz) const {
        const char* s1 = m_pszData ? m_pszData : "";
        const char* s2 = lpsz ? lpsz : "";
        while (*s1 && *s2) {
            char c1 = *s1 >= 'A' && *s1 <= 'Z' ? *s1 + 32 : *s1;
            char c2 = *s2 >= 'A' && *s2 <= 'Z' ? *s2 + 32 : *s2;
            if (c1 != c2) return (unsigned char)c1 - (unsigned char)c2;
            s1++; s2++;
        }
        return (unsigned char)(*s1 >= 'A' && *s1 <= 'Z' ? *s1 + 32 : *s1) - 
               (unsigned char)(*s2 >= 'A' && *s2 <= 'Z' ? *s2 + 32 : *s2);
    }

    BOOL operator==(LPCSTR lpsz) const { return Compare(lpsz) == 0; }
    BOOL operator==(const CString& str) const { return Compare(str.m_pszData) == 0; }
    BOOL operator!=(LPCSTR lpsz) const { return Compare(lpsz) != 0; }
    BOOL operator!=(const CString& str) const { return Compare(str.m_pszData) != 0; }
    BOOL operator<(LPCSTR lpsz) const { return Compare(lpsz) < 0; }
    BOOL operator>(LPCSTR lpsz) const { return Compare(lpsz) > 0; }

    void Format(LPCSTR lpszFormat, ...) {
        if (!lpszFormat) { Empty(); return; }
        char buf[1024];
        va_list args;
        va_start(args, lpszFormat);
        vsnprintf(buf, sizeof(buf), lpszFormat, args);
        va_end(args);
        *this = buf;
    }
};

// CObject & CCmdTarget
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
    virtual BOOL _DispatchMessage(UINT msg, WPARAM wParam, LPARAM lParam, LRESULT* pResult) {
        return FALSE;
    }
};

// GDI wrappers
class CGdiObject : public CObject {
public:
    HGDIOBJ m_hObject;
    CGdiObject() : m_hObject(0) {}
    BOOL CreateStockObject(int nIndex) { m_hObject = (HGDIOBJ)::GetStockObject(nIndex); return m_hObject != NULL; }
    virtual ~CGdiObject() { DeleteObject(); }
    BOOL DeleteObject() {
        if (m_hObject) {
            BOOL b = ::DeleteObject(m_hObject);
            m_hObject = 0;
            return b;
        }
        return TRUE;
    }
    operator HGDIOBJ() const { return m_hObject; }
};

class CPen : public CGdiObject {
public:
    CPen() {}
    CPen(int nPenStyle, int nWidth, COLORREF crColor) {
        m_hObject = ::CreatePen(nPenStyle, nWidth, crColor);
    }
    BOOL CreatePen(int nPenStyle, int nWidth, COLORREF crColor) {
        m_hObject = ::CreatePen(nPenStyle, nWidth, crColor);
        return m_hObject != 0;
    }
    operator HPEN() const { return (HPEN)m_hObject; }
};

class CBrush : public CGdiObject {
public:
    CBrush() {}
    CBrush(COLORREF crColor) { m_hObject = (HGDIOBJ)::CreateSolidBrush(crColor); }
    BOOL CreateSolidBrush(COLORREF crColor) {
        m_hObject = ::CreateSolidBrush(crColor);
        return m_hObject != 0;
    }
    BOOL CreateHatchBrush(int nIndex, COLORREF crColor) {
        m_hObject = ::CreateHatchBrush(nIndex, crColor);
        return m_hObject != 0;
    }
    operator HBRUSH() const { return (HBRUSH)m_hObject; }
};

class CFont : public CGdiObject {
public:
    CFont() {}
    BOOL CreateFontIndirect(const LOGFONT* lpLogFont) {
        m_hObject = ::CreateFontIndirectA(lpLogFont);
        return m_hObject != 0;
    }
    BOOL CreatePointFont(int nPointSize, LPCSTR lpszFaceName, CDC* pDC = 0) {
        LOGFONT lf;
        ZeroMemory(&lf, sizeof(lf));
        lf.lfHeight = -nPointSize * 10 / 72;
        int i = 0;
        while (lpszFaceName && lpszFaceName[i] && i < 31) {
            lf.lfFaceName[i] = lpszFaceName[i];
            i++;
        }
        lf.lfFaceName[i] = '\0';
        return CreateFontIndirect(&lf);
    }
    BOOL CreatePointFontIndirect(const LOGFONT* lpLogFont, CDC* pDC = 0) {
        if (!lpLogFont) return FALSE;
        LOGFONT lf = *lpLogFont;
        if (lf.lfHeight > 0) lf.lfHeight = -lf.lfHeight * 10 / 72;
        return CreateFontIndirect(&lf);
    }
    operator HFONT() const { return (HFONT)m_hObject; }
};

class CDC : public CObject {
public:
    HDC m_hDC;
    CDC() : m_hDC(0) {}
    virtual ~CDC() {}
    virtual const char* GetRuntimeClass() const { return "CDC"; }

    operator HDC() const { return m_hDC; }

    BOOL Rectangle(int left, int top, int right, int bottom) { return ::Rectangle(m_hDC, left, top, right, bottom); }
    BOOL Rectangle(LPCRECT lpRect) { return lpRect ? ::Rectangle(m_hDC, lpRect->left, lpRect->top, lpRect->right, lpRect->bottom) : FALSE; }
    BOOL Ellipse(int left, int top, int right, int bottom) { return ::Ellipse(m_hDC, left, top, right, bottom); }
    BOOL Ellipse(LPCRECT lpRect) { return lpRect ? ::Ellipse(m_hDC, lpRect->left, lpRect->top, lpRect->right, lpRect->bottom) : FALSE; }
    BOOL TextOut(int x, int y, LPCSTR lpString, int nCount) { return ::TextOutA(m_hDC, x, y, lpString, nCount); }
    BOOL TextOut(int x, int y, const CString& str) { return ::TextOutA(m_hDC, x, y, str, str.GetLength()); }
    COLORREF SetTextColor(COLORREF crColor) { return ::SetTextColor(m_hDC, crColor); }
    int DrawText(LPCSTR lpchText, int nCount, LPRECT lpRect, UINT uFormat) { return ::DrawTextA(m_hDC, lpchText, nCount, lpRect, uFormat); }
    int DrawText(const CString& str, LPRECT lpRect, UINT uFormat) { return ::DrawTextA(m_hDC, str, str.GetLength(), lpRect, uFormat); }
    BOOL FillRect(LPCRECT lpRect, HBRUSH hbr) { return ::FillRect(m_hDC, lpRect, hbr); }
    BOOL FillRect(LPCRECT lpRect, CBrush* pBrush) { return lpRect && pBrush ? ::FillRect(m_hDC, lpRect, (HBRUSH)(*pBrush)) : FALSE; }

    HGDIOBJ SelectObject(HGDIOBJ h) { return ::SelectObject(m_hDC, h); }
    CPen* SelectObject(CPen* pPen) { return (CPen*)::SelectObject(m_hDC, pPen ? (HGDIOBJ)*pPen : (HGDIOBJ)::GetStockObject(BLACK_PEN)); }
    CBrush* SelectObject(CBrush* pBrush) { return (CBrush*)::SelectObject(m_hDC, pBrush ? (HGDIOBJ)*pBrush : (HGDIOBJ)::GetStockObject(WHITE_BRUSH)); }
    CFont* SelectObject(CFont* pFont) { return (CFont*)::SelectObject(m_hDC, pFont ? (HGDIOBJ)*pFont : (HGDIOBJ)::GetStockObject(SYSTEM_FONT)); }

    HGDIOBJ SelectStockObject(int nIndex) { return ::SelectObject(m_hDC, ::GetStockObject(nIndex)); }

    BOOL MoveTo(int x, int y, LPPOINT lpPoint = 0) { return ::MoveToEx(m_hDC, x, y, lpPoint); }
    BOOL MoveTo(POINT point, LPPOINT lpPoint = 0) { return ::MoveToEx(m_hDC, point.x, point.y, lpPoint); }
    BOOL LineTo(int x, int y) { return ::LineTo(m_hDC, x, y); }
    BOOL LineTo(POINT point) { return ::LineTo(m_hDC, point.x, point.y); }
    BOOL Polyline(const POINT* lpPoints, int nCount) { return ::Polyline(m_hDC, lpPoints, nCount); }

    int SetMapMode(int nMapMode) { return ::SetMapMode(m_hDC, nMapMode); }
    BOOL SetWindowOrg(int x, int y, LPPOINT lpPoint = 0) { return ::SetWindowOrgEx(m_hDC, x, y, lpPoint); }
    CPoint SetViewportOrg(int x, int y) { POINT pt = { 0, 0 }; ::SetViewportOrgEx(m_hDC, x, y, &pt); return CPoint(pt); }
    CPoint SetViewportOrg(POINT point) { return SetViewportOrg(point.x, point.y); }
    COLORREF SetBkColor(COLORREF crColor) { return ::SetBkColor(m_hDC, crColor); }
    int SetBkMode(int nBkMode) { return ::SetBkMode(m_hDC, nBkMode); }
    UINT SetTextAlign(UINT nTextAlign) { return ::SetTextAlign(m_hDC, nTextAlign); }
    int SetROP2(int nDrawMode) { return ::SetROP2(m_hDC, nDrawMode); }

    BOOL GetTextMetrics(LPTEXTMETRICA lpMetrics) const { return ::GetTextMetricsA(m_hDC, lpMetrics); }
    DWORD GetTextExtent(LPCSTR lpszString, int nCount) const {
        SIZE sz;
        ::GetTextExtentPoint32A(m_hDC, lpszString, nCount, &sz);
        return MAKELONG(sz.cx, sz.cy);
    }
    CSize GetTextExtent(const CString& str) const {
        SIZE sz;
        ::GetTextExtentPoint32A(m_hDC, str, str.GetLength(), &sz);
        return CSize(sz);
    }
    int GetDeviceCaps(int nIndex) const { return ::GetDeviceCaps(m_hDC, nIndex); }
    BOOL DPtoLP(LPPOINT lpPoints, int nCount = 1) const { return ::DPtoLP(m_hDC, lpPoints, nCount); }
    BOOL LPtoDP(LPPOINT lpPoints, int nCount = 1) const { return ::LPtoDP(m_hDC, lpPoints, nCount); }
    BOOL DPtoLP(LPRECT lpRect) const { return ::DPtoLP(m_hDC, (LPPOINT)lpRect, 2); }
    BOOL LPtoDP(LPRECT lpRect) const { return ::LPtoDP(m_hDC, (LPPOINT)lpRect, 2); }
    COLORREF GetPixel(int x, int y) const { return ::GetPixel(m_hDC, x, y); }
    COLORREF GetPixel(POINT point) const { return ::GetPixel(m_hDC, point.x, point.y); }
    void Draw3dRect(int x, int y, int cx, int cy, COLORREF clrTopLeft, COLORREF clrBottomRight) {
        RECT r = { x, y, x + cx, y + cy };
        FillRect(&r, new CBrush(clrTopLeft));
        RECT r2 = { x + 1, y + 1, x + cx - 1, y + cy - 1 };
        FillRect(&r2, new CBrush(clrBottomRight));
    }
    void Draw3dRect(LPCRECT lpRect, COLORREF clrTopLeft, COLORREF clrBottomRight) { if (lpRect) Draw3dRect(lpRect->left, lpRect->top, lpRect->right - lpRect->left, lpRect->bottom - lpRect->top, clrTopLeft, clrBottomRight); }
};

class CClientDC : public CDC {
public:
    HWND m_hWnd;
    CClientDC(CWnd* pWnd);
    ~CClientDC();
};

class CPaintDC : public CDC {
public:
    PAINTSTRUCT m_ps;
    HWND m_hWnd;
    CPaintDC(CWnd* pWnd);
    ~CPaintDC();
};

// Static HWND -> CWnd* Map implementation
class CWndMap {
private:
    struct Entry {
        HWND hWnd;
        CWnd* pWnd;
    };
    Entry m_entries[64];
    int m_count;
public:
    CWndMap() : m_count(0) {}

    void Attach(HWND hWnd, CWnd* pWnd) {
        if (!hWnd || !pWnd) return;
        Detach(hWnd);
        if (m_count < 64) {
            m_entries[m_count].hWnd = hWnd;
            m_entries[m_count].pWnd = pWnd;
            m_count++;
        }
    }

    void Detach(HWND hWnd) {
        if (!hWnd) return;
        for (int i = 0; i < m_count; i++) {
            if (m_entries[i].hWnd == hWnd) {
                for (int j = i; j < m_count - 1; j++) {
                    m_entries[j] = m_entries[j + 1];
                }
                m_count--;
                break;
            }
        }
    }

    CWnd* Lookup(HWND hWnd) {
        if (!hWnd) return 0;
        for (int i = 0; i < m_count; i++) {
            if (m_entries[i].hWnd == hWnd) {
                return m_entries[i].pWnd;
            }
        }
        return 0;
    }
};

inline CWndMap& AfxGetWndMap() {
    static CWndMap map;
    return map;
}

// CWnd Class
class CWnd : public CCmdTarget {
public:
    HWND m_hWnd;

    CWnd() : m_hWnd(0) {
        if (g_pCreatingWnd && !g_pCreatingWnd->m_hWnd) {
            g_pCreatingWnd->m_hWnd = 0;
        }
    }

    virtual ~CWnd() {
        HWND hWnd = m_hWnd;
        if (hWnd) {
            AfxGetWndMap().Detach(hWnd);
            m_hWnd = 0;
            ::DestroyWindow(hWnd);
        }
    }

    virtual const char* GetRuntimeClass() const { return "CWnd"; }

    BOOL Attach(HWND hWnd) {
        if (!hWnd) return FALSE;
        m_hWnd = hWnd;
        AfxGetWndMap().Attach(hWnd, this);
        return TRUE;
    }

    HWND Detach() {
        HWND hWnd = m_hWnd;
        if (hWnd) {
            AfxGetWndMap().Detach(hWnd);
            m_hWnd = 0;
        }
        return hWnd;
    }

    static CWnd* FromHandle(HWND hWnd) {
        return AfxGetWndMap().Lookup(hWnd);
    }

    virtual BOOL CreateEx(
        DWORD dwExStyle,
        LPCSTR lpszClassName,
        LPCSTR lpszWindowName,
        DWORD dwStyle,
        int x,
        int y,
        int nWidth,
        int nHeight,
        HWND hWndParent,
        HMENU hMenu,
        LPVOID lpParam = 0
    ) {
        if (!lpszClassName || !lpszClassName[0]) {
            WNDCLASSA wc;
            ZeroMemory(&wc, sizeof(wc));
            wc.style = CS_HREDRAW | CS_VREDRAW;
            wc.lpfnWndProc = AfxWndProc;
            wc.hInstance = GetModuleHandleA(0);
            wc.hCursor = ::LoadCursorA(0, (LPCSTR)32512);
            wc.hbrBackground = (HBRUSH)(COLOR_WINDOW + 1);
            wc.lpszClassName = "AfxFrameOrView";
            ::RegisterClassA(&wc);
            lpszClassName = "AfxFrameOrView";
        }

        g_pCreatingWnd = this;
        HWND hWnd = ::CreateWindowExA(
            dwExStyle,
            lpszClassName,
            lpszWindowName,
            dwStyle,
            x, y, nWidth, nHeight,
            hWndParent,
            hMenu,
            GetModuleHandleA(0),
            lpParam
        );
        g_pCreatingWnd = 0;

        if (hWnd) {
            Attach(hWnd);
            return TRUE;
        }
        return FALSE;
    }

    virtual BOOL PreCreateWindow(CREATESTRUCT& cs) {
        return TRUE;
    }

    virtual LRESULT WindowProc(UINT message, WPARAM wParam, LPARAM lParam) {
        LRESULT lResult = 0;
        if (_DispatchMessage(message, wParam, lParam, &lResult)) {
            return lResult;
        }

        switch (message) {
        case WM_PAINT: {
            CPaintDC dc(this);
            OnPaint();
            return 0;
        }
        case WM_CREATE: {
            LPCREATESTRUCT lpcs = (LPCREATESTRUCT)lParam;
            int ret = OnCreate(lpcs);
            return ret;
        }
        case WM_SIZE: {
            OnSize(wParam, LOWORD(lParam), HIWORD(lParam));
            return 0;
        }
        case WM_HSCROLL: {
            OnHScroll(LOWORD(wParam), HIWORD(wParam), (CScrollBar*)FromHandle((HWND)lParam));
            return 0;
        }
        case WM_VSCROLL: {
            OnVScroll(LOWORD(wParam), HIWORD(wParam), (CScrollBar*)FromHandle((HWND)lParam));
            return 0;
        }
        case WM_SETFOCUS: {
            OnSetFocus((CWnd*)FromHandle((HWND)wParam));
            return 0;
        }
        case WM_KILLFOCUS: {
            OnKillFocus((CWnd*)FromHandle((HWND)wParam));
            return 0;
        }
        case WM_SETCURSOR: {
            if (OnSetCursor((CWnd*)FromHandle((HWND)wParam), LOWORD(lParam), HIWORD(lParam)))
                return TRUE;
            break;
        }
        case WM_LBUTTONDOWN: {
            OnLButtonDown(wParam, CPoint(lParam));
            return 0;
        }
        case WM_LBUTTONUP: {
            OnLButtonUp(wParam, CPoint(lParam));
            return 0;
        }
        case WM_LBUTTONDBLCLK: {
            OnLButtonDblClk(wParam, CPoint(lParam));
            return 0;
        }
        case WM_RBUTTONDOWN: {
            OnRButtonDown(wParam, CPoint(lParam));
            return 0;
        }
        case WM_MOUSEMOVE: {
            OnMouseMove(wParam, CPoint(lParam));
            return 0;
        }
        case WM_KEYDOWN: {
            OnKeyDown(wParam, LOWORD(lParam), HIWORD(lParam));
            return 0;
        }
        case WM_KEYUP: {
            OnKeyUp(wParam, LOWORD(lParam), HIWORD(lParam));
            return 0;
        }
        case WM_CHAR: {
            OnChar(wParam, LOWORD(lParam), HIWORD(lParam));
            return 0;
        }
        case WM_NCHITTEST: {
            return OnNcHitTest(CPoint(lParam));
        }
        case WM_NCLBUTTONDOWN: {
            OnNcLButtonDown(wParam, CPoint(lParam));
            return 0;
        }
        case WM_COMMAND: {
            if (OnCommand(wParam, lParam))
                return 0;
            break;
        }
        }

        return ::DefWindowProcA(m_hWnd, message, wParam, lParam);
    }

    virtual void OnPaint() {}
    virtual int OnCreate(LPCREATESTRUCT lpCreateStruct) { return 0; }
    virtual void OnSize(UINT nType, int cx, int cy) {}
    virtual void OnHScroll(UINT nSBCode, UINT nPos, CScrollBar* pScrollBar) {}
    virtual void OnVScroll(UINT nSBCode, UINT nPos, CScrollBar* pScrollBar) {}
    virtual void OnSetFocus(CWnd* pOldWnd) {}
    virtual void OnKillFocus(CWnd* pNewWnd) {}
    virtual BOOL OnSetCursor(CWnd* pWnd, UINT nHitTest, UINT message) { return FALSE; }
    virtual void OnLButtonDown(UINT nFlags, CPoint point) {}
    virtual void OnLButtonUp(UINT nFlags, CPoint point) {}
    virtual void OnLButtonDblClk(UINT nFlags, CPoint point) {}
    virtual void OnRButtonDown(UINT nFlags, CPoint point) {}
    virtual void OnMouseMove(UINT nFlags, CPoint point) {}
    virtual void OnKeyDown(UINT nChar, UINT nRepCnt, UINT nFlags) {}
    virtual void OnKeyUp(UINT nChar, UINT nRepCnt, UINT nFlags) {}
    virtual void OnChar(UINT nChar, UINT nRepCnt, UINT nFlags) {}
    virtual UINT OnNcHitTest(CPoint point) { return 0; }
    virtual void OnNcLButtonDown(UINT nHitTest, CPoint point) {}
    virtual BOOL OnCommand(WPARAM wParam, LPARAM lParam) { return FALSE; }

    BOOL ShowWindow(int nCmdShow = SW_SHOW) { return ::ShowWindow(m_hWnd, nCmdShow); }
    CWnd* SetCapture() { ::SetCapture(m_hWnd); return this; }
    CWnd* GetCapture() { return ::GetCapture() == m_hWnd ? this : 0; }
    BOOL ReleaseCapture() { return ::ReleaseCapture(); }
    BOOL SetScrollInfo(int nBar, LPSCROLLINFO lpScrollInfo, BOOL bRedraw = TRUE) { return ::SetScrollInfo(m_hWnd, nBar, lpScrollInfo, bRedraw); }
    int SetScrollPos(int nBar, int nPos, BOOL bRedraw = TRUE) { return ::SetScrollPos(m_hWnd, nBar, nPos, bRedraw); }
    void ScrollWindow(int xAmount, int yAmount, LPCRECT lpRect = NULL, LPCRECT lpClipRect = NULL) { ::ScrollWindow(m_hWnd, xAmount, yAmount, lpRect, lpClipRect); }
    BOOL UpdateWindow() { return ::UpdateWindow(m_hWnd); }
    BOOL SetWindowText(LPCSTR lpszString) { return ::SetWindowTextA(m_hWnd, lpszString); }
    int GetWindowText(LPSTR lpString, int nMaxCount) { return ::GetWindowTextA(m_hWnd, lpString, nMaxCount); }
    int GetWindowText(CString& rString) const {
        char buf[256];
        int len = ::GetWindowTextA(m_hWnd, buf, sizeof(buf));
        rString = buf;
        return len;
    }
    BOOL Invalidate(BOOL bErase = TRUE) { return ::InvalidateRect(m_hWnd, 0, bErase); }
    BOOL InvalidateRect(LPCRECT lpRect, BOOL bErase = TRUE) { return ::InvalidateRect(m_hWnd, lpRect, bErase); }
    BOOL GetClientRect(LPRECT lpRect) { return ::GetClientRect(m_hWnd, lpRect); }
    BOOL GetWindowRect(LPRECT lpRect) { return ::GetWindowRect(m_hWnd, lpRect); }
    LRESULT SendMessage(UINT message, WPARAM wParam = 0, LPARAM lParam = 0) { return ::SendMessageA(m_hWnd, message, wParam, lParam); }
    BOOL PostMessage(UINT message, WPARAM wParam = 0, LPARAM lParam = 0) { return ::PostMessageA(m_hWnd, message, wParam, lParam); }
    UINT_PTR SetTimer(UINT_PTR nIDEvent, UINT nElapse) { return ::SetTimer(m_hWnd, nIDEvent, nElapse, 0); }
    BOOL KillTimer(UINT_PTR nIDEvent) { return ::KillTimer(m_hWnd, nIDEvent); }
    CWnd* GetParent() const { return FromHandle(::GetParent(m_hWnd)); }
    HWND GetSafeHwnd() const { return m_hWnd; }

    void CalcWindowRect(LPRECT lpClientRect, UINT nAdjustType = 0) {
        (void)nAdjustType;
        if (!lpClientRect) return;
        ::AdjustWindowRectEx(
            lpClientRect,
            (DWORD)::GetWindowLongA(m_hWnd, GWL_STYLE),
            ::GetMenu(m_hWnd) != 0,
            (DWORD)::GetWindowLongA(m_hWnd, GWL_EXSTYLE)
        );
    }

    BOOL SetWindowPos(const CWnd* pWndInsertAfter, int x, int y, int cx, int cy, UINT nFlags) {
        return ::SetWindowPos(m_hWnd, pWndInsertAfter ? pWndInsertAfter->m_hWnd : 0, x, y, cx, cy, nFlags);
    }

    int MessageBox(LPCSTR lpszText, LPCSTR lpszCaption = 0, UINT nType = MB_OK) {
        return ::MessageBoxA(m_hWnd, lpszText, lpszCaption ? lpszCaption : "Application", nType);
    }
};

// Now implement DC constructors
inline CClientDC::CClientDC(CWnd* pWnd) {
    m_hWnd = pWnd ? pWnd->m_hWnd : 0;
    m_hDC = ::GetDC(m_hWnd);
}
inline CClientDC::~CClientDC() {
    if (m_hDC && m_hWnd) {
        ::ReleaseDC(m_hWnd, m_hDC);
    }
}

inline CPaintDC::CPaintDC(CWnd* pWnd) {
    m_hWnd = pWnd ? pWnd->m_hWnd : 0;
    m_hDC = ::BeginPaint(m_hWnd, &m_ps);
}
inline CPaintDC::~CPaintDC() {
    if (m_hWnd) {
        ::EndPaint(m_hWnd, &m_ps);
    }
}

// CScrollBar
class CScrollBar : public CWnd {
public:
    virtual const char* GetRuntimeClass() const { return "CScrollBar"; }
};

// AfxWndProc definition
inline LRESULT CALLBACK AfxWndProc(HWND hWnd, UINT msg, WPARAM wParam, LPARAM lParam) {
    CWnd* pWnd = CWnd::FromHandle(hWnd);
    if (!pWnd && msg == WM_CREATE) {
        pWnd = g_pCreatingWnd;
        if (pWnd) {
            pWnd->m_hWnd = hWnd;
            AfxGetWndMap().Attach(hWnd, pWnd);
        }
    }
    if (pWnd) {
        return pWnd->WindowProc(msg, wParam, lParam);
    }
    return ::DefWindowProcA(hWnd, msg, wParam, lParam);
}

// CFrameWnd
class CFrameWnd : public CWnd {
public:
    inline static const CRect rectDefault = CRect(100, 100, 480, 360);

    virtual const char* GetRuntimeClass() const { return "CFrameWnd"; }

    BOOL Create(
        LPCSTR lpszClassName,
        LPCSTR lpszWindowName,
        DWORD dwStyle = WS_OVERLAPPEDWINDOW | WS_VISIBLE,
        const RECT& rect = rectDefault,
        CWnd* pParentWnd = 0,
        LPCSTR lpszMenuName = 0,
        DWORD dwExStyle = 0,
        LPVOID lpParam = 0
    ) {
        return CreateEx(dwExStyle, lpszClassName, lpszWindowName, dwStyle, rect.left, rect.top, rect.right - rect.left, rect.bottom - rect.top, pParentWnd ? pParentWnd->m_hWnd : 0, 0, lpParam);
    }

    BOOL Create(
        LPCSTR lpszClassName,
        LPCSTR lpszWindowName,
        DWORD dwStyle,
        int x,
        int y,
        int nWidth,
        int nHeight,
        CWnd* pParentWnd = 0,
        LPCSTR lpszMenuName = 0,
        DWORD dwExStyle = 0,
        LPVOID lpParam = 0
    ) {
        return CreateEx(dwExStyle, lpszClassName, lpszWindowName, dwStyle, x, y, nWidth, nHeight, pParentWnd ? pParentWnd->m_hWnd : 0, 0, lpParam);
    }

    virtual BOOL LoadFrame(UINT nIDResource, DWORD dwDefaultStyle = WS_OVERLAPPEDWINDOW | WS_VISIBLE, CWnd* pParentWnd = 0, void* pContext = 0) {
        return Create(0, "AfxFrameWnd", dwDefaultStyle, rectDefault, pParentWnd);
    }
};

// Other required MFC classes for compatibility
class CDocument : public CCmdTarget {
public:
    virtual const char* GetRuntimeClass() const { return "CDocument"; }
};

class CView : public CWnd {
public:
    virtual const char* GetRuntimeClass() const { return "CView"; }
};

class CDocTemplate : public CObject {
public:
    virtual const char* GetRuntimeClass() const { return "CDocTemplate"; }
};

class CSingleDocTemplate : public CDocTemplate {
public:
    CSingleDocTemplate(UINT nIDResource, CDocument* pDocClass, CFrameWnd* pFrameClass, CView* pViewClass) {}
    virtual const char* GetRuntimeClass() const { return "CSingleDocTemplate"; }
};

class CWinApp : public CCmdTarget {
public:
    int m_nCmdShow;
    CWnd* m_pMainWnd;
    const char* m_pszAppName;

    CWinApp(const char* lpszAppName = 0) {
        m_nCmdShow = 1; // SW_SHOW
        m_pMainWnd = 0;
        m_pszAppName = lpszAppName;
        g_pTheApp = this;
    }

    virtual ~CWinApp() {}
    virtual const char* GetRuntimeClass() const { return "CWinApp"; }

    virtual BOOL InitInstance() { return TRUE; }
    virtual int ExitInstance() { return 0; }
    virtual int Run() { return 0; }

    HCURSOR LoadStandardCursor(LPCSTR lpszCursorName) {
        return ::LoadCursorA(0, lpszCursorName);
    }

    HICON LoadStandardIcon(LPCSTR lpszIconName) {
        return ::LoadIconA(0, lpszIconName);
    }
};

inline CWinApp* AfxGetApp() {
    return g_pTheApp;
}

inline HCURSOR AfxGetStandardCursor(LPCSTR lpszCursorName) {
    return ::LoadCursorA(0, lpszCursorName);
}

inline HICON AfxGetStandardIcon(LPCSTR lpszIconName) {
    return ::LoadIconA(0, lpszIconName);
}

// Message Map Macros
#define DECLARE_MESSAGE_MAP() \
    virtual BOOL _DispatchMessage(UINT msg, WPARAM wParam, LPARAM lParam, LRESULT* pResult);

#define BEGIN_MESSAGE_MAP(theClass, baseClass) \
    BOOL theClass::_DispatchMessage(UINT msg, WPARAM wParam, LPARAM lParam, LRESULT* pResult) { \
        switch (msg) {

#define END_MESSAGE_MAP() \
        } \
        return FALSE; \
    }

#define ON_WM_PAINT() \
        case WM_PAINT: { \
            CPaintDC dc(this); \
            OnPaint(); \
            *pResult = 0; \
            return TRUE; \
        }

#define ON_WM_CREATE() \
        case WM_CREATE: { \
            *pResult = OnCreate((LPCREATESTRUCT)lParam); \
            return TRUE; \
        }

#define ON_WM_SIZE() \
        case WM_SIZE: { \
            OnSize(wParam, LOWORD(lParam), HIWORD(lParam)); \
            *pResult = 0; \
            return TRUE; \
        }

#define ON_WM_HSCROLL() \
        case WM_HSCROLL: { \
            OnHScroll(LOWORD(wParam), HIWORD(wParam), (CScrollBar*)CWnd::FromHandle((HWND)lParam)); \
            *pResult = 0; \
            return TRUE; \
        }

#define ON_WM_VSCROLL() \
        case WM_VSCROLL: { \
            OnVScroll(LOWORD(wParam), HIWORD(wParam), (CScrollBar*)CWnd::FromHandle((HWND)lParam)); \
            *pResult = 0; \
            return TRUE; \
        }

#define ON_WM_SETFOCUS() \
        case WM_SETFOCUS: { \
            OnSetFocus((CWnd*)CWnd::FromHandle((HWND)wParam)); \
            *pResult = 0; \
            return TRUE; \
        }

#define ON_WM_KILLFOCUS() \
        case WM_KILLFOCUS: { \
            OnKillFocus((CWnd*)CWnd::FromHandle((HWND)wParam)); \
            *pResult = 0; \
            return TRUE; \
        }

#define ON_WM_SETCURSOR() \
        case WM_SETCURSOR: { \
            if (OnSetCursor((CWnd*)CWnd::FromHandle((HWND)wParam), LOWORD(lParam), HIWORD(lParam))) { \
                *pResult = TRUE; \
                return TRUE; \
            } \
            break; \
        }

#define ON_WM_LBUTTONDOWN() \
        case WM_LBUTTONDOWN: { \
            OnLButtonDown(wParam, CPoint(lParam)); \
            *pResult = 0; \
            return TRUE; \
        }

#define ON_WM_LBUTTONUP() \
        case WM_LBUTTONUP: { \
            OnLButtonUp(wParam, CPoint(lParam)); \
            *pResult = 0; \
            return TRUE; \
        }

#define ON_WM_LBUTTONDBLCLK() \
        case WM_LBUTTONDBLCLK: { \
            OnLButtonDblClk(wParam, CPoint(lParam)); \
            *pResult = 0; \
            return TRUE; \
        }

#define ON_WM_RBUTTONDOWN() \
        case WM_RBUTTONDOWN: { \
            OnRButtonDown(wParam, CPoint(lParam)); \
            *pResult = 0; \
            return TRUE; \
        }

#define ON_WM_MOUSEMOVE() \
        case WM_MOUSEMOVE: { \
            OnMouseMove(wParam, CPoint(lParam)); \
            *pResult = 0; \
            return TRUE; \
        }

#define ON_WM_KEYDOWN() \
        case WM_KEYDOWN: { \
            OnKeyDown(wParam, LOWORD(lParam), HIWORD(lParam)); \
            *pResult = 0; \
            return TRUE; \
        }

#define ON_WM_KEYUP() \
        case WM_KEYUP: { \
            OnKeyUp(wParam, LOWORD(lParam), HIWORD(lParam)); \
            *pResult = 0; \
            return TRUE; \
        }

#define ON_WM_CHAR() \
        case WM_CHAR: { \
            OnChar(wParam, LOWORD(lParam), HIWORD(lParam)); \
            *pResult = 0; \
            return TRUE; \
        }

#define ON_WM_NCHITTEST() \
        case WM_NCHITTEST: { \
            *pResult = OnNcHitTest(CPoint(lParam)); \
            return TRUE; \
        }

#define ON_WM_NCLBUTTONDOWN() \
        case WM_NCLBUTTONDOWN: { \
            OnNcLButtonDown(wParam, CPoint(lParam)); \
            *pResult = 0; \
            return TRUE; \
        }

#define ON_COMMAND(id, memberFxn) \
        case WM_COMMAND: \
            if (LOWORD(wParam) == (id)) { \
                memberFxn(); \
                *pResult = 0; \
                return TRUE; \
            } \
            break;

#define ON_BN_CLICKED(id, memberFxn) \
        ON_COMMAND(id, memberFxn)

// Window class registration helper
inline LPCSTR AfxRegisterWndClass(UINT nClassStyle, HCURSOR hCursor = 0, HBRUSH hbrBackground = 0, HICON hIcon = 0) {
    WNDCLASSA wc;
    ZeroMemory(&wc, sizeof(wc));
    wc.style = nClassStyle;
    wc.lpfnWndProc = AfxWndProc;
    wc.hInstance = GetModuleHandleA(0);
    wc.hCursor = hCursor ? hCursor : LoadCursorA(0, (LPCSTR)32512);
    wc.hbrBackground = hbrBackground ? hbrBackground : (HBRUSH)(COLOR_WINDOW + 1);
    wc.hIcon = hIcon;
    wc.lpszClassName = "AfxCustomWndClass";
    RegisterClassA(&wc);
    return "AfxCustomWndClass";
}

#endif // __cplusplus

#endif // _AFXWIN_H
