import fs from "node:fs";
import assert from "node:assert";
import { Win32WasmRuntime } from "../wasm_bridge";
import { kernel, SendMessage } from "../kernel.svelte";
import { RegisterWindowCanvas } from "../gdi";
import frhedResources from "../../resources/frhed_rc";

const IDM_SAVE = 225;
const IDM_EDIT_UNDO = 425;

function collectPaintedLines(hwnd: number, width: number, height: number): string[] {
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
      return { width: (txt || "").length * 8 };
    },
  };
  RegisterWindowCanvas(hwnd, { width, height, getContext: () => mockCtx } as any);
  SendMessage(hwnd, 0x000f /* WM_PAINT */, 0, 0);

  const byY = new Map<number, Array<{ x: number; txt: string }>>();
  for (const op of ops) {
    if (!byY.has(op.y)) byY.set(op.y, []);
    byY.get(op.y)!.push({ x: op.x, txt: op.txt });
  }
  return [...byY.entries()]
    .sort((a, b) => a[0] - b[0])
    .map(([, parts]) => parts.sort((a, b) => a.x - b.x).map((p) => p.txt).join(""));
}

async function testFrhedWasm() {
  console.log("=== Testing Upstream Frhed (WinMerge/frhed) in win32-svelte WASM Runtime ===");

  const wasmPath = ["harness/frhed/build/frhed.wasm", "public/wasm-demo/frhed.wasm"].find((p) =>
    fs.existsSync(p)
  );
  if (!wasmPath) {
    throw new Error("WASM binary not found for Frhed (run 'make -C harness frhed').");
  }

  const wasmBuf = fs.readFileSync(wasmPath);
  console.log(`Loaded ${wasmPath} (${wasmBuf.length} bytes)`);

  const runtime = new Win32WasmRuntime({ resourceBundle: frhedResources });
  const seed = new TextEncoder().encode("HELLO-FRHED-WASM!0123456789ABCDEF");
  runtime.fileDataCache.set("C:\\sample.bin", new Uint8Array(seed));

  await runtime.instantiate(wasmBuf);
  console.log("✓ Instantiated upstream frhed.wasm with zero missing Win32 imports");

  const cmdPtr = runtime.mem.allocateMemory(64);
  runtime.writeCString(cmdPtr, "C:\\sample.bin", 64);
  const exitCode = ((runtime as any).instance.exports.WinMain as Function)(1, 0, cmdPtr, 5);
  assert.strictEqual(exitCode, 0, `Expected WinMain to return 0, got ${exitCode}`);

  const mainWin = kernel.windows.find((w) => w.className === "frhed wndclass");
  const hexWin = kernel.windows.find((w) => w.className.toLowerCase() === "heksedit");
  const toolbarWin = kernel.windows.find((w) => w.className === "ToolbarWindow32");
  const statusWin = kernel.windows.find((w) => w.className === "msctls_statusbar32");

  assert(mainWin, "Main Frhed window was not created");
  assert(hexWin, "heksedit child control was not created");
  assert(toolbarWin, "ToolbarWindow32 child control was not created");
  assert(statusWin, "msctls_statusbar32 child control was not created");
  assert(mainWin.title.includes("sample.bin") && mainWin.title.includes("Frhed"), `Unexpected title: ${mainWin.title}`);
  assert(hexWin.width >= 500 && hexWin.height >= 250, `heksedit size too small: ${hexWin.width}x${hexWin.height}`);
  console.log(`✓ Created main window '${mainWin.title}' + heksedit (${hexWin.width}x${hexWin.height}), toolbar, statusbar`);

  assert(mainWin.hMenu, "IDR_MAINMENU was not attached to main window");
  const menuRecord = kernel.GetMenuRecord(mainWin.hMenu);
  assert(menuRecord, "Main menu record missing");
  const topMenus = menuRecord.items.map((i) => i.text);
  assert(topMenus.includes("&File") && topMenus.includes("&Edit") && topMenus.includes("&View"), `Unexpected menus: ${JSON.stringify(topMenus)}`);
  console.log(`✓ Attached IDR_MAINMENU: ${topMenus.join(", ")}`);

  // Initial hex + ASCII dump
  const lines0 = collectPaintedLines(hexWin.hwnd, hexWin.width, hexWin.height);
  assert(lines0.length >= 2, `Expected at least 2 painted hex lines, got ${lines0.length}`);
  assert(lines0[0].includes("48 45 4c 4c 4f") && lines0[0].includes("HELLO-FRHED-WASM"), `Unexpected hex line 0: ${lines0[0]}`);
  console.log(`✓ Painted full-width hex dump (${lines0.length} lines): ${lines0[0]}`);

  // Live hex edit: overwrite byte 0 (0x48 'H' -> 0x5a 'Z')
  SendMessage(hexWin.hwnd, 0x0102 /* WM_CHAR */, "5".charCodeAt(0), 0);
  SendMessage(hexWin.hwnd, 0x0102 /* WM_CHAR */, "a".charCodeAt(0), 0);
  const linesEdited = collectPaintedLines(hexWin.hwnd, hexWin.width, hexWin.height);
  assert(linesEdited[0].includes("5a 45 4c 4c 4f") && linesEdited[0].includes("ZELLO-FRHED-WASM"), `Hex edit did not take effect: ${linesEdited[0]}`);
  console.log("✓ Live hex editing mutated byte 0: 48 ('H') -> 5a ('Z')");

  // Frhed records each hex nibble as its own undo step: 5a ('Z') -> 58 ('X') -> 48 ('H')
  SendMessage(mainWin.hwnd, 0x0111 /* WM_COMMAND */, IDM_EDIT_UNDO, 0);
  const linesUndo1 = collectPaintedLines(hexWin.hwnd, hexWin.width, hexWin.height);
  assert(linesUndo1[0].includes("58 45 4c 4c 4f") && linesUndo1[0].includes("XELLO-FRHED-WASM"), `First undo did not restore nibble 1: ${linesUndo1[0]}`);
  SendMessage(mainWin.hwnd, 0x0111 /* WM_COMMAND */, IDM_EDIT_UNDO, 0);
  const linesUndone = collectPaintedLines(hexWin.hwnd, hexWin.width, hexWin.height);
  assert(linesUndone[0].includes("48 45 4c 4c 4f") && linesUndone[0].includes("HELLO-FRHED-WASM"), `Second undo did not restore byte 0: ${linesUndone[0]}`);
  console.log("✓ Undo (IDM_EDIT_UNDO x2) restored both nibbles: 5a -> 58 -> 48");

  // Edit again and save back to VFS cache
  SendMessage(hexWin.hwnd, 0x0102 /* WM_CHAR */, "5".charCodeAt(0), 0);
  SendMessage(hexWin.hwnd, 0x0102 /* WM_CHAR */, "a".charCodeAt(0), 0);
  SendMessage(mainWin.hwnd, 0x0111 /* WM_COMMAND */, IDM_SAVE, 0);
  const saved = runtime.fileDataCache.get("C:\\sample.bin");
  assert(saved && saved[0] === 0x5a && saved[1] === 0x45, `Expected saved byte 0 to be 0x5a, got ${saved?.[0]}`);
  assert.strictEqual(saved.length, seed.length, `Expected saved length ${seed.length}, got ${saved.length}`);
  console.log(`✓ Save (IDM_SAVE) persisted modified ${saved.length}-byte binary back to VFS`);

  // Clean close
  SendMessage(mainWin.hwnd, 0x0010 /* WM_CLOSE */, 0, 0);
  runtime.destroy();
  console.log("\n🎉 ALL FRHED WASM TESTS PASSED SUCCESSFULLY! 🔢✨\n");
}

testFrhedWasm()
  .then(() => process.exit(0))
  .catch((err) => {
    console.error("Test failed:", err);
    process.exit(1);
  });
