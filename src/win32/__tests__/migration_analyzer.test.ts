import * as fs from "node:fs";
import * as path from "node:path";
import assert from "node:assert";
import {
  analyzeBinary,
  analyzeSourceText,
  parsePeImports,
  formatMigrationReportText,
} from "../migration_analyzer";
import { StartMigrationAnalyzer } from "../../samples/migration_analyzer_app";
import { kernel, SendMessage, DestroyWindow } from "../kernel.svelte";
import { WM_COMMAND } from "../constants";

// Build a minimal valid PE32 binary with an Import Directory Table (.idata)
function buildSyntheticPe32(imports: Array<{ dll: string; funcs: string[] }>): Uint8Array {
  const buf = new Uint8Array(4096);
  const dv = new DataView(buf.buffer);

  // DOS header
  buf[0] = 0x4d; buf[1] = 0x5a; // "MZ"
  const peOff = 0x80;
  dv.setUint32(0x3c, peOff, true);

  // PE signature + COFF header
  buf[peOff] = 0x50; buf[peOff + 1] = 0x45; // "PE\0\0"
  dv.setUint16(peOff + 4, 0x14c, true); // i386
  dv.setUint16(peOff + 6, 1, true);     // 1 section
  dv.setUint16(peOff + 20, 224, true);  // SizeOfOptionalHeader (PE32)

  // Optional header (PE32)
  const optOff = peOff + 24;
  dv.setUint16(optOff, 0x10b, true); // PE32 magic
  // DataDirectory[1] = Import Table at optOff + 96 + 8
  const idataRva = 0x2000;
  const idataRaw = 0x200;
  dv.setUint32(optOff + 96 + 8, idataRva, true);
  dv.setUint32(optOff + 96 + 12, 0x400, true);

  // Section header ".idata" at optOff + 224
  const secOff = optOff + 224;
  buf.set(new TextEncoder().encode(".idata"), secOff);
  dv.setUint32(secOff + 8, 0x1000, true);    // VirtualSize
  dv.setUint32(secOff + 12, idataRva, true); // VirtualAddress
  dv.setUint32(secOff + 16, 0x800, true);    // SizeOfRawData
  dv.setUint32(secOff + 20, idataRaw, true); // PointerToRawData

  // Lay out descriptors at idataRaw, thunks & strings after descriptors
  let cur = idataRaw + (imports.length + 1) * 20;
  const writeStr = (s: string): number => {
    const rva = idataRva + (cur - idataRaw);
    const bytes = new TextEncoder().encode(s);
    buf.set(bytes, cur);
    cur += bytes.length + 1;
    cur = (cur + 3) & ~3;
    return rva;
  };

  imports.forEach((imp, idx) => {
    const desc = idataRaw + idx * 20;
    const dllRva = writeStr(imp.dll);
    const thunkRaw = cur;
    const thunkRva = idataRva + (thunkRaw - idataRaw);
    cur += (imp.funcs.length + 1) * 4;

    imp.funcs.forEach((fn, fi) => {
      const hintOff = cur;
      const hintRva = idataRva + (hintOff - idataRaw);
      dv.setUint16(hintOff, fi, true);
      const fnBytes = new TextEncoder().encode(fn);
      buf.set(fnBytes, hintOff + 2);
      cur += 2 + fnBytes.length + 1;
      cur = (cur + 3) & ~3;
      dv.setUint32(thunkRaw + fi * 4, hintRva, true);
    });

    dv.setUint32(desc + 0, thunkRva, true);  // OriginalFirstThunk
    dv.setUint32(desc + 12, dllRva, true);   // Name
    dv.setUint32(desc + 16, thunkRva, true); // FirstThunk
  });

  return buf;
}

async function runMigrationAnalyzerTests() {
  console.log("Starting Win32 / MFC Migration Readiness Analyzer Tests...\n");

  // Test 1: C++/MFC source code analysis (supported + JSPI + missing + MFC classes)
  const sampleCpp = `
    #include <afxwin.h>
    class CClaimDlg : public CDialog {
      CRecordset m_rs;
      void Run() {
        CreateWindowExA(...);
        MessageBoxA(hWnd, "Confirm?", "ERP", MB_YESNO);
        SQLExecDirectA(hStmt, "SELECT * FROM orders", SQL_NTS);
        CreateProcessA("legacy.exe", ...);
      }
    };
  `;
  const srcReport = analyzeSourceText(sampleCpp, "ClaimDlg.cpp");
  assert.strictEqual(srcReport.kind, "source");
  assert.ok(srcReport.supported.some((s) => s.name === "CreateWindowExA"));
  assert.ok(srcReport.jspiRecommended.some((s) => s.name === "MessageBoxA"));
  assert.ok(srcReport.jspiRecommended.some((s) => s.name === "SQLExecDirectA"));
  assert.ok(srcReport.missing.some((s) => s.name === "CreateProcessA"));
  assert.ok(srcReport.mfcMissing.includes("CDialog"));
  assert.ok(srcReport.mfcMissing.includes("CRecordset"));
  assert.ok(srcReport.stubHeader.includes('WIN32_IMPORT("CreateProcessA")'));
  assert.ok(formatMigrationReportText(srcReport).includes("Readiness Score"));
  console.log(`✓ C++/MFC source analysis verified (score: ${srcReport.readinessScore}%, JSPI: ${srcReport.jspiRecommended.length}, missing: ${srcReport.missing.length})`);

  // Test 2: .rc resource script analysis
  const rcText = fs.readFileSync(
    path.resolve(process.cwd(), "examples/northwind_erp_wasm/northwind.rc"),
    "utf-8"
  );
  const rcReport = analyzeSourceText(rcText, "northwind.rc");
  assert.strictEqual(rcReport.kind, "rc");
  assert.strictEqual(rcReport.rcSummary?.dialogs, 1);
  assert.strictEqual(rcReport.rcSummary?.menus, 1);
  assert.ok(rcReport.rcSummary?.controls.includes("EDITTEXT"));
  assert.strictEqual(rcReport.readinessScore, 100);
  console.log("✓ .rc resource analysis verified (1 dialog, 1 menu, 100% ready)");

  // Test 3: Compiled WASM binary analysis
  const erpBytes = new Uint8Array(
    fs.readFileSync(path.resolve(process.cwd(), "public/wasm/northwind_erp.wasm"))
  );
  const wasmReport = analyzeBinary(erpBytes, "northwind_erp.wasm");
  assert.strictEqual(wasmReport.kind, "wasm");
  assert.strictEqual(wasmReport.readinessScore, 100, `Missing imports in northwind_erp.wasm: ${JSON.stringify(wasmReport.missing)}`);
  assert.ok(wasmReport.jspiRecommended.length >= 3, "Expected JSPI calls detected in northwind_erp.wasm");
  console.log(`✓ WASM binary analysis verified (${wasmReport.totalSymbols} imports, ${wasmReport.readinessScore}% ready, ${wasmReport.jspiRecommended.length} JSPI calls)`);

  // Test 4: Windows PE32 .exe Import Directory Table parser
  const peBytes = buildSyntheticPe32([
    { dll: "USER32.dll", funcs: ["CreateWindowExA", "MessageBoxA"] },
    { dll: "ODBC32.dll", funcs: ["SQLExecDirectA"] },
    { dll: "KERNEL32.dll", funcs: ["CreateProcessA"] },
  ]);
  const parsedPe = parsePeImports(peBytes);
  assert.strictEqual(parsedPe.length, 4, `Expected 4 PE imports, got ${parsedPe.length}`);
  const peReport = analyzeBinary(peBytes, "legacy_erp.exe");
  assert.strictEqual(peReport.kind, "pe");
  assert.strictEqual(peReport.readinessScore, 75, `Expected 75% PE score, got ${peReport.readinessScore}%`);
  assert.strictEqual(peReport.missing.length, 1);
  assert.strictEqual(peReport.missing[0].name, "CreateProcessA");
  assert.strictEqual(peReport.missing[0].subsystem, "Kernel32");
  console.log("✓ PE32 .exe Import Table parser verified (4 imports across 3 DLLs, 75% ready)");

  // Test 5: In-browser Win32 Migration Analyzer app
  const hwnd = StartMigrationAnalyzer(100, 40);
  assert.ok(hwnd, "StartMigrationAnalyzer must create window");
  SendMessage(hwnd, WM_COMMAND, 8101 /* IDC_BTN_PRESET_ERP */, 0);
  SendMessage(hwnd, WM_COMMAND, 8105 /* IDC_BTN_SHOW_STUBS */, 0);
  DestroyWindow(hwnd);
  console.log("✓ In-browser Win32 Migration Readiness Analyzer UI verified");

  console.log("\nALL MIGRATION READINESS ANALYZER TESTS PASSED! 📊⚡🎉\n");
  process.exit(0);
}

runMigrationAnalyzerTests().catch((err) => {
  console.error("Migration Analyzer Test Failed:", err);
  process.exit(1);
});
