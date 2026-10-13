import { kernel, SendMessage } from "../kernel.svelte";
import { parseVBForm, TWIPS_PER_PIXEL } from "../vb6/form_parser";
import { transpileVB6ToJS } from "../vb6/transpiler";
import * as runtime from "../vb6/runtime";
import { LoadVBForm } from "../vb6/form_window";
import { SAMPLE_VB6_FRM } from "../../samples/vb6_demo";
import { WM_COMMAND, BN_CLICKED } from "../constants";

async function runVB6Tests() {
  console.log("Starting Win32 VB6 Source-to-Web Migration Tests...\n");

  // Test 1: VB6 .FRM Parser
  console.log("Test 1: Parsing VB6 .FRM form layout...");
  const formDef = parseVBForm(SAMPLE_VB6_FRM);
  if (formDef.name !== "frmVB6Demo") {
    throw new Error(`Expected form name 'frmVB6Demo', got '${formDef.name}'`);
  }
  if (formDef.properties.Caption !== "VB6 Counter & Text Utility") {
    throw new Error(`Caption mismatch: ${formDef.properties.Caption}`);
  }
  if (formDef.controls.length !== 7) {
    throw new Error(`Expected 7 controls, got ${formDef.controls.length}`);
  }

  const txtNum = formDef.controls.find((c) => c.name === "txtNumber");
  if (!txtNum || txtNum.type !== "VB.TextBox") {
    throw new Error("Missing txtNumber control definition");
  }
  const expectedWidthPx = Math.round(2000 / TWIPS_PER_PIXEL);
  const actualWidthPx = Math.round(txtNum.properties.Width / TWIPS_PER_PIXEL);
  if (actualWidthPx !== expectedWidthPx) {
    throw new Error(`Expected width ${expectedWidthPx}px, got ${actualWidthPx}px`);
  }
  console.log("✓ Form properties, control hierarchy, and twips-to-pixel conversions verified");

  // Test 2: Handwritten Line-by-Line Transpiler
  console.log("Test 2: Transpiling VB6 syntax into JavaScript...");
  const sampleCode = `
Private Sub cmdTest_Click()
    Dim counter As Long
    counter = 10
    If counter > 5 And Not counter = 0 Then
        counter = counter + 1
    Else
        counter = 0
    End If
    For i = 1 To 3 Step 1
        counter = counter & "1"
    Next i
End Sub
`;
  const transpiled = transpileVB6ToJS(sampleCode);
  if (!transpiled.includes("async function cmdTest_Click() {")) {
    throw new Error("Transpiled output missing async function definition");
  }
  if (!transpiled.includes("let counter;")) {
    throw new Error("Dim statement not correctly transpiled to 'let'");
  }
  if (!transpiled.includes("if (counter > 5 && !counter === 0) {")) {
    throw new Error(`If statement with logical operators not transpiled correctly:\n${transpiled}`);
  }
  if (!transpiled.includes("for (let i = 1; i <= 3; i += 1) {")) {
    throw new Error(`For loop not transpiled correctly:\n${transpiled}`);
  }
  console.log("✓ VB6 statements, operators (&, And, Not), and loops transpiled cleanly");

  // Test 3: VB6 Runtime Helpers
  console.log("Test 3: Testing VB6 micro-runtime helper functions...");
  if (runtime.Val(" 42.5 px") !== 42.5) throw new Error("Val failed on numeric extraction");
  if (runtime.Val("invalid") !== 0) throw new Error("Val failed on non-numeric fallback");
  if (runtime.Str(42) !== " 42") throw new Error("Str should format positive with leading space");
  if (runtime.Str(-7) !== "-7") throw new Error("Str should format negative without extra space");
  if (runtime.Mid("HELLO WORLD", 7, 5) !== "WORLD") throw new Error("Mid 1-based extraction failed");
  if (runtime.Left("RETRO", 3) !== "RET") throw new Error("Left failed");
  if (runtime.Right("RETRO", 2) !== "RO") throw new Error("Right failed");
  if (runtime.UCase("win32") !== "WIN32") throw new Error("UCase failed");
  if (runtime.RGB(255, 128, 0) !== 0x000080ff) throw new Error("RGB COLORREF calculation failed");
  console.log("✓ VB6 runtime functions (Val, Str, Mid, Left, Right, UCase, RGB) verified");

  // Test 4: Live Form Window & Event Dispatching
  console.log("Test 4: Loading live VB6 Form window into Win32 kernel...");
  const instance = LoadVBForm(SAMPLE_VB6_FRM, { x: 150, y: 80 });
  const formWin = kernel.getWindow(instance.hwnd);
  if (!formWin || formWin.title !== "VB6 Counter & Text Utility") {
    throw new Error("VB6 window not found in kernel");
  }

  // Verify Form_Load executed
  const lblStatus = instance.controls["lblStatus"];
  if (lblStatus.Caption !== "Status: Form loaded from raw .FRM!") {
    throw new Error(`Form_Load did not update status caption: '${lblStatus.Caption}'`);
  }
  console.log(`✓ Form created: HWND ${instance.hwnd}, Form_Load executed successfully`);

  // Test 5: Click cmdAdd button
  console.log("Test 5: Dispatching click event to cmdAdd...");
  const cmdAdd = instance.controls["cmdAdd"];
  const txtNumber = instance.controls["txtNumber"];
  if (txtNumber.Text !== "10") throw new Error(`Initial text expected '10', got '${txtNumber.Text}'`);

  // Dispatch click message
  SendMessage(instance.hwnd, WM_COMMAND, (BN_CLICKED << 16) | 1002, cmdAdd.hwnd);
  // Wait a microtick for async handler
  await new Promise((r) => setTimeout(r, 10));

  if (txtNumber.Text.trim() !== "11") {
    throw new Error(`Expected txtNumber '11' after cmdAdd_Click, got '${txtNumber.Text}'`);
  }
  console.log(`✓ cmdAdd_Click executed: txtNumber updated to '${txtNumber.Text.trim()}'`);

  // Test 6: Click cmdDouble button
  console.log("Test 6: Dispatching click event to cmdDouble...");
  const cmdDouble = instance.controls["cmdDouble"];
  SendMessage(instance.hwnd, WM_COMMAND, (BN_CLICKED << 16) | 1003, cmdDouble.hwnd);
  await new Promise((r) => setTimeout(r, 10));

  if (txtNumber.Text.trim() !== "22") {
    throw new Error(`Expected txtNumber '22' after cmdDouble_Click, got '${txtNumber.Text}'`);
  }
  console.log(`✓ cmdDouble_Click executed: txtNumber updated to '${txtNumber.Text.trim()}'`);

  // Test 7: Click cmdUpper button
  console.log("Test 7: Dispatching click event to cmdUpper...");
  const cmdUpper = instance.controls["cmdUpper"];
  const txtMessage = instance.controls["txtMessage"];
  SendMessage(instance.hwnd, WM_COMMAND, (BN_CLICKED << 16) | 1005, cmdUpper.hwnd);
  await new Promise((r) => setTimeout(r, 10));

  if (txtMessage.Text !== "VISUAL BASIC 6.0") {
    throw new Error(`Expected uppercase text 'VISUAL BASIC 6.0', got '${txtMessage.Text}'`);
  }
  console.log(`✓ cmdUpper_Click executed: txtMessage updated to '${txtMessage.Text}'`);

  // Test 8: Malicious VB6 script attempting JS global/prototype escape is blocked
  console.log("Test 8: Blocking unsafe JS globals & prototype escapes in VB6 .FRM...");
  const maliciousFrm = `VERSION 5.00
Begin VB.Form frmEvil
   Caption = "Evil"
   ClientHeight = 1200
   ClientWidth = 2400
   Begin VB.Label lblOut
      Caption = "safe"
      Height = 300
      Left = 100
      Top = 100
      Width = 1000
   End
End
Private Sub Form_Load()
    lblOut.Caption = localStorage.getItem("secret")
End Sub
`;
  const evilInstance = LoadVBForm(maliciousFrm, { x: 10, y: 10 });
  if (evilInstance.controls["lblOut"].Caption !== "safe" || Object.keys(evilInstance.handlers).length !== 0) {
    throw new Error("Malicious VB6 script referencing localStorage should have been blocked");
  }
  console.log("✓ Unsafe VB6 script referencing localStorage blocked cleanly");

  console.log("\nALL VB6 SOURCE-TO-WEB MIGRATION TESTS PASSED! ⚡📟🎉");
  process.exit(0);
}

runVB6Tests().catch((err) => {
  console.error("VB6 Test Failed:", err);
  process.exit(1);
});
