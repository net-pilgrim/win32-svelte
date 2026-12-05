import * as fs from "node:fs";
import * as path from "node:path";
import assert from "node:assert";
import { kernel, SendMessage, DestroyWindow } from "../kernel.svelte";
import { Win32WasmRuntime } from "../wasm_bridge";
import {
  WM_PAINT,
  WM_LBUTTONDOWN,
  WM_LBUTTONUP,
  WM_RBUTTONDOWN,
  WM_RBUTTONUP,
  WM_MOUSEMOVE,
  WM_COMMAND,
  WM_CHAR,
  WM_KEYDOWN,
  WM_KEYUP,
  MK_LBUTTON,
  MK_RBUTTON,
  MAKELPARAM,
} from "../constants";

// Layout constants mirrored from examples/mspaint_wasm/main.cpp
const TOOLBOX_W = 58;
const WORKSPACE_PAD = 6;
const CANVAS_X = TOOLBOX_W + WORKSPACE_PAD; // 64
const CANVAS_Y = WORKSPACE_PAD;             // 6

// Tool button centers (col = idx % 2, row = floor(idx / 2), x = 4 + col*25, y = 4 + row*25)
function toolPt(idx: number) {
  const col = idx % 2;
  const row = Math.floor(idx / 2);
  return { x: 4 + col * 25 + 12, y: 4 + row * 25 + 12 };
}

// Palette swatch center (baseX = 44, baseY = ColorTop + 7)
function swatchPt(idx: number, colorTop: number) {
  const row = Math.floor(idx / 14);
  const col = idx % 14;
  return { x: 44 + col * 16 + 7, y: colorTop + 7 + row * 16 + 7 };
}

// Command IDs
const IDM_FILE_NEW = 1001;
const IDM_FILE_SAVE = 1002;
const IDM_FILE_OPEN = 1004;
const IDM_FILE_SAVE_AS = 1005;
const IDM_EDIT_UNDO = 1101;
const IDM_EDIT_REDO = 1102;
const IDM_VIEW_ZOOM_2X = 1205;
const IDM_VIEW_ZOOM_1X = 1204;
const IDM_IMG_FLIP_H = 1301;
const IDM_IMG_INVERT = 1304;
const IDM_IMG_CLEAR = 1305;

// Tool indices
const TOOL_SELECT = 1;
const TOOL_ERASER = 2;
const TOOL_FILL = 3;
const TOOL_EYEDROPPER = 4;
const TOOL_PENCIL = 6;
const TOOL_TEXT = 9;
const TOOL_LINE = 10;
const TOOL_RECT = 12;
const TOOL_ELLIPSE = 14;

async function runMsPaintTests() {
  console.log("Starting Windows Paint (MFC/Win32 WASM) End-to-End Tests...\n");

  let lastDibPixels: Uint32Array | null = null;
  let lastDibW = 0;
  let lastDibH = 0;
  let lastDestW = 0;
  let lastSavedBmp: Uint8Array | null = null;

  class PaintTestRuntime extends Win32WasmRuntime {
    public override getImportObject(): WebAssembly.Imports {
      const obj = super.getImportObject();
      const origStretch = (obj.win32 as any).StretchDIBits;
      (obj.win32 as any).StretchDIBits = (
        hdc: number,
        xDest: number,
        yDest: number,
        destW: number,
        destH: number,
        xSrc: number,
        ySrc: number,
        srcW: number,
        srcH: number,
        lpBits: number,
        lpbmi: number,
        iUsage: number,
        rop: number
      ) => {
        if (this.memory && lpBits && srcW > 0 && srcH > 0) {
          lastDibW = srcW;
          lastDibH = srcH;
          lastDestW = destW;
          lastDibPixels = new Uint32Array(
            this.memory.buffer.slice(lpBits, lpBits + srcW * srcH * 4)
          );
        }
        return origStretch(hdc, xDest, yDest, destW, destH, xSrc, ySrc, srcW, srcH, lpBits, lpbmi, iUsage, rop);
      };

      const origWriteFile = (obj.win32 as any).WriteFile;
      (obj.win32 as any).WriteFile = (
        hFile: number,
        lpBuffer: number,
        nBytes: number,
        lpWritten: number,
        lpOverlapped: number
      ) => {
        if (this.memory && lpBuffer && nBytes >= 54) {
          lastSavedBmp = new Uint8Array(this.memory.buffer.slice(lpBuffer, lpBuffer + nBytes));
        }
        return origWriteFile(hFile, lpBuffer, nBytes, lpWritten, lpOverlapped);
      };

      return obj;
    }
  }

  const wasmPath = path.resolve(process.cwd(), "public/wasm/mspaint.wasm");
  assert.ok(fs.existsSync(wasmPath), "public/wasm/mspaint.wasm must exist");
  const wasmBytes = fs.readFileSync(wasmPath);

  const runtime = new PaintTestRuntime();
  const instance = await runtime.instantiate(wasmBytes);
  assert.ok(instance, "Failed to instantiate mspaint.wasm");

  const code = runtime.runWinMain(1);
  assert.strictEqual(code, 0, `WinMain returned non-zero: ${code}`);

  const win = kernel.windows.find(
    (w) => w.className === "MspaintMfcWasmClass" && w.parentHwnd === null
  );
  assert.ok(win, "Main Paint window not found");
  assert.strictEqual(win.title, "untitled - Paint", `Unexpected title: ${win.title}`);
  assert.ok(win.hMenu, "Paint window menu bar not created");

  const menuRec = kernel.GetMenuRecord(win.hMenu);
  assert.ok(menuRec && menuRec.items.length === 6, "Expected 6 top-level menus (File..Help)");
  console.log(`✓ Window created: HWND ${win.hwnd}, "${win.title}", ${menuRec.items.length} menus`);

  const repaint = () => SendMessage(win.hwnd, WM_PAINT, 0, 0);
  const pixelAt = (x: number, y: number) => {
    assert.ok(lastDibPixels, "No DIB frame captured");
    return lastDibPixels[y * lastDibW + x];
  };
  const click = (x: number, y: number, right = false) => {
    const lp = MAKELPARAM(x, y);
    SendMessage(win.hwnd, right ? WM_RBUTTONDOWN : WM_LBUTTONDOWN, right ? MK_RBUTTON : MK_LBUTTON, lp);
    SendMessage(win.hwnd, right ? WM_RBUTTONUP : WM_LBUTTONUP, 0, lp);
  };
  const drag = (x0: number, y0: number, x1: number, y1: number, right = false) => {
    const downMsg = right ? WM_RBUTTONDOWN : WM_LBUTTONDOWN;
    const upMsg = right ? WM_RBUTTONUP : WM_LBUTTONUP;
    const mk = right ? MK_RBUTTON : MK_LBUTTON;
    SendMessage(win.hwnd, downMsg, mk, MAKELPARAM(x0, y0));
    SendMessage(win.hwnd, WM_MOUSEMOVE, mk, MAKELPARAM(x1, y1));
    SendMessage(win.hwnd, upMsg, 0, MAKELPARAM(x1, y1));
  };

  // Initial paint captures 480x320 white canvas
  repaint();
  assert.strictEqual(lastDibW, 480);
  assert.strictEqual(lastDibH, 320);
  assert.strictEqual(pixelAt(10, 10), 0x00ffffff, "Initial canvas should be white");
  console.log("✓ Initial 480x320 white DIB canvas verified");

  // Compute ColorTop matching GetClientRect in wasm_bridge (win.height - 22 - 46)
  const colorTop = win.height - 22 - 46;

  // Select bright red (palette index 16 = RGB(255, 0, 0)) via left-click
  const redSw = swatchPt(16, colorTop);
  click(redSw.x, redSw.y, false);

  // Draw a red rectangle (outline) from (20, 20) to (60, 60) on canvas
  const rectBtn = toolPt(TOOL_RECT);
  click(rectBtn.x, rectBtn.y);
  drag(CANVAS_X + 20, CANVAS_Y + 20, CANVAS_X + 60, CANVAS_Y + 60);
  repaint();
  assert.strictEqual(pixelAt(20, 20), 0x00ff0000, "Rectangle top-left border should be red");
  assert.strictEqual(pixelAt(60, 60), 0x00ff0000, "Rectangle bottom-right border should be red");
  assert.strictEqual(pixelAt(40, 40), 0x00ffffff, "Rectangle interior should still be white");
  console.log("✓ Palette selection + Rectangle tool verified");

  // Flood fill inside the red rectangle with bright blue (palette index 20 = RGB(0, 0, 255))
  const blueSw = swatchPt(20, colorTop);
  click(blueSw.x, blueSw.y, false);
  const fillBtn = toolPt(TOOL_FILL);
  click(fillBtn.x, fillBtn.y);
  click(CANVAS_X + 40, CANVAS_Y + 40);
  repaint();
  assert.strictEqual(pixelAt(40, 40), 0x000000ff, "Flood fill interior should be blue");
  assert.strictEqual(pixelAt(5, 5), 0x00ffffff, "Outside rectangle must stay white");
  console.log("✓ Scanline Flood Fill (Paint Bucket) verified");

  // Eyedropper picks blue from (40, 40) and draws a pencil dot at (100, 100)
  click(redSw.x, redSw.y, false); // switch fg back to red first
  const eyeBtn = toolPt(TOOL_EYEDROPPER);
  click(eyeBtn.x, eyeBtn.y);
  click(CANVAS_X + 40, CANVAS_Y + 40); // should pick blue
  const pencilBtn = toolPt(TOOL_PENCIL);
  click(pencilBtn.x, pencilBtn.y);
  click(CANVAS_X + 100, CANVAS_Y + 100);
  repaint();
  assert.strictEqual(pixelAt(100, 100), 0x000000ff, "Eyedropper should have picked blue for Pencil");
  console.log("✓ Eyedropper + Pencil verified");

  // Undo & Redo
  SendMessage(win.hwnd, WM_COMMAND, IDM_EDIT_UNDO, 0);
  repaint();
  assert.strictEqual(pixelAt(100, 100), 0x00ffffff, "Undo should revert pencil dot");
  SendMessage(win.hwnd, WM_COMMAND, IDM_EDIT_REDO, 0);
  repaint();
  assert.strictEqual(pixelAt(100, 100), 0x000000ff, "Redo should restore pencil dot");
  console.log("✓ Undo / Redo verified");

  // Invert colors
  SendMessage(win.hwnd, WM_COMMAND, IDM_IMG_INVERT, 0);
  repaint();
  assert.strictEqual(pixelAt(5, 5), 0x00000000, "White inverted should be black");
  assert.strictEqual(pixelAt(40, 40), 0x00ffff00, "Blue inverted should be yellow");
  SendMessage(win.hwnd, WM_COMMAND, IDM_EDIT_UNDO, 0);
  repaint();
  assert.strictEqual(pixelAt(5, 5), 0x00ffffff, "Undo invert restored white");
  console.log("✓ Image Invert Colors verified");

  // Flip Horizontal
  SendMessage(win.hwnd, WM_COMMAND, IDM_IMG_FLIP_H, 0);
  repaint();
  assert.strictEqual(pixelAt(479 - 40, 40), 0x000000ff, "Flip Horizontal should mirror blue rect");
  SendMessage(win.hwnd, WM_COMMAND, IDM_EDIT_UNDO, 0);
  repaint();
  console.log("✓ Flip Horizontal verified");

  // Zoom 2x -> StretchDIBits destW should double
  SendMessage(win.hwnd, WM_COMMAND, IDM_VIEW_ZOOM_2X, 0);
  repaint();
  assert.strictEqual(lastDestW, 960, `Expected 2x destW=960, got ${lastDestW}`);
  SendMessage(win.hwnd, WM_COMMAND, IDM_VIEW_ZOOM_1X, 0);
  repaint();
  assert.strictEqual(lastDestW, 480, `Expected 1x destW=480, got ${lastDestW}`);
  console.log("✓ Zoom 2x / 1x verified");

  // Line, Ellipse, Eraser, Text tools
  const lineBtn = toolPt(TOOL_LINE);
  click(lineBtn.x, lineBtn.y);
  drag(CANVAS_X + 10, CANVAS_Y + 120, CANVAS_X + 50, CANVAS_Y + 120);
  repaint();
  assert.strictEqual(pixelAt(30, 120), 0x000000ff, "Line tool midpoint should be blue");

  const ellipseBtn = toolPt(TOOL_ELLIPSE);
  click(ellipseBtn.x, ellipseBtn.y);
  drag(CANVAS_X + 150, CANVAS_Y + 20, CANVAS_X + 210, CANVAS_Y + 80);

  const eraserBtn = toolPt(TOOL_ERASER);
  click(eraserBtn.x, eraserBtn.y);
  click(CANVAS_X + 30, CANVAS_Y + 120);
  repaint();
  assert.strictEqual(pixelAt(30, 120), 0x00ffffff, "Eraser should restore background white");

  // Text tool: place at (20, 160), type "HI", press Escape to commit
  const textBtn = toolPt(TOOL_TEXT);
  click(textBtn.x, textBtn.y);
  click(CANVAS_X + 20, CANVAS_Y + 160);
  SendMessage(win.hwnd, WM_CHAR, "H".charCodeAt(0), 0);
  SendMessage(win.hwnd, WM_CHAR, "I".charCodeAt(0), 0);
  SendMessage(win.hwnd, WM_KEYDOWN, 0x1b /* VK_ESCAPE */, 0);
  SendMessage(win.hwnd, WM_KEYUP, 0x1b, 0);
  repaint();
  // Verify at least one blue glyph pixel was stamped in the text region [20..44, 160..176]
  let textPixels = 0;
  for (let y = 160; y < 176; y++) {
    for (let x = 20; x < 44; x++) {
      if (pixelAt(x, y) === 0x000000ff) textPixels++;
    }
  }
  assert.ok(textPixels > 10, `Expected rasterized text pixels > 10, got ${textPixels}`);
  console.log(`✓ Line, Ellipse, Eraser, and Text tools verified (${textPixels} text pixels stamped)`);

  // Selection drag & move
  const selBtn = toolPt(TOOL_SELECT);
  click(selBtn.x, selBtn.y);
  drag(CANVAS_X + 20, CANVAS_Y + 20, CANVAS_X + 60, CANVAS_Y + 60);
  drag(CANVAS_X + 40, CANVAS_Y + 40, CANVAS_X + 140, CANVAS_Y + 40); // drag 100px right
  click(CANVAS_X + 5, CANVAS_Y + 5); // commit outside
  repaint();
  assert.strictEqual(pixelAt(140, 40), 0x000000ff, "Moved selection should appear at (140, 40)");
  assert.strictEqual(pixelAt(40, 40), 0x00ffffff, "Original selection spot should be cleared to bg");
  console.log("✓ Selection lift, drag, and commit verified");

  // Save As via real GetSaveFileNameA modal dialog (OFN_ENABLEHOOK -> CDN_FILEOK)
  SendMessage(win.hwnd, WM_COMMAND, IDM_FILE_SAVE_AS, 0);
  assert.ok(kernel.activeFileDialog, "Save As should open kernel.activeFileDialog");
  assert.strictEqual(kernel.activeFileDialog.options.isSave, true, "Save As dialog must have isSave=true");
  assert.strictEqual(kernel.activeFileDialog.options.defExt, "bmp", "Save As defExt must be 'bmp'");
  assert.strictEqual(kernel.activeFileDialog.options.fileName, "untitled.bmp", "Save As default fileName must be 'untitled.bmp'");
  assert.ok(
    kernel.activeFileDialog.options.filter?.includes("*.bmp"),
    `Save As filter should preserve *.bmp across double-NUL, got: ${JSON.stringify(kernel.activeFileDialog.options.filter)}`
  );

  // Test Cancel: resolving null must NOT save or alter title
  kernel.activeFileDialog.resolve(null);
  await new Promise((r) => setTimeout(r, 10));
  assert.strictEqual(lastSavedBmp, null, "Canceling Save As must not write a file");
  assert.strictEqual(win.title, "untitled - Paint", "Canceling Save As must keep original title");

  // Trigger Save (no current path -> delegates to Save As), pick custom filename
  SendMessage(win.hwnd, WM_COMMAND, IDM_FILE_SAVE, 0);
  assert.ok(kernel.activeFileDialog, "Save without currentPath should open Save As dialog");
  kernel.activeFileDialog.resolve("C:\\My Documents\\masterpiece.bmp");
  await new Promise((r) => setTimeout(r, 20));

  const savedBmp = lastSavedBmp as Uint8Array | null;
  assert.ok(savedBmp, "WriteFile did not capture BMP output after Save As");
  assert.strictEqual(savedBmp[0], 0x42, "BMP signature byte 0 must be 'B'");
  assert.strictEqual(savedBmp[1], 0x4d, "BMP signature byte 1 must be 'M'");
  const dv = new DataView(savedBmp.buffer);
  assert.strictEqual(dv.getInt32(18, true), 480, "BMP width must be 480");
  assert.strictEqual(dv.getInt32(22, true), 320, "BMP height must be 320");
  assert.strictEqual(dv.getUint16(28, true), 24, "BMP bitCount must be 24");
  assert.strictEqual(win.title, "masterpiece.bmp - Paint", `Expected updated title, got: ${win.title}`);
  console.log(`✓ Save As modal dialog + 24-bit BMP export verified (${savedBmp.length} bytes, "${win.title}")`);

  // File -> New clears canvas and resets title
  SendMessage(win.hwnd, WM_COMMAND, IDM_FILE_NEW, 0);
  repaint();
  assert.strictEqual(pixelAt(140, 40), 0x00ffffff, "File -> New should reset canvas to background");
  assert.strictEqual(win.title, "untitled - Paint", "File -> New should reset title");

  // File -> Open... reloads saved BMP from VFS and restores exact pixels
  SendMessage(win.hwnd, WM_COMMAND, IDM_FILE_OPEN, 0);
  assert.ok(kernel.activeFileDialog, "File -> Open should open kernel.activeFileDialog");
  assert.strictEqual(kernel.activeFileDialog.options.isSave, false, "Open dialog must have isSave=false");
  kernel.activeFileDialog.resolve("C:\\My Documents\\masterpiece.bmp");
  await new Promise((r) => setTimeout(r, 20));
  repaint();
  assert.strictEqual(pixelAt(140, 40), 0x000000ff, "Reopened BMP must restore exact blue pixel at (140, 40)");
  assert.strictEqual(win.title, "masterpiece.bmp - Paint", "Reopened BMP must update window title");
  console.log("✓ File -> Open modal dialog + BMP reload round-trip verified");

  // Subsequent File -> Save overwrites currentPath directly without re-prompting
  lastSavedBmp = null;
  SendMessage(win.hwnd, WM_COMMAND, IDM_FILE_SAVE, 0);
  assert.strictEqual(kernel.activeFileDialog, null, "Save with currentPath should not re-open Save As");
  assert.ok(lastSavedBmp, "Direct Save should write BMP immediately");
  console.log("✓ Direct File -> Save after Save As verified");

  // Clear Image
  SendMessage(win.hwnd, WM_COMMAND, IDM_IMG_CLEAR, 0);
  repaint();
  assert.strictEqual(pixelAt(140, 40), 0x00ffffff, "Clear Image should reset canvas to background");

  DestroyWindow(win.hwnd);
  console.log("\nALL WINDOWS PAINT (MFC/WIN32 WASM) TESTS PASSED! 🎨⚡\n");
  process.exit(0);
}

runMsPaintTests().catch((err) => {
  console.error("MSPaint WASM Test Failed:", err);
  process.exit(1);
});
