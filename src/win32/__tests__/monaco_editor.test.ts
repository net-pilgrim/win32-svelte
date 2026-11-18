import {
  kernel,
  CreateWindowEx,
  DestroyWindow,
  SendMessage,
  SetWindowText,
  GetWindowText,
  vfs,
} from "../kernel.svelte";
import {
  WS_CHILD,
  WS_VISIBLE,
  WC_MONACO,
  WM_COMMAND,
  WM_NOTIFY,
  WM_DROPFILES,
  EN_CHANGE,
  MAKEWPARAM,
  MCM_SETLANGUAGE,
  MCM_GETLANGUAGE,
  MCM_SETTHEME,
  MCM_GETTHEME,
  MCM_SETWORDWRAP,
  MCM_SETMINIMAP,
  MCM_SETFONTSIZE,
  MCM_SETREADONLY,
  MCM_TRIGGERACTION,
  MCM_GOTOLINE,
  MCM_FORMATDOCUMENT,
  MCN_CURSORCHANGE,
  SB_GETTEXT,
} from "../constants";
import {
  detectLanguageFromPath,
  getLanguageLabel,
  isCodeFileExtension,
} from "../monaco_languages";
import {
  StartMonacoEditor,
  OpenFileInMonacoEditor,
  getMonacoEditorState,
} from "../../samples/monaco_editor";

function assert(cond: unknown, msg: string): void {
  if (!cond) {
    throw new Error(`Assertion failed: ${msg}`);
  }
}

function assertDefined<T>(val: T | undefined | null, msg: string): asserts val is T {
  if (val === undefined || val === null) {
    throw new Error(`Assertion failed: ${msg}`);
  }
}

async function runMonacoEditorTests() {
  console.log("Starting Monaco Code Editor & MONACO_EDIT Control Tests...\n");

  // Test 1: Language auto-detection & extension helpers
  console.log("Test 1: Language auto-detection from file extensions...");
  assert(detectLanguageFromPath("C:\\wasm_application\\sample_app.c") === "c", "expected .c -> c");
  assert(detectLanguageFromPath("C:\\wasm_application\\windows.h") === "cpp", "expected .h -> cpp");
  assert(detectLanguageFromPath("C:\\lua\\hello.lua") === "lua", "expected .lua -> lua");
  assert(detectLanguageFromPath("C:\\src\\sample.rc") === "win32-rc", "expected .rc -> win32-rc");
  assert(detectLanguageFromPath("app.ts") === "typescript", "expected .ts -> typescript");
  assert(detectLanguageFromPath("index.js") === "javascript", "expected .js -> javascript");
  assert(detectLanguageFromPath("query.sql") === "sql", "expected .sql -> sql");
  assert(detectLanguageFromPath("Form1.frm") === "vb", "expected .frm -> vb");
  assert(detectLanguageFromPath("data.json") === "json", "expected .json -> json");
  assert(detectLanguageFromPath("styles.css") === "css", "expected .css -> css");
  assert(detectLanguageFromPath("page.html") === "html", "expected .html -> html");
  assert(detectLanguageFromPath("README.md") === "markdown", "expected .md -> markdown");
  assert(detectLanguageFromPath("notes.txt") === "plaintext", "expected .txt -> plaintext");
  assert(detectLanguageFromPath(null) === "plaintext", "expected null -> plaintext");
  assert(getLanguageLabel("win32-rc") === "Win32 Resource (.rc)", "expected RC display label");
  assert(isCodeFileExtension("c") && isCodeFileExtension(".LUA") && isCodeFileExtension("rc"), "expected code extensions");
  assert(!isCodeFileExtension("txt") && !isCodeFileExtension("wasm"), "non-code extensions should be false");
  console.log("✓ Language detection and extension matching passed");

  // Test 2: Reusable MONACO_EDIT Win32 control messages
  console.log("Test 2: Reusable MONACO_EDIT Win32 control messages...");
  const ctrlHwnd = CreateWindowEx(
    0,
    WC_MONACO,
    "int main() { return 0; }",
    WS_CHILD | WS_VISIBLE,
    0,
    0,
    400,
    300,
    null,
    9901,
    null,
    { language: "c", theme: "vs" }
  );
  assert(ctrlHwnd > 0, "MONACO_EDIT hwnd should be created");
  assert(GetWindowText(ctrlHwnd) === "int main() { return 0; }", "initial value should match window text");

  SetWindowText(ctrlHwnd, "print('hello')");
  assert(GetWindowText(ctrlHwnd) === "print('hello')", "WM_SETTEXT should update MONACO_EDIT value");

  SendMessage(ctrlHwnd, MCM_SETLANGUAGE, 0, "lua");
  assert(SendMessage(ctrlHwnd, MCM_GETLANGUAGE, 0, 0) === "lua", "MCM_SETLANGUAGE/GETLANGUAGE mismatch");

  SendMessage(ctrlHwnd, MCM_SETTHEME, 0, "vs-dark");
  assert(SendMessage(ctrlHwnd, MCM_GETTHEME, 0, 0) === "vs-dark", "MCM_SETTHEME/GETTHEME mismatch");

  SendMessage(ctrlHwnd, MCM_SETWORDWRAP, 1, 0);
  SendMessage(ctrlHwnd, MCM_SETMINIMAP, 0, 0);
  SendMessage(ctrlHwnd, MCM_SETFONTSIZE, 16, 0);
  SendMessage(ctrlHwnd, MCM_SETREADONLY, 1, 0);

  const ctrlWin = kernel.getWindow(ctrlHwnd);
  assert(ctrlWin?.controlState?.monacoWordWrap === "on", "MCM_SETWORDWRAP should set 'on'");
  assert(ctrlWin?.controlState?.monacoMinimap === false, "MCM_SETMINIMAP should set false");
  assert(ctrlWin?.controlState?.monacoFontSize === 16, "MCM_SETFONTSIZE should set 16");
  assert(ctrlWin?.controlState?.monacoReadOnly === true, "MCM_SETREADONLY should set true");

  SendMessage(ctrlHwnd, MCM_TRIGGERACTION, 0, "actions.find");
  assert(ctrlWin?.controlState?.monacoPendingAction?.id === "actions.find", "MCM_TRIGGERACTION should queue action");
  const seq1 = ctrlWin?.controlState?.monacoPendingAction?.seq ?? 0;

  SendMessage(ctrlHwnd, MCM_GOTOLINE, 42, 7);
  assert(ctrlWin?.controlState?.monacoPendingAction?.id === "__win32_goto_line__", "MCM_GOTOLINE should queue goto action");
  assert(ctrlWin?.controlState?.monacoPendingAction?.payload?.line === 42, "MCM_GOTOLINE line mismatch");
  assert(ctrlWin?.controlState?.monacoPendingAction?.payload?.col === 7, "MCM_GOTOLINE col mismatch");
  assert((ctrlWin?.controlState?.monacoPendingAction?.seq ?? 0) > seq1, "action seq should increment");

  SendMessage(ctrlHwnd, MCM_FORMATDOCUMENT, 0, 0);
  assert(
    ctrlWin?.controlState?.monacoPendingAction?.id === "editor.action.formatDocument",
    "MCM_FORMATDOCUMENT should queue format action"
  );

  DestroyWindow(ctrlHwnd);
  console.log("✓ MONACO_EDIT control messages passed");

  // Test 3: Standalone Monaco Code Editor App lifecycle, VFS Open, Notifications, Menus & Drag-Drop
  console.log("Test 3: Standalone Monaco Code Editor App integration...");
  const appHwnd = StartMonacoEditor(120, 40);
  assert(appHwnd > 0, "StartMonacoEditor should return valid HWND");

  const state = getMonacoEditorState(appHwnd);
  assertDefined(state, "editor state should be registered");
  assert(state.language === "c", "default welcome snippet language should be C");
  assert(GetWindowText(state.hwndEditor).includes("WinMain"), "welcome snippet should load into MONACO_EDIT");

  // Single-instance reuse
  const reusedHwnd = StartMonacoEditor(200, 80);
  assert(reusedHwnd === appHwnd, "second StartMonacoEditor call should reuse existing window");

  // Write a Lua file to VFS and open it
  const testLuaPath = "C:\\My Documents\\monaco_test.lua";
  const luaBody = "local x = 42\nprint('Value:', x)\n";
  await vfs.writeTextFile(testLuaPath, luaBody);
  const opened = await OpenFileInMonacoEditor(appHwnd, testLuaPath);
  assert(opened, "OpenFileInMonacoEditor should open VFS file");
  assert(state.filePath === testLuaPath, "filePath should match opened file");
  assert(state.language === "lua", "language should auto-detect as lua");
  assert(GetWindowText(state.hwndEditor) === luaBody, "editor text should match VFS file contents");
  assert(GetWindowText(appHwnd) === "monaco_test.lua - Monaco Code Editor", "window title should reflect file name");
  assert(SendMessage(state.hwndStatus, SB_GETTEXT, 2, 0) === "Lua", "status bar should show Lua");

  // Cursor notification updates status bar
  SendMessage(appHwnd, WM_NOTIFY, 4001, {
    hwndFrom: state.hwndEditor,
    idFrom: 4001,
    code: MCN_CURSORCHANGE,
    line: 2,
    column: 10,
    selectionLength: 5,
    lineCount: 2,
  });
  assert(
    SendMessage(state.hwndStatus, SB_GETTEXT, 1, 0) === "Ln 2, Col 10 (5 sel)",
    "status bar should update cursor line/col/selection"
  );

  // Dirty flag via EN_CHANGE
  SendMessage(appHwnd, WM_COMMAND, MAKEWPARAM(4001, EN_CHANGE), state.hwndEditor);
  assert(state.isModified === true, "EN_CHANGE should mark document modified");
  assert(GetWindowText(appHwnd).startsWith("*monaco_test.lua"), "title should prefix * when modified");

  // Theme & Word Wrap menu commands
  SendMessage(appHwnd, WM_COMMAND, 4311 /* IDM_VIEW_THEME_DARK */, 0);
  assert(state.theme === "vs-dark", "theme command should switch to vs-dark");
  assert(SendMessage(state.hwndEditor, MCM_GETTHEME, 0, 0) === "vs-dark", "control theme should sync to vs-dark");
  assert(SendMessage(state.hwndStatus, SB_GETTEXT, 3, 0) === "UTF-8 • Dark", "status bar should reflect Dark theme");

  SendMessage(appHwnd, WM_COMMAND, 4301 /* IDM_VIEW_WORDWRAP */, 0);
  assert(state.wordWrap === true, "word wrap command should toggle on");

  // Drag and drop a Win32 RC file
  SendMessage(
    appHwnd,
    WM_DROPFILES,
    {
      files: [
        {
          name: "dialog.rc",
          content: 'IDD_MAIN DIALOG 0, 0, 200, 100\nBEGIN\n  DEFPUSHBUTTON "OK", IDOK, 70, 75, 50, 14\nEND\n',
          isInternal: false,
        },
      ],
      pt: { x: 20, y: 20 },
      hwndTarget: appHwnd,
    },
    0
  );
  assert(state.language === "win32-rc", "dropping .rc file should auto-detect win32-rc");
  assert(GetWindowText(appHwnd) === "dialog.rc - Monaco Code Editor", "dropping .rc file should update title");
  assert(GetWindowText(state.hwndEditor).includes("IDD_MAIN DIALOG"), "dropping .rc file should load text");

  // Cleanup
  DestroyWindow(appHwnd);
  assert(getMonacoEditorState(appHwnd) === undefined, "WM_DESTROY should clean up editor state");
  console.log("✓ Standalone Monaco Code Editor App integration passed");

  console.log("\nALL MONACO CODE EDITOR TESTS PASSED! ⌨️🪟⚡\n");
  process.exit(0);
}

runMonacoEditorTests().catch((err) => {
  console.error("Test failed:", err);
  process.exit(1);
});
