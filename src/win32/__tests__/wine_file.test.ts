import fs from "node:fs";
import assert from "node:assert";
import { Win32WasmRuntime } from "../wasm_bridge";
import { kernel, SendMessage } from "../kernel.svelte";
import { RegisterWindowCanvas } from "../gdi";
import winefileResources from "../../resources/winefile_rc";

const ID_WINDOW_NEW = 0xe130;

function collectPaintedTexts(hwnd: number, width: number, height: number): Array<{ x: number; y: number; txt: string }> {
  const ops: Array<{ x: number; y: number; txt: string }> = [];
  const mockCtx: any = {
    save() {},
    restore() {},
    beginPath() {},
    closePath() {},
    moveTo() {},
    lineTo() {},
    stroke() {},
    fill() {},
    rect() {},
    clip() {},
    fillRect() {},
    strokeRect() {},
    fillText(txt: string, x: number, y: number) {
      ops.push({ x, y, txt });
    },
    measureText(txt: string) {
      return { width: (txt || "").length * 7 };
    },
  };
  RegisterWindowCanvas(hwnd, { width, height, getContext: () => mockCtx } as any);
  SendMessage(hwnd, 0x000f /* WM_PAINT */, 0, 0);
  return ops;
}

async function testWineFile() {
  console.log("=== Testing Upstream Wine File Manager (winefile) in win32-svelte WASM Runtime ===");

  const wasmPath = ["harness/wine/build/winefile.wasm", "public/wasm-demo/winefile.wasm"].find((p) =>
    fs.existsSync(p)
  );
  if (!wasmPath) {
    throw new Error("WASM binary not found for Wine File Manager (run 'make -C harness wine').");
  }

  const wasmBuf = fs.readFileSync(wasmPath);
  console.log(`Loaded ${wasmPath} (${wasmBuf.length} bytes)`);

  const runtime = new Win32WasmRuntime({ resourceBundle: winefileResources });
  await runtime.instantiate(wasmBuf);
  assert(runtime.vfsDirCache.has("c:\\"), "Expected VFS C:\\ directory cache to be populated");
  console.log(`✓ Instantiated winefile.wasm with zero missing imports and synced ${runtime.vfsDirCache.size} VFS directories`);

  const exitCode = runtime.runWinMain(5);
  assert.strictEqual(exitCode, 0, `Expected WinMain to return 0, got ${exitCode}`);

  const frameWin = kernel.windows.find((w) => w.className === "WFS_Frame");
  const mdiClient = kernel.windows.find((w) => w.className.toUpperCase() === "MDICLIENT");
  const mdiChild = kernel.windows.find((w) => w.className === "WFS_Tree");
  const leftPane = kernel.windows.find((w) => w.className.toUpperCase() === "LISTBOX" && w.menuId === 3);
  const rightPane = kernel.windows.find((w) => w.className.toUpperCase() === "LISTBOX" && w.menuId === 6);

  assert(frameWin, "Main WFS_Frame window not created");
  assert(mdiClient, "MDICLIENT window not created");
  assert(mdiChild && mdiChild.parentHwnd === mdiClient.hwnd, "WFS_Tree MDI child not created inside MDICLIENT");
  assert(leftPane && rightPane, "Left tree and right file ListBox panes not created");
  assert(frameWin.title.includes("Wine File Manager"), `Unexpected frame title: ${frameWin.title}`);
  console.log(`✓ Created MDI frame '${frameWin.title}' -> MDICLIENT -> WFS_Tree (${mdiChild.width}x${mdiChild.height})`);

  // Verify IDM_WINEFILE menu attached
  assert(frameWin.hMenu, "IDM_WINEFILE menu not attached");
  const menuRec = kernel.GetMenuRecord(frameWin.hMenu);
  assert(menuRec, "Frame menu record missing");
  const topMenus = menuRec.items.map((i) => i.text);
  assert(topMenus.includes("&File") && topMenus.includes("&Window") && topMenus.includes("&View"), `Unexpected menus: ${JSON.stringify(topMenus)}`);
  console.log(`✓ Attached IDM_WINEFILE: ${topMenus.join(", ")}`);

  // Paint left tree & right file list via owner-draw WM_PAINT -> WM_DRAWITEM
  const leftOps = collectPaintedTexts(leftPane.hwnd, leftPane.width, leftPane.height);
  const rightOps = collectPaintedTexts(rightPane.hwnd, rightPane.width, rightPane.height);
  const leftTexts = leftOps.map((o) => o.txt);
  const rightTexts = rightOps.map((o) => o.txt);

  assert(leftTexts.some((t) => t.includes("C:\\") && t.includes("FAT32")), `Missing root label in left tree: ${JSON.stringify(leftTexts)}`);
  assert(leftTexts.includes("My Documents") && leftTexts.includes("lua"), `Missing VFS folders in left tree: ${JSON.stringify(leftTexts)}`);
  assert(rightTexts.includes("My Documents") && rightTexts.includes("lua") && rightTexts.includes("wasm-demo"), `Missing VFS entries in right pane: ${JSON.stringify(rightTexts)}`);
  // Verify compact row spacing (DEFAULT_GUI_FONT ~16px, not uninitialized stack garbage)
  const uniqueYs = [...new Set(leftOps.map((o) => o.y))].sort((a, b) => a - b);
  assert(uniqueYs.length >= 4 && uniqueYs[1] - uniqueYs[0] <= 24, `Unexpected row height spacing: ${JSON.stringify(uniqueYs)}`);
  console.log(`✓ Painted left tree (${leftTexts.length} labels, row height ${uniqueYs[1] - uniqueYs[0]}px) & right file pane (${rightTexts.length} texts)`);

  // Verify pure-Svelte owner-draw rows, SysHeader32 columns, and ToolbarWindow32 buttons (no canvas required)
  assert(!leftPane.customProps?.hasCanvas && !rightPane.customProps?.hasCanvas, "Owner-draw LISTBOX panes should render via Svelte DOM, not canvas");
  const leftOdRows = leftPane.controlState?.ownerDrawRows ?? [];
  const rightOdRows = rightPane.controlState?.ownerDrawRows ?? [];
  assert(leftOdRows.length >= 4 && leftOdRows.some((r) => r.icons.length > 0 && r.texts.some((t) => t.text === "My Documents")), "Expected Svelte ownerDrawRows on left pane");
  assert(rightOdRows.length >= 3 && rightOdRows.some((r) => r.texts.some((t) => t.text === "My Documents")), "Expected Svelte ownerDrawRows on right pane");
  const headers = kernel.windows.filter((w) => w.className.toUpperCase() === "SYSHEADER32");
  assert(headers.length === 2 && headers.every((h) => (h.controlState?.headerColumns ?? []).some((c) => c.text === "Name")), "Expected SysHeader32 Name columns");
  const toolbars = kernel.windows.filter((w) => w.parentHwnd === frameWin.hwnd && w.className.toUpperCase() === "TOOLBARWINDOW32");
  assert(toolbars.length === 2 && toolbars.some((t) => (t.controlState?.toolbarButtons ?? []).some((b) => b.text === "C:\\")), "Expected ToolbarWindow32 drivebar with C:\\ button");
  console.log(`✓ Verified pure-Svelte panes (${leftOdRows.length} left / ${rightOdRows.length} right rows), 2 SysHeader32 headers, and 2 ToolbarWindow32 bars`);

  // Simulate clicking "My Documents" in left tree -> verify selection highlight & right pane update
  const myDocsIdx = leftOdRows.findIndex((r) => r.texts.some((t) => t.text === "My Documents"));
  assert(myDocsIdx >= 0, "Could not locate My Documents row in left pane");
  kernel.activeHwnd = leftPane.hwnd;
  leftPane.controlState!.selectedIndex = myDocsIdx;
  SendMessage(leftPane.parentHwnd!, 0x0111 /* WM_COMMAND */, (1 /* LBN_SELCHANGE */ << 16) | 3, leftPane.hwnd);
  SendMessage(leftPane.hwnd, 0x000f /* WM_PAINT */, 0, 0);
  SendMessage(rightPane.hwnd, 0x000f /* WM_PAINT */, 0, 0);
  const selectedRow = leftPane.controlState?.ownerDrawRows?.[myDocsIdx];
  assert(selectedRow?.selected && selectedRow.bgColor === "rgb(0,0,128)", `Expected navy selection highlight, got ${JSON.stringify(selectedRow)}`);
  const updatedRightTexts = (rightPane.controlState?.ownerDrawRows ?? []).flatMap((r) => r.texts.map((t) => t.text));
  assert(updatedRightTexts.includes("Welcome.txt"), `Expected Welcome.txt after selecting My Documents, got ${JSON.stringify(updatedRightTexts)}`);
  console.log("✓ Clicking My Documents in left tree highlighted row in navy and navigated right pane to Welcome.txt");

  // Open a second MDI child window via Window -> New Window (ID_WINDOW_NEW)
  SendMessage(frameWin.hwnd, 0x0111 /* WM_COMMAND */, ID_WINDOW_NEW, 0);
  const mdiChildren = kernel.windows.filter((w) => w.className === "WFS_Tree");
  assert.strictEqual(mdiChildren.length, 2, `Expected 2 MDI child windows after ID_WINDOW_NEW, got ${mdiChildren.length}`);
  console.log("✓ Window -> New Window (ID_WINDOW_NEW) spawned second live MDI child");

  // Clean close
  SendMessage(frameWin.hwnd, 0x0010 /* WM_CLOSE */, 0, 0);
  runtime.destroy();
  console.log("\n🎉 ALL WINE FILE MANAGER TESTS PASSED SUCCESSFULLY! 📂✨\n");
}

testWineFile()
  .then(() => process.exit(0))
  .catch((err) => {
    console.error("Test failed:", err);
    process.exit(1);
  });
