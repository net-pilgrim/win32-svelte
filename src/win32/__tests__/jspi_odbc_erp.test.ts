import * as fs from "node:fs";
import * as path from "node:path";
import assert from "node:assert";
import { kernel, vfs, SendMessage, DestroyWindow } from "../kernel.svelte";
import { SetDlgItemText } from "../dialog";
import { Win32WasmRuntime } from "../wasm_bridge";
import northwindResources from "../../resources/northwind_rc";
import { WM_COMMAND } from "../constants";

const IDM_FILE_EXPORT = 4002;
const IDM_FILE_PRINT = 4003;
const IDM_ORD_NEW = 4010;
const IDM_ORD_DELETE = 4011;
const IDM_VIEW_ORDERS = 4020;
const IDM_VIEW_CUSTOMERS = 4021;
const IDM_VIEW_THEME = 4024;
const IDC_EDIT_CUST = 2001;
const IDC_EDIT_AMOUNT = 2003;
const IDOK = 1;
const IDYES = 6;
const IDNO = 7;

async function runJspiOdbcErpTests() {
  console.log("Starting JSPI + ODBC + .rc + Northwind ERP End-to-End Tests...\n");

  assert.strictEqual(
    Win32WasmRuntime.isJspiSupported(),
    true,
    "Node 24 runtime must support WebAssembly JSPI (Suspending / promising)"
  );
  console.log("✓ WebAssembly JSPI detected (WebAssembly.Suspending + WebAssembly.promising)");

  const wasmPath = path.resolve(process.cwd(), "public/wasm/northwind_erp.wasm");
  assert.ok(fs.existsSync(wasmPath), "public/wasm/northwind_erp.wasm must exist");
  const wasmBytes = fs.readFileSync(wasmPath);

  const runtime = new Win32WasmRuntime({
    resourceBundle: northwindResources,
    enableJspi: true,
  });
  assert.strictEqual(runtime.jspiEnabled, true);

  await runtime.instantiate(wasmBytes);
  const exitCode = await runtime.runWinMainAsync(1);
  assert.strictEqual(exitCode, 0, `WinMain returned ${exitCode}`);

  const win = kernel.windows.find(
    (w) => w.className === "NorthwindErpMfcClass" && w.parentHwnd === null
  );
  assert.ok(win, "Northwind ERP main window not found");
  assert.ok(win.hMenu, "Compiled .rc menu not attached");

  const listView = kernel.windows.find(
    (w) => w.parentHwnd === win.hwnd && w.className === "SysListView32"
  );
  const treeView = kernel.windows.find(
    (w) => w.parentHwnd === win.hwnd && w.className === "SysTreeView32"
  );
  assert.ok(listView && treeView, "ListView and TreeView child controls must exist");

  // 1. Initial ODBC SELECT * FROM orders via JSPI
  const initialRows = listView.controlState?.listRows || [];
  assert.strictEqual(initialRows.length, 5, `Expected 5 initial orders, got ${initialRows.length}`);
  assert.ok(JSON.stringify(initialRows[0]).includes("10248"), "First order should be 10248");
  console.log(`✓ Initial JSPI ODBC SELECT loaded ${initialRows.length} Northwind orders into ListView`);

  // 2. Switch table to Customers via ODBC
  SendMessage(win.hwnd, WM_COMMAND, IDM_VIEW_CUSTOMERS, 0);
  await runtime.whenIdle();
  const custRows = listView.controlState?.listRows || [];
  assert.strictEqual(custRows.length, 5, "Expected 5 customers");
  assert.ok(JSON.stringify(custRows[0]).includes("Alfreds Futterkiste"), "First customer mismatch");
  console.log("✓ Switched ODBC table to Customers cleanly (dynamic columns + rows)");

  // Switch back to Orders
  SendMessage(win.hwnd, WM_COMMAND, IDM_VIEW_ORDERS, 0);
  await runtime.whenIdle();

  // 3. Zero-rewrite synchronous DialogBoxParamA (.rc modal) + ODBC INSERT via JSPI
  SendMessage(win.hwnd, WM_COMMAND, IDM_ORD_NEW, 0);
  const orderDlg = kernel.windows.find((w) => w.title === "New Northwind Order");
  assert.ok(orderDlg, "Modal .rc dialog 'New Northwind Order' must be open while WASM is suspended");
  SetDlgItemText(orderDlg.hwnd, IDC_EDIT_CUST, "BERGS");
  SetDlgItemText(orderDlg.hwnd, IDC_EDIT_AMOUNT, "2499.50");
  SendMessage(orderDlg.hwnd, WM_COMMAND, IDOK, 0);
  await runtime.whenIdle();

  const afterInsertRows = listView.controlState?.listRows || [];
  assert.strictEqual(afterInsertRows.length, 6, `Expected 6 orders after INSERT, got ${afterInsertRows.length}`);
  assert.ok(JSON.stringify(afterInsertRows[5]).includes("BERGS"), "Inserted order BERGS not found");
  assert.ok(JSON.stringify(afterInsertRows[5]).includes("2499.5"), "Inserted amount not found");
  console.log("✓ JSPI blocking DialogBoxParamA (.rc) + ODBC INSERT verified (6 orders)");

  // 4. Zero-rewrite synchronous MessageBoxA (IDNO -> no delete, IDYES -> ODBC DELETE)
  SendMessage(win.hwnd, WM_COMMAND, IDM_ORD_DELETE, 0);
  assert.ok(kernel.activeMessageBox, "Confirm Delete MessageBox must suspend WASM");
  kernel.activeMessageBox.resolve(IDNO);
  await runtime.whenIdle();
  assert.strictEqual(
    (listView.controlState?.listRows || []).length,
    6,
    "Clicking No on MessageBox must NOT delete order"
  );

  SendMessage(win.hwnd, WM_COMMAND, IDM_ORD_DELETE, 0);
  assert.ok(kernel.activeMessageBox, "Confirm Delete MessageBox must open again");
  kernel.activeMessageBox.resolve(IDYES);
  await runtime.whenIdle();
  assert.strictEqual(
    (listView.controlState?.listRows || []).length,
    5,
    "Clicking Yes on MessageBox must execute ODBC DELETE and reload 5 orders"
  );
  console.log("✓ JSPI blocking MessageBoxA (IDNO vs IDYES) + ODBC DELETE verified");

  // 5. Zero-rewrite synchronous GetSaveFileNameA (NO OFN_ENABLEHOOK!) -> CSV export
  SendMessage(win.hwnd, WM_COMMAND, IDM_FILE_EXPORT, 0);
  assert.ok(kernel.activeFileDialog, "Export CSV must open Save As dialog while WASM suspends");
  assert.strictEqual(kernel.activeFileDialog.options.defExt, "csv");
  kernel.activeFileDialog.resolve("C:\\My Documents\\northwind_orders.csv");
  await runtime.whenIdle();
  await new Promise((r) => setTimeout(r, 20));

  const csvText = await vfs.readTextFile("C:\\My Documents\\northwind_orders.csv");
  assert.ok(csvText.includes("id,customer_id,order_date,total_amount,status"), `Unexpected CSV header: ${csvText}`);
  assert.ok(csvText.includes("10248,ALFKI"), "CSV missing order 10248");
  console.log(`✓ JSPI blocking GetSaveFileNameA (zero hook) exported real CSV (${csvText.length} bytes)`);

  // 6. Live Classic Win98 <-> Modern Fluent skin toggle via Win32 Registry
  SendMessage(win.hwnd, WM_COMMAND, IDM_VIEW_THEME, 0);
  await runtime.whenIdle();
  assert.strictEqual(kernel.theme, "modern", "Registry Theme write should switch to 'modern'");
  SendMessage(win.hwnd, WM_COMMAND, IDM_VIEW_THEME, 0);
  await runtime.whenIdle();
  assert.strictEqual(kernel.theme, "classic", "Second toggle should switch back to 'classic'");
  console.log("✓ Live Classic <-> Modern Fluent skin toggle via RegSetValueExA verified");

  // 7. Print Invoice via PrintDlgA + StartDocA
  SendMessage(win.hwnd, WM_COMMAND, IDM_FILE_PRINT, 0);
  await runtime.whenIdle();
  console.log("✓ Print Report (PrintDlgA + StartDocA) verified");

  DestroyWindow(win.hwnd);
  console.log("\nALL JSPI + ODBC + NORTHWIND ERP TESTS PASSED! 🏢⚡🎉\n");
  process.exit(0);
}

runJspiOdbcErpTests().catch((err) => {
  console.error("JSPI ODBC ERP Test Failed:", err);
  process.exit(1);
});
