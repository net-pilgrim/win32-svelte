/**
 * main.cpp - Classic Windows 98 Paint (MSPaint) Emulator in MFC / Win32 WASM
 *
 * Freestanding C++ (wasm32-freestanding, -nostdlib -fno-exceptions -fno-rtti)
 * using <afxwin.h> (CWinApp, CFrameWnd, CPaintDC, CPen, CBrush, CRect, CPoint,
 * message maps) and Win32 GDI/User32 APIs (StretchDIBits, menus, BMP file I/O).
 */

#include "afxwin.h"

typedef unsigned char  u8;
typedef unsigned short u16;
typedef unsigned int   u32;
typedef int            i32;

// ============================================================================
// Constants & Menu / Command IDs
// ============================================================================

static const int MAX_CANVAS_W  = 600;
static const int MAX_CANVAS_H  = 420;
static const int MAX_PIXELS    = MAX_CANVAS_W * MAX_CANVAS_H;
static const int UNDO_LEVELS   = 6;
static const int MAX_POLY_PTS  = 64;
static const int MAX_LASSO_PTS = 512;
static const int MAX_TEXT_LEN  = 256;

static const int TOOLBOX_W     = 58;
static const int COLORBOX_H    = 46;
static const int STATUSBAR_H   = 22;
static const int WORKSPACE_PAD = 6;

// Menu Command IDs
enum {
    IDM_FILE_NEW        = 1001,
    IDM_FILE_OPEN       = 1004,
    IDM_FILE_SAVE       = 1002,
    IDM_FILE_SAVE_AS    = 1005,
    IDM_FILE_EXIT       = 1003,

    IDM_EDIT_UNDO       = 1101,
    IDM_EDIT_REDO       = 1102,
    IDM_EDIT_CUT        = 1103,
    IDM_EDIT_COPY       = 1104,
    IDM_EDIT_PASTE      = 1105,
    IDM_EDIT_CLEAR_SEL  = 1106,
    IDM_EDIT_SELECT_ALL = 1107,

    IDM_VIEW_TOOLBOX    = 1201,
    IDM_VIEW_COLORBOX   = 1202,
    IDM_VIEW_STATUSBAR  = 1203,
    IDM_VIEW_ZOOM_1X    = 1204,
    IDM_VIEW_ZOOM_2X    = 1205,
    IDM_VIEW_ZOOM_4X    = 1206,
    IDM_VIEW_ZOOM_6X    = 1207,
    IDM_VIEW_GRID       = 1208,

    IDM_IMG_FLIP_H      = 1301,
    IDM_IMG_FLIP_V      = 1302,
    IDM_IMG_ROTATE_90   = 1303,
    IDM_IMG_INVERT      = 1304,
    IDM_IMG_CLEAR       = 1305,

    IDM_COLOR_SWAP      = 1401,
    IDM_COLOR_RESET     = 1402,

    IDM_HELP_ABOUT      = 1501
};

// 16 Classic Windows 98 MS Paint Tools (2 columns x 8 rows)
enum PaintTool {
    TOOL_FREE_SELECT = 0,
    TOOL_SELECT      = 1,
    TOOL_ERASER      = 2,
    TOOL_FILL        = 3,
    TOOL_EYEDROPPER  = 4,
    TOOL_MAGNIFIER   = 5,
    TOOL_PENCIL      = 6,
    TOOL_BRUSH       = 7,
    TOOL_AIRBRUSH    = 8,
    TOOL_TEXT        = 9,
    TOOL_LINE        = 10,
    TOOL_CURVE       = 11,
    TOOL_RECT        = 12,
    TOOL_POLYGON     = 13,
    TOOL_ELLIPSE     = 14,
    TOOL_ROUNDRECT   = 15,
    TOOL_COUNT       = 16
};

static const char* kToolHints[TOOL_COUNT] = {
    "Selects a free-form part of the picture to move, copy, or edit.",
    "Selects a rectangular part of the picture to move, copy, or edit.",
    "Erases a portion of the picture, using the selected eraser shape.",
    "Fills an area with the current drawing color.",
    "Picks up a color from the picture for drawing.",
    "Changes the magnification.",
    "Draws a free-form line one pixel wide.",
    "Draws using a brush with the selected shape and size.",
    "Draws using an airbrush of the selected size.",
    "Inserts text into the picture. Type text, click outside to stamp.",
    "Draws a straight line with the selected line width.",
    "Draws a curved line: drag line, then click twice to bend.",
    "Draws a rectangle with the selected fill style.",
    "Draws a polygon: click vertices, double-click or right-click to close.",
    "Draws an ellipse with the selected fill style.",
    "Draws a rounded rectangle with the selected fill style."
};

// Classic 28-color Windows 98 MS Paint Palette (2 rows x 14 columns)
static const COLORREF kDefaultPalette[28] = {
    // Top row (14 dark/standard colors)
    RGB(0, 0, 0),       RGB(128, 128, 128), RGB(128, 0, 0),     RGB(128, 128, 0),
    RGB(0, 128, 0),     RGB(0, 128, 128),   RGB(0, 0, 128),     RGB(128, 0, 128),
    RGB(128, 128, 64),  RGB(0, 64, 64),     RGB(0, 128, 255),   RGB(0, 64, 128),
    RGB(64, 0, 255),    RGB(128, 64, 0),
    // Bottom row (14 bright colors)
    RGB(255, 255, 255), RGB(192, 192, 192), RGB(255, 0, 0),     RGB(255, 255, 0),
    RGB(0, 255, 0),     RGB(0, 255, 255),   RGB(0, 0, 255),     RGB(255, 0, 255),
    RGB(255, 255, 128), RGB(0, 255, 128),   RGB(128, 255, 255), RGB(128, 128, 255),
    RGB(255, 0, 128),   RGB(255, 128, 64)
};

// Compact 5x7 ASCII bitmap font (32..126, 5 columns per glyph, bit 0 = top row)
static const u8 kFont5x7[95][5] = {
    {0x00,0x00,0x00,0x00,0x00}, {0x00,0x00,0x5F,0x00,0x00}, {0x00,0x07,0x00,0x07,0x00},
    {0x14,0x7F,0x14,0x7F,0x14}, {0x24,0x2A,0x7F,0x2A,0x12}, {0x23,0x13,0x08,0x64,0x62},
    {0x36,0x49,0x55,0x22,0x50}, {0x00,0x05,0x03,0x00,0x00}, {0x00,0x1C,0x22,0x41,0x00},
    {0x00,0x41,0x22,0x1C,0x00}, {0x14,0x08,0x3E,0x08,0x14}, {0x08,0x08,0x3E,0x08,0x08},
    {0x00,0x50,0x30,0x00,0x00}, {0x08,0x08,0x08,0x08,0x08}, {0x00,0x60,0x60,0x00,0x00},
    {0x20,0x10,0x08,0x04,0x02}, {0x3E,0x51,0x49,0x45,0x3E}, {0x00,0x42,0x7F,0x40,0x00},
    {0x42,0x61,0x51,0x49,0x46}, {0x21,0x41,0x45,0x4B,0x31}, {0x18,0x14,0x12,0x7F,0x10},
    {0x27,0x45,0x45,0x45,0x39}, {0x3C,0x4A,0x49,0x49,0x30}, {0x01,0x71,0x09,0x05,0x03},
    {0x36,0x49,0x49,0x49,0x36}, {0x06,0x49,0x49,0x29,0x1E}, {0x00,0x36,0x36,0x00,0x00},
    {0x00,0x56,0x36,0x00,0x00}, {0x08,0x14,0x22,0x41,0x00}, {0x14,0x14,0x14,0x14,0x14},
    {0x00,0x41,0x22,0x14,0x08}, {0x02,0x01,0x51,0x09,0x06}, {0x32,0x49,0x79,0x41,0x3E},
    {0x7E,0x11,0x11,0x11,0x7E}, {0x7F,0x49,0x49,0x49,0x36}, {0x3E,0x41,0x41,0x41,0x22},
    {0x7F,0x41,0x41,0x22,0x1C}, {0x7F,0x49,0x49,0x49,0x41}, {0x7F,0x09,0x09,0x09,0x01},
    {0x3E,0x41,0x49,0x49,0x7A}, {0x7F,0x08,0x08,0x08,0x7F}, {0x00,0x41,0x7F,0x41,0x00},
    {0x20,0x40,0x41,0x3F,0x01}, {0x7F,0x08,0x14,0x22,0x41}, {0x7F,0x40,0x40,0x40,0x40},
    {0x7F,0x02,0x0C,0x02,0x7F}, {0x7F,0x04,0x08,0x10,0x7F}, {0x3E,0x41,0x41,0x41,0x3E},
    {0x7F,0x09,0x09,0x09,0x06}, {0x3E,0x41,0x51,0x21,0x5E}, {0x7F,0x09,0x19,0x29,0x46},
    {0x46,0x49,0x49,0x49,0x31}, {0x01,0x01,0x7F,0x01,0x01}, {0x3F,0x40,0x40,0x40,0x3F},
    {0x1F,0x20,0x40,0x20,0x1F}, {0x3F,0x40,0x38,0x40,0x3F}, {0x63,0x14,0x08,0x14,0x63},
    {0x07,0x08,0x70,0x08,0x07}, {0x61,0x51,0x49,0x45,0x43}, {0x00,0x7F,0x41,0x41,0x00},
    {0x02,0x04,0x08,0x10,0x20}, {0x00,0x41,0x41,0x7F,0x00}, {0x04,0x02,0x01,0x02,0x04},
    {0x40,0x40,0x40,0x40,0x40}, {0x00,0x01,0x02,0x04,0x00}, {0x20,0x54,0x54,0x54,0x78},
    {0x7F,0x48,0x44,0x44,0x38}, {0x38,0x44,0x44,0x44,0x20}, {0x38,0x44,0x44,0x48,0x7F},
    {0x38,0x54,0x54,0x54,0x18}, {0x08,0x7E,0x09,0x01,0x02}, {0x0C,0x52,0x52,0x52,0x3E},
    {0x7F,0x08,0x04,0x04,0x78}, {0x00,0x44,0x7D,0x40,0x00}, {0x20,0x40,0x44,0x3D,0x00},
    {0x7F,0x10,0x28,0x44,0x00}, {0x00,0x41,0x7F,0x40,0x00}, {0x7C,0x04,0x18,0x04,0x78},
    {0x7C,0x08,0x04,0x04,0x78}, {0x38,0x44,0x44,0x44,0x38}, {0x7C,0x14,0x14,0x14,0x08},
    {0x08,0x14,0x14,0x18,0x7C}, {0x7C,0x08,0x04,0x04,0x08}, {0x48,0x54,0x54,0x54,0x20},
    {0x04,0x3F,0x44,0x40,0x20}, {0x3C,0x40,0x40,0x20,0x7C}, {0x1C,0x20,0x40,0x20,0x1C},
    {0x3C,0x40,0x30,0x40,0x3C}, {0x44,0x28,0x10,0x28,0x44}, {0x0C,0x50,0x50,0x50,0x3C},
    {0x44,0x64,0x54,0x4C,0x44}, {0x00,0x08,0x36,0x41,0x00}, {0x00,0x00,0x7F,0x00,0x00},
    {0x00,0x41,0x36,0x08,0x00}, {0x10,0x08,0x08,0x10,0x08}
};

// ============================================================================
// Static Pixel Buffers (BSS - zero bytes in .wasm binary on disk)
// ============================================================================

static u32 g_canvas[MAX_PIXELS];
static u32 g_preview[MAX_PIXELS];
static u32 g_undoBuf[UNDO_LEVELS][MAX_PIXELS];
static int g_undoW[UNDO_LEVELS];
static int g_undoH[UNDO_LEVELS];

static u32 g_selBuf[MAX_PIXELS];
static u8  g_selMask[MAX_PIXELS];
static u32 g_clipBuf[MAX_PIXELS];
static u8  g_clipMask[MAX_PIXELS];

static u32 g_fillStack[MAX_PIXELS];
static u8  g_bmpOut[54 + MAX_CANVAS_W * 3 * MAX_CANVAS_H + 4096];

// ============================================================================
// Freestanding Helpers
// ============================================================================

static inline int iabs(int v) { return v < 0 ? -v : v; }
static inline int imin(int a, int b) { return a < b ? a : b; }
static inline int imax(int a, int b) { return a > b ? a : b; }
static inline int iclamp(int v, int lo, int hi) { return v < lo ? lo : (v > hi ? hi : v); }

static inline u32 ColorRefToPx(COLORREF c) {
    return ((u32)GetRValue(c) << 16) | ((u32)GetGValue(c) << 8) | (u32)GetBValue(c);
}

static inline COLORREF PxToColorRef(u32 px) {
    return RGB((px >> 16) & 0xFF, (px >> 8) & 0xFF, px & 0xFF);
}

static int str_len(const char* s) {
    int n = 0;
    while (s && s[n]) n++;
    return n;
}

static void str_copy(char* dst, const char* src, int maxLen) {
    int i = 0;
    while (src && src[i] && i < maxLen - 1) {
        dst[i] = src[i];
        i++;
    }
    dst[i] = '\0';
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

static char* append_str(char* p, const char* s) {
    while (s && *s) *p++ = *s++;
    *p = '\0';
    return p;
}

// Crisp Win98 3D bevel helpers using FillRect (pixel-exact on HTML5 canvas)
static void FillSolid(CDC& dc, int x, int y, int w, int h, COLORREF col) {
    if (w <= 0 || h <= 0) return;
    RECT r = { x, y, x + w, y + h };
    HBRUSH br = CreateSolidBrush(col);
    dc.FillRect(&r, br);
    DeleteObject(br);
}

static void DrawBevel(CDC& dc, int x, int y, int w, int h, BOOL sunken, BOOL deep = FALSE) {
    COLORREF tlOuter = sunken ? RGB(128, 128, 128) : RGB(255, 255, 255);
    COLORREF brOuter = sunken ? RGB(255, 255, 255) : RGB(0, 0, 0);
    COLORREF tlInner = sunken ? RGB(0, 0, 0)       : RGB(223, 223, 223);
    COLORREF brInner = sunken ? RGB(223, 223, 223) : RGB(128, 128, 128);

    FillSolid(dc, x, y, w, 1, tlOuter);
    FillSolid(dc, x, y, 1, h, tlOuter);
    FillSolid(dc, x, y + h - 1, w, 1, brOuter);
    FillSolid(dc, x + w - 1, y, 1, h, brOuter);
    if (deep && w > 2 && h > 2) {
        FillSolid(dc, x + 1, y + 1, w - 2, 1, tlInner);
        FillSolid(dc, x + 1, y + 1, 1, h - 2, tlInner);
        FillSolid(dc, x + 1, y + h - 2, w - 2, 1, brInner);
        FillSolid(dc, x + w - 2, y + 1, 1, h - 2, brInner);
    }
}

// ============================================================================
// Pixel Buffer Rasterizer
// ============================================================================

struct CanvasView {
    u32* buf;
    int  w;
    int  h;

    inline void Put(int x, int y, u32 px) {
        if ((u32)x < (u32)w && (u32)y < (u32)h) buf[y * w + x] = px;
    }

    inline u32 Get(int x, int y) const {
        if ((u32)x < (u32)w && (u32)y < (u32)h) return buf[y * w + x];
        return 0x00FFFFFF;
    }

    void Clear(u32 px) {
        int total = w * h;
        for (int i = 0; i < total; i++) buf[i] = px;
    }

    // Brush shapes: 0..2 circle (r=1,2,4), 3..5 square (r=1,2,4), 6..8 slash '/', 9..11 backslash '\'
    void StampBrush(int cx, int cy, u32 px, int shapeIdx) {
        int kind = shapeIdx / 3;
        int sz = shapeIdx % 3;
        int r = (sz == 0) ? 1 : (sz == 1 ? 2 : 4);
        if (kind == 0) {
            int r2 = r * r;
            for (int dy = -r; dy <= r; dy++)
                for (int dx = -r; dx <= r; dx++)
                    if (dx * dx + dy * dy <= r2) Put(cx + dx, cy + dy, px);
        } else if (kind == 1) {
            for (int dy = -r; dy <= r; dy++)
                for (int dx = -r; dx <= r; dx++)
                    Put(cx + dx, cy + dy, px);
        } else if (kind == 2) {
            for (int d = -r; d <= r; d++) {
                Put(cx + d, cy - d, px);
                Put(cx + d + 1, cy - d, px);
            }
        } else {
            for (int d = -r; d <= r; d++) {
                Put(cx + d, cy + d, px);
                Put(cx + d + 1, cy + d, px);
            }
        }
    }

    void StampSquare(int cx, int cy, int size, u32 px) {
        int half = size / 2;
        for (int dy = 0; dy < size; dy++)
            for (int dx = 0; dx < size; dx++)
                Put(cx - half + dx, cy - half + dy, px);
    }

    void StampCircle(int cx, int cy, int diam, u32 px) {
        if (diam <= 1) { Put(cx, cy, px); return; }
        int r = diam / 2;
        int r2 = r * r;
        for (int dy = -r; dy <= r; dy++)
            for (int dx = -r; dx <= r; dx++)
                if (dx * dx + dy * dy <= r2) Put(cx + dx, cy + dy, px);
    }

    void DrawLine(int x0, int y0, int x1, int y1, u32 px, int width, int brushShape = -1) {
        int dx = iabs(x1 - x0);
        int dy = -iabs(y1 - y0);
        int sx = x0 < x1 ? 1 : -1;
        int sy = y0 < y1 ? 1 : -1;
        int err = dx + dy;
        for (;;) {
            if (brushShape >= 0) StampBrush(x0, y0, px, brushShape);
            else if (width <= 1) Put(x0, y0, px);
            else StampCircle(x0, y0, width, px);
            if (x0 == x1 && y0 == y1) break;
            int e2 = 2 * err;
            if (e2 >= dy) { err += dy; x0 += sx; }
            if (e2 <= dx) { err += dx; y0 += sy; }
        }
    }

    void DrawEraseLine(int x0, int y0, int x1, int y1, u32 px, int size) {
        int dx = iabs(x1 - x0), dy = -iabs(y1 - y0);
        int sx = x0 < x1 ? 1 : -1, sy = y0 < y1 ? 1 : -1;
        int err = dx + dy;
        for (;;) {
            StampSquare(x0, y0, size, px);
            if (x0 == x1 && y0 == y1) break;
            int e2 = 2 * err;
            if (e2 >= dy) { err += dy; x0 += sx; }
            if (e2 <= dx) { err += dx; y0 += sy; }
        }
    }

    // fillMode: 0 = outline(fg), 1 = outline(fg) + fill(bg), 2 = solid fill(fg)
    void DrawRect(int x0, int y0, int x1, int y1, u32 fg, u32 bg, int fillMode, int lw) {
        int l = imin(x0, x1), r = imax(x0, x1);
        int t = imin(y0, y1), b = imax(y0, y1);
        if (fillMode == 1 || fillMode == 2) {
            u32 fillPx = (fillMode == 2) ? fg : bg;
            for (int y = t; y <= b; y++)
                for (int x = l; x <= r; x++)
                    Put(x, y, fillPx);
        }
        if (fillMode == 0 || fillMode == 1) {
            int tEnd = imin(t + lw - 1, b);
            int bStart = imax(b - lw + 1, t);
            int lEnd = imin(l + lw - 1, r);
            int rStart = imax(r - lw + 1, l);
            for (int y = t; y <= tEnd; y++) for (int x = l; x <= r; x++) Put(x, y, fg);
            for (int y = bStart; y <= b; y++) for (int x = l; x <= r; x++) Put(x, y, fg);
            for (int y = t; y <= b; y++) {
                for (int x = l; x <= lEnd; x++) Put(x, y, fg);
                for (int x = rStart; x <= r; x++) Put(x, y, fg);
            }
        }
    }

    void DrawRoundRect(int x0, int y0, int x1, int y1, u32 fg, u32 bg, int fillMode, int lw) {
        int l = imin(x0, x1), r = imax(x0, x1);
        int t = imin(y0, y1), b = imax(y0, y1);
        int rw = r - l + 1, rh = b - t + 1;
        int rad = imin(10, imin(rw, rh) / 3);
        int radIn = imax(0, rad - lw);

        auto insideRR = [](int px, int py, int xL, int yT, int xR, int yB, int cr) -> BOOL {
            if (px < xL || px > xR || py < yT || py > yB) return FALSE;
            if (cr <= 0) return TRUE;
            int cx = px < xL + cr ? (xL + cr) : (px > xR - cr ? (xR - cr) : px);
            int cy = py < yT + cr ? (yT + cr) : (py > yB - cr ? (yB - cr) : py);
            int dx = px - cx, dy = py - cy;
            return (dx * dx + dy * dy <= cr * cr) ? TRUE : FALSE;
        };

        for (int y = t; y <= b; y++) {
            for (int x = l; x <= r; x++) {
                if (!insideRR(x, y, l, t, r, b, rad)) continue;
                BOOL inInner = (lw < rw / 2 && lw < rh / 2)
                    ? insideRR(x, y, l + lw, t + lw, r - lw, b - lw, radIn)
                    : FALSE;
                if (fillMode == 2) {
                    Put(x, y, fg);
                } else if (!inInner) {
                    Put(x, y, fg);
                } else if (fillMode == 1) {
                    Put(x, y, bg);
                }
            }
        }
    }

    void DrawEllipse(int x0, int y0, int x1, int y1, u32 fg, u32 bg, int fillMode, int lw) {
        int l = imin(x0, x1), r = imax(x0, x1);
        int t = imin(y0, y1), b = imax(y0, y1);
        float rx = (r - l) * 0.5f;
        float ry = (b - t) * 0.5f;
        if (rx < 0.5f || ry < 0.5f) {
            DrawLine(x0, y0, x1, y1, fg, lw);
            return;
        }
        float cx = (l + r) * 0.5f;
        float cy = (t + b) * 0.5f;
        float irx = rx - (float)lw;
        float iry = ry - (float)lw;
        BOOL hasInner = (irx > 0.5f && iry > 0.5f);

        for (int y = t; y <= b; y++) {
            float dy = (float)y - cy;
            float ny = (dy * dy) / (ry * ry);
            float iny = hasInner ? (dy * dy) / (iry * iry) : 2.0f;
            for (int x = l; x <= r; x++) {
                float dx = (float)x - cx;
                float n = (dx * dx) / (rx * rx) + ny;
                if (n > 1.0f) continue;
                BOOL inInner = hasInner && ((dx * dx) / (irx * irx) + iny <= 1.0f);
                if (fillMode == 2) {
                    Put(x, y, fg);
                } else if (!inInner) {
                    Put(x, y, fg);
                } else if (fillMode == 1) {
                    Put(x, y, bg);
                }
            }
        }
    }

    void DrawBezier(CPoint p0, CPoint p1, CPoint p2, CPoint p3, u32 px, int lw) {
        const int STEPS = 48;
        int prevX = p0.x, prevY = p0.y;
        for (int i = 1; i <= STEPS; i++) {
            float t = (float)i / (float)STEPS;
            float u = 1.0f - t;
            float b0 = u * u * u;
            float b1 = 3.0f * u * u * t;
            float b2 = 3.0f * u * t * t;
            float b3 = t * t * t;
            int nx = (int)(b0 * p0.x + b1 * p1.x + b2 * p2.x + b3 * p3.x + 0.5f);
            int ny = (int)(b0 * p0.y + b1 * p1.y + b2 * p2.y + b3 * p3.y + 0.5f);
            DrawLine(prevX, prevY, nx, ny, px, lw);
            prevX = nx;
            prevY = ny;
        }
    }

    void DrawPolygon(const CPoint* pts, int count, u32 fg, u32 bg, int fillMode, int lw, BOOL closed) {
        if (count < 2) return;
        if (closed && count >= 3 && (fillMode == 1 || fillMode == 2)) {
            u32 fillPx = (fillMode == 2) ? fg : bg;
            int minY = h, maxY = -1;
            for (int i = 0; i < count; i++) {
                if (pts[i].y < minY) minY = pts[i].y;
                if (pts[i].y > maxY) maxY = pts[i].y;
            }
            minY = imax(0, minY);
            maxY = imin(h - 1, maxY);
            int nodes[MAX_POLY_PTS];
            for (int y = minY; y <= maxY; y++) {
                int nNodes = 0;
                int j = count - 1;
                for (int i = 0; i < count; i++) {
                    int yi = pts[i].y, yj = pts[j].y;
                    if ((yi < y && yj >= y) || (yj < y && yi >= y)) {
                        if (nNodes < MAX_POLY_PTS) {
                            nodes[nNodes++] = pts[i].x + (y - yi) * (pts[j].x - pts[i].x) / (yj - yi);
                        }
                    }
                    j = i;
                }
                for (int i = 1; i < nNodes; i++) {
                    int key = nodes[i], k = i - 1;
                    while (k >= 0 && nodes[k] > key) { nodes[k + 1] = nodes[k]; k--; }
                    nodes[k + 1] = key;
                }
                for (int i = 0; i + 1 < nNodes; i += 2) {
                    int x0 = imax(0, nodes[i]);
                    int x1 = imin(w - 1, nodes[i + 1]);
                    for (int x = x0; x <= x1; x++) Put(x, y, fillPx);
                }
            }
        }
        if (fillMode == 0 || fillMode == 1 || !closed) {
            for (int i = 0; i < count - 1; i++) {
                DrawLine(pts[i].x, pts[i].y, pts[i + 1].x, pts[i + 1].y, fg, lw);
            }
            if (closed && count >= 3) {
                DrawLine(pts[count - 1].x, pts[count - 1].y, pts[0].x, pts[0].y, fg, lw);
            }
        }
    }

    void FloodFill(int sx, int sy, u32 newPx) {
        if ((u32)sx >= (u32)w || (u32)sy >= (u32)h) return;
        u32 target = Get(sx, sy);
        if (target == newPx) return;

        int top = 0;
        g_fillStack[top++] = ((u32)sy << 16) | (u32)sx;
        while (top > 0) {
            u32 packed = g_fillStack[--top];
            int x = (int)(packed & 0xFFFF);
            int y = (int)(packed >> 16);
            if (buf[y * w + x] != target) continue;

            int lx = x;
            while (lx > 0 && buf[y * w + (lx - 1)] == target) lx--;
            int rx = x;
            while (rx + 1 < w && buf[y * w + (rx + 1)] == target) rx++;

            u32* row = &buf[y * w];
            for (int i = lx; i <= rx; i++) row[i] = newPx;

            for (int dir = -1; dir <= 1; dir += 2) {
                int ny = y + dir;
                if (ny < 0 || ny >= h) continue;
                u32* nrow = &buf[ny * w];
                BOOL inSpan = FALSE;
                for (int i = lx; i <= rx; i++) {
                    if (nrow[i] == target) {
                        if (!inSpan && top < MAX_PIXELS) {
                            g_fillStack[top++] = ((u32)ny << 16) | (u32)i;
                            inSpan = TRUE;
                        }
                    } else {
                        inSpan = FALSE;
                    }
                }
            }
        }
    }

    void SprayAirbrush(int cx, int cy, u32 px, int radius, u32& rngState) {
        int drops = radius * 2 + 6;
        for (int i = 0; i < drops; i++) {
            rngState = rngState * 1664525u + 1013904223u;
            int dx = (int)((rngState >> 16) % (u32)(radius * 2 + 1)) - radius;
            rngState = rngState * 1664525u + 1013904223u;
            int dy = (int)((rngState >> 16) % (u32)(radius * 2 + 1)) - radius;
            if (dx * dx + dy * dy <= radius * radius) {
                Put(cx + dx, cy + dy, px);
            }
        }
    }

    void DrawBitmapText(int x0, int y0, const char* text, u32 fg, u32 bg, BOOL opaque, int scale) {
        int cx = x0, cy = y0;
        int charW = 6 * scale;
        int lineH = 9 * scale;
        if (opaque) {
            int maxCols = 0, curCols = 0, lines = 1;
            for (int i = 0; text[i]; i++) {
                if (text[i] == '\n') { if (curCols > maxCols) maxCols = curCols; curCols = 0; lines++; }
                else curCols++;
            }
            if (curCols > maxCols) maxCols = curCols;
            int bw = imax(charW, maxCols * charW) + 2;
            int bh = lines * lineH + 2;
            for (int yy = y0 - 1; yy < y0 + bh; yy++)
                for (int xx = x0 - 1; xx < x0 + bw; xx++)
                    Put(xx, yy, bg);
        }
        for (int i = 0; text[i]; i++) {
            char ch = text[i];
            if (ch == '\n') { cx = x0; cy += lineH; continue; }
            if (ch < 32 || ch > 126) ch = '?';
            const u8* glyph = kFont5x7[ch - 32];
            for (int col = 0; col < 5; col++) {
                u8 bits = glyph[col];
                for (int row = 0; row < 7; row++) {
                    if (bits & (1 << row)) {
                        for (int sy = 0; sy < scale; sy++)
                            for (int sx = 0; sx < scale; sx++)
                                Put(cx + col * scale + sx, cy + row * scale + sy, fg);
                    }
                }
            }
            cx += charW;
        }
    }
};

// ============================================================================
// Main MFC Paint Frame Window
// ============================================================================

class CPaintFrameWnd : public CFrameWnd {
public:
    // Window & layout dimensions
    int m_clientW;
    int m_clientH;
    int m_canvasW;
    int m_canvasH;
    int m_zoom;
    BOOL m_showToolbox;
    BOOL m_showColorbox;
    BOOL m_showStatusbar;
    BOOL m_showGrid;

    // Colors & tool state
    COLORREF m_palette[28];
    COLORREF m_fgColor;
    COLORREF m_bgColor;
    PaintTool m_tool;

    // Tool sub-options
    int  m_lineWidth;     // 1..5
    int  m_fillMode;      // 0=outline, 1=outline+fill, 2=solid
    int  m_brushShape;    // 0..11
    int  m_eraserSize;    // 0..3 -> 4, 6, 8, 12
    int  m_airbrushSize;  // 0..2 -> r=5, 9, 14
    BOOL m_transparentBg; // for Select / FreeSelect / Text

    // Undo / Redo ring
    int m_undoCount;      // number of valid states in history (1..UNDO_LEVELS)
    int m_undoIndex;      // current active index (0..m_undoCount-1)

    // Interaction state
    BOOL   m_drawing;
    BOOL   m_drawRightBtn;
    CPoint m_startPt;
    CPoint m_lastPt;
    CPoint m_curPt;
    BOOL   m_cursorInCanvas;
    u32    m_rngState;

    // Canvas resize handle dragging: 0=none, 1=right, 2=bottom, 3=bottom-right
    int    m_resizeMode;
    int    m_resizePreviewW;
    int    m_resizePreviewH;

    // Curve tool state (0=idle, 1=dragging baseline, 2=bending cp1, 3=bending cp2)
    int    m_curveStage;
    CPoint m_curvePts[4];

    // Polygon tool state
    BOOL   m_polyActive;
    int    m_polyCount;
    CPoint m_polyPts[MAX_POLY_PTS];

    // Free-form lasso points while dragging
    int    m_lassoCount;
    CPoint m_lassoPts[MAX_LASSO_PTS];

    // Floating selection & internal clipboard
    BOOL   m_hasSelection;
    BOOL   m_selFloating;
    BOOL   m_draggingSel;
    CRect  m_selRect;
    int    m_selW;
    int    m_selH;
    CPoint m_selDragOffset;

    BOOL   m_hasClipboard;
    int    m_clipW;
    int    m_clipH;

    // Active Text box
    BOOL   m_textActive;
    CPoint m_textPos;
    char   m_textBuf[MAX_TEXT_LEN];
    int    m_textLen;

    // Modifier keys & UI status
    BOOL   m_ctrlDown;
    BOOL   m_shiftDown;
    HMENU  m_hMenu;
    char   m_statusMsg[128];

    // Current file path & persistent OPENFILENAME state for async dialogs
    char          m_currentPath[260];
    OPENFILENAMEA m_ofn;
    char          m_ofnFile[260];
    char          m_ofnTitle[260];
    BOOL          m_ofnIsSave;

    CPaintFrameWnd() {
        m_clientW = 712;
        m_clientH = 472;
        m_canvasW = 480;
        m_canvasH = 320;
        m_zoom = 1;
        m_showToolbox = TRUE;
        m_showColorbox = TRUE;
        m_showStatusbar = TRUE;
        m_showGrid = FALSE;

        for (int i = 0; i < 28; i++) m_palette[i] = kDefaultPalette[i];
        m_fgColor = RGB(0, 0, 0);
        m_bgColor = RGB(255, 255, 255);
        m_tool = TOOL_PENCIL;

        m_lineWidth = 1;
        m_fillMode = 0;
        m_brushShape = 1;
        m_eraserSize = 1;
        m_airbrushSize = 1;
        m_transparentBg = FALSE;

        m_undoCount = 0;
        m_undoIndex = -1;

        m_drawing = FALSE;
        m_drawRightBtn = FALSE;
        m_cursorInCanvas = FALSE;
        m_rngState = 0x12345678u;

        m_resizeMode = 0;
        m_resizePreviewW = m_canvasW;
        m_resizePreviewH = m_canvasH;

        m_curveStage = 0;
        m_polyActive = FALSE;
        m_polyCount = 0;
        m_lassoCount = 0;

        m_hasSelection = FALSE;
        m_selFloating = FALSE;
        m_draggingSel = FALSE;
        m_selW = 0;
        m_selH = 0;

        m_hasClipboard = FALSE;
        m_clipW = 0;
        m_clipH = 0;

        m_textActive = FALSE;
        m_textLen = 0;
        m_textBuf[0] = '\0';

        m_ctrlDown = FALSE;
        m_shiftDown = FALSE;
        m_hMenu = NULL;
        str_copy(m_statusMsg, kToolHints[m_tool], sizeof(m_statusMsg));
        m_currentPath[0] = '\0';
        ZeroMemory(&m_ofn, sizeof(m_ofn));
        m_ofnFile[0] = '\0';
        m_ofnTitle[0] = '\0';
        m_ofnIsSave = FALSE;
    }

    virtual const char* GetRuntimeClass() const override { return "CPaintFrameWnd"; }

    // ------------------------------------------------------------------------
    // Layout Geometry Helpers
    // ------------------------------------------------------------------------

    int WorkLeft() const   { return m_showToolbox ? TOOLBOX_W : 0; }
    int WorkTop() const    { return 0; }
    int StatusTop() const  { return m_clientH - (m_showStatusbar ? STATUSBAR_H : 0); }
    int ColorTop() const   { return StatusTop() - (m_showColorbox ? COLORBOX_H : 0); }
    int CanvasLeft() const { return WorkLeft() + WORKSPACE_PAD; }
    int CanvasTop() const  { return WorkTop() + WORKSPACE_PAD; }

    CPoint ScreenToCanvas(CPoint pt) const {
        int dx = pt.x - CanvasLeft();
        int dy = pt.y - CanvasTop();
        int cx = (dx >= 0) ? (dx / m_zoom) : -((-dx + m_zoom - 1) / m_zoom);
        int cy = (dy >= 0) ? (dy / m_zoom) : -((-dy + m_zoom - 1) / m_zoom);
        return CPoint(cx, cy);
    }

    BOOL PointInCanvas(CPoint cPt) const {
        return cPt.x >= 0 && cPt.x < m_canvasW && cPt.y >= 0 && cPt.y < m_canvasH;
    }

    CRect ToolButtonRect(int idx) const {
        int col = idx % 2;
        int row = idx / 2;
        int x = 4 + col * 25;
        int y = 4 + row * 25;
        return CRect(x, y, x + 25, y + 25);
    }

    CRect OptionsWellRect() const {
        return CRect(6, 4 + 8 * 25 + 6, TOOLBOX_W - 6, 4 + 8 * 25 + 72);
    }

    CRect SwatchRect(int idx) const {
        int row = idx / 14;
        int col = idx % 14;
        int baseX = 44;
        int baseY = ColorTop() + 7;
        int x = baseX + col * 16;
        int y = baseY + row * 16;
        return CRect(x, y, x + 15, y + 15);
    }

    CRect ActiveColorWellRect() const {
        return CRect(6, ColorTop() + 7, 38, ColorTop() + 39);
    }

    int EraserPixelSize() const {
        static const int sizes[4] = { 4, 6, 8, 12 };
        return sizes[iclamp(m_eraserSize, 0, 3)];
    }

    int AirbrushRadius() const {
        static const int radii[3] = { 5, 9, 14 };
        return radii[iclamp(m_airbrushSize, 0, 2)];
    }

    // ------------------------------------------------------------------------
    // History (Undo / Redo)
    // ------------------------------------------------------------------------

    void PushUndo() {
        // Discard any redo tail
        if (m_undoIndex + 1 < m_undoCount) {
            m_undoCount = m_undoIndex + 1;
        }
        if (m_undoCount == UNDO_LEVELS) {
            for (int i = 0; i < UNDO_LEVELS - 1; i++) {
                memcpy(g_undoBuf[i], g_undoBuf[i + 1], (size_t)(g_undoW[i + 1] * g_undoH[i + 1]) * sizeof(u32));
                g_undoW[i] = g_undoW[i + 1];
                g_undoH[i] = g_undoH[i + 1];
            }
            m_undoCount--;
            m_undoIndex--;
        }
        int slot = m_undoCount;
        memcpy(g_undoBuf[slot], g_canvas, (size_t)(m_canvasW * m_canvasH) * sizeof(u32));
        g_undoW[slot] = m_canvasW;
        g_undoH[slot] = m_canvasH;
        m_undoIndex = slot;
        m_undoCount = slot + 1;
        UpdateMenuStates();
    }

    void DoUndo() {
        CommitActiveOverlays();
        if (m_undoIndex > 0) {
            m_undoIndex--;
            m_canvasW = g_undoW[m_undoIndex];
            m_canvasH = g_undoH[m_undoIndex];
            memcpy(g_canvas, g_undoBuf[m_undoIndex], (size_t)(m_canvasW * m_canvasH) * sizeof(u32));
            UpdateMenuStates();
            Invalidate(FALSE);
        }
    }

    void DoRedo() {
        CommitActiveOverlays();
        if (m_undoIndex + 1 < m_undoCount) {
            m_undoIndex++;
            m_canvasW = g_undoW[m_undoIndex];
            m_canvasH = g_undoH[m_undoIndex];
            memcpy(g_canvas, g_undoBuf[m_undoIndex], (size_t)(m_canvasW * m_canvasH) * sizeof(u32));
            UpdateMenuStates();
            Invalidate(FALSE);
        }
    }

    // ------------------------------------------------------------------------
    // Floating Selection / Text / Polygon Commit
    // ------------------------------------------------------------------------

    void StampSelectionInto(CanvasView& cv) const {
        if (!m_selFloating || m_selW <= 0 || m_selH <= 0) return;
        u32 bgPx = ColorRefToPx(m_bgColor);
        for (int y = 0; y < m_selH; y++) {
            for (int x = 0; x < m_selW; x++) {
                int idx = y * m_selW + x;
                if (!g_selMask[idx]) continue;
                u32 px = g_selBuf[idx];
                if (m_transparentBg && px == bgPx) continue;
                cv.Put(m_selRect.left + x, m_selRect.top + y, px);
            }
        }
    }

    void CommitSelection() {
        if (m_selFloating) {
            CanvasView cv = { g_canvas, m_canvasW, m_canvasH };
            StampSelectionInto(cv);
            m_selFloating = FALSE;
            PushUndo();
        }
        m_hasSelection = FALSE;
        m_draggingSel = FALSE;
    }

    void LiftSelectionIfNeeded() {
        if (!m_hasSelection || m_selFloating) return;
        CRect r = m_selRect;
        r.NormalizeRect();
        int x0 = iclamp(r.left, 0, m_canvasW);
        int y0 = iclamp(r.top, 0, m_canvasH);
        int x1 = iclamp(r.right, 0, m_canvasW);
        int y1 = iclamp(r.bottom, 0, m_canvasH);
        m_selRect = CRect(x0, y0, x1, y1);
        m_selW = x1 - x0;
        m_selH = y1 - y0;
        if (m_selW <= 0 || m_selH <= 0) {
            m_hasSelection = FALSE;
            return;
        }
        u32 bgPx = ColorRefToPx(m_bgColor);
        for (int y = 0; y < m_selH; y++) {
            for (int x = 0; x < m_selW; x++) {
                int sIdx = y * m_selW + x;
                int cIdx = (y0 + y) * m_canvasW + (x0 + x);
                g_selBuf[sIdx] = g_canvas[cIdx];
                if (g_selMask[sIdx]) {
                    g_canvas[cIdx] = bgPx;
                }
            }
        }
        m_selFloating = TRUE;
    }

    void CommitText() {
        if (!m_textActive) return;
        if (m_textLen > 0) {
            CanvasView cv = { g_canvas, m_canvasW, m_canvasH };
            cv.DrawBitmapText(
                m_textPos.x, m_textPos.y, m_textBuf,
                ColorRefToPx(m_fgColor), ColorRefToPx(m_bgColor),
                !m_transparentBg, 2
            );
            PushUndo();
        }
        m_textActive = FALSE;
        m_textLen = 0;
        m_textBuf[0] = '\0';
    }

    void CommitPolygon() {
        if (!m_polyActive) return;
        if (m_polyCount >= 2) {
            CanvasView cv = { g_canvas, m_canvasW, m_canvasH };
            u32 fg = ColorRefToPx(m_drawRightBtn ? m_bgColor : m_fgColor);
            u32 bg = ColorRefToPx(m_drawRightBtn ? m_fgColor : m_bgColor);
            cv.DrawPolygon(m_polyPts, m_polyCount, fg, bg, m_fillMode, m_lineWidth, TRUE);
            PushUndo();
        }
        m_polyActive = FALSE;
        m_polyCount = 0;
    }

    void CommitCurve() {
        if (m_curveStage == 0) return;
        CanvasView cv = { g_canvas, m_canvasW, m_canvasH };
        u32 col = ColorRefToPx(m_drawRightBtn ? m_bgColor : m_fgColor);
        cv.DrawBezier(m_curvePts[0], m_curvePts[1], m_curvePts[2], m_curvePts[3], col, m_lineWidth);
        m_curveStage = 0;
        PushUndo();
    }

    void CommitActiveOverlays() {
        CommitSelection();
        CommitText();
        CommitPolygon();
        CommitCurve();
    }

    void SelectTool(PaintTool t) {
        if (m_tool != t) {
            CommitActiveOverlays();
            m_tool = t;
            str_copy(m_statusMsg, kToolHints[t], sizeof(m_statusMsg));
            Invalidate(FALSE);
        }
    }

    // ------------------------------------------------------------------------
    // Image & Clipboard Operations
    // ------------------------------------------------------------------------

    void ClearCanvas() {
        CommitActiveOverlays();
        CanvasView cv = { g_canvas, m_canvasW, m_canvasH };
        cv.Clear(ColorRefToPx(m_bgColor));
        PushUndo();
        str_copy(m_statusMsg, "Cleared canvas.", sizeof(m_statusMsg));
        Invalidate(FALSE);
    }

    void ResizeCanvas(int newW, int newH) {
        newW = iclamp(newW, 32, MAX_CANVAS_W);
        newH = iclamp(newH, 32, MAX_CANVAS_H);
        if (newW == m_canvasW && newH == m_canvasH) return;
        CommitActiveOverlays();

        u32 bgPx = ColorRefToPx(m_bgColor);
        for (int i = 0; i < newW * newH; i++) g_preview[i] = bgPx;
        int copyW = imin(m_canvasW, newW);
        int copyH = imin(m_canvasH, newH);
        for (int y = 0; y < copyH; y++) {
            for (int x = 0; x < copyW; x++) {
                g_preview[y * newW + x] = g_canvas[y * m_canvasW + x];
            }
        }
        m_canvasW = newW;
        m_canvasH = newH;
        memcpy(g_canvas, g_preview, (size_t)(newW * newH) * sizeof(u32));
        PushUndo();
        Invalidate(FALSE);
    }

    void FlipHorizontal() {
        CommitActiveOverlays();
        for (int y = 0; y < m_canvasH; y++) {
            u32* row = &g_canvas[y * m_canvasW];
            for (int x = 0; x < m_canvasW / 2; x++) {
                u32 tmp = row[x];
                row[x] = row[m_canvasW - 1 - x];
                row[m_canvasW - 1 - x] = tmp;
            }
        }
        PushUndo();
        Invalidate(FALSE);
    }

    void FlipVertical() {
        CommitActiveOverlays();
        for (int y = 0; y < m_canvasH / 2; y++) {
            u32* top = &g_canvas[y * m_canvasW];
            u32* bot = &g_canvas[(m_canvasH - 1 - y) * m_canvasW];
            for (int x = 0; x < m_canvasW; x++) {
                u32 tmp = top[x];
                top[x] = bot[x];
                bot[x] = tmp;
            }
        }
        PushUndo();
        Invalidate(FALSE);
    }

    void Rotate90CW() {
        CommitActiveOverlays();
        int newW = iclamp(m_canvasH, 32, MAX_CANVAS_W);
        int newH = iclamp(m_canvasW, 32, MAX_CANVAS_H);
        u32 bgPx = ColorRefToPx(m_bgColor);
        for (int i = 0; i < newW * newH; i++) g_preview[i] = bgPx;
        for (int y = 0; y < m_canvasH; y++) {
            for (int x = 0; x < m_canvasW; x++) {
                int nx = m_canvasH - 1 - y;
                int ny = x;
                if (nx < newW && ny < newH) {
                    g_preview[ny * newW + nx] = g_canvas[y * m_canvasW + x];
                }
            }
        }
        m_canvasW = newW;
        m_canvasH = newH;
        memcpy(g_canvas, g_preview, (size_t)(newW * newH) * sizeof(u32));
        PushUndo();
        Invalidate(FALSE);
    }

    void InvertColors() {
        if (m_hasSelection && m_selFloating) {
            for (int i = 0; i < m_selW * m_selH; i++) {
                if (g_selMask[i]) g_selBuf[i] = (~g_selBuf[i]) & 0x00FFFFFFu;
            }
            Invalidate(FALSE);
            return;
        }
        CommitActiveOverlays();
        int total = m_canvasW * m_canvasH;
        for (int i = 0; i < total; i++) {
            g_canvas[i] = (~g_canvas[i]) & 0x00FFFFFFu;
        }
        PushUndo();
        Invalidate(FALSE);
    }

    void CopySelection(BOOL cut) {
        if (!m_hasSelection) {
            m_clipW = m_canvasW;
            m_clipH = m_canvasH;
            memcpy(g_clipBuf, g_canvas, (size_t)(m_clipW * m_clipH) * sizeof(u32));
            memset(g_clipMask, 1, (size_t)(m_clipW * m_clipH));
            m_hasClipboard = TRUE;
            if (cut) ClearCanvas();
            return;
        }
        if (m_selFloating) {
            m_clipW = m_selW;
            m_clipH = m_selH;
            memcpy(g_clipBuf, g_selBuf, (size_t)(m_clipW * m_clipH) * sizeof(u32));
            memcpy(g_clipMask, g_selMask, (size_t)(m_clipW * m_clipH));
            m_hasClipboard = TRUE;
            if (cut) {
                m_selFloating = FALSE;
                m_hasSelection = FALSE;
                PushUndo();
                Invalidate(FALSE);
            }
        } else {
            CRect r = m_selRect;
            r.NormalizeRect();
            int x0 = iclamp(r.left, 0, m_canvasW);
            int y0 = iclamp(r.top, 0, m_canvasH);
            int x1 = iclamp(r.right, 0, m_canvasW);
            int y1 = iclamp(r.bottom, 0, m_canvasH);
            int sw = x1 - x0, sh = y1 - y0;
            if (sw <= 0 || sh <= 0) return;
            m_clipW = sw;
            m_clipH = sh;
            u32 bgPx = ColorRefToPx(m_bgColor);
            for (int y = 0; y < sh; y++) {
                for (int x = 0; x < sw; x++) {
                    int idx = y * sw + x;
                    g_clipBuf[idx] = g_canvas[(y0 + y) * m_canvasW + (x0 + x)];
                    g_clipMask[idx] = g_selMask[idx];
                    if (cut && g_selMask[idx]) {
                        g_canvas[(y0 + y) * m_canvasW + (x0 + x)] = bgPx;
                    }
                }
            }
            m_hasClipboard = TRUE;
            if (cut) {
                m_hasSelection = FALSE;
                PushUndo();
                Invalidate(FALSE);
            }
        }
        str_copy(m_statusMsg, cut ? "Cut selection to clipboard." : "Copied selection to clipboard.", sizeof(m_statusMsg));
    }

    void PasteSelection() {
        if (!m_hasClipboard || m_clipW <= 0 || m_clipH <= 0) return;
        CommitActiveOverlays();
        m_tool = TOOL_SELECT;
        m_selW = imin(m_clipW, m_canvasW);
        m_selH = imin(m_clipH, m_canvasH);
        for (int y = 0; y < m_selH; y++) {
            for (int x = 0; x < m_selW; x++) {
                g_selBuf[y * m_selW + x] = g_clipBuf[y * m_clipW + x];
                g_selMask[y * m_selW + x] = g_clipMask[y * m_clipW + x];
            }
        }
        m_selRect = CRect(0, 0, m_selW, m_selH);
        m_hasSelection = TRUE;
        m_selFloating = TRUE;
        str_copy(m_statusMsg, "Pasted selection. Drag to position.", sizeof(m_statusMsg));
        Invalidate(FALSE);
    }

    void DeleteSelection() {
        if (!m_hasSelection) return;
        if (m_selFloating) {
            m_selFloating = FALSE;
            m_hasSelection = FALSE;
            PushUndo();
        } else {
            CRect r = m_selRect;
            r.NormalizeRect();
            int x0 = iclamp(r.left, 0, m_canvasW);
            int y0 = iclamp(r.top, 0, m_canvasH);
            int x1 = iclamp(r.right, 0, m_canvasW);
            int y1 = iclamp(r.bottom, 0, m_canvasH);
            int sw = x1 - x0;
            u32 bgPx = ColorRefToPx(m_bgColor);
            for (int y = y0; y < y1; y++) {
                for (int x = x0; x < x1; x++) {
                    if (g_selMask[(y - y0) * sw + (x - x0)]) {
                        g_canvas[y * m_canvasW + x] = bgPx;
                    }
                }
            }
            m_hasSelection = FALSE;
            PushUndo();
        }
        Invalidate(FALSE);
    }

    void SelectAll() {
        CommitActiveOverlays();
        m_tool = TOOL_SELECT;
        m_selRect = CRect(0, 0, m_canvasW, m_canvasH);
        m_selW = m_canvasW;
        m_selH = m_canvasH;
        memset(g_selMask, 1, (size_t)(m_selW * m_selH));
        m_hasSelection = TRUE;
        m_selFloating = FALSE;
        Invalidate(FALSE);
    }

    static const char* BaseName(const char* path) {
        const char* base = path;
        for (const char* p = path; p && *p; p++) {
            if (*p == '\\' || *p == '/') base = p + 1;
        }
        return base && *base ? base : "untitled";
    }

    void UpdateWindowTitle() {
        char title[300];
        char* p = append_str(title, m_currentPath[0] ? BaseName(m_currentPath) : "untitled");
        append_str(p, " - Paint");
        SetWindowText(title);
    }

    void SaveBmpToPath(const char* outPath) {
        if (!outPath || !outPath[0]) return;
        CommitActiveOverlays();
        int rowStride = ((m_canvasW * 3 + 3) & ~3);
        u32 imageSize = (u32)(rowStride * m_canvasH);
        u32 fileSize  = 54u + imageSize;

        // BITMAPFILEHEADER (14 bytes)
        u8* p = g_bmpOut;
        memset(p, 0, 54);
        p[0] = 'B'; p[1] = 'M';
        *(u32*)(p + 2)  = fileSize;
        *(u32*)(p + 10) = 54u;

        // BITMAPINFOHEADER (40 bytes, bottom-up 24-bit BGR)
        *(u32*)(p + 14) = 40u;
        *(i32*)(p + 18) = m_canvasW;
        *(i32*)(p + 22) = m_canvasH;
        *(u16*)(p + 26) = 1;
        *(u16*)(p + 28) = 24;
        *(u32*)(p + 34) = imageSize;

        for (int y = 0; y < m_canvasH; y++) {
            u8* dstRow = p + 54 + (m_canvasH - 1 - y) * rowStride;
            const u32* srcRow = &g_canvas[y * m_canvasW];
            for (int x = 0; x < m_canvasW; x++) {
                u32 px = srcRow[x];
                dstRow[x * 3 + 0] = (u8)(px & 0xFF);
                dstRow[x * 3 + 1] = (u8)((px >> 8) & 0xFF);
                dstRow[x * 3 + 2] = (u8)((px >> 16) & 0xFF);
            }
            for (int pad = m_canvasW * 3; pad < rowStride; pad++) dstRow[pad] = 0;
        }

        HANDLE hFile = CreateFileA(outPath, 0x40000000 /* GENERIC_WRITE */, 0, NULL, 2 /* CREATE_ALWAYS */, 0x80, NULL);
        if (hFile && hFile != (HANDLE)-1) {
            DWORD written = 0;
            WriteFile(hFile, g_bmpOut, fileSize, &written, NULL);
            CloseHandle(hFile);
            str_copy(m_currentPath, outPath, sizeof(m_currentPath));
            UpdateWindowTitle();
            char* sp = append_str(m_statusMsg, "Saved ");
            str_copy(sp, BaseName(outPath), (int)(sizeof(m_statusMsg) - (sp - m_statusMsg)));
            MessageBeep(0x00000040);
        } else {
            str_copy(m_statusMsg, "Failed to save BMP file.", sizeof(m_statusMsg));
        }
        Invalidate(FALSE);
    }

    void OpenBmpFromPath(const char* inPath) {
        if (!inPath || !inPath[0]) return;
        CommitActiveOverlays();
        HANDLE hFile = CreateFileA(inPath, 0x80000000 /* GENERIC_READ */, 1, NULL, 3 /* OPEN_EXISTING */, 0x80, NULL);
        if (!hFile || hFile == (HANDLE)-1) {
            str_copy(m_statusMsg, "Failed to open BMP file.", sizeof(m_statusMsg));
            Invalidate(FALSE);
            return;
        }
        DWORD bytesRead = 0;
        ReadFile(hFile, g_bmpOut, sizeof(g_bmpOut), &bytesRead, NULL);
        CloseHandle(hFile);

        if (bytesRead < 54 || g_bmpOut[0] != 'B' || g_bmpOut[1] != 'M') {
            str_copy(m_statusMsg, "Unsupported or invalid BMP file.", sizeof(m_statusMsg));
            Invalidate(FALSE);
            return;
        }

        u32 bfOffBits = *(u32*)(g_bmpOut + 10);
        u32 biSize    = *(u32*)(g_bmpOut + 14);
        i32 biWidth   = *(i32*)(g_bmpOut + 18);
        i32 biHeight  = *(i32*)(g_bmpOut + 22);
        u16 biBpp     = *(u16*)(g_bmpOut + 28);
        u32 biClrUsed = (biSize >= 40) ? *(u32*)(g_bmpOut + 46) : 0;

        BOOL topDown = (biHeight < 0);
        int srcW = biWidth;
        int srcH = topDown ? -biHeight : biHeight;
        if (srcW <= 0 || srcH <= 0 || (biBpp != 1 && biBpp != 4 && biBpp != 8 && biBpp != 24 && biBpp != 32)) {
            str_copy(m_statusMsg, "Unsupported BMP format.", sizeof(m_statusMsg));
            Invalidate(FALSE);
            return;
        }

        u32 rowBytes = (u32)(((srcW * (int)biBpp + 31) & ~31) / 8);
        if (bfOffBits + rowBytes * (u32)srcH > bytesRead) {
            str_copy(m_statusMsg, "BMP file is truncated.", sizeof(m_statusMsg));
            Invalidate(FALSE);
            return;
        }

        int newW = iclamp(srcW, 1, MAX_CANVAS_W);
        int newH = iclamp(srcH, 1, MAX_CANVAS_H);
        const u8* palette = g_bmpOut + 14 + biSize;
        u32 maxPal = (biBpp <= 8) ? (biClrUsed ? biClrUsed : (1u << biBpp)) : 0;

        for (int y = 0; y < newH; y++) {
            int srcRow = topDown ? y : (srcH - 1 - y);
            const u8* sRow = g_bmpOut + bfOffBits + (u32)srcRow * rowBytes;
            u32* dRow = &g_canvas[y * newW];
            for (int x = 0; x < newW; x++) {
                u8 r = 0, g = 0, b = 0;
                if (biBpp == 24) {
                    b = sRow[x * 3 + 0]; g = sRow[x * 3 + 1]; r = sRow[x * 3 + 2];
                } else if (biBpp == 32) {
                    b = sRow[x * 4 + 0]; g = sRow[x * 4 + 1]; r = sRow[x * 4 + 2];
                } else {
                    u32 idx = 0;
                    if (biBpp == 8) idx = sRow[x];
                    else if (biBpp == 4) idx = (x & 1) ? (sRow[x >> 1] & 0x0F) : (sRow[x >> 1] >> 4);
                    else if (biBpp == 1) idx = (sRow[x >> 3] >> (7 - (x & 7))) & 1;
                    if (idx < maxPal && (14 + biSize + idx * 4 + 3) < bytesRead) {
                        b = palette[idx * 4 + 0];
                        g = palette[idx * 4 + 1];
                        r = palette[idx * 4 + 2];
                    }
                }
                dRow[x] = ((u32)r << 16) | ((u32)g << 8) | (u32)b;
            }
        }

        m_canvasW = newW;
        m_canvasH = newH;
        str_copy(m_currentPath, inPath, sizeof(m_currentPath));
        UpdateWindowTitle();
        PushUndo();
        char* sp = append_str(m_statusMsg, "Opened ");
        str_copy(sp, BaseName(inPath), (int)(sizeof(m_statusMsg) - (sp - m_statusMsg)));
        Invalidate(FALSE);
    }

    static UINT_PTR CALLBACK OfnHookProc(HWND hwndOwner, UINT msg, WPARAM wParam, LPARAM lParam) {
        if (msg == WM_NOTIFY && wParam == (WPARAM)CDN_FILEOK && lParam) {
            CPaintFrameWnd* pThis = (CPaintFrameWnd*)CWnd::FromHandle(hwndOwner);
            OPENFILENAMEA* pOfn = (OPENFILENAMEA*)lParam;
            if (pThis && pOfn->lpstrFile && pOfn->lpstrFile[0]) {
                if (pThis->m_ofnIsSave) pThis->SaveBmpToPath(pOfn->lpstrFile);
                else                    pThis->OpenBmpFromPath(pOfn->lpstrFile);
            }
        }
        return 0;
    }

    void PromptFileDialog(BOOL isSave) {
        CommitActiveOverlays();
        ZeroMemory(&m_ofn, sizeof(m_ofn));
        m_ofnIsSave = isSave;
        if (isSave) {
            str_copy(m_ofnFile, m_currentPath[0] ? m_currentPath : "untitled.bmp", sizeof(m_ofnFile));
        } else {
            m_ofnFile[0] = '\0';
        }
        m_ofnTitle[0] = '\0';

        static const char kBmpFilter[] = "24-bit Bitmap (*.bmp)\0*.bmp\0All Files (*.*)\0*.*\0";
        m_ofn.lStructSize     = sizeof(OPENFILENAMEA);
        m_ofn.hwndOwner       = m_hWnd;
        m_ofn.lpstrFilter     = kBmpFilter;
        m_ofn.lpstrFile       = m_ofnFile;
        m_ofn.nMaxFile        = sizeof(m_ofnFile);
        m_ofn.lpstrFileTitle  = m_ofnTitle;
        m_ofn.nMaxFileTitle   = sizeof(m_ofnTitle);
        m_ofn.lpstrInitialDir = "C:\\My Documents";
        m_ofn.lpstrTitle      = isSave ? "Save As" : "Open";
        m_ofn.Flags           = OFN_ENABLEHOOK | OFN_EXPLORER | (isSave ? 0 : OFN_FILEMUSTEXIST);
        m_ofn.lpstrDefExt     = "bmp";
        m_ofn.lpfnHook        = OfnHookProc;

        BOOL ok = isSave ? GetSaveFileNameA(&m_ofn) : GetOpenFileNameA(&m_ofn);
        if (ok && m_ofnFile[0]) {
            if (isSave) SaveBmpToPath(m_ofnFile);
            else        OpenBmpFromPath(m_ofnFile);
        }
    }

    void DoSave() {
        if (m_currentPath[0]) SaveBmpToPath(m_currentPath);
        else                  PromptFileDialog(TRUE);
    }

    // ------------------------------------------------------------------------
    // Menu Creation & Checkmark Sync
    // ------------------------------------------------------------------------

    void BuildMenu() {
        m_hMenu = CreateMenu();

        HMENU hFile = CreatePopupMenu();
        AppendMenuA(hFile, MF_STRING, IDM_FILE_NEW,     "&New\tCtrl+N");
        AppendMenuA(hFile, MF_STRING, IDM_FILE_OPEN,    "&Open...\tCtrl+O");
        AppendMenuA(hFile, MF_STRING, IDM_FILE_SAVE,    "&Save\tCtrl+S");
        AppendMenuA(hFile, MF_STRING, IDM_FILE_SAVE_AS, "Save &As...");
        AppendMenuA(hFile, MF_SEPARATOR, 0, "");
        AppendMenuA(hFile, MF_STRING, IDM_FILE_EXIT,    "E&xit");
        AppendMenuA(m_hMenu, MF_POPUP, (UINT_PTR)hFile, "&File");

        HMENU hEdit = CreatePopupMenu();
        AppendMenuA(hEdit, MF_STRING, IDM_EDIT_UNDO,       "&Undo\tCtrl+Z");
        AppendMenuA(hEdit, MF_STRING, IDM_EDIT_REDO,       "&Repeat\tCtrl+Y");
        AppendMenuA(hEdit, MF_SEPARATOR, 0, "");
        AppendMenuA(hEdit, MF_STRING, IDM_EDIT_CUT,        "Cu&t\tCtrl+X");
        AppendMenuA(hEdit, MF_STRING, IDM_EDIT_COPY,       "&Copy\tCtrl+C");
        AppendMenuA(hEdit, MF_STRING, IDM_EDIT_PASTE,      "&Paste\tCtrl+V");
        AppendMenuA(hEdit, MF_STRING, IDM_EDIT_CLEAR_SEL,  "Clear Se&lection\tDel");
        AppendMenuA(hEdit, MF_STRING, IDM_EDIT_SELECT_ALL, "Select &All\tCtrl+A");
        AppendMenuA(m_hMenu, MF_POPUP, (UINT_PTR)hEdit, "&Edit");

        HMENU hView = CreatePopupMenu();
        AppendMenuA(hView, MF_STRING, IDM_VIEW_TOOLBOX,   "&Tool Box");
        AppendMenuA(hView, MF_STRING, IDM_VIEW_COLORBOX,  "&Color Box");
        AppendMenuA(hView, MF_STRING, IDM_VIEW_STATUSBAR, "&Status Bar");
        AppendMenuA(hView, MF_SEPARATOR, 0, "");
        AppendMenuA(hView, MF_STRING, IDM_VIEW_ZOOM_1X,   "Zoom &1x (100%)");
        AppendMenuA(hView, MF_STRING, IDM_VIEW_ZOOM_2X,   "Zoom &2x (200%)");
        AppendMenuA(hView, MF_STRING, IDM_VIEW_ZOOM_4X,   "Zoom &4x (400%)");
        AppendMenuA(hView, MF_STRING, IDM_VIEW_ZOOM_6X,   "Zoom &6x (600%)");
        AppendMenuA(hView, MF_SEPARATOR, 0, "");
        AppendMenuA(hView, MF_STRING, IDM_VIEW_GRID,      "Show &Grid");
        AppendMenuA(m_hMenu, MF_POPUP, (UINT_PTR)hView, "&View");

        HMENU hImage = CreatePopupMenu();
        AppendMenuA(hImage, MF_STRING, IDM_IMG_FLIP_H,    "Flip &Horizontal");
        AppendMenuA(hImage, MF_STRING, IDM_IMG_FLIP_V,    "Flip &Vertical");
        AppendMenuA(hImage, MF_STRING, IDM_IMG_ROTATE_90, "Rotate 90 deg &CW");
        AppendMenuA(hImage, MF_SEPARATOR, 0, "");
        AppendMenuA(hImage, MF_STRING, IDM_IMG_INVERT,    "&Invert Colors\tCtrl+I");
        AppendMenuA(hImage, MF_STRING, IDM_IMG_CLEAR,     "&Clear Image");
        AppendMenuA(m_hMenu, MF_POPUP, (UINT_PTR)hImage, "&Image");

        HMENU hColors = CreatePopupMenu();
        AppendMenuA(hColors, MF_STRING, IDM_COLOR_SWAP,  "S&wap Foreground/Background");
        AppendMenuA(hColors, MF_STRING, IDM_COLOR_RESET, "&Reset Default Palette");
        AppendMenuA(m_hMenu, MF_POPUP, (UINT_PTR)hColors, "&Colors");

        HMENU hHelp = CreatePopupMenu();
        AppendMenuA(hHelp, MF_STRING, IDM_HELP_ABOUT, "&About Paint");
        AppendMenuA(m_hMenu, MF_POPUP, (UINT_PTR)hHelp, "&Help");

        ::SetMenu(m_hWnd, m_hMenu);
        UpdateMenuStates();
    }

    void UpdateMenuStates() {
        if (!m_hMenu) return;
        CheckMenuItem(m_hMenu, IDM_VIEW_TOOLBOX,   m_showToolbox   ? MF_CHECKED : MF_UNCHECKED);
        CheckMenuItem(m_hMenu, IDM_VIEW_COLORBOX,  m_showColorbox  ? MF_CHECKED : MF_UNCHECKED);
        CheckMenuItem(m_hMenu, IDM_VIEW_STATUSBAR, m_showStatusbar ? MF_CHECKED : MF_UNCHECKED);
        CheckMenuItem(m_hMenu, IDM_VIEW_GRID,      m_showGrid      ? MF_CHECKED : MF_UNCHECKED);
        CheckMenuItem(m_hMenu, IDM_VIEW_ZOOM_1X,   m_zoom == 1 ? MF_CHECKED : MF_UNCHECKED);
        CheckMenuItem(m_hMenu, IDM_VIEW_ZOOM_2X,   m_zoom == 2 ? MF_CHECKED : MF_UNCHECKED);
        CheckMenuItem(m_hMenu, IDM_VIEW_ZOOM_4X,   m_zoom == 4 ? MF_CHECKED : MF_UNCHECKED);
        CheckMenuItem(m_hMenu, IDM_VIEW_ZOOM_6X,   m_zoom == 6 ? MF_CHECKED : MF_UNCHECKED);
    }

    // ------------------------------------------------------------------------
    // Shift-Constrained Endpoint Helper
    // ------------------------------------------------------------------------

    CPoint ConstrainPoint(CPoint p0, CPoint p1, BOOL forLine) const {
        if (!m_shiftDown) return p1;
        int dx = p1.x - p0.x;
        int dy = p1.y - p0.y;
        int adx = iabs(dx), ady = iabs(dy);
        if (forLine) {
            if (adx > ady * 2) return CPoint(p1.x, p0.y);
            if (ady > adx * 2) return CPoint(p0.x, p1.y);
            int d = imax(adx, ady);
            return CPoint(p0.x + (dx >= 0 ? d : -d), p0.y + (dy >= 0 ? d : -d));
        }
        int d = imax(adx, ady);
        return CPoint(p0.x + (dx >= 0 ? d : -d), p0.y + (dy >= 0 ? d : -d));
    }

    // ------------------------------------------------------------------------
    // Tool Icon Drawing (Classic 16x16 Win98 MS Paint Icons)
    // ------------------------------------------------------------------------

    void DrawToolIcon(CDC& dc, int tool, int bx, int by) {
        int cx = bx + 12, cy = by + 12;
        CPen blackPen(PS_SOLID, 1, RGB(0, 0, 0));
        CPen bluePen(PS_SOLID, 1, RGB(0, 0, 128));
        CPen redPen(PS_SOLID, 1, RGB(192, 0, 0));
        CPen grayPen(PS_SOLID, 1, RGB(128, 128, 128));

        switch (tool) {
        case TOOL_FREE_SELECT: {
            // Dashed star / lasso icon
            const int pts[6][2] = { {0,-6},{5,-2},{4,5},{-4,5},{-5,-2},{0,-6} };
            dc.SelectObject(&blackPen);
            for (int i = 0; i < 5; i++) {
                dc.MoveTo(cx + pts[i][0], cy + pts[i][1]);
                dc.LineTo(cx + pts[i + 1][0], cy + pts[i + 1][1]);
            }
            break;
        }
        case TOOL_SELECT: {
            // Dashed rectangle
            for (int i = -6; i <= 6; i += 3) {
                FillSolid(dc, cx + i, cy - 5, 2, 1, RGB(0, 0, 0));
                FillSolid(dc, cx + i, cy + 5, 2, 1, RGB(0, 0, 0));
            }
            for (int i = -5; i <= 5; i += 3) {
                FillSolid(dc, cx - 6, cy + i, 1, 2, RGB(0, 0, 0));
                FillSolid(dc, cx + 6, cy + i, 1, 2, RGB(0, 0, 0));
            }
            break;
        }
        case TOOL_ERASER: {
            FillSolid(dc, cx - 6, cy - 1, 8, 6, RGB(255, 192, 203));
            FillSolid(dc, cx - 2, cy - 5, 8, 6, RGB(255, 255, 255));
            dc.SelectObject(&blackPen);
            dc.SelectStockObject(NULL_BRUSH);
            dc.Rectangle(cx - 6, cy - 1, cx + 2, cy + 5);
            dc.Rectangle(cx - 2, cy - 5, cx + 6, cy + 1);
            break;
        }
        case TOOL_FILL: {
            // Paint bucket pouring blue paint
            FillSolid(dc, cx - 6, cy + 1, 4, 5, RGB(0, 128, 255));
            dc.SelectObject(&blackPen);
            CBrush grayBr(RGB(192, 192, 192));
            dc.SelectObject(&grayBr);
            dc.Rectangle(cx - 2, cy - 4, cx + 6, cy + 4);
            dc.MoveTo(cx - 2, cy - 4);
            dc.LineTo(cx - 5, cy - 1);
            break;
        }
        case TOOL_EYEDROPPER: {
            dc.SelectObject(&blackPen);
            dc.MoveTo(cx - 5, cy + 5); dc.LineTo(cx + 2, cy - 2);
            dc.MoveTo(cx - 4, cy + 5); dc.LineTo(cx + 3, cy - 2);
            FillSolid(dc, cx + 1, cy - 5, 5, 5, RGB(0, 0, 0));
            break;
        }
        case TOOL_MAGNIFIER: {
            dc.SelectObject(&blackPen);
            CBrush skyBr(RGB(180, 230, 255));
            dc.SelectObject(&skyBr);
            dc.Ellipse(cx - 6, cy - 6, cx + 3, cy + 3);
            CPen handlePen(PS_SOLID, 2, RGB(0, 0, 0));
            dc.SelectObject(&handlePen);
            dc.MoveTo(cx + 2, cy + 2);
            dc.LineTo(cx + 6, cy + 6);
            break;
        }
        case TOOL_PENCIL: {
            CPen bodyPen(PS_SOLID, 2, RGB(204, 153, 0));
            dc.SelectObject(&bodyPen);
            dc.MoveTo(cx - 4, cy + 4);
            dc.LineTo(cx + 4, cy - 4);
            FillSolid(dc, cx - 6, cy + 4, 2, 2, RGB(0, 0, 0));
            FillSolid(dc, cx + 3, cy - 6, 3, 3, RGB(255, 128, 128));
            break;
        }
        case TOOL_BRUSH: {
            CPen handlePen(PS_SOLID, 2, RGB(128, 64, 0));
            dc.SelectObject(&handlePen);
            dc.MoveTo(cx + 4, cy - 5);
            dc.LineTo(cx - 1, cy + 1);
            FillSolid(dc, cx - 5, cy + 1, 5, 5, RGB(0, 0, 0));
            break;
        }
        case TOOL_AIRBRUSH: {
            FillSolid(dc, cx - 1, cy - 2, 6, 8, RGB(128, 128, 128));
            FillSolid(dc, cx + 1, cy - 5, 3, 3, RGB(0, 0, 0));
            // Spray dots
            FillSolid(dc, cx - 6, cy - 5, 1, 1, RGB(0, 0, 0));
            FillSolid(dc, cx - 4, cy - 4, 1, 1, RGB(0, 0, 0));
            FillSolid(dc, cx - 6, cy - 2, 1, 1, RGB(0, 0, 0));
            FillSolid(dc, cx - 3, cy - 6, 1, 1, RGB(0, 0, 0));
            FillSolid(dc, cx - 5, cy - 1, 1, 1, RGB(0, 0, 0));
            break;
        }
        case TOOL_TEXT: {
            dc.SetTextColor(RGB(0, 0, 0));
            dc.SetBkMode(TRANSPARENT);
            dc.TextOut(cx - 4, cy - 6, "A", 1);
            break;
        }
        case TOOL_LINE: {
            CPen lp(PS_SOLID, 2, RGB(0, 0, 0));
            dc.SelectObject(&lp);
            dc.MoveTo(cx - 6, cy - 5);
            dc.LineTo(cx + 6, cy + 5);
            break;
        }
        case TOOL_CURVE: {
            dc.SelectObject(&blackPen);
            dc.MoveTo(cx - 6, cy + 4);
            dc.LineTo(cx - 2, cy - 4);
            dc.LineTo(cx + 2, cy + 4);
            dc.LineTo(cx + 6, cy - 4);
            break;
        }
        case TOOL_RECT: {
            dc.SelectObject(&blackPen);
            dc.SelectStockObject(NULL_BRUSH);
            dc.Rectangle(cx - 6, cy - 4, cx + 6, cy + 5);
            break;
        }
        case TOOL_POLYGON: {
            dc.SelectObject(&blackPen);
            dc.MoveTo(cx - 6, cy + 4);
            dc.LineTo(cx - 4, cy - 5);
            dc.LineTo(cx + 1, cy - 1);
            dc.LineTo(cx + 6, cy - 4);
            dc.LineTo(cx + 5, cy + 4);
            dc.LineTo(cx - 6, cy + 4);
            break;
        }
        case TOOL_ELLIPSE: {
            dc.SelectObject(&blackPen);
            dc.SelectStockObject(NULL_BRUSH);
            dc.Ellipse(cx - 6, cy - 4, cx + 6, cy + 5);
            break;
        }
        case TOOL_ROUNDRECT: {
            dc.SelectObject(&blackPen);
            dc.SelectStockObject(NULL_BRUSH);
            RoundRect(dc.m_hDC, cx - 6, cy - 4, cx + 6, cy + 5, 5, 5);
            break;
        }
        }
    }

    // ------------------------------------------------------------------------
    // Sub-Options Box Rendering & Hit-Testing
    // ------------------------------------------------------------------------

    void DrawOptionsWell(CDC& dc) {
        CRect w = OptionsWellRect();
        FillSolid(dc, w.left, w.top, w.Width(), w.Height(), RGB(192, 192, 192));
        DrawBevel(dc, w.left, w.top, w.Width(), w.Height(), TRUE, FALSE);

        int x = w.left + 4, y = w.top + 4;
        int iw = w.Width() - 8;

        if (m_tool == TOOL_LINE || m_tool == TOOL_CURVE) {
            for (int i = 0; i < 5; i++) {
                int ry = y + i * 11;
                BOOL sel = (m_lineWidth == i + 1);
                if (sel) FillSolid(dc, x, ry, iw, 10, RGB(0, 0, 128));
                FillSolid(dc, x + 4, ry + 5 - (i + 1) / 2, iw - 8, i + 1,
                          sel ? RGB(255, 255, 255) : RGB(0, 0, 0));
            }
        } else if (m_tool == TOOL_RECT || m_tool == TOOL_ROUNDRECT || m_tool == TOOL_ELLIPSE || m_tool == TOOL_POLYGON) {
            for (int i = 0; i < 3; i++) {
                int ry = y + i * 19;
                BOOL sel = (m_fillMode == i);
                if (sel) FillSolid(dc, x, ry, iw, 17, RGB(0, 0, 128));
                COLORREF border = sel ? RGB(255, 255, 255) : RGB(0, 0, 0);
                COLORREF fill   = RGB(128, 128, 128);
                if (i == 0) {
                    FillSolid(dc, x + 5, ry + 3, iw - 10, 1, border);
                    FillSolid(dc, x + 5, ry + 13, iw - 10, 1, border);
                    FillSolid(dc, x + 5, ry + 3, 1, 11, border);
                    FillSolid(dc, x + iw - 6, ry + 3, 1, 11, border);
                } else if (i == 1) {
                    FillSolid(dc, x + 5, ry + 3, iw - 10, 11, fill);
                    FillSolid(dc, x + 5, ry + 3, iw - 10, 1, border);
                    FillSolid(dc, x + 5, ry + 13, iw - 10, 1, border);
                    FillSolid(dc, x + 5, ry + 3, 1, 11, border);
                    FillSolid(dc, x + iw - 6, ry + 3, 1, 11, border);
                } else {
                    FillSolid(dc, x + 5, ry + 3, iw - 10, 11, sel ? RGB(255, 255, 255) : fill);
                }
            }
        } else if (m_tool == TOOL_BRUSH) {
            for (int i = 0; i < 12; i++) {
                int col = i % 3;
                int row = i / 3;
                int rx = x + col * 13;
                int ry = y + row * 14;
                BOOL sel = (m_brushShape == i);
                if (sel) FillSolid(dc, rx, ry, 12, 13, RGB(0, 0, 128));
                COLORREF c = sel ? RGB(255, 255, 255) : RGB(0, 0, 0);
                int r = (col == 0) ? 2 : (col == 1 ? 3 : 4);
                int bx = rx + 6, by = ry + 6;
                if (row == 0) {
                    CPen p(PS_SOLID, 1, c); CBrush b(c);
                    dc.SelectObject(&p); dc.SelectObject(&b);
                    dc.Ellipse(bx - r, by - r, bx + r, by + r);
                } else if (row == 1) {
                    FillSolid(dc, bx - r, by - r, r * 2, r * 2, c);
                } else if (row == 2) {
                    CPen p(PS_SOLID, 2, c); dc.SelectObject(&p);
                    dc.MoveTo(bx - r, by + r); dc.LineTo(bx + r, by - r);
                } else {
                    CPen p(PS_SOLID, 2, c); dc.SelectObject(&p);
                    dc.MoveTo(bx - r, by - r); dc.LineTo(bx + r, by + r);
                }
            }
        } else if (m_tool == TOOL_ERASER) {
            static const int sz[4] = { 4, 6, 8, 10 };
            for (int i = 0; i < 4; i++) {
                int ry = y + i * 14;
                BOOL sel = (m_eraserSize == i);
                if (sel) FillSolid(dc, x, ry, iw, 13, RGB(0, 0, 128));
                int s = sz[i];
                FillSolid(dc, x + (iw - s) / 2, ry + (13 - s) / 2, s, s,
                          sel ? RGB(255, 255, 255) : RGB(0, 0, 0));
            }
        } else if (m_tool == TOOL_AIRBRUSH) {
            static const int radii[3] = { 3, 5, 7 };
            for (int i = 0; i < 3; i++) {
                int ry = y + i * 19;
                BOOL sel = (m_airbrushSize == i);
                if (sel) FillSolid(dc, x, ry, iw, 17, RGB(0, 0, 128));
                COLORREF c = sel ? RGB(255, 255, 255) : RGB(0, 0, 0);
                int cx = x + iw / 2, cy = ry + 8, r = radii[i];
                for (int dy = -r; dy <= r; dy += 2)
                    for (int dx = -r; dx <= r; dx += 2)
                        if (dx * dx + dy * dy <= r * r && ((dx + dy) & 2) == 0)
                            FillSolid(dc, cx + dx, cy + dy, 1, 1, c);
            }
        } else if (m_tool == TOOL_MAGNIFIER) {
            static const int zooms[4] = { 1, 2, 4, 6 };
            static const char* labels[4] = { "1x", "2x", "4x", "6x" };
            dc.SetBkMode(TRANSPARENT);
            for (int i = 0; i < 4; i++) {
                int ry = y + i * 14;
                BOOL sel = (m_zoom == zooms[i]);
                if (sel) FillSolid(dc, x, ry, iw, 13, RGB(0, 0, 128));
                dc.SetTextColor(sel ? RGB(255, 255, 255) : RGB(0, 0, 0));
                dc.TextOut(x + 10, ry + 1, labels[i], 2);
            }
        } else if (m_tool == TOOL_SELECT || m_tool == TOOL_FREE_SELECT || m_tool == TOOL_TEXT) {
            for (int i = 0; i < 2; i++) {
                int ry = y + i * 28;
                BOOL sel = ((i == 1) == (m_transparentBg != 0));
                if (sel) FillSolid(dc, x, ry, iw, 24, RGB(0, 0, 128));
                // Opaque vs Transparent visual glyph
                if (i == 0) FillSolid(dc, x + 6, ry + 4, iw - 12, 16, RGB(255, 255, 255));
                FillSolid(dc, x + 10, ry + 7, 10, 10, RGB(255, 255, 0));
                FillSolid(dc, x + 16, ry + 10, 10, 8, RGB(0, 128, 255));
            }
        }
    }

    BOOL HandleOptionsClick(CPoint pt) {
        CRect w = OptionsWellRect();
        if (!w.PtInRect(pt)) return FALSE;
        int rx = pt.x - (w.left + 4);
        int ry = pt.y - (w.top + 4);
        if (rx < 0 || ry < 0) return TRUE;

        if (m_tool == TOOL_LINE || m_tool == TOOL_CURVE) {
            int idx = ry / 11;
            if (idx >= 0 && idx < 5) m_lineWidth = idx + 1;
        } else if (m_tool == TOOL_RECT || m_tool == TOOL_ROUNDRECT || m_tool == TOOL_ELLIPSE || m_tool == TOOL_POLYGON) {
            int idx = ry / 19;
            if (idx >= 0 && idx < 3) m_fillMode = idx;
        } else if (m_tool == TOOL_BRUSH) {
            int col = rx / 13, row = ry / 14;
            if (col >= 0 && col < 3 && row >= 0 && row < 4) m_brushShape = row * 3 + col;
        } else if (m_tool == TOOL_ERASER) {
            int idx = ry / 14;
            if (idx >= 0 && idx < 4) m_eraserSize = idx;
        } else if (m_tool == TOOL_AIRBRUSH) {
            int idx = ry / 19;
            if (idx >= 0 && idx < 3) m_airbrushSize = idx;
        } else if (m_tool == TOOL_MAGNIFIER) {
            static const int zooms[4] = { 1, 2, 4, 6 };
            int idx = ry / 14;
            if (idx >= 0 && idx < 4) { m_zoom = zooms[idx]; UpdateMenuStates(); }
        } else if (m_tool == TOOL_SELECT || m_tool == TOOL_FREE_SELECT || m_tool == TOOL_TEXT) {
            int idx = ry / 28;
            if (idx == 0 || idx == 1) m_transparentBg = (idx == 1);
        }
        Invalidate(FALSE);
        return TRUE;
    }

    // ------------------------------------------------------------------------
    // Rendering: Full Classic Windows 98 Paint UI
    // ------------------------------------------------------------------------

    void RenderWorkspaceAndCanvas(CDC& dc) {
        int wx = WorkLeft(), wy = WorkTop();
        int ww = m_clientW - wx;
        int wh = ColorTop() - wy;
        if (ww <= 0 || wh <= 0) return;

        // Sunken workspace frame (#808080 classic Paint workspace gray)
        FillSolid(dc, wx, wy, ww, wh, RGB(128, 128, 128));
        DrawBevel(dc, wx, wy, ww, wh, TRUE, TRUE);

        // Clip canvas drawing inside workspace interior
        HRGN clipRgn = CreateRectRgn(wx + 2, wy + 2, wx + ww - 2, wy + wh - 2);
        SelectClipRgn(dc.m_hDC, clipRgn);

        int cx = CanvasLeft(), cy = CanvasTop();
        int dispW = m_canvasW * m_zoom;
        int dispH = m_canvasH * m_zoom;

        // Drop shadow behind canvas paper
        FillSolid(dc, cx + 3, cy + 3, dispW, dispH, RGB(64, 64, 64));

        // Compose live preview buffer if active overlay/drag needs it
        const u32* blitSrc = g_canvas;
        BOOL needPreview = m_selFloating || m_polyActive || m_curveStage > 0 || m_textActive ||
            (m_drawing && (m_tool == TOOL_LINE || m_tool == TOOL_RECT || m_tool == TOOL_ROUNDRECT ||
                           m_tool == TOOL_ELLIPSE || m_tool == TOOL_FREE_SELECT));

        if (needPreview) {
            memcpy(g_preview, g_canvas, (size_t)(m_canvasW * m_canvasH) * sizeof(u32));
            CanvasView pv = { g_preview, m_canvasW, m_canvasH };
            u32 fg = ColorRefToPx(m_drawRightBtn ? m_bgColor : m_fgColor);
            u32 bg = ColorRefToPx(m_drawRightBtn ? m_fgColor : m_bgColor);

            if (m_selFloating) {
                StampSelectionInto(pv);
            }
            if (m_drawing) {
                CPoint p1 = ConstrainPoint(m_startPt, m_curPt, m_tool == TOOL_LINE);
                if (m_tool == TOOL_LINE) {
                    pv.DrawLine(m_startPt.x, m_startPt.y, p1.x, p1.y, fg, m_lineWidth);
                } else if (m_tool == TOOL_RECT) {
                    pv.DrawRect(m_startPt.x, m_startPt.y, p1.x, p1.y, fg, bg, m_fillMode, m_lineWidth);
                } else if (m_tool == TOOL_ROUNDRECT) {
                    pv.DrawRoundRect(m_startPt.x, m_startPt.y, p1.x, p1.y, fg, bg, m_fillMode, m_lineWidth);
                } else if (m_tool == TOOL_ELLIPSE) {
                    pv.DrawEllipse(m_startPt.x, m_startPt.y, p1.x, p1.y, fg, bg, m_fillMode, m_lineWidth);
                } else if (m_tool == TOOL_FREE_SELECT && m_lassoCount > 1) {
                    for (int i = 0; i < m_lassoCount - 1; i++) {
                        pv.DrawLine(m_lassoPts[i].x, m_lassoPts[i].y,
                                    m_lassoPts[i + 1].x, m_lassoPts[i + 1].y, 0x00000080, 1);
                    }
                }
            }
            if (m_curveStage > 0) {
                pv.DrawBezier(m_curvePts[0], m_curvePts[1], m_curvePts[2], m_curvePts[3], fg, m_lineWidth);
            }
            if (m_polyActive && m_polyCount > 0) {
                pv.DrawPolygon(m_polyPts, m_polyCount, fg, bg, m_fillMode, m_lineWidth, FALSE);
                if (m_drawing) {
                    pv.DrawLine(m_polyPts[m_polyCount - 1].x, m_polyPts[m_polyCount - 1].y,
                                m_curPt.x, m_curPt.y, fg, m_lineWidth);
                }
            }
            if (m_textActive) {
                pv.DrawBitmapText(m_textPos.x, m_textPos.y, m_textBuf,
                                  ColorRefToPx(m_fgColor), ColorRefToPx(m_bgColor),
                                  !m_transparentBg, 2);
            }
            blitSrc = g_preview;
        }

        // Blit 32-bit top-down DIB to screen at current zoom
        BITMAPINFO bmi;
        ZeroMemory(&bmi, sizeof(bmi));
        bmi.bmiHeader.biSize        = sizeof(BITMAPINFOHEADER);
        bmi.bmiHeader.biWidth       = m_canvasW;
        bmi.bmiHeader.biHeight      = -m_canvasH; // top-down
        bmi.bmiHeader.biPlanes      = 1;
        bmi.bmiHeader.biBitCount    = 32;
        bmi.bmiHeader.biCompression = 0; // BI_RGB

        StretchDIBits(
            dc.m_hDC,
            cx, cy, dispW, dispH,
            0, 0, m_canvasW, m_canvasH,
            blitSrc, &bmi, 0, 0x00CC0020 /* SRCCOPY */
        );

        // Optional pixel grid when zoomed >= 2x or grid enabled
        if (m_showGrid && m_zoom >= 2) {
            CPen gridPen(PS_SOLID, 1, RGB(200, 200, 200));
            dc.SelectObject(&gridPen);
            for (int x = 0; x <= m_canvasW; x++) {
                dc.MoveTo(cx + x * m_zoom, cy);
                dc.LineTo(cx + x * m_zoom, cy + dispH);
            }
            for (int y = 0; y <= m_canvasH; y++) {
                dc.MoveTo(cx, cy + y * m_zoom);
                dc.LineTo(cx + dispW, cy + y * m_zoom);
            }
        }

        // Selection marquee
        if (m_hasSelection || (m_drawing && m_tool == TOOL_SELECT)) {
            CRect sr = m_drawing && m_tool == TOOL_SELECT
                ? CRect(m_startPt.x, m_startPt.y, m_curPt.x, m_curPt.y)
                : m_selRect;
            sr.NormalizeRect();
            RECT screenSel = {
                cx + sr.left * m_zoom,
                cy + sr.top * m_zoom,
                cx + sr.right * m_zoom,
                cy + sr.bottom * m_zoom
            };
            DrawFocusRect(dc.m_hDC, &screenSel);
        }

        // Text edit box border + caret
        if (m_textActive) {
            int cols = 1, maxCols = 8, lines = 1;
            for (int i = 0; i < m_textLen; i++) {
                if (m_textBuf[i] == '\n') { lines++; cols = 1; }
                else { cols++; if (cols > maxCols) maxCols = cols; }
            }
            RECT tr = {
                cx + (m_textPos.x - 2) * m_zoom,
                cy + (m_textPos.y - 2) * m_zoom,
                cx + (m_textPos.x + maxCols * 12 + 4) * m_zoom,
                cy + (m_textPos.y + lines * 18 + 4) * m_zoom
            };
            DrawFocusRect(dc.m_hDC, &tr);
            int caretX = cx + (m_textPos.x + (cols - 1) * 12) * m_zoom;
            int caretY = cy + (m_textPos.y + (lines - 1) * 18) * m_zoom;
            FillSolid(dc, caretX, caretY, 2, 14 * m_zoom, RGB(0, 0, 0));
        }

        // Classic blue canvas resize handles (right-mid, bottom-mid, bottom-right)
        FillSolid(dc, cx + dispW,     cy + dispH / 2 - 2, 4, 4, RGB(0, 0, 128));
        FillSolid(dc, cx + dispW / 2 - 2, cy + dispH,     4, 4, RGB(0, 0, 128));
        FillSolid(dc, cx + dispW,     cy + dispH,         4, 4, RGB(0, 0, 128));

        // Live resize outline
        if (m_resizeMode != 0) {
            RECT rr = { cx, cy, cx + m_resizePreviewW * m_zoom, cy + m_resizePreviewH * m_zoom };
            DrawFocusRect(dc.m_hDC, &rr);
        }

        SelectClipRgn(dc.m_hDC, NULL);
        DeleteObject(clipRgn);
    }

    void RenderToolBox(CDC& dc) {
        if (!m_showToolbox) return;
        int h = ColorTop();
        FillSolid(dc, 0, 0, TOOLBOX_W, h, RGB(192, 192, 192));
        // Right divider line
        FillSolid(dc, TOOLBOX_W - 1, 0, 1, h, RGB(128, 128, 128));

        for (int i = 0; i < TOOL_COUNT; i++) {
            CRect r = ToolButtonRect(i);
            BOOL active = (m_tool == (PaintTool)i);
            FillSolid(dc, r.left, r.top, r.Width(), r.Height(),
                      active ? RGB(232, 232, 232) : RGB(192, 192, 192));
            DrawBevel(dc, r.left, r.top, r.Width(), r.Height(), active, FALSE);
            DrawToolIcon(dc, i, r.left + (active ? 1 : 0), r.top + (active ? 1 : 0));
        }

        DrawOptionsWell(dc);
    }

    void RenderColorBox(CDC& dc) {
        if (!m_showColorbox) return;
        int y0 = ColorTop();
        FillSolid(dc, 0, y0, m_clientW, COLORBOX_H, RGB(192, 192, 192));
        FillSolid(dc, 0, y0, m_clientW, 1, RGB(255, 255, 255));

        // Foreground / Background double-swatch well
        CRect well = ActiveColorWellRect();
        FillSolid(dc, well.left, well.top, well.Width(), well.Height(), RGB(224, 224, 224));
        DrawBevel(dc, well.left, well.top, well.Width(), well.Height(), TRUE, TRUE);

        // Background swatch (bottom-right)
        FillSolid(dc, well.left + 13, well.top + 13, 15, 15, m_bgColor);
        DrawBevel(dc, well.left + 13, well.top + 13, 15, 15, FALSE, FALSE);

        // Foreground swatch (top-left)
        FillSolid(dc, well.left + 5, well.top + 5, 15, 15, m_fgColor);
        DrawBevel(dc, well.left + 5, well.top + 5, 15, 15, FALSE, FALSE);

        // 28 color swatches (2 rows x 14 columns)
        for (int i = 0; i < 28; i++) {
            CRect sr = SwatchRect(i);
            FillSolid(dc, sr.left, sr.top, sr.Width(), sr.Height(), m_palette[i]);
            DrawBevel(dc, sr.left, sr.top, sr.Width(), sr.Height(), TRUE, FALSE);
        }
    }

    void RenderStatusBar(CDC& dc) {
        if (!m_showStatusbar) return;
        int y0 = StatusTop();
        FillSolid(dc, 0, y0, m_clientW, STATUSBAR_H, RGB(192, 192, 192));
        FillSolid(dc, 0, y0, m_clientW, 1, RGB(128, 128, 128));

        int pane3W = 92;
        int pane2W = 86;
        int pane1W = imax(60, m_clientW - pane2W - pane3W - 12);

        DrawBevel(dc, 2, y0 + 2, pane1W, STATUSBAR_H - 4, TRUE, FALSE);
        DrawBevel(dc, 6 + pane1W, y0 + 2, pane2W, STATUSBAR_H - 4, TRUE, FALSE);
        DrawBevel(dc, 10 + pane1W + pane2W, y0 + 2, pane3W, STATUSBAR_H - 4, TRUE, FALSE);

        dc.SetBkMode(TRANSPARENT);
        dc.SetTextColor(RGB(0, 0, 0));

        // Pane 1: tool hint / status message
        RECT r1 = { 6, y0 + 4, pane1W - 2, y0 + STATUSBAR_H - 2 };
        dc.DrawText(m_statusMsg, str_len(m_statusMsg), &r1, DT_LEFT | DT_SINGLELINE | DT_VCENTER);

        // Pane 2: cursor coords
        if (m_cursorInCanvas) {
            char coordBuf[32];
            char* p = append_int(coordBuf, m_curPt.x);
            p = append_str(p, ", ");
            append_int(p, m_curPt.y);
            RECT r2 = { 10 + pane1W, y0 + 4, 6 + pane1W + pane2W - 4, y0 + STATUSBAR_H - 2 };
            dc.DrawText(coordBuf, str_len(coordBuf), &r2, DT_LEFT | DT_SINGLELINE | DT_VCENTER);
        }

        // Pane 3: drag/selection/canvas dimensions
        char sizeBuf[32];
        int sw = m_canvasW, sh = m_canvasH;
        if (m_resizeMode != 0) {
            sw = m_resizePreviewW; sh = m_resizePreviewH;
        } else if (m_drawing && (m_tool == TOOL_RECT || m_tool == TOOL_ROUNDRECT ||
                                 m_tool == TOOL_ELLIPSE || m_tool == TOOL_LINE || m_tool == TOOL_SELECT)) {
            sw = iabs(m_curPt.x - m_startPt.x) + 1;
            sh = iabs(m_curPt.y - m_startPt.y) + 1;
        } else if (m_hasSelection) {
            CRect sr = m_selRect; sr.NormalizeRect();
            sw = sr.Width(); sh = sr.Height();
        }
        char* p = append_int(sizeBuf, sw);
        p = append_str(p, "x");
        append_int(p, sh);
        RECT r3 = { 14 + pane1W + pane2W, y0 + 4, 10 + pane1W + pane2W + pane3W - 4, y0 + STATUSBAR_H - 2 };
        dc.DrawText(sizeBuf, str_len(sizeBuf), &r3, DT_LEFT | DT_SINGLELINE | DT_VCENTER);
    }

    // ------------------------------------------------------------------------
    // Mouse & Keyboard Input Handlers
    // ------------------------------------------------------------------------

    int HitTestResizeHandle(CPoint pt) const {
        int cx = CanvasLeft(), cy = CanvasTop();
        int dispW = m_canvasW * m_zoom;
        int dispH = m_canvasH * m_zoom;
        CRect hBR(cx + dispW - 2, cy + dispH - 2, cx + dispW + 8, cy + dispH + 8);
        if (hBR.PtInRect(pt)) return 3;
        CRect hR(cx + dispW - 2, cy + dispH / 2 - 5, cx + dispW + 8, cy + dispH / 2 + 6);
        if (hR.PtInRect(pt)) return 1;
        CRect hB(cx + dispW / 2 - 5, cy + dispH - 2, cx + dispW / 2 + 6, cy + dispH + 8);
        if (hB.PtInRect(pt)) return 2;
        return 0;
    }

    void HandlePointerDown(UINT nFlags, CPoint pt, BOOL isRight) {
        m_shiftDown = (nFlags & MK_SHIFT) != 0;
        m_ctrlDown  = (nFlags & MK_CONTROL) != 0;

        // 1. Color box click (left = fg, right = bg, well = swap)
        if (m_showColorbox && pt.y >= ColorTop() && pt.y < StatusTop()) {
            if (ActiveColorWellRect().PtInRect(pt)) {
                COLORREF tmp = m_fgColor; m_fgColor = m_bgColor; m_bgColor = tmp;
                Invalidate(FALSE);
                return;
            }
            for (int i = 0; i < 28; i++) {
                if (SwatchRect(i).PtInRect(pt)) {
                    if (isRight) m_bgColor = m_palette[i];
                    else         m_fgColor = m_palette[i];
                    Invalidate(FALSE);
                    return;
                }
            }
            return;
        }

        // 2. Tool box click
        if (m_showToolbox && pt.x < TOOLBOX_W && pt.y < ColorTop()) {
            if (!isRight) {
                for (int i = 0; i < TOOL_COUNT; i++) {
                    if (ToolButtonRect(i).PtInRect(pt)) {
                        SelectTool((PaintTool)i);
                        return;
                    }
                }
                HandleOptionsClick(pt);
            }
            return;
        }

        // 3. Canvas resize handles
        if (!isRight) {
            int rh = HitTestResizeHandle(pt);
            if (rh != 0) {
                CommitActiveOverlays();
                m_resizeMode = rh;
                m_resizePreviewW = m_canvasW;
                m_resizePreviewH = m_canvasH;
                SetCapture();
                Invalidate(FALSE);
                return;
            }
        }

        // 4. Canvas area interaction
        if (pt.x < WorkLeft() || pt.y >= ColorTop()) return;
        CPoint cPt = ScreenToCanvas(pt);
        if (!PointInCanvas(cPt)) {
            if (m_textActive) { CommitText(); Invalidate(FALSE); }
            if (m_hasSelection) { CommitSelection(); Invalidate(FALSE); }
            return;
        }

        m_curPt = cPt;
        m_cursorInCanvas = TRUE;
        m_drawRightBtn = isRight;
        u32 activePx = ColorRefToPx(isRight ? m_bgColor : m_fgColor);
        CanvasView cv = { g_canvas, m_canvasW, m_canvasH };

        switch (m_tool) {
        case TOOL_PENCIL:
            m_drawing = TRUE;
            m_startPt = m_lastPt = cPt;
            cv.Put(cPt.x, cPt.y, activePx);
            SetCapture();
            break;

        case TOOL_BRUSH:
            m_drawing = TRUE;
            m_startPt = m_lastPt = cPt;
            cv.StampBrush(cPt.x, cPt.y, activePx, m_brushShape);
            SetCapture();
            break;

        case TOOL_ERASER:
            m_drawing = TRUE;
            m_startPt = m_lastPt = cPt;
            cv.StampSquare(cPt.x, cPt.y, EraserPixelSize(), ColorRefToPx(m_bgColor));
            SetCapture();
            break;

        case TOOL_AIRBRUSH:
            m_drawing = TRUE;
            m_startPt = m_lastPt = cPt;
            cv.SprayAirbrush(cPt.x, cPt.y, activePx, AirbrushRadius(), m_rngState);
            SetCapture();
            break;

        case TOOL_FILL:
            cv.FloodFill(cPt.x, cPt.y, activePx);
            PushUndo();
            break;

        case TOOL_EYEDROPPER: {
            COLORREF picked = PxToColorRef(cv.Get(cPt.x, cPt.y));
            if (isRight) m_bgColor = picked;
            else         m_fgColor = picked;
            break;
        }

        case TOOL_MAGNIFIER:
            if (isRight) {
                if (m_zoom == 6) m_zoom = 4;
                else if (m_zoom == 4) m_zoom = 2;
                else m_zoom = 1;
            } else {
                if (m_zoom == 1) m_zoom = 2;
                else if (m_zoom == 2) m_zoom = 4;
                else if (m_zoom == 4) m_zoom = 6;
                else m_zoom = 1;
            }
            UpdateMenuStates();
            break;

        case TOOL_TEXT:
            if (m_textActive) CommitText();
            m_textActive = TRUE;
            m_textPos = cPt;
            m_textLen = 0;
            m_textBuf[0] = '\0';
            str_copy(m_statusMsg, "Type text, press Enter for newline, click outside to stamp.", sizeof(m_statusMsg));
            break;

        case TOOL_LINE:
        case TOOL_RECT:
        case TOOL_ROUNDRECT:
        case TOOL_ELLIPSE:
            m_drawing = TRUE;
            m_startPt = m_lastPt = cPt;
            SetCapture();
            break;

        case TOOL_CURVE:
            if (m_curveStage == 0) {
                m_curvePts[0] = m_curvePts[1] = m_curvePts[2] = m_curvePts[3] = cPt;
                m_curveStage = 1;
                m_drawing = TRUE;
                SetCapture();
            } else if (m_curveStage == 2) {
                m_curvePts[1] = cPt;
                m_curvePts[2] = cPt;
                m_drawing = TRUE;
                SetCapture();
            } else if (m_curveStage == 3) {
                m_curvePts[2] = cPt;
                m_drawing = TRUE;
                SetCapture();
            }
            break;

        case TOOL_POLYGON:
            if (isRight && m_polyActive) {
                CommitPolygon();
                break;
            }
            if (!m_polyActive) {
                m_polyActive = TRUE;
                m_polyCount = 1;
                m_polyPts[0] = cPt;
                m_drawing = TRUE;
                SetCapture();
            } else {
                // Close polygon if clicked close to starting vertex
                if (m_polyCount >= 3 &&
                    iabs(cPt.x - m_polyPts[0].x) <= 5 && iabs(cPt.y - m_polyPts[0].y) <= 5) {
                    CommitPolygon();
                } else {
                    m_drawing = TRUE;
                    SetCapture();
                }
            }
            break;

        case TOOL_SELECT:
        case TOOL_FREE_SELECT:
            if (m_hasSelection && m_selRect.PtInRect(cPt)) {
                LiftSelectionIfNeeded();
                m_draggingSel = TRUE;
                m_selDragOffset = CPoint(cPt.x - m_selRect.left, cPt.y - m_selRect.top);
                SetCapture();
            } else {
                CommitSelection();
                m_drawing = TRUE;
                m_startPt = m_lastPt = cPt;
                m_lassoCount = 0;
                if (m_tool == TOOL_FREE_SELECT) {
                    m_lassoPts[m_lassoCount++] = cPt;
                }
                SetCapture();
            }
            break;

        default:
            break;
        }
        Invalidate(FALSE);
    }

    void HandlePointerMove(UINT nFlags, CPoint pt) {
        m_shiftDown = (nFlags & MK_SHIFT) != 0;
        CPoint cPt = ScreenToCanvas(pt);
        m_cursorInCanvas = (pt.x >= WorkLeft() && pt.y < ColorTop() && PointInCanvas(cPt));

        if (m_resizeMode != 0) {
            if (m_resizeMode == 1 || m_resizeMode == 3) m_resizePreviewW = iclamp(cPt.x, 32, MAX_CANVAS_W);
            if (m_resizeMode == 2 || m_resizeMode == 3) m_resizePreviewH = iclamp(cPt.y, 32, MAX_CANVAS_H);
            Invalidate(FALSE);
            return;
        }

        CPoint clamped(iclamp(cPt.x, 0, m_canvasW - 1), iclamp(cPt.y, 0, m_canvasH - 1));
        m_curPt = clamped;

        if (m_draggingSel) {
            int nx = cPt.x - m_selDragOffset.x;
            int ny = cPt.y - m_selDragOffset.y;
            m_selRect = CRect(nx, ny, nx + m_selW, ny + m_selH);
            Invalidate(FALSE);
            return;
        }

        if (m_drawing) {
            CanvasView cv = { g_canvas, m_canvasW, m_canvasH };
            u32 activePx = ColorRefToPx(m_drawRightBtn ? m_bgColor : m_fgColor);

            switch (m_tool) {
            case TOOL_PENCIL:
                cv.DrawLine(m_lastPt.x, m_lastPt.y, clamped.x, clamped.y, activePx, 1);
                m_lastPt = clamped;
                break;
            case TOOL_BRUSH:
                cv.DrawLine(m_lastPt.x, m_lastPt.y, clamped.x, clamped.y, activePx, 1, m_brushShape);
                m_lastPt = clamped;
                break;
            case TOOL_ERASER:
                cv.DrawEraseLine(m_lastPt.x, m_lastPt.y, clamped.x, clamped.y, ColorRefToPx(m_bgColor), EraserPixelSize());
                m_lastPt = clamped;
                break;
            case TOOL_AIRBRUSH:
                cv.SprayAirbrush(clamped.x, clamped.y, activePx, AirbrushRadius(), m_rngState);
                m_lastPt = clamped;
                break;
            case TOOL_CURVE:
                if (m_curveStage == 1) {
                    m_curvePts[3] = clamped;
                    m_curvePts[1] = CPoint((m_curvePts[0].x * 2 + clamped.x) / 3, (m_curvePts[0].y * 2 + clamped.y) / 3);
                    m_curvePts[2] = CPoint((m_curvePts[0].x + clamped.x * 2) / 3, (m_curvePts[0].y + clamped.y * 2) / 3);
                } else if (m_curveStage == 2) {
                    m_curvePts[1] = clamped;
                    m_curvePts[2] = clamped;
                } else if (m_curveStage == 3) {
                    m_curvePts[2] = clamped;
                }
                break;
            case TOOL_FREE_SELECT:
                if (m_lassoCount < MAX_LASSO_PTS) {
                    CPoint prev = m_lassoPts[m_lassoCount - 1];
                    if (prev.x != clamped.x || prev.y != clamped.y) {
                        m_lassoPts[m_lassoCount++] = clamped;
                    }
                }
                break;
            default:
                break;
            }
            Invalidate(FALSE);
        } else if (m_showStatusbar) {
            Invalidate(FALSE);
        }
    }

    void FinalizeFreeFormMask() {
        if (m_lassoCount < 3) {
            m_hasSelection = FALSE;
            return;
        }
        int minX = m_canvasW, minY = m_canvasH, maxX = 0, maxY = 0;
        for (int i = 0; i < m_lassoCount; i++) {
            if (m_lassoPts[i].x < minX) minX = m_lassoPts[i].x;
            if (m_lassoPts[i].y < minY) minY = m_lassoPts[i].y;
            if (m_lassoPts[i].x > maxX) maxX = m_lassoPts[i].x;
            if (m_lassoPts[i].y > maxY) maxY = m_lassoPts[i].y;
        }
        int sw = maxX - minX + 1;
        int sh = maxY - minY + 1;
        if (sw < 2 || sh < 2) { m_hasSelection = FALSE; return; }

        m_selRect = CRect(minX, minY, maxX + 1, maxY + 1);
        m_selW = sw;
        m_selH = sh;
        memset(g_selMask, 0, (size_t)(sw * sh));

        // Scanline rasterize lasso polygon into g_selMask
        int nodes[MAX_LASSO_PTS];
        for (int y = minY; y <= maxY; y++) {
            int nNodes = 0;
            int j = m_lassoCount - 1;
            for (int i = 0; i < m_lassoCount; i++) {
                int yi = m_lassoPts[i].y, yj = m_lassoPts[j].y;
                if ((yi < y && yj >= y) || (yj < y && yi >= y)) {
                    if (nNodes < MAX_LASSO_PTS) {
                        nodes[nNodes++] = m_lassoPts[i].x + (y - yi) * (m_lassoPts[j].x - m_lassoPts[i].x) / (yj - yi);
                    }
                }
                j = i;
            }
            for (int i = 1; i < nNodes; i++) {
                int key = nodes[i], k = i - 1;
                while (k >= 0 && nodes[k] > key) { nodes[k + 1] = nodes[k]; k--; }
                nodes[k + 1] = key;
            }
            for (int i = 0; i + 1 < nNodes; i += 2) {
                int x0 = imax(minX, nodes[i]);
                int x1 = imin(maxX, nodes[i + 1]);
                for (int x = x0; x <= x1; x++) {
                    g_selMask[(y - minY) * sw + (x - minX)] = 1;
                }
            }
        }
        m_hasSelection = TRUE;
        m_selFloating = FALSE;
    }

    void HandlePointerUp(UINT nFlags, CPoint pt) {
        m_shiftDown = (nFlags & MK_SHIFT) != 0;
        if (m_resizeMode != 0) {
            ReleaseCapture();
            int nw = m_resizePreviewW, nh = m_resizePreviewH;
            m_resizeMode = 0;
            ResizeCanvas(nw, nh);
            return;
        }
        if (m_draggingSel) {
            ReleaseCapture();
            m_draggingSel = FALSE;
            Invalidate(FALSE);
            return;
        }
        if (!m_drawing) return;

        ReleaseCapture();
        m_drawing = FALSE;

        CPoint cPt = ScreenToCanvas(pt);
        CPoint clamped(iclamp(cPt.x, 0, m_canvasW - 1), iclamp(cPt.y, 0, m_canvasH - 1));
        m_curPt = clamped;
        CanvasView cv = { g_canvas, m_canvasW, m_canvasH };
        u32 fg = ColorRefToPx(m_drawRightBtn ? m_bgColor : m_fgColor);
        u32 bg = ColorRefToPx(m_drawRightBtn ? m_fgColor : m_bgColor);

        switch (m_tool) {
        case TOOL_PENCIL:
        case TOOL_BRUSH:
        case TOOL_ERASER:
        case TOOL_AIRBRUSH:
            PushUndo();
            break;

        case TOOL_LINE: {
            CPoint p1 = ConstrainPoint(m_startPt, clamped, TRUE);
            cv.DrawLine(m_startPt.x, m_startPt.y, p1.x, p1.y, fg, m_lineWidth);
            PushUndo();
            break;
        }
        case TOOL_RECT: {
            CPoint p1 = ConstrainPoint(m_startPt, clamped, FALSE);
            cv.DrawRect(m_startPt.x, m_startPt.y, p1.x, p1.y, fg, bg, m_fillMode, m_lineWidth);
            PushUndo();
            break;
        }
        case TOOL_ROUNDRECT: {
            CPoint p1 = ConstrainPoint(m_startPt, clamped, FALSE);
            cv.DrawRoundRect(m_startPt.x, m_startPt.y, p1.x, p1.y, fg, bg, m_fillMode, m_lineWidth);
            PushUndo();
            break;
        }
        case TOOL_ELLIPSE: {
            CPoint p1 = ConstrainPoint(m_startPt, clamped, FALSE);
            cv.DrawEllipse(m_startPt.x, m_startPt.y, p1.x, p1.y, fg, bg, m_fillMode, m_lineWidth);
            PushUndo();
            break;
        }
        case TOOL_CURVE:
            if (m_curveStage == 1) {
                m_curvePts[3] = clamped;
                m_curveStage = 2;
            } else if (m_curveStage == 2) {
                m_curvePts[1] = clamped;
                m_curveStage = 3;
            } else if (m_curveStage == 3) {
                m_curvePts[2] = clamped;
                CommitCurve();
            }
            break;

        case TOOL_POLYGON:
            if (m_polyActive && m_polyCount < MAX_POLY_PTS) {
                m_polyPts[m_polyCount++] = clamped;
            }
            break;

        case TOOL_SELECT: {
            CRect r(m_startPt.x, m_startPt.y, clamped.x + 1, clamped.y + 1);
            r.NormalizeRect();
            if (r.Width() >= 2 && r.Height() >= 2) {
                m_selRect = r;
                m_selW = r.Width();
                m_selH = r.Height();
                memset(g_selMask, 1, (size_t)(m_selW * m_selH));
                m_hasSelection = TRUE;
                m_selFloating = FALSE;
            }
            break;
        }
        case TOOL_FREE_SELECT:
            FinalizeFreeFormMask();
            break;

        default:
            break;
        }
        Invalidate(FALSE);
    }

    // ------------------------------------------------------------------------
    // MFC Message Handlers
    // ------------------------------------------------------------------------

    virtual int OnCreate(LPCREATESTRUCT) override {
        CanvasView cv = { g_canvas, m_canvasW, m_canvasH };
        cv.Clear(ColorRefToPx(m_bgColor));
        PushUndo();
        BuildMenu();
        return 0;
    }

    virtual void OnSize(UINT, int cx, int cy) override {
        if (cx > 0 && cy > 0) {
            m_clientW = cx;
            m_clientH = cy;
            Invalidate(FALSE);
        }
    }

    virtual void OnPaint() override {
        CPaintDC dc(this);
        RECT cr;
        if (GetClientRect(&cr) && cr.right > 0 && cr.bottom > 0) {
            m_clientW = cr.right;
            m_clientH = cr.bottom;
        }
        RenderWorkspaceAndCanvas(dc);
        RenderToolBox(dc);
        RenderColorBox(dc);
        RenderStatusBar(dc);
    }

    virtual void OnLButtonDown(UINT nFlags, CPoint point) override {
        HandlePointerDown(nFlags, point, FALSE);
    }

    virtual void OnLButtonUp(UINT nFlags, CPoint point) override {
        HandlePointerUp(nFlags, point);
    }

    virtual void OnRButtonDown(UINT nFlags, CPoint point) override {
        HandlePointerDown(nFlags, point, TRUE);
    }

    void OnRButtonUp(UINT nFlags, CPoint point) {
        HandlePointerUp(nFlags, point);
    }

    virtual void OnLButtonDblClk(UINT, CPoint) override {
        if (m_tool == TOOL_POLYGON && m_polyActive) {
            CommitPolygon();
            Invalidate(FALSE);
        }
    }

    virtual void OnMouseMove(UINT nFlags, CPoint point) override {
        HandlePointerMove(nFlags, point);
    }

    virtual void OnKeyDown(UINT nChar, UINT, UINT) override {
        if (nChar == 0x11 /* VK_CONTROL */) { m_ctrlDown = TRUE; return; }
        if (nChar == 0x10 /* VK_SHIFT */)   { m_shiftDown = TRUE; return; }

        if (m_ctrlDown) {
            if (nChar == 'Z') { DoUndo(); return; }
            if (nChar == 'Y') { DoRedo(); return; }
            if (nChar == 'C') { CopySelection(FALSE); return; }
            if (nChar == 'X') { CopySelection(TRUE); return; }
            if (nChar == 'V') { PasteSelection(); return; }
            if (nChar == 'A') { SelectAll(); return; }
            if (nChar == 'I') { InvertColors(); return; }
            if (nChar == 'N') { m_currentPath[0] = '\0'; UpdateWindowTitle(); ClearCanvas(); return; }
            if (nChar == 'O') { PromptFileDialog(FALSE); return; }
            if (nChar == 'S') { DoSave(); return; }
        }

        if (nChar == 0x2E /* VK_DELETE */) {
            if (m_hasSelection) DeleteSelection();
        } else if (nChar == 0x1B /* VK_ESCAPE */) {
            if (m_drawing) { ReleaseCapture(); m_drawing = FALSE; }
            m_curveStage = 0;
            m_polyActive = FALSE;
            m_polyCount = 0;
            CommitText();
            CommitSelection();
            Invalidate(FALSE);
        } else if (nChar == 0x0D /* VK_RETURN */ && m_polyActive) {
            CommitPolygon();
            Invalidate(FALSE);
        }
    }

    virtual void OnKeyUp(UINT nChar, UINT, UINT) override {
        if (nChar == 0x11 /* VK_CONTROL */) m_ctrlDown = FALSE;
        if (nChar == 0x10 /* VK_SHIFT */)   m_shiftDown = FALSE;
    }

    virtual void OnChar(UINT nChar, UINT, UINT) override {
        if (!m_textActive || m_ctrlDown) return;
        if (nChar == 8 /* Backspace */) {
            if (m_textLen > 0) m_textBuf[--m_textLen] = '\0';
        } else if (nChar == 13 /* Enter */) {
            if (m_textLen < MAX_TEXT_LEN - 1) {
                m_textBuf[m_textLen++] = '\n';
                m_textBuf[m_textLen] = '\0';
            }
        } else if (nChar == 27 /* Escape */) {
            CommitText();
        } else if (nChar >= 32 && nChar <= 126) {
            if (m_textLen < MAX_TEXT_LEN - 1) {
                m_textBuf[m_textLen++] = (char)nChar;
                m_textBuf[m_textLen] = '\0';
            }
        }
        Invalidate(FALSE);
    }

    virtual BOOL OnCommand(WPARAM wParam, LPARAM) override {
        WORD id = LOWORD(wParam);
        switch (id) {
        case IDM_FILE_NEW:
            m_currentPath[0] = '\0';
            UpdateWindowTitle();
            ClearCanvas();
            return TRUE;
        case IDM_IMG_CLEAR:
            ClearCanvas();
            return TRUE;
        case IDM_FILE_OPEN:
            PromptFileDialog(FALSE);
            return TRUE;
        case IDM_FILE_SAVE:
            DoSave();
            return TRUE;
        case IDM_FILE_SAVE_AS:
            PromptFileDialog(TRUE);
            return TRUE;
        case IDM_FILE_EXIT:
            ::DestroyWindow(m_hWnd);
            return TRUE;

        case IDM_EDIT_UNDO:       DoUndo(); return TRUE;
        case IDM_EDIT_REDO:       DoRedo(); return TRUE;
        case IDM_EDIT_CUT:        CopySelection(TRUE); return TRUE;
        case IDM_EDIT_COPY:       CopySelection(FALSE); return TRUE;
        case IDM_EDIT_PASTE:      PasteSelection(); return TRUE;
        case IDM_EDIT_CLEAR_SEL:  DeleteSelection(); return TRUE;
        case IDM_EDIT_SELECT_ALL: SelectAll(); return TRUE;

        case IDM_VIEW_TOOLBOX:   m_showToolbox = !m_showToolbox;     UpdateMenuStates(); Invalidate(FALSE); return TRUE;
        case IDM_VIEW_COLORBOX:  m_showColorbox = !m_showColorbox;   UpdateMenuStates(); Invalidate(FALSE); return TRUE;
        case IDM_VIEW_STATUSBAR: m_showStatusbar = !m_showStatusbar; UpdateMenuStates(); Invalidate(FALSE); return TRUE;
        case IDM_VIEW_GRID:      m_showGrid = !m_showGrid;           UpdateMenuStates(); Invalidate(FALSE); return TRUE;
        case IDM_VIEW_ZOOM_1X:   m_zoom = 1; UpdateMenuStates(); Invalidate(FALSE); return TRUE;
        case IDM_VIEW_ZOOM_2X:   m_zoom = 2; UpdateMenuStates(); Invalidate(FALSE); return TRUE;
        case IDM_VIEW_ZOOM_4X:   m_zoom = 4; UpdateMenuStates(); Invalidate(FALSE); return TRUE;
        case IDM_VIEW_ZOOM_6X:   m_zoom = 6; UpdateMenuStates(); Invalidate(FALSE); return TRUE;

        case IDM_IMG_FLIP_H:     FlipHorizontal(); return TRUE;
        case IDM_IMG_FLIP_V:     FlipVertical(); return TRUE;
        case IDM_IMG_ROTATE_90:  Rotate90CW(); return TRUE;
        case IDM_IMG_INVERT:     InvertColors(); return TRUE;

        case IDM_COLOR_SWAP: {
            COLORREF tmp = m_fgColor; m_fgColor = m_bgColor; m_bgColor = tmp;
            Invalidate(FALSE);
            return TRUE;
        }
        case IDM_COLOR_RESET:
            for (int i = 0; i < 28; i++) m_palette[i] = kDefaultPalette[i];
            m_fgColor = RGB(0, 0, 0);
            m_bgColor = RGB(255, 255, 255);
            Invalidate(FALSE);
            return TRUE;

        case IDM_HELP_ABOUT:
            MessageBox(
                "Windows Paint (MFC / Win32 WebAssembly)\n\n"
                "16 tools, 28-color palette, 6-level Undo/Redo, Zoom (1x-6x),\n"
                "Selection/Clipboard, Flip/Rotate/Invert, and 24-bit BMP Save.\n\n"
                "Tip: Left-click uses Foreground color; Right-click uses Background color.",
                "About Paint",
                MB_OK | MB_ICONINFORMATION
            );
            return TRUE;
        }
        return FALSE;
    }

    virtual LRESULT WindowProc(UINT message, WPARAM wParam, LPARAM lParam) override {
        if (message == 0x0014 /* WM_ERASEBKGND */) return 1;
        if (message == WM_RBUTTONUP) {
            OnRButtonUp(wParam, CPoint(lParam));
            return 0;
        }
        if (message == WM_DESTROY) {
            PostQuitMessage(0);
            return 0;
        }
        return CFrameWnd::WindowProc(message, wParam, lParam);
    }

    DECLARE_MESSAGE_MAP()
};

BEGIN_MESSAGE_MAP(CPaintFrameWnd, CFrameWnd)
    ON_WM_CREATE()
    ON_WM_SIZE()
    ON_WM_PAINT()
    ON_WM_LBUTTONDOWN()
    ON_WM_LBUTTONUP()
    ON_WM_LBUTTONDBLCLK()
    ON_WM_RBUTTONDOWN()
    ON_WM_MOUSEMOVE()
    ON_WM_KEYDOWN()
    ON_WM_KEYUP()
    ON_WM_CHAR()
END_MESSAGE_MAP()

// ============================================================================
// MFC Application & WebAssembly Entry Point
// ============================================================================

class CPaintApp : public CWinApp {
public:
    CPaintFrameWnd m_frame;

    CPaintApp() : CWinApp("Paint") {}

    virtual BOOL InitInstance() override {
        WNDCLASSA wc;
        ZeroMemory(&wc, sizeof(wc));
        wc.style         = CS_HREDRAW | CS_VREDRAW | CS_DBLCLKS;
        wc.lpfnWndProc   = AfxWndProc;
        wc.hInstance     = GetModuleHandleA(0);
        wc.hCursor       = ::LoadCursorA(0, (LPCSTR)32512);
        wc.hbrBackground = (HBRUSH)GetStockObject(LTGRAY_BRUSH);
        wc.lpszClassName = "MspaintMfcWasmClass";
        if (!::RegisterClassA(&wc)) return FALSE;

        if (!m_frame.Create(
            "MspaintMfcWasmClass",
            "untitled - Paint",
            WS_OVERLAPPEDWINDOW | WS_VISIBLE,
            80, 40, 680, 480
        )) {
            return FALSE;
        }

        m_pMainWnd = &m_frame;
        m_frame.ShowWindow(SW_SHOW);
        m_frame.UpdateWindow();
        return TRUE;
    }
};

static CPaintApp theApp;

extern "C" void __wasm_call_ctors(void);

extern "C" __attribute__((export_name("WinMain")))
int WINAPI WinMain(HINSTANCE, HINSTANCE, LPSTR, int) {
    __wasm_call_ctors();
    if (!theApp.InitInstance()) {
        return 1;
    }
    return 0;
}
