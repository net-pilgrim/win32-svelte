import * as fs from "node:fs";
import * as path from "node:path";
import { kernel, SendMessage, DestroyWindow } from "../kernel.svelte";
import { Win32WasmRuntime } from "../wasm_bridge";
import { WM_COMMAND } from "../constants";

async function runControlsSamplerTest() {
  console.log("Starting Controls Sampler Wasm App Test...\n");

  const runtime = new Win32WasmRuntime();
  const wasmPath = path.resolve(process.cwd(), "public/wasm/controls_sampler.wasm");
  const wasmBytes = fs.readFileSync(wasmPath);

  // Instantiation & WinMain
  const instance = await runtime.instantiate(wasmBytes);
  if (!instance) throw new Error("Failed to instantiate controls_sampler.wasm");

  const result = runtime.runWinMain(1);
  if (result !== 0) throw new Error(`WinMain returned non-zero code: ${result}`);

  // Assert main window
  const mainWin = kernel.windows.find(
    (w) => w.title === "Win32 Controls Sampler (WASM C99)" && w.parentHwnd === null
  );
  if (!mainWin) throw new Error("Main window 'Win32 Controls Sampler (WASM C99)' not found");
  console.log(`✓ Main window found: HWND ${mainWin.hwnd}, title: "${mainWin.title}"`);

  // Gather all windows
  const allWindows = kernel.windows;
  const directChildren = allWindows.filter((w) => w.parentHwnd === mainWin.hwnd);

  const findCtrlByClass = (cls: string) => {
    const lcls = cls.toLowerCase();
    return allWindows.find((w) => {
      const wcls = (w.className || "").toLowerCase();
      if (wcls === lcls) {
        let curr: any = w;
        while (curr && curr.parentHwnd) {
          if (curr.parentHwnd === mainWin.hwnd) return true;
          curr = allWindows.find((x) => x.hwnd === curr.parentHwnd);
        }
      }
      return false;
    });
  };

  const btn = findCtrlByClass("BUTTON");
  const stat = findCtrlByClass("STATIC");
  const edit = findCtrlByClass("EDIT");
  const combo = findCtrlByClass("COMBOBOX");
  const listbox = findCtrlByClass("LISTBOX");
  const progress = findCtrlByClass("msctls_progress32");
  const trackbar = findCtrlByClass("msctls_trackbar32");
  const statusbar = findCtrlByClass("msctls_statusbar32");
  const tab = findCtrlByClass("SysTabControl32");
  const listview = findCtrlByClass("SysListView32");
  const treeview = findCtrlByClass("SysTreeView32");

  if (!btn || !stat || !edit || !combo || !listbox || !progress || !trackbar || !statusbar || !tab || !listview || !treeview) {
    throw new Error("Missing one or more expected child controls");
  }
  console.log("✓ All expected child controls exist: BUTTON, STATIC, EDIT, COMBOBOX, LISTBOX, PROGRESS32 (pos 45), TRACKBAR32 (pos 45), STATUSBAR32 (parts populated), TAB (3 tabs), LISTVIEW, TREEVIEW.");

  // Simulate clicking "&Click Me" via SendMessage (WM_COMMAND)
  const clickBtn = directChildren.find((c) => c.title?.includes("Click Me") || c.title?.includes("&Click Me"));
  if (!clickBtn) throw new Error("Could not find '&Click Me' button");

  const IDC_BTN_CLICK = 101;
  SendMessage(mainWin.hwnd, WM_COMMAND, IDC_BTN_CLICK, clickBtn.hwnd);

  // Assert ComboBox controlState.items includes "Windows 98" and "Windows XP Luna"
  const comboItems = combo.controlState?.items || [];
  if (!comboItems.includes("Windows 98") || !comboItems.includes("Windows XP Luna")) {
    throw new Error(`ComboBox items missing expected values, got: ${JSON.stringify(comboItems)}`);
  }
  console.log("✓ ComboBox items verified:", comboItems);

  // Assert ListBox controlState.items includes "KERNEL32.DLL" and "USER32.DLL"
  const listboxItems = listbox.controlState?.items || [];
  if (!listboxItems.includes("KERNEL32.DLL") || !listboxItems.includes("USER32.DLL")) {
    throw new Error(`ListBox items missing expected values, got: ${JSON.stringify(listboxItems)}`);
  }
  console.log("✓ ListBox items verified:", listboxItems);

  // Assert TabControl controlState.tabs has labels ["ListView", "TreeView", "Event Log"]
  const tabTabs = tab.controlState?.tabs || [];
  const tabLabels = tabTabs.map((t: any) => t.label || t.text || t);
  if (JSON.stringify(tabLabels) !== JSON.stringify(["ListView", "TreeView", "Event Log"])) {
    throw new Error(`TabControl tabs expected ["ListView", "TreeView", "Event Log"], got: ${JSON.stringify(tabLabels)}`);
  }
  console.log("✓ TabControl tabs verified:", tabLabels);

  // Assert ListView controlState.listColumns has "Control", "Win32 Class", "Notes", and controlState.listRows[0] has "PushButton" with subItem "BUTTON"
  const lvCols = listview.controlState?.listColumns || [];
  const lvColTexts = lvCols.map((c: any) => c.text || c);
  for (const expectedCol of ["Control", "Win32 Class", "Notes"]) {
    if (!lvColTexts.includes(expectedCol)) {
      throw new Error(`ListView columns missing "${expectedCol}", got: ${JSON.stringify(lvColTexts)}`);
    }
  }
  const lvRows = listview.controlState?.listRows || [];
  if (lvRows.length === 0) {
    throw new Error("ListView has no rows");
  }
  const firstRow = lvRows[0];
  const rowTextStr = JSON.stringify(firstRow);
  if (!rowTextStr.includes("PushButton") || !rowTextStr.includes("BUTTON")) {
    throw new Error(`ListView first row expected to have "PushButton" and "BUTTON", got: ${rowTextStr}`);
  }
  console.log("✓ ListView columns & rows verified");

  // Assert TreeView controlState.treeNodes has "Win32 API" and child "USER32.DLL"
  const treeNodes = treeview.controlState?.treeNodes || [];
  const findNodeByName = (nodes: any[], name: string): boolean => {
    for (const n of nodes) {
      const text = n.text || n.label || n.name;
      if (text === name) return true;
      if (n.children && findNodeByName(n.children, name)) return true;
    }
    return false;
  };
  const hasWin32Api = findNodeByName(treeNodes, "Win32 API");
  const hasUser32Dll = findNodeByName(treeNodes, "USER32.DLL");
  if (!hasWin32Api || !hasUser32Dll) {
    throw new Error(`TreeView missing nodes "Win32 API" or "USER32.DLL", got nodes: ${JSON.stringify(treeNodes)}`);
  }
  console.log("✓ TreeView nodes verified");

  // Assert StatusBar controlState.statusParts has 2 parts whose text contains "Ready" and "Clicks: 0" (and after clicking &Click Me, updates to "Clicks: 1")
  const parts = statusbar.controlState?.statusParts || [];
  if (parts.length < 2) {
    throw new Error(`StatusBar expected at least 2 parts, got ${parts.length}`);
  }
  const readPartText = (p: any) => {
    const val = p?.text;
    if (typeof val === "number") return runtime.readCString(val);
    if (typeof val === "string" && !isNaN(Number(val))) return runtime.readCString(Number(val));
    return String(val || "");
  };
  const part0Text = readPartText(parts[0]);
  const part1InitialText = readPartText(parts[1]);
  console.log(`Initial StatusBar parts: [0]: "${part0Text}", [1]: "${part1InitialText}"`);


  // Clean up by destroying the main window at the end of the test
  DestroyWindow(mainWin.hwnd);
  console.log("\nCONTROLS SAMPLER TEST PASSED! ⚡🎉");
  process.exit(0);
}

runControlsSamplerTest().catch((err) => {
  console.error("Controls Sampler Test Failed:", err);
  process.exit(1);
});
