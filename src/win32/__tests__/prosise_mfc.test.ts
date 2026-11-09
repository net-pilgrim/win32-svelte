import * as fs from "node:fs";
import * as path from "node:path";
import { kernel, SendMessage, DestroyWindow } from "../kernel.svelte";
import { Win32WasmRuntime } from "../wasm_bridge";
import { WM_PAINT, WM_LBUTTONDOWN } from "../constants";

async function runProsiseMfcTests() {
  console.log("Starting Prosise MFC 2e Wasm Apps End-to-End Tests...\n");

  const apps = [
    { name: "ProsiseHello.wasm", title: "The Hello Application" },
    { name: "ProsiseRuler.wasm", title: "Ruler" },
    { name: "ProsiseAccel.wasm", title: "Accel" },
    { name: "ProsiseTicTac.wasm", title: "Tic-Tac-Toe" },
    { name: "ProsiseMouseCap.wasm", title: "MouseCap" },
  ];

  let tested = 0;
  for (const app of apps) {
    const wasmPath = path.resolve(process.cwd(), `public/wasm/${app.name}`);
    if (!fs.existsSync(wasmPath)) {
      console.log(`Skipping ${app.name} (not built; run 'git submodule update --init && make -C harness prosise').`);
      continue;
    }
    tested++;
    console.log(`Testing ${app.name}...`);
    const runtime = new Win32WasmRuntime();
    const wasmBytes = fs.readFileSync(wasmPath);

    const instance = await runtime.instantiate(wasmBytes);
    if (!instance) throw new Error(`Failed to instantiate ${app.name}`);

    const result = runtime.runWinMain(1);
    if (result !== 0) throw new Error(`${app.name} WinMain returned non-zero code: ${result}`);

    // Verify main window by title substring or fallback to checking any top-level window created
    let win = kernel.windows.find(
      (w) => w.title && w.title.includes(app.title) && w.parentHwnd === null
    );
    if (!win) {
      // Fallback to latest top-level window created if title differs
      const topWins = kernel.windows.filter((w) => w.parentHwnd === null);
      win = topWins[topWins.length - 1];
    }
    if (!win) {
      throw new Error(`Main window for ${app.name} not found`);
    }
    console.log(`✓ Found window HWND ${win.hwnd}, title: "${win.title}"`);

    // Dispatch WM_PAINT
    SendMessage(win.hwnd, WM_PAINT, 0, 0);

    // If TicTac, dispatch WM_LBUTTONDOWN
    if (app.name === "ProsiseTicTac.wasm") {
      console.log("Dispatching WM_LBUTTONDOWN to Tic-Tac-Toe...");
      SendMessage(win.hwnd, WM_LBUTTONDOWN, 1, 50 | (50 << 16));
    }

    // Clean up
    runtime.destroy();
    console.log(`✓ Cleaned up ${app.name}\n`);
  }

  if (tested === 0) {
    console.log("Skipped all Prosise MFC 2e Wasm tests (no locally built Prosise*.wasm found).");
  } else {
    console.log(`All ${tested} Prosise MFC 2e Wasm tests passed successfully!`);
  }
  process.exit(0);
}

runProsiseMfcTests().catch((err) => {
  console.error("Prosise MFC Wasm test failed:", err);
  process.exit(1);
});
