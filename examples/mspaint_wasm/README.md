# Windows Paint (MSPaint) — MFC/Win32 WebAssembly Application

A C++ MFC (`<afxwin.h>`) + Win32 GDI application compiled to WebAssembly (`wasm32-wasi` + `wasi-libc` + MinGW-w64 headers via `mk/wasm.mk`) that emulates classic Windows 98 Paint inside `win32-svelte`.

## Features

- **MFC/Win32 Architecture**: Built on `CWinApp`, `CFrameWnd`, `CPaintDC`, `CPen`, `CBrush`, `CRect`, `CPoint`, `BEGIN_MESSAGE_MAP`, Win32 menus, and `StretchDIBits` 32-bit DIB rendering.
- **16 Classic Paint Tools**: Free-Form Select, Select, Eraser, Fill With Color (scanline flood fill), Pick Color (eyedropper), Magnifier (1x/2x/4x/6x), Pencil, Brush (shapes & sizes), Airbrush, Text (pixel bitmap font), Line, 3-step Cubic Bézier Curve, Rectangle, Polygon, Ellipse, and Rounded Rectangle.
- **28-Color Windows 98 Palette**: Left-click sets Foreground color; right-click sets Background color; click the active swatch well to swap. Left-drag draws with Foreground; right-drag draws with Background.
- **Tool Options, Canvas Resize & Editing**: Stroke widths, fill modes (outline / outline+fill / solid), opaque/transparent selection, Cut/Copy/Paste, 6-level Undo/Redo, Flip Horizontal/Vertical, Rotate 90° CW, Invert Colors, Grid overlay, draggable canvas resize handles, and File Open / Save / Save As dialogs with 24-bit BMP export and 1/4/8/24/32-bit BMP loading.

## Building

```bash
# From this directory
make
make copy-to-public

# Or from the repository root
npm run build:mspaint
```
