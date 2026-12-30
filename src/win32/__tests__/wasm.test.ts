import * as fs from "node:fs";
import * as path from "node:path";
import { kernel, SendMessage, DestroyWindow } from "../kernel.svelte";
import { Win32WasmRuntime } from "../wasm_bridge";
import { getSampleAppWasmBytes } from "../../wasm/sample_app_wasm";
import { StartWasmApp } from "../../samples/wasm_app";
import { StartHwndInspector } from "../../samples/hwnd_inspector";
import {
  WM_COMMAND,
  WM_TIMER,
  WM_NOTIFY,
  TCN_SELCHANGE,
  DT_CENTER,
  DT_VCENTER,
  DT_SINGLELINE,
  DT_CALCRECT,
  MB_ICONINFORMATION,
} from "../constants";

async function runWasmTests() {
  console.log("Starting Win32 C WebAssembly Bridge Tests...\n");

  const runtime = new Win32WasmRuntime();
  const wasmBytes = getSampleAppWasmBytes();

  // Test 1: Instantiation
  console.log("Test 1: Instantiating WASM module...");
  const instance = await runtime.instantiate(wasmBytes);
  if (!instance) throw new Error("Failed to instantiate WASM module");
  console.log("✓ WASM module successfully instantiated with Win32 imports");

  // Test 2: Execute WinMain
  console.log("Test 2: Executing WinMain()...");
  const result = runtime.runWinMain(42);
  if (result !== 0) throw new Error(`WinMain returned non-zero code: ${result}`);
  console.log("✓ WinMain executed successfully (exit code 0)");

  // Test 3: Verify created window
  console.log("Test 3: Verifying created window in kernel...");
  const wasmWin = kernel.windows.find(
    (w) => w.className === "WasmCWindowClass" && w.parentHwnd === null
  );
  if (!wasmWin) throw new Error("WasmCWindowClass window not found in kernel");
  if (wasmWin.title !== "WASM Win32 Native App (C99)") {
    throw new Error(`Unexpected window title: ${wasmWin.title}`);
  }
  console.log(`✓ Window found: HWND ${wasmWin.hwnd}, title: "${wasmWin.title}"`);

  // Test 4: Verify child controls
  console.log("Test 4: Verifying child controls created by C WM_CREATE...");
  const children = kernel.windows.filter((w) => w.parentHwnd === wasmWin.hwnd);
  if (children.length < 6) {
    throw new Error(`Expected at least 6 child controls, got ${children.length}`);
  }

  const staticCtrl = children.find((c) => c.className === "STATIC");
  const btnMsgBox = children.find((c) => c.title === "Show C MessageBox");
  const btnCounter = children.find((c) => c.title?.startsWith("C Clicks:"));
  const btnRefresh = children.find((c) => c.title === "Invalidate GDI Canvas");
  const btnViewC = children.find((c) => c.title?.includes("sample_app.c"));
  const btnViewH = children.find((c) => c.title?.includes("windows.h"));

  if (!staticCtrl || !btnMsgBox || !btnCounter || !btnRefresh || !btnViewC || !btnViewH) {
    throw new Error("One or more expected child controls were not created");
  }
  console.log("✓ Found child controls: STATIC label, interactive buttons, and source viewer buttons");

  // Test 5: Verify C state machine via WM_COMMAND
  console.log("Test 5: Testing C state updates via WM_COMMAND...");
  const IDC_BTN_COUNTER = 1002;
  SendMessage(wasmWin.hwnd, WM_COMMAND, IDC_BTN_COUNTER, 0);

  const updatedText1 = kernel.GetWindowText(btnCounter.hwnd);
  if (updatedText1 !== "C Clicks: 1") {
    throw new Error(`Expected "C Clicks: 1", got "${updatedText1}"`);
  }
  console.log(`✓ WM_COMMAND click 1 -> "${updatedText1}"`);

  SendMessage(wasmWin.hwnd, WM_COMMAND, IDC_BTN_COUNTER, 0);
  const updatedText2 = kernel.GetWindowText(btnCounter.hwnd);
  if (updatedText2 !== "C Clicks: 2") {
    throw new Error(`Expected "C Clicks: 2", got "${updatedText2}"`);
  }
  console.log(`✓ WM_COMMAND click 2 -> "${updatedText2}"`);

  // Test 6: Verify ShellExecute source viewer trigger
  console.log("Test 6: Testing ShellExecute source view via C WM_COMMAND...");
  const IDC_BTN_VIEW_C = 1005;
  SendMessage(wasmWin.hwnd, WM_COMMAND, IDC_BTN_VIEW_C, 0);
  const notepadWin = kernel.windows.find(
    (w) => w.className === "Win32Notepad" && w.title?.includes("sample_app.c")
  );
  if (!notepadWin) {
    throw new Error("Notepad window with sample_app.c was not opened by ShellExecute");
  }
  console.log(`✓ Notepad opened via C ShellExecute: HWND ${notepadWin.hwnd}, title: "${notepadWin.title}"`);

  // Test 7: Verify launching .wasm file directly via VFS path
  console.log("Test 7: Testing StartWasmApp with direct VFS path...");
  await StartWasmApp(320, 150, "C:\\wasm_application\\sample_app.wasm");
  const newWasmWins = kernel.windows.filter(
    (w) => w.className === "WasmCWindowClass" && w.parentHwnd === null
  );
  if (newWasmWins.length < 2) {
    throw new Error("Failed to launch second WASM application from VFS path");
  }
  const launchedWin = newWasmWins[newWasmWins.length - 1];
  if (launchedWin.x !== 320 || launchedWin.y !== 150) {
    throw new Error(`Expected window coordinates (320, 150), got (${launchedWin.x}, ${launchedWin.y})`);
  }
  console.log(`✓ Launched WASM application from VFS path: HWND ${launchedWin.hwnd} at (${launchedWin.x}, ${launchedWin.y})`);

  // Test 8: Verify Step 1 APIs (GetClientRect, FillRect, DrawTextA, MessageBeep)
  console.log("Test 8: Testing Step 1 Petzold GDI & Layout APIs...");
  const imports: any = runtime.getImportObject().win32;

  // Test MessageBeep
  const beepRes = imports.MessageBeep(MB_ICONINFORMATION);
  if (beepRes !== 1) throw new Error("MessageBeep failed");
  console.log("✓ MessageBeep bridged cleanly");

  // Allocate 32 bytes in WASM memory for RECT testing
  const mem = (instance.exports.memory as WebAssembly.Memory).buffer;
  const testPtr = 1024;
  const testRectPtr = testPtr + 100;

  // Test GetClientRect
  const clientRes = imports.GetClientRect(wasmWin.hwnd, testRectPtr);
  if (clientRes !== 1) throw new Error("GetClientRect failed");
  const rectView = new DataView(mem);
  const left = rectView.getInt32(testRectPtr, true);
  const top = rectView.getInt32(testRectPtr + 4, true);
  const right = rectView.getInt32(testRectPtr + 8, true);
  const bottom = rectView.getInt32(testRectPtr + 12, true);
  if (left !== 0 || top !== 0 || right !== wasmWin.width || bottom !== wasmWin.height) {
    throw new Error(`GetClientRect invalid: ${left},${top},${right},${bottom}`);
  }
  console.log(`✓ GetClientRect returned rect {0, 0, ${right}, ${bottom}} matching window dimensions`);

  // Test DrawTextA with DT_CALCRECT
  const strPtr = testPtr + 200;
  runtime.writeCString(strPtr, "Antigravity Win32 WASM Engine", 64);
  const dtCalcRes = imports.DrawTextA(
    0, // hdc not needed for CALCRECT
    strPtr,
    -1,
    testRectPtr,
    DT_CALCRECT
  );
  if (dtCalcRes <= 0) throw new Error("DrawTextA CALCRECT failed");
  const calcBottom = rectView.getInt32(testRectPtr + 12, true);
  if (calcBottom <= top) throw new Error("DrawTextA did not calculate valid bottom coordinate");
  console.log(`✓ DrawTextA calculated text bounds height: ${dtCalcRes}px`);

  // Test 8b: Verify GDI Region APIs
  console.log("Test 8b: Testing GDI Region APIs (CreateRectRgn, CreateEllipticRgn, CombineRgn, SelectClipRgn)...");
  const hrgnRect = imports.CreateRectRgn(10, 10, 100, 100);
  if (!hrgnRect) throw new Error("CreateRectRgn failed");
  const hrgnEllipse = imports.CreateEllipticRgn(20, 20, 80, 80);
  if (!hrgnEllipse) throw new Error("CreateEllipticRgn failed");
  const hrgnCombined = imports.CreateRectRgn(0, 0, 0, 0);
  const combineRes = imports.CombineRgn(hrgnCombined, hrgnRect, hrgnEllipse, 1 /* RGN_AND */);
  if (combineRes !== 2 /* SIMPLEREGION */) throw new Error(`CombineRgn failed: ${combineRes}`);
  const offsetRes = imports.OffsetRgn(hrgnRect, 5, 5);
  if (offsetRes !== 2) throw new Error("OffsetRgn failed");

  const testHdc = imports.GetDC(wasmWin.hwnd);
  const clipRes = imports.SelectClipRgn(testHdc, hrgnRect);
  if (clipRes !== 2) throw new Error(`SelectClipRgn failed: ${clipRes}`);
  const unclipRes = imports.SelectClipRgn(testHdc, 0);
  if (unclipRes !== 1) throw new Error(`SelectClipRgn(0) failed: ${unclipRes}`);
  imports.ReleaseDC(wasmWin.hwnd, testHdc);

  imports.DeleteObject(hrgnRect);
  imports.DeleteObject(hrgnEllipse);
  imports.DeleteObject(hrgnCombined);
  console.log("✓ GDI Region creation, combination, clipping, and cleanup verified");

  // Test 9: Verify Step 2 real-time animation timer ticks
  console.log("Test 9: Testing Step 2 procedural animation timer ticks...");
  SendMessage(wasmWin.hwnd, WM_TIMER, 1, 0);
  SendMessage(wasmWin.hwnd, WM_TIMER, 1, 0);
  SendMessage(wasmWin.hwnd, WM_TIMER, 1, 0);
  console.log("✓ Dispatched procedural animation WM_TIMER ticks cleanly");

  // Test 10: Verify Step 3 WASM Runtime Introspection & Stats
  console.log("Test 10: Verifying Step 3 WASM runtime diagnostics & stats...");
  const stats = runtime.getStats();
  if (stats.memorySizeBytes < 65536) {
    throw new Error(`Expected at least 1 memory page (65536 bytes), got ${stats.memorySizeBytes}`);
  }
  if (stats.memoryPages < 1) {
    throw new Error(`Expected at least 1 memory page, got ${stats.memoryPages}`);
  }
  if (stats.tableLength < 1) {
    throw new Error(`Expected indirect table length >= 1, got ${stats.tableLength}`);
  }
  const callableTableEntry = stats.tableEntries.find((e) => e.isCallable);
  if (!callableTableEntry) {
    throw new Error("No callable exports found in indirect function table");
  }
  if (stats.stringLogs.length === 0) {
    throw new Error("String marshaling log is empty");
  }
  if (stats.registeredWndProcIndices.length === 0) {
    throw new Error("No registered WndProc indices recorded");
  }
  console.log(`✓ Linear memory: ${stats.memorySizeBytes} bytes (${stats.memoryPages} pages)`);
  console.log(`✓ Indirect table: ${stats.tableLength} slots (${callableTableEntry.index} is callable)`);
  console.log(`✓ String logs: ${stats.stringLogs.length} operations recorded`);
  console.log(`✓ Registered C WndProc slots: [${stats.registeredWndProcIndices.join(", ")}]`);

  // Test 11: Verify HWND & WASM Inspector tabs
  console.log("Test 11: Verifying HWND & WASM Inspector diagnostics tab...");
  const inspectorHwnd = StartHwndInspector(500, 110);
  if (!inspectorHwnd) throw new Error("Failed to start HWND & WASM Inspector");

  const inspectorChildren = kernel.windows.filter((w) => w.parentHwnd === inspectorHwnd);
  const tabCtrl = inspectorChildren.find((c) => c.className === "SysTabControl32");
  const wasmSummary = inspectorChildren.find((c) => c.className === "STATIC");
  const wasmLogs = inspectorChildren.find((c) => c.className === "EDIT");

  if (!tabCtrl || !wasmSummary || !wasmLogs) {
    throw new Error("Inspector controls (Tab, Static summary, Edit logs) not found");
  }

  // Switch to Tab 1 (WASM Diagnostics) via TCN_SELCHANGE notification
  SendMessage(inspectorHwnd, WM_NOTIFY, tabCtrl.hwnd, {
    hwndFrom: tabCtrl.hwnd,
    idFrom: 9000,
    code: TCN_SELCHANGE,
    tabIndex: 1,
  });

  const summaryText = kernel.GetWindowText(wasmSummary.hwnd);
  if (!summaryText.includes("Active WASM Runtimes") || !summaryText.includes("Linear Memory")) {
    throw new Error(`Unexpected inspector summary text: "${summaryText}"`);
  }
  console.log(`✓ Inspector switched to WASM tab and displayed live memory/table diagnostics`);

  // Test 12: Verifying standalone C example app build (examples/simple_c_app/simple_app.wasm)
  const exampleWasmPath = "examples/simple_c_app/simple_app.wasm";
  if (fs.existsSync(exampleWasmPath)) {
    console.log("Test 12: Verifying standalone C example app (simple_app.wasm)...");
    const exampleBytes = fs.readFileSync(exampleWasmPath);
    const exampleRuntime = new Win32WasmRuntime();
    await exampleRuntime.instantiate(exampleBytes);
    const code = exampleRuntime.runWinMain();
    if (code !== 0) throw new Error(`simple_app WinMain returned ${code}`);
    const exampleWin = kernel.windows.find(
      (w) => w.className === "SimpleCWasmWindowClass" && w.parentHwnd === null
    );
    if (!exampleWin) throw new Error("SimpleCWasmWindowClass window not found");
    const exampleChildren = kernel.windows.filter((w) => w.parentHwnd === exampleWin.hwnd);
    const btnClicks = exampleChildren.find((c) => c.title?.startsWith("Clicks:"));
    if (!btnClicks) throw new Error("Click button in simple_app not found");
    SendMessage(exampleWin.hwnd, WM_COMMAND, 102, 0);
    const updatedClicks = kernel.GetWindowText(btnClicks.hwnd);
    if (updatedClicks !== "Clicks: 1") {
      throw new Error(`Expected "Clicks: 1", got "${updatedClicks}"`);
    }
    console.log(`✓ Standalone simple_c_app verified: HWND ${exampleWin.hwnd}, state updated to "${updatedClicks}"`);
  }

  // Test 13: Verifying standalone C++ MFC WebAssembly app (examples/mfc_wasm_app/mfc_app.wasm)
  const mfcWasmPath = "examples/mfc_wasm_app/mfc_app.wasm";
  if (fs.existsSync(mfcWasmPath)) {
    console.log("Test 13: Verifying standalone C++ MFC app (mfc_app.wasm)...");
    const mfcBytes = fs.readFileSync(mfcWasmPath);
    const mfcRuntime = new Win32WasmRuntime();
    await mfcRuntime.instantiate(mfcBytes);
    const code = mfcRuntime.runWinMain();
    if (code !== 0) throw new Error(`mfc_app WinMain returned ${code}`);
    const mfcWin = kernel.windows.find(
      (w) => w.className === "MfcWasmWindowClass" && w.parentHwnd === null
    );
    if (!mfcWin) throw new Error("MfcWasmWindowClass window not found");
    const mfcChildren = kernel.windows.filter((w) => w.parentHwnd === mfcWin.hwnd);
    const btnClicks = mfcChildren.find((c) => c.title?.startsWith("C++ Clicks:"));
    if (!btnClicks) throw new Error("Click button in mfc_app not found");
    SendMessage(mfcWin.hwnd, WM_COMMAND, 1001, 0);
    const updatedClicks = kernel.GetWindowText(btnClicks.hwnd);
    if (updatedClicks !== "C++ Clicks: 1") {
      throw new Error(`Expected "C++ Clicks: 1", got "${updatedClicks}"`);
    }
    console.log(`✓ Standalone C++ MFC app verified: HWND ${mfcWin.hwnd}, state updated to "${updatedClicks}"`);
  }

  // Test 14: Verifying Petzold WhatSize.wasm formatted output
  const whatSizePath = "public/wasm-demo/WhatSize.wasm";
  if (fs.existsSync(whatSizePath)) {
    console.log("Test 14: Verifying Petzold WhatSize.wasm formatted output...");
    const whatSizeBytes = fs.readFileSync(whatSizePath);
    const printedLines: string[] = [];
    class WhatSizeRuntime extends Win32WasmRuntime {
      getImportObject() {
        const obj = super.getImportObject();
        const origTextOutA = obj.win32.TextOutA as any;
        obj.win32.TextOutA = (hdcHandle: number, x: number, y: number, lpString: number, c: number) => {
          const text = this.readCString(lpString);
          printedLines.push(text);
          return origTextOutA(hdcHandle, x, y, lpString, c);
        };
        return obj;
      }
    }
    const wsRuntime = new WhatSizeRuntime();
    await wsRuntime.instantiate(whatSizeBytes);
    wsRuntime.runWinMain(1);
    const wsWin = kernel.windows.find((w) => w.title?.includes("What Size"));
    if (!wsWin) throw new Error("WhatSize window not found");
    // Verify that format strings were converted to actual numbers
    const formatLeak = printedLines.some((line) => line.includes("%-20s") || line.includes("%7d"));
    if (formatLeak) {
      throw new Error(`WhatSize.wasm leaked raw printf formats: ${JSON.stringify(printedLines)}`);
    }
    const hasMappedModes = printedLines.some((line) => line.includes("TEXT (pixels)"));
    if (!hasMappedModes) {
      throw new Error(`WhatSize.wasm missing expected formatted mapping modes: ${JSON.stringify(printedLines)}`);
    }
    console.log("✓ Petzold WhatSize.wasm verified: numbers properly formatted without printf leaks");
  }

  // Test 15: Verifying Chapter 06 Keyboard Demos (KeyView1 & Typer)
  const keyView1Path = "public/wasm-demo/KeyView1.wasm";
  if (fs.existsSync(keyView1Path)) {
    console.log("Test 15: Verifying Chapter 06 Keyboard Demos (KeyView1)...");
    const kv1Bytes = fs.readFileSync(keyView1Path);
    const keyLines: string[] = [];
    class KeyViewRuntime extends Win32WasmRuntime {
      getImportObject() {
        const obj = super.getImportObject();
        const origTextOutA = obj.win32.TextOutA as any;
        obj.win32.TextOutA = (hdcHandle: number, x: number, y: number, lpString: number, c: number) => {
          const text = this.readCString(lpString);
          if (text.startsWith("WM_")) keyLines.push(text);
          return origTextOutA(hdcHandle, x, y, lpString, c);
        };
        return obj;
      }
    }
    const kvRuntime = new KeyViewRuntime();
    await kvRuntime.instantiate(kv1Bytes);
    kvRuntime.runWinMain(1);
    const kvWin = kernel.windows.find((w) => w.title?.includes("Keyboard Message Viewer #1"));
    if (!kvWin) throw new Error("KeyView1 window not found");
    SendMessage(kvWin.hwnd, 0x0100 /* WM_KEYDOWN */, 65, 0x001E0001);
    SendMessage(kvWin.hwnd, 0x0102 /* WM_CHAR */, 97, 0x001E0001);
    SendMessage(kvWin.hwnd, 0x0101 /* WM_KEYUP */, 65, 0xC01E0001);
    SendMessage(kvWin.hwnd, 0x000F /* WM_PAINT */, 0, 0);

    const hasKeyDown = keyLines.some((l) => l.includes("WM_KEYDOWN") && l.includes("65"));
    const hasChar = keyLines.some((l) => l.includes("WM_CHAR") && l.includes("0x0061"));
    const hasKeyUp = keyLines.some((l) => l.includes("WM_KEYUP") && l.includes("65"));
    if (!hasKeyDown || !hasChar || !hasKeyUp) {
      throw new Error(`KeyView1 failed to display keyboard messages: ${JSON.stringify(keyLines)}`);
    }
    console.log("✓ KeyView1 verified: WM_KEYDOWN, WM_CHAR, WM_KEYUP correctly tracked and rendered");
  }

  const drumPath = "public/wasm-demo/Drum.wasm";
  const kbmidiPath = "public/wasm-demo/KBMidi.wasm";
  if (fs.existsSync(drumPath) && fs.existsSync(kbmidiPath)) {
    console.log("Test 16: Verifying Chapter 22 Multimedia Demos (Drum & KBMidi)...");
    const drumBytes = fs.readFileSync(drumPath);
    let drumRenderCount = 0;
    class DrumRuntime extends Win32WasmRuntime {
      getImportObject() {
        const obj = super.getImportObject();
        const origTextOutA = obj.win32.TextOutA as any;
        obj.win32.TextOutA = (hdcHandle: number, x: number, y: number, lpString: number, c: number) => {
          const text = this.readCString(lpString);
          if (text.includes("Bass Drum") || text.includes("Side Stick")) {
            drumRenderCount++;
          }
          return origTextOutA(hdcHandle, x, y, lpString, c);
        };
        return obj;
      }
    }
    const drumRt = new DrumRuntime();
    await drumRt.instantiate(drumBytes);
    drumRt.runWinMain(1);
    const drumWin = kernel.windows.find((w) => w.title?.includes("Drum"));
    if (!drumWin) throw new Error("Drum window not found");
    SendMessage(drumWin.hwnd, 0x000F /* WM_PAINT */, 0, 0);
    if (drumRenderCount === 0) {
      throw new Error("Drum failed to render instrument labels with TA_UPDATECP");
    }
    console.log(`✓ Drum verified: ${drumRenderCount} labels rendered with TA_UPDATECP`);

    const kbBytes = fs.readFileSync(kbmidiPath);
    const kbRt = new Win32WasmRuntime();
    await kbRt.instantiate(kbBytes);
    kbRt.runWinMain(2);
    const kbWin = kernel.windows.find((w) => w.title?.includes("Keyboard MIDI"));
    if (!kbWin) throw new Error("KBMidi window not found");
    if (!kbWin.hMenu) throw new Error("KBMidi window menu not created");
    const menuRec = kernel.GetMenuRecord(kbWin.hMenu);
    if (!menuRec || menuRec.items.length === 0) {
      throw new Error("KBMidi dynamic menu has 0 top-level items");
    }
    // Open MIDI device via command
    SendMessage(kbWin.hwnd, 0x0111 /* WM_COMMAND */, 0x100 /* IDM_OPEN */, 0);
    // Send key down with scan code 30 ('A')
    SendMessage(kbWin.hwnd, 0x0100 /* WM_KEYDOWN */, 65, 30 << 16);
    SendMessage(kbWin.hwnd, 0x0101 /* WM_KEYUP */, 65, (30 << 16) | (1 << 30) | (1 << 31));
    console.log(`✓ KBMidi verified: dynamic menu (${menuRec.items.length} popups) and scan code key events processed`);

    // Test 17: Verify Petzold RandRect.wasm animation loop
    console.log("Test 17: Verifying Petzold RandRect.wasm real-time animation...");
    const randRectPath = path.resolve(process.cwd(), "public/wasm-demo/RandRect.wasm");
    if (fs.existsSync(randRectPath)) {
      const randRectBytes = fs.readFileSync(randRectPath);
      let fillRectCalls = 0;
      class RandRectRuntime extends Win32WasmRuntime {
        public override getImportObject(): WebAssembly.Imports {
          const obj = super.getImportObject();
          const origFillRect = (obj.win32 as any).FillRect;
          (obj.win32 as any).FillRect = (...args: any[]) => {
            fillRectCalls++;
            return origFillRect(...args);
          };
          return obj;
        }
      }
      const rrRuntime = new RandRectRuntime();
      await rrRuntime.instantiate(randRectBytes);
      rrRuntime.runWinMain(1);
      const rrWin = kernel.windows.find((w) => w.className === "RandRect");
      if (!rrWin) throw new Error("RandRect window not found in kernel");
      // Verify timer registered
      const hasTimer = Array.from((kernel as any).timers.values()).some((t: any) => t.hwnd === rrWin.hwnd);
      if (!hasTimer) throw new Error("RandRect did not register timer for animation");
      // Dispatch 3 timer ticks to draw rectangles
      SendMessage(rrWin.hwnd, 0x0113 /* WM_TIMER */, 1, 0);
      SendMessage(rrWin.hwnd, 0x0113 /* WM_TIMER */, 1, 0);
      SendMessage(rrWin.hwnd, 0x0113 /* WM_TIMER */, 1, 0);
      if (fillRectCalls === 0) throw new Error("RandRect did not draw any rectangles on WM_TIMER");
      console.log(`✓ RandRect verified: timer active, ${fillRectCalls} rectangles drawn via FillRect on WM_TIMER`);
      DestroyWindow(rrWin.hwnd);
    }
  }

  // Test 18: WASM WriteFile seek+overwrite preserves tail bytes & host allocateMemory stays above initial memory
  console.log("Test 18: Verifying WASM WriteFile seek+overwrite, multi-window destroy, and host heap isolation...");
  {
    const rt = new Win32WasmRuntime();
    await rt.instantiate(getSampleAppWasmBytes());
    const initialMemSize = rt.memory!.buffer.byteLength;
    const hostPtr = rt.mem.allocateMemory(64);
    if (hostPtr < initialMemSize) {
      throw new Error(`Host allocateMemory (${hostPtr}) collided with initial WASM memory (${initialMemSize})`);
    }

    const imp: any = rt.getImportObject().win32;
    const pathPtr = rt.mem.allocateMemory(64);
    const dataPtr = rt.mem.allocateMemory(64);
    const writtenPtr = rt.mem.allocateMemory(8);
    rt.writeCString(pathPtr, "C:\\My Documents\\seek_test.txt", 64);

    // Write 10 bytes ("0123456789"), seek back to 0, overwrite 3 bytes ("ABC") -> must stay "ABC3456789"
    const hFile = imp.CreateFileA(pathPtr, 0x40000000, 0, 0, 2 /* CREATE_ALWAYS */, 0, 0);
    rt.writeCString(dataPtr, "0123456789", 64);
    imp.WriteFile(hFile, dataPtr, 10, writtenPtr, 0);
    imp.SetFilePointer(hFile, 0, 0, 0 /* FILE_BEGIN */);
    rt.writeCString(dataPtr, "ABC", 64);
    imp.WriteFile(hFile, dataPtr, 3, writtenPtr, 0);
    const sizeAfterOverwrite = imp.GetFileSize(hFile, 0);
    if (sizeAfterOverwrite !== 10) {
      throw new Error(`Expected GetFileSize=10 after in-place overwrite, got ${sizeAfterOverwrite}`);
    }
    imp.CloseHandle(hFile);

    // Read back via CreateFileA/ReadFile
    const hRead = imp.CreateFileA(pathPtr, 0x80000000, 0, 0, 3 /* OPEN_EXISTING */, 0, 0);
    const readBuf = rt.mem.allocateMemory(32);
    imp.ReadFile(hRead, readBuf, 10, writtenPtr, 0);
    imp.CloseHandle(hRead);
    const readBack = new TextDecoder().decode(new Uint8Array(rt.memory!.buffer, readBuf, 10));
    if (readBack !== "ABC3456789") {
      throw new Error(`Seek+WriteFile corrupted file: expected "ABC3456789", got "${readBack}"`);
    }

    // Multi-window destroy: destroying a child/secondary window must not destroy the runtime
    rt.runWinMain(99);
    const mainWin = kernel.windows.find((w) => w.className === "WasmCWindowClass" && rt.ownedTopLevelHwnds.has(w.hwnd));
    if (!mainWin) throw new Error("Expected owned top-level window in runtime");
    const childBtn = kernel.windows.find((w) => w.parentHwnd === mainWin.hwnd);
    if (childBtn) {
      DestroyWindow(childBtn.hwnd);
      if (!Win32WasmRuntime.getActiveRuntimes().includes(rt)) {
        throw new Error("Destroying a child window must not destroy the parent WASM runtime");
      }
    }
    DestroyWindow(mainWin.hwnd);
    if (Win32WasmRuntime.getActiveRuntimes().includes(rt)) {
      throw new Error("Destroying the last owned top-level window should destroy the WASM runtime");
    }

    // Verify BridgeContext.logWasmStub exists (SetPolyFillMode / GetDeviceCaps unknown index must not throw)
    // and metafile handles allocate from metafileMap (6000+) instead of nextGdiHandle (9000+)
    const rt2 = new Win32WasmRuntime();
    await rt2.instantiate(getSampleAppWasmBytes());
    const imp2: any = rt2.getImportObject().win32;
    imp2.SetPolyFillMode(0, 1);
    imp2.GetDeviceCaps(0, 99999);
    const mfDc = imp2.CreateMetaFileA(0);
    const hmf = imp2.CloseMetaFile(mfDc);
    if (hmf < 6000 || hmf >= 9000) {
      throw new Error(`Expected metafile handle in 6000..8999 range, got ${hmf}`);
    }
    rt2.destroy();
    console.log("✓ Host heap isolation, WriteFile seek+overwrite, multi-window destroy, logWasmStub, and metafile handles verified");
  }

  // Test 15: Newly implemented low-hanging Win32 bridge APIs
  console.log("Test 15: Verifying EnableWindow, MenuItemCount, ScrollBar, MapMode, ViewportOrg, MapWindowPoints, FileTime, CurrentDir, DeleteFile, and _beginthreadex...");
  {
    const rt3 = new Win32WasmRuntime();
    await rt3.instantiate(getSampleAppWasmBytes());
    const imp3: any = rt3.getImportObject().win32;
    rt3.runWinMain(101);
    const w3 = kernel.windows.find((w) => w.className === "WasmCWindowClass" && rt3.ownedTopLevelHwnds.has(w.hwnd));
    if (!w3) throw new Error("Expected window for Test 15");

    // EnableWindow / IsWindowEnabled
    if (imp3.IsWindowEnabled(w3.hwnd) !== 1) throw new Error("Expected window enabled initially");
    if (imp3.EnableWindow(w3.hwnd, 0) !== 0) throw new Error("EnableWindow should return 0 when previously enabled");
    if (imp3.IsWindowEnabled(w3.hwnd) !== 0) throw new Error("Expected window disabled after EnableWindow(0)");
    if (imp3.EnableWindow(w3.hwnd, 1) !== 1) throw new Error("EnableWindow should return 1 when previously disabled");

    // GetMenuItemCount
    const hMenu = imp3.CreateMenu();
    const menuLabelPtr = rt3.mem.allocateMemory(16);
    rt3.writeCString(menuLabelPtr, "Item", 16);
    imp3.AppendMenuA(hMenu, 0, 1, menuLabelPtr);
    imp3.AppendMenuA(hMenu, 0, 2, menuLabelPtr);
    if (imp3.GetMenuItemCount(hMenu) !== 2) throw new Error("Expected GetMenuItemCount === 2");
    if (imp3.GetMenuItemCount(999999) !== -1) throw new Error("Expected GetMenuItemCount === -1 for invalid handle");
    imp3.DestroyMenu(hMenu);

    // SetMapMode / GetMapMode & OffsetViewportOrgEx
    const hdc3 = imp3.GetDC(w3.hwnd);
    if (imp3.GetMapMode(hdc3) !== 1) throw new Error("Expected default map mode MM_TEXT (1)");
    if (imp3.SetMapMode(hdc3, 8 /* MM_ANISOTROPIC */) !== 1) throw new Error("SetMapMode should return previous mode");
    if (imp3.GetMapMode(hdc3) !== 8) throw new Error("GetMapMode should return updated mode 8");
    const ptPtr = rt3.mem.allocateMemory(16);
    const dv = () => new DataView(rt3.memory!.buffer);
    imp3.SetViewportOrgEx(hdc3, 10, 20, 0);
    imp3.OffsetViewportOrgEx(hdc3, 5, -3, ptPtr);
    if (dv().getInt32(ptPtr, true) !== 10 || dv().getInt32(ptPtr + 4, true) !== 20) {
      throw new Error("OffsetViewportOrgEx did not return previous origin");
    }
    imp3.OffsetViewportOrgEx(hdc3, 0, 0, ptPtr);
    if (dv().getInt32(ptPtr, true) !== 15 || dv().getInt32(ptPtr + 4, true) !== 17) {
      throw new Error("OffsetViewportOrgEx did not accumulate viewport origin");
    }
    imp3.ReleaseDC(w3.hwnd, hdc3);

    // Scroll bar APIs
    imp3.SetScrollRange(w3.hwnd, 1 /* SB_VERT */, 10, 200, 0);
    const minPtr = rt3.mem.allocateMemory(8);
    imp3.GetScrollRange(w3.hwnd, 1, minPtr, minPtr + 4);
    if (dv().getInt32(minPtr, true) !== 10 || dv().getInt32(minPtr + 4, true) !== 200) {
      throw new Error("SetScrollRange/GetScrollRange mismatch");
    }
    imp3.SetScrollPos(w3.hwnd, 1, 55, 0);
    if (imp3.GetScrollPos(w3.hwnd, 1) !== 55) throw new Error("SetScrollPos/GetScrollPos mismatch");
    const siPtr = rt3.mem.allocateMemory(28);
    dv().setUint32(siPtr, 28, true);
    dv().setUint32(siPtr + 4, 0x17 /* SIF_ALL */, true);
    dv().setInt32(siPtr + 8, 0, true);
    dv().setInt32(siPtr + 12, 500, true);
    dv().setUint32(siPtr + 16, 25, true);
    dv().setInt32(siPtr + 20, 120, true);
    imp3.SetScrollInfo(w3.hwnd, 0 /* SB_HORZ */, siPtr, 0);
    dv().setInt32(siPtr + 20, 0, true);
    imp3.GetScrollInfo(w3.hwnd, 0, siPtr);
    if (dv().getInt32(siPtr + 12, true) !== 500 || dv().getUint32(siPtr + 16, true) !== 25 || dv().getInt32(siPtr + 20, true) !== 120) {
      throw new Error("SetScrollInfo/GetScrollInfo round-trip failed");
    }

    // MapWindowPoints
    dv().setInt32(ptPtr, 5, true);
    dv().setInt32(ptPtr + 4, 7, true);
    imp3.MapWindowPoints(w3.hwnd, 0, ptPtr, 1);
    if (dv().getInt32(ptPtr, true) !== 5 + w3.x || dv().getInt32(ptPtr + 4, true) !== 7 + w3.y) {
      throw new Error("MapWindowPoints client->screen offset mismatch");
    }

    // SystemTimeToFileTime <-> FileTimeToSystemTime round-trip
    const stIn = rt3.mem.allocateMemory(16);
    const ftBuf = rt3.mem.allocateMemory(8);
    const stOut = rt3.mem.allocateMemory(16);
    dv().setUint16(stIn + 0, 2026, true);
    dv().setUint16(stIn + 2, 12, true);
    dv().setUint16(stIn + 6, 30, true);
    dv().setUint16(stIn + 8, 14, true);
    dv().setUint16(stIn + 10, 35, true);
    dv().setUint16(stIn + 12, 42, true);
    dv().setUint16(stIn + 14, 500, true);
    if (imp3.SystemTimeToFileTime(stIn, ftBuf) !== 1) throw new Error("SystemTimeToFileTime failed");
    if (imp3.FileTimeToSystemTime(ftBuf, stOut) !== 1) throw new Error("FileTimeToSystemTime failed");
    if (
      dv().getUint16(stOut + 0, true) !== 2026 ||
      dv().getUint16(stOut + 2, true) !== 12 ||
      dv().getUint16(stOut + 6, true) !== 30 ||
      dv().getUint16(stOut + 8, true) !== 14 ||
      dv().getUint16(stOut + 10, true) !== 35 ||
      dv().getUint16(stOut + 12, true) !== 42 ||
      dv().getUint16(stOut + 14, true) !== 500
    ) {
      throw new Error("SystemTimeToFileTime/FileTimeToSystemTime round-trip mismatch");
    }

    // SetCurrentDirectoryA / GetCurrentDirectoryA & DeleteFileA
    const dirPtr = rt3.mem.allocateMemory(64);
    const dirOutPtr = rt3.mem.allocateMemory(64);
    rt3.writeCString(dirPtr, "C:\\TEMP", 64);
    if (imp3.SetCurrentDirectoryA(dirPtr) !== 1) throw new Error("SetCurrentDirectoryA failed");
    imp3.GetCurrentDirectoryA(64, dirOutPtr);
    if (rt3.readCString(dirOutPtr) !== "C:\\TEMP") throw new Error("GetCurrentDirectoryA did not reflect SetCurrentDirectoryA");
    rt3.fileDataCache.set("C:\\TEMP\\todel.txt", new Uint8Array([1, 2, 3]));
    const delPtr = rt3.mem.allocateMemory(64);
    rt3.writeCString(delPtr, "C:\\TEMP\\todel.txt", 64);
    if (imp3.DeleteFileA(delPtr) !== 1 || rt3.fileDataCache.has("C:\\TEMP\\todel.txt")) {
      throw new Error("DeleteFileA did not evict cached file");
    }

    // _beginthreadex / _endthreadex
    const tidPtr = rt3.mem.allocateMemory(4);
    const tid = imp3._beginthreadex(0, 0, 0, 0, 4 /* CREATE_SUSPENDED */, tidPtr);
    if (tid <= 0 || dv().getUint32(tidPtr, true) !== tid) {
      throw new Error("_beginthreadex did not return/write thread id");
    }
    imp3._endthreadex(0);

    DestroyWindow(w3.hwnd);
    rt3.destroy();
    console.log("✓ Test 15 passed: all newly implemented Win32 bridge APIs verified");
  }

  // Test 16: Tier 1 + Tier 2 closed stubs
  console.log("Test 16: Verifying Tier 1 & Tier 2 bridge & WASI implementations...");
  {
    const rt4 = new Win32WasmRuntime({
      resourceBundle: {
        dialogs: {},
        menus: {},
        stringTable: {},
        accelerators: {
          MAINACCEL: {
            id: "MAINACCEL",
            name: "MAINACCEL",
            items: [{ event: "S", id: 4001, flags: 0x01 | 0x08 /* FVIRTKEY | FCONTROL */ }],
          },
        },
        icons: {},
        bitmaps: {},
        symbols: {},
      },
    });
    await rt4.instantiate(getSampleAppWasmBytes());
    const imports4: any = rt4.getImportObject();
    const imp4 = imports4.win32;
    const wasi4 = imports4.wasi_snapshot_preview1;
    rt4.runWinMain(102);
    const w4 = kernel.windows.find((w) => w.className === "WasmCWindowClass" && rt4.ownedTopLevelHwnds.has(w.hwnd));
    if (!w4) throw new Error("Expected window for Test 16");
    const dv = () => new DataView(rt4.memory!.buffer);

    // SetForegroundWindow, SetLastError / GetLastError
    if (imp4.SetForegroundWindow(w4.hwnd) !== 1) throw new Error("SetForegroundWindow failed");
    imp4.SetLastError(87);
    if (imp4.GetLastError() !== 87) throw new Error("SetLastError/GetLastError mismatch");

    // LoadCursorA / SetCursor / ShowCursor
    const waitCur = imp4.LoadCursorA(0, 32514 /* IDC_WAIT */);
    if (waitCur !== 32514) throw new Error("LoadCursorA did not preserve IDC_WAIT");
    const prevCur = imp4.SetCursor(waitCur);
    if (prevCur !== 32512) throw new Error("SetCursor did not return previous cursor");
    if (imp4.ShowCursor(0) !== -1 || imp4.ShowCursor(1) !== 0) throw new Error("ShowCursor counter mismatch");

    // RegisterWindowMessageA / W
    const m1Ptr = rt4.mem.allocateMemory(32);
    const m2Ptr = rt4.mem.allocateMemory(32);
    const m1WPtr = rt4.mem.allocateMemory(64);
    rt4.writeCString(m1Ptr, "commdlg_FindReplace", 32);
    rt4.writeCString(m2Ptr, "MyCustomMessage", 32);
    rt4.writeWideString(m1WPtr, "commdlg_FindReplace", 32);
    const id1 = imp4.RegisterWindowMessageA(m1Ptr);
    const id1W = imp4.RegisterWindowMessageW(m1WPtr);
    const id2 = imp4.RegisterWindowMessageA(m2Ptr);
    if (id1 < 0xc000 || id1 !== id1W || id2 === id1) throw new Error("RegisterWindowMessage A/W mismatch");

    // IsTextUnicode
    const bomPtr = rt4.mem.allocateMemory(16);
    new Uint8Array(rt4.memory!.buffer, bomPtr, 6).set([0xff, 0xfe, 0x41, 0x00, 0x42, 0x00]);
    const flagPtr = rt4.mem.allocateMemory(4);
    dv().setInt32(flagPtr, 0xffff, true);
    if (imp4.IsTextUnicode(bomPtr, 6, flagPtr) !== 1 || (dv().getInt32(flagPtr, true) & 0x0008) === 0) {
      throw new Error("IsTextUnicode failed to detect UTF-16LE BOM");
    }

    // WriteProfileStringA / GetProfileStringA
    const pApp = rt4.mem.allocateMemory(16);
    const pKey = rt4.mem.allocateMemory(16);
    const pVal = rt4.mem.allocateMemory(32);
    const pDef = rt4.mem.allocateMemory(16);
    const pOut = rt4.mem.allocateMemory(32);
    rt4.writeCString(pApp, "MyApp", 16);
    rt4.writeCString(pKey, "Font", 16);
    rt4.writeCString(pVal, "Fixedsys", 32);
    rt4.writeCString(pDef, "Default", 16);
    imp4.WriteProfileStringA(pApp, pKey, pVal);
    imp4.GetProfileStringA(pApp, pKey, pDef, pOut, 32);
    if (rt4.readCString(pOut) !== "Fixedsys") throw new Error("WriteProfileStringA/GetProfileStringA mismatch");

    // SetStretchBltMode / GetStretchBltMode
    const hdc4 = imp4.GetDC(w4.hwnd);
    if (imp4.SetStretchBltMode(hdc4, 4 /* HALFTONE */) !== 1 || imp4.GetStretchBltMode(hdc4) !== 4) {
      throw new Error("SetStretchBltMode/GetStretchBltMode mismatch");
    }
    imp4.ReleaseDC(w4.hwnd, hdc4);

    // inet_addr
    const ipPtr = rt4.mem.allocateMemory(32);
    rt4.writeCString(ipPtr, "192.168.1.10", 32);
    const parsedIp = imp4.inet_addr(ipPtr) >>> 0;
    const expectedIp = ((192 | (168 << 8) | (1 << 16) | (10 << 24)) >>> 0);
    if (parsedIp !== expectedIp) throw new Error(`inet_addr mismatch: got ${parsedIp}, expected ${expectedIp}`);
    rt4.writeCString(ipPtr, "not.an.ip", 32);
    if ((imp4.inet_addr(ipPtr) >>> 0) !== 0xffffffff) throw new Error("inet_addr should return INADDR_NONE");

    // GetKeyState via WM_KEYDOWN / WM_KEYUP
    SendMessage(w4.hwnd, 0x0100 /* WM_KEYDOWN */, 0x11 /* VK_CONTROL */, 0);
    if ((imp4.GetKeyState(0x11) & 0x8000) === 0) throw new Error("GetKeyState should report key down");

    // LoadAcceleratorsA / TranslateAcceleratorA (while Ctrl is held)
    const accNamePtr = rt4.mem.allocateMemory(16);
    rt4.writeCString(accNamePtr, "MAINACCEL", 16);
    const hAcc = imp4.LoadAcceleratorsA(0, accNamePtr);
    const msgPtr = rt4.mem.allocateMemory(28);
    dv().setUint32(msgPtr + 0, w4.hwnd, true);
    dv().setUint32(msgPtr + 4, 0x0100 /* WM_KEYDOWN */, true);
    dv().setUint32(msgPtr + 8, "S".charCodeAt(0), true);
    if (imp4.TranslateAcceleratorA(w4.hwnd, hAcc, msgPtr) !== 1) {
      throw new Error("TranslateAcceleratorA did not match Ctrl+S");
    }
    SendMessage(w4.hwnd, 0x0101 /* WM_KEYUP */, 0x11 /* VK_CONTROL */, 0);
    if ((imp4.GetKeyState(0x11) & 0x8000) !== 0) throw new Error("GetKeyState should report key up");

    // DragAcceptFiles / DragQueryFileW / DragFinish
    imp4.DragAcceptFiles(w4.hwnd, 1);
    if (!w4.customProps.acceptDropFiles) throw new Error("DragAcceptFiles did not enable acceptDropFiles");
    const hDrop = rt4.dropMap.allocate({ files: [{ name: "C:\\notes.txt" }, { name: "C:\\img.bmp" }] });
    if (imp4.DragQueryFileW(hDrop, 0xffffffff, 0, 0) !== 2) throw new Error("DragQueryFileW count mismatch");
    const dropOut = rt4.mem.allocateMemory(64);
    imp4.DragQueryFileW(hDrop, 1, dropOut, 32);
    if (rt4.readWideString(dropOut) !== "C:\\img.bmp") throw new Error("DragQueryFileW filename mismatch");
    imp4.DragFinish(hDrop);
    if (imp4.DragQueryFileW(hDrop, 0xffffffff, 0, 0) !== 0) throw new Error("DragFinish did not release handle");

    // SetWindowRgn
    const rgn4 = imp4.CreateEllipticRgn(0, 0, 100, 80);
    if (imp4.SetWindowRgn(w4.hwnd, rgn4, 0) !== 1 || !String(w4.customProps.clipPath).startsWith("ellipse(")) {
      throw new Error("SetWindowRgn did not apply ellipse clipPath");
    }
    imp4.SetWindowRgn(w4.hwnd, 0, 0);
    if (w4.customProps.clipPath) throw new Error("SetWindowRgn(0) did not clear clipPath");
    imp4.DeleteObject(rgn4);

    // Printing spooler (CreateDCA("WINSPOOL") + StartDocA/StartPage/EndPage/EndDoc)
    const drvPtr = rt4.mem.allocateMemory(16);
    rt4.writeCString(drvPtr, "WINSPOOL", 16);
    const pDc = imp4.CreateDCA(drvPtr, 0);
    const jobId = imp4.StartDocA(pDc, 0);
    if (jobId <= 0 || imp4.StartPage(pDc) !== 1 || imp4.EndPage(pDc) !== 1 || imp4.EndDoc(pDc) !== 1) {
      throw new Error("PrinterHDC spooler lifecycle failed");
    }
    imp4.DeleteDC(pDc);

    // FindFirstFileA / FindNextFileA / FindClose
    rt4.fileDataCache.set("C:\\logs\\a.log", new Uint8Array([1, 2]));
    rt4.fileDataCache.set("C:\\logs\\b.log", new Uint8Array([3, 4, 5]));
    const patPtr = rt4.mem.allocateMemory(32);
    const findBuf = rt4.mem.allocateMemory(320);
    rt4.writeCString(patPtr, "C:\\logs\\*.log", 32);
    const hFind = imp4.FindFirstFileA(patPtr, findBuf);
    if (hFind <= 0) throw new Error("FindFirstFileA failed to match cached files");
    const foundNames = [rt4.readCString(findBuf + 44)];
    while (imp4.FindNextFileA(hFind, findBuf) === 1) {
      foundNames.push(rt4.readCString(findBuf + 44));
    }
    imp4.FindClose(hFind);
    if (foundNames.length !== 2 || !foundNames.includes("a.log") || !foundNames.includes("b.log")) {
      throw new Error(`FindFirstFile/Next mismatch: ${foundNames.join(",")}`);
    }

    // MMIO RIFF write + read round-trip
    const wavPath = rt4.mem.allocateMemory(32);
    rt4.writeCString(wavPath, "C:\\test.wav", 32);
    const hMm = imp4.mmioOpenA(wavPath, 0, 0x1000 | 0x0001 /* MMIO_CREATE | MMIO_WRITE */);
    const ckRiff = rt4.mem.allocateMemory(20);
    const ckData = rt4.mem.allocateMemory(20);
    const fourccBuf = rt4.mem.allocateMemory(8);
    rt4.writeCString(fourccBuf, "WAVE", 8);
    dv().setUint32(ckRiff + 8, imp4.mmioStringToFOURCCA(fourccBuf, 0), true);
    imp4.mmioCreateChunk(hMm, ckRiff, 0x0020 /* MMIO_CREATERIFF */);
    rt4.writeCString(fourccBuf, "data", 8);
    dv().setUint32(ckData + 0, imp4.mmioStringToFOURCCA(fourccBuf, 0), true);
    imp4.mmioCreateChunk(hMm, ckData, 0);
    const payloadPtr = rt4.mem.allocateMemory(8);
    rt4.writeCString(payloadPtr, "ABCD", 8);
    imp4.mmioWrite(hMm, payloadPtr, 4);
    imp4.mmioAscend(hMm, ckData, 0);
    imp4.mmioAscend(hMm, ckRiff, 0);
    imp4.mmioClose(hMm, 0);
    const hMmRead = imp4.mmioOpenA(wavPath, 0, 0 /* MMIO_READ */);
    if (imp4.mmioDescend(hMmRead, ckRiff, 0, 0x0020 /* MMIO_FINDRIFF */) !== 0) {
      throw new Error("mmioDescend RIFF/WAVE failed");
    }
    if (imp4.mmioDescend(hMmRead, ckData, ckRiff, 0x0010 /* MMIO_FINDCHUNK */) !== 0) {
      throw new Error("mmioDescend data chunk failed");
    }
    const readMmBuf = rt4.mem.allocateMemory(8);
    new Uint8Array(rt4.memory!.buffer, readMmBuf, 8).fill(0);
    if (imp4.mmioRead(hMmRead, readMmBuf, 4) !== 4 || rt4.readCString(readMmBuf) !== "ABCD") {
      throw new Error("mmioRead payload mismatch");
    }
    imp4.mmioClose(hMmRead, 0);

    // WASI path_* round-trip
    const wasiDir = rt4.mem.allocateMemory(16);
    const wasiFile = rt4.mem.allocateMemory(32);
    const wasiFile2 = rt4.mem.allocateMemory(32);
    const fdOut = rt4.mem.allocateMemory(4);
    const statBuf = rt4.mem.allocateMemory(64);
    const iovPtr = rt4.mem.allocateMemory(8);
    const rwCountPtr = rt4.mem.allocateMemory(4);
    const wDataPtr = rt4.mem.allocateMemory(16);
    rt4.writeCString(wasiDir, "sub", 16);
    rt4.writeCString(wasiFile, "sub/hi.txt", 32);
    rt4.writeCString(wasiFile2, "sub/hi2.txt", 32);
    rt4.writeCString(wDataPtr, "hello", 16);
    if (wasi4.path_create_directory(3, wasiDir, 3) !== 0) throw new Error("WASI path_create_directory failed");
    if (wasi4.path_open(3, 0, wasiFile, 10, 1 | 8 /* CREAT|TRUNC */, 0n, 0n, 0, fdOut) !== 0) {
      throw new Error("WASI path_open create failed");
    }
    const wfd = dv().getUint32(fdOut, true);
    dv().setUint32(iovPtr, wDataPtr, true);
    dv().setUint32(iovPtr + 4, 5, true);
    if (wasi4.fd_write(wfd, iovPtr, 1, rwCountPtr) !== 0 || dv().getUint32(rwCountPtr, true) !== 5) {
      throw new Error("WASI fd_write failed");
    }
    wasi4.fd_close(wfd);
    if (wasi4.path_filestat_get(3, 0, wasiFile, 10, statBuf) !== 0 || dv().getBigUint64(statBuf + 32, true) !== 5n) {
      throw new Error("WASI path_filestat_get size mismatch");
    }
    if (wasi4.path_rename(3, wasiFile, 10, 3, wasiFile2, 11) !== 0) throw new Error("WASI path_rename failed");
    if (wasi4.path_unlink_file(3, wasiFile2, 11) !== 0) throw new Error("WASI path_unlink_file failed");
    if (wasi4.path_remove_directory(3, wasiDir, 3) !== 0) throw new Error("WASI path_remove_directory failed");

    DestroyWindow(w4.hwnd);
    rt4.destroy();
    console.log("✓ Test 16 passed: all Tier 1 & Tier 2 bridge + WASI APIs verified");
  }

  console.log("\nALL WIN32 WASM BRIDGE TESTS (STEPS 1-3) PASSED! ⚡🎉");
  process.exit(0);
}

runWasmTests().catch((err) => {
  console.error("WASM Test Failed:", err);
  process.exit(1);
});
