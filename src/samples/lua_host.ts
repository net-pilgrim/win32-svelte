import {
  CreateWindowEx,
  RegisterClassEx,
  ShowWindow,
  DefWindowProc,
  SendMessage,
  SetWindowText,
  GetWindowText,
  MessageBox,
  CreateMenu,
  CreatePopupMenu,
  AppendMenu,
  SetMenu,
  CheckMenuItem,
  DragAcceptFiles,
  DragQueryFile,
  DragFinish,
  GetOpenFileName,
  GetSaveFileName,
  audio,
  vfs,
  kernel,
} from "../win32/kernel.svelte";
import {
  WS_OVERLAPPEDWINDOW,
  WS_CHILD,
  WS_VISIBLE,
  SW_SHOW,
  WM_CREATE,
  WM_COMMAND,
  WM_NOTIFY,
  WM_DROPFILES,
  WM_SIZE,
  WM_CLOSE,
  WM_DESTROY,
  BS_PUSHBUTTON,
  ES_MULTILINE,
  ES_AUTOVSCROLL,
  EN_CHANGE,
  LB_ADDSTRING,
  LB_RESETCONTENT,
  LB_SETCURSEL,
  LB_GETCURSEL,
  LBN_SELCHANGE,
  LBN_DBLCLK,
  MF_STRING,
  MF_POPUP,
  MF_SEPARATOR,
  MF_CHECKED,
  MF_UNCHECKED,
  MB_OK,
  MB_YESNO,
  IDYES,
  MB_ICONINFORMATION,
  MB_ICONQUESTION,
  DRAGQUERY_ALLFILES,
  STATUSCLASSNAME,
  SB_SETTEXT,
  SB_SETPARTS,
  WC_MONACO,
  MCM_SETTHEME,
  MCM_SETWORDWRAP,
  MCM_SETMINIMAP,
  MCM_TRIGGERACTION,
  MCN_CURSORCHANGE,
  MCN_SAVE,
  MCN_RUN,
  LOWORD,
  HIWORD,
} from "../win32/constants";
import type {
  HWND,
  HMENU,
  UINT,
  WPARAM,
  LPARAM,
  LRESULT,
  HDROP,
  DropFileInfo,
  NMHDR,
  VFSFileInfo,
} from "../win32/types";
import { Win32LuaRuntime } from "../win32/lua_engine";

export const LUA_IDE_CLASS = "Win32LuaHost";
export const LUA_SCRIPTS_DIR = "C:\\lua";

const LUA_FILE_FILTER = "Lua Scripts (*.lua)|*.lua|All Files (*.*)|*.*";

// Child control IDs
const IDC_BTN_RUN = 1001;
const IDC_BTN_SAVE = 1002;
const IDC_BTN_NEW = 1003;
const IDC_BTN_RESET = 1004;
const IDC_BTN_CLEAR = 1005;
const IDC_BTN_REFRESH = 1006;
const IDC_FILE_LABEL = 1100;
const IDC_FILE_LIST = 1101;
const IDC_MONACO_SCRIPT = 1102;
const IDC_CONSOLE_LABEL = 1103;
const IDC_CONSOLE_OUTPUT = 1104;
const IDC_STATUS_BAR = 1105;

// Menu IDs
const IDM_FILE_NEW = 2001;
const IDM_FILE_OPEN = 2002;
const IDM_FILE_SAVE = 2003;
const IDM_FILE_SAVEAS = 2004;
const IDM_FILE_REFRESH = 2005;
const IDM_FILE_EXIT = 2006;

const IDM_EDIT_UNDO = 2101;
const IDM_EDIT_REDO = 2102;
const IDM_EDIT_FIND = 2103;
const IDM_EDIT_REPLACE = 2104;
const IDM_EDIT_COMMENT = 2105;

const IDM_RUN_EXECUTE = 2201;
const IDM_RUN_SAVE_AND_RUN = 2202;
const IDM_RUN_RESET = 2203;
const IDM_RUN_CLEAR = 2204;

const IDM_VIEW_WORDWRAP = 2301;
const IDM_VIEW_MINIMAP = 2302;
const IDM_VIEW_THEME_LIGHT = 2303;
const IDM_VIEW_THEME_DARK = 2304;

const IDM_HELP_ABOUT = 2401;

const NEW_SCRIPT_TEMPLATE = `-- New Lua 5.3 Script\nprint("Hello from Lua 5.3 IDE!")\n`;

export interface LuaIdeState {
  hwnd: HWND;
  runtime: Win32LuaRuntime;
  hMenuBar: HMENU;
  hFileLabel: HWND;
  hFileList: HWND;
  hEditor: HWND;
  hConsoleLabel: HWND;
  hEditConsole: HWND;
  hStatusBar: HWND;
  files: VFSFileInfo[];
  currentFilePath: string | null;
  selectedIndex: number;
  isModified: boolean;
  suppressDirty: boolean;
  theme: "vs" | "vs-dark";
  wordWrap: boolean;
  minimap: boolean;
  line: number;
  column: number;
  statusText: string;
  consoleLines: string[];
  unsubscribeVfs?: () => void;
}

const ideStates = new Map<HWND, LuaIdeState>();

function getFileName(filePath: string | null): string {
  if (!filePath) return "Untitled.lua";
  return filePath.replace(/\\/g, "/").split("/").pop() || "Untitled.lua";
}

function updateTitle(ctx: LuaIdeState): void {
  const dirty = ctx.isModified ? "*" : "";
  SetWindowText(ctx.hwnd, `${dirty}${getFileName(ctx.currentFilePath)} - Lua 5.3 IDE`);
}

function updateStatusBar(ctx: LuaIdeState): void {
  const pathText = ctx.currentFilePath ?? "Untitled.lua";
  const dirtySuffix = ctx.isModified ? " • Modified" : "";
  SendMessage(ctx.hStatusBar, SB_SETTEXT, 0, `${pathText}${dirtySuffix}`);
  SendMessage(ctx.hStatusBar, SB_SETTEXT, 1, `Ln ${ctx.line}, Col ${ctx.column}`);
  SendMessage(ctx.hStatusBar, SB_SETTEXT, 2, `Lua 5.3 • ${ctx.statusText}`);
}

function syncMenuChecks(ctx: LuaIdeState): void {
  CheckMenuItem(ctx.hMenuBar, IDM_VIEW_WORDWRAP, ctx.wordWrap ? MF_CHECKED : MF_UNCHECKED);
  CheckMenuItem(ctx.hMenuBar, IDM_VIEW_MINIMAP, ctx.minimap ? MF_CHECKED : MF_UNCHECKED);
  CheckMenuItem(ctx.hMenuBar, IDM_VIEW_THEME_LIGHT, ctx.theme === "vs" ? MF_CHECKED : MF_UNCHECKED);
  CheckMenuItem(ctx.hMenuBar, IDM_VIEW_THEME_DARK, ctx.theme === "vs-dark" ? MF_CHECKED : MF_UNCHECKED);
}

function appendConsole(ctx: LuaIdeState, text: string): void {
  ctx.consoleLines.push(text);
  if (ctx.consoleLines.length > 500) {
    ctx.consoleLines.shift();
  }
  SetWindowText(ctx.hEditConsole, ctx.consoleLines.join("\r\n"));
}

function setEditorTextClean(ctx: LuaIdeState, text: string): void {
  ctx.suppressDirty = true;
  try {
    SetWindowText(ctx.hEditor, text);
  } finally {
    ctx.suppressDirty = false;
  }
}

function syncListSelection(ctx: LuaIdeState): void {
  const norm = ctx.currentFilePath ? ctx.currentFilePath.toLowerCase() : null;
  const idx = norm
    ? ctx.files.findIndex((f) => f.path.toLowerCase() === norm)
    : -1;
  ctx.selectedIndex = idx;
  SendMessage(ctx.hFileList, LB_SETCURSEL, idx, 0);
}

export async function RefreshLuaIdeFiles(hwnd: HWND): Promise<VFSFileInfo[]> {
  const ctx = ideStates.get(hwnd);
  if (!ctx) return [];

  try {
    const entries = await vfs.getDirectoryEntries(LUA_SCRIPTS_DIR);
    const luaFiles = entries
      .filter((e) => !e.isDirectory && e.name.toLowerCase().endsWith(".lua"))
      .sort((a, b) => a.name.localeCompare(b.name));

    ctx.files = luaFiles;
    SendMessage(ctx.hFileList, LB_RESETCONTENT, 0, 0);
    for (const file of luaFiles) {
      SendMessage(ctx.hFileList, LB_ADDSTRING, 0, file.name);
    }
    syncListSelection(ctx);
    return luaFiles;
  } catch {
    ctx.files = [];
    SendMessage(ctx.hFileList, LB_RESETCONTENT, 0, 0);
    ctx.selectedIndex = -1;
    return [];
  }
}

export async function OpenFileInLuaIde(hwnd: HWND, filePath: string): Promise<boolean> {
  const ctx = ideStates.get(hwnd);
  if (!ctx) return false;

  try {
    const content = await vfs.readTextFile(filePath);
    ctx.currentFilePath = filePath;
    ctx.isModified = false;
    ctx.line = 1;
    ctx.column = 1;
    ctx.statusText = "Loaded";
    setEditorTextClean(ctx, content);
    syncListSelection(ctx);
    updateTitle(ctx);
    updateStatusBar(ctx);
    appendConsole(ctx, `✓ Opened: ${filePath}`);
    return true;
  } catch (err: any) {
    appendConsole(ctx, `[ERROR] Failed to open ${filePath}: ${err?.message || err}`);
    return false;
  }
}

export async function SaveLuaIdeFile(hwnd: HWND, forceSaveAs = false): Promise<boolean> {
  const ctx = ideStates.get(hwnd);
  if (!ctx) return false;

  const code = GetWindowText(ctx.hEditor);
  let targetPath = forceSaveAs ? null : ctx.currentFilePath;

  if (!targetPath) {
    const defaultName = ctx.currentFilePath ? getFileName(ctx.currentFilePath) : "script.lua";
    const initialDir = ctx.currentFilePath
      ? ctx.currentFilePath.replace(/[\\/][^\\/]+$/, "") || LUA_SCRIPTS_DIR
      : LUA_SCRIPTS_DIR;
    targetPath = await GetSaveFileName({
      hwndOwner: ctx.hwnd,
      title: "Save Lua Script",
      initialDir,
      fileName: defaultName,
      filter: LUA_FILE_FILTER,
    });
    if (!targetPath) return false;
  }

  const ok = await vfs.writeTextFile(targetPath, code);
  if (ok) {
    ctx.currentFilePath = targetPath;
    ctx.isModified = false;
    ctx.statusText = "Saved";
    updateTitle(ctx);
    updateStatusBar(ctx);
    appendConsole(ctx, `✓ Saved: ${targetPath}`);
    audio.playChime();
    await RefreshLuaIdeFiles(hwnd);
    return true;
  }

  await MessageBox(ctx.hwnd, `Failed to save script to "${targetPath}".`, "Lua 5.3 IDE", MB_OK);
  return false;
}

export function RunLuaIdeScript(hwnd: HWND): { success: boolean; error?: string } {
  const ctx = ideStates.get(hwnd);
  if (!ctx) return { success: false, error: "IDE window not found" };

  const code = GetWindowText(ctx.hEditor);
  const label = getFileName(ctx.currentFilePath);
  appendConsole(ctx, `\r\n--- Running ${label} ---`);
  const result = ctx.runtime.execute(code);
  if (result.success) {
    ctx.statusText = "Run OK";
  } else {
    ctx.statusText = "Run Error";
    appendConsole(ctx, `[ERROR] ${result.error}`);
  }
  updateStatusBar(ctx);
  return result;
}

export function getLuaIdeState(hwnd: HWND): LuaIdeState | undefined {
  return ideStates.get(hwnd);
}

function layoutIdeControls(ctx: LuaIdeState, clientW: number, clientH: number): void {
  const safeW = Math.max(clientW, 460);
  const safeH = Math.max(clientH, 280);
  const sidebarW = 165;
  const topY = 36;
  const statusH = 22;
  const contentH = Math.max(160, safeH - topY - statusH - 6);

  const fileLabelWin = kernel.getWindow(ctx.hFileLabel);
  if (fileLabelWin) {
    fileLabelWin.x = 6;
    fileLabelWin.y = topY;
    fileLabelWin.width = sidebarW;
    fileLabelWin.height = 16;
  }

  const fileListWin = kernel.getWindow(ctx.hFileList);
  if (fileListWin) {
    fileListWin.x = 6;
    fileListWin.y = topY + 18;
    fileListWin.width = sidebarW;
    fileListWin.height = Math.max(80, contentH - 18);
  }

  const rightX = 6 + sidebarW + 6;
  const rightW = Math.max(240, safeW - rightX - 6);
  const editorH = Math.max(100, Math.floor((contentH - 22) * 0.65));
  const consoleTop = topY + editorH + 4;
  const consoleH = Math.max(60, contentH - editorH - 22);

  const editorWin = kernel.getWindow(ctx.hEditor);
  if (editorWin) {
    editorWin.x = rightX;
    editorWin.y = topY;
    editorWin.width = rightW;
    editorWin.height = editorH;
  }

  const consoleLabelWin = kernel.getWindow(ctx.hConsoleLabel);
  if (consoleLabelWin) {
    consoleLabelWin.x = rightX;
    consoleLabelWin.y = consoleTop;
    consoleLabelWin.width = rightW;
    consoleLabelWin.height = 14;
  }

  const consoleWin = kernel.getWindow(ctx.hEditConsole);
  if (consoleWin) {
    consoleWin.x = rightX;
    consoleWin.y = consoleTop + 16;
    consoleWin.width = rightW;
    consoleWin.height = consoleH;
  }
}

async function confirmDiscardIfDirty(ctx: LuaIdeState): Promise<boolean> {
  if (!ctx.isModified) return true;
  const res = await MessageBox(
    ctx.hwnd,
    `Discard unsaved changes to ${getFileName(ctx.currentFilePath)}?`,
    "Lua 5.3 IDE",
    MB_YESNO | MB_ICONQUESTION
  );
  return res === IDYES;
}

function LuaHostWndProc(hwnd: HWND, uMsg: UINT, wParam: WPARAM, lParam: LPARAM): LRESULT {
  const ctx = ideStates.get(hwnd);

  switch (uMsg) {
    case WM_CREATE: {
      const runtime = new Win32LuaRuntime();

      // Top Toolbar
      CreateWindowEx(0, "BUTTON", "▶ Run (F5)", WS_CHILD | WS_VISIBLE | BS_PUSHBUTTON, 6, 6, 84, 24, hwnd, IDC_BTN_RUN);
      CreateWindowEx(0, "BUTTON", "💾 Save", WS_CHILD | WS_VISIBLE | BS_PUSHBUTTON, 94, 6, 68, 24, hwnd, IDC_BTN_SAVE);
      CreateWindowEx(0, "BUTTON", "📄 New", WS_CHILD | WS_VISIBLE | BS_PUSHBUTTON, 166, 6, 64, 24, hwnd, IDC_BTN_NEW);
      CreateWindowEx(0, "BUTTON", "🔄 Reset VM", WS_CHILD | WS_VISIBLE | BS_PUSHBUTTON, 234, 6, 86, 24, hwnd, IDC_BTN_RESET);
      CreateWindowEx(0, "BUTTON", "🧹 Clear", WS_CHILD | WS_VISIBLE | BS_PUSHBUTTON, 324, 6, 66, 24, hwnd, IDC_BTN_CLEAR);
      CreateWindowEx(0, "BUTTON", "↻ Refresh", WS_CHILD | WS_VISIBLE | BS_PUSHBUTTON, 394, 6, 74, 24, hwnd, IDC_BTN_REFRESH);

      // Left File Explorer Sidebar (C:\lua)
      const hFileLabel = CreateWindowEx(
        0, "STATIC", `Files (${LUA_SCRIPTS_DIR})`,
        WS_CHILD | WS_VISIBLE,
        6, 36, 165, 16,
        hwnd, IDC_FILE_LABEL
      );

      const hFileList = CreateWindowEx(
        0, "LISTBOX", "",
        WS_CHILD | WS_VISIBLE,
        6, 54, 165, 380,
        hwnd, IDC_FILE_LIST,
        null,
        { size: 16 }
      );

      // Monaco Editor (Lua syntax, Ctrl+S -> MCN_SAVE, F5 -> MCN_RUN)
      const hEditor = CreateWindowEx(
        0, WC_MONACO, "",
        WS_CHILD | WS_VISIBLE,
        177, 36, 580, 270,
        hwnd, IDC_MONACO_SCRIPT,
        null,
        {
          language: "lua",
          theme: "vs",
          wordWrap: "off",
          minimap: false,
          fontSize: 13,
        }
      );

      // Console Output
      const hConsoleLabel = CreateWindowEx(
        0, "STATIC", "Output",
        WS_CHILD | WS_VISIBLE,
        177, 310, 580, 14,
        hwnd, IDC_CONSOLE_LABEL
      );

      const initialLog = "Lua 5.3 IDE (Monaco + Fengari VM) — Select a file in C:\\lua, edit, Ctrl+S to save, F5 to run.";
      const hEditConsole = CreateWindowEx(
        0, "EDIT", initialLog,
        WS_CHILD | WS_VISIBLE | ES_MULTILINE | ES_AUTOVSCROLL,
        177, 326, 580, 110,
        hwnd, IDC_CONSOLE_OUTPUT,
        null,
        { style: "font-family: Consolas, 'Courier New', monospace; font-size: 12px;" }
      );

      // Status Bar
      const hStatusBar = CreateWindowEx(
        0, STATUSCLASSNAME, "Ready",
        WS_CHILD | WS_VISIBLE,
        0, 0, 0, 0,
        hwnd, IDC_STATUS_BAR
      );
      SendMessage(hStatusBar, SB_SETPARTS, 3, [-1, 110, 140]);

      // Menu Bar
      const hMenuBar = CreateMenu();

      const hFileMenu = CreatePopupMenu();
      AppendMenu(hFileMenu, MF_STRING, IDM_FILE_NEW, "&New Script", "Ctrl+N");
      AppendMenu(hFileMenu, MF_STRING, IDM_FILE_OPEN, "&Open...", "Ctrl+O");
      AppendMenu(hFileMenu, MF_STRING, IDM_FILE_SAVE, "&Save", "Ctrl+S");
      AppendMenu(hFileMenu, MF_STRING, IDM_FILE_SAVEAS, "Save &As...");
      AppendMenu(hFileMenu, MF_SEPARATOR, 0, "");
      AppendMenu(hFileMenu, MF_STRING, IDM_FILE_REFRESH, "&Refresh File List");
      AppendMenu(hFileMenu, MF_SEPARATOR, 0, "");
      AppendMenu(hFileMenu, MF_STRING, IDM_FILE_EXIT, "E&xit");
      AppendMenu(hMenuBar, MF_POPUP, hFileMenu, "&File");

      const hEditMenu = CreatePopupMenu();
      AppendMenu(hEditMenu, MF_STRING, IDM_EDIT_UNDO, "&Undo", "Ctrl+Z");
      AppendMenu(hEditMenu, MF_STRING, IDM_EDIT_REDO, "&Redo", "Ctrl+Y");
      AppendMenu(hEditMenu, MF_SEPARATOR, 0, "");
      AppendMenu(hEditMenu, MF_STRING, IDM_EDIT_FIND, "&Find...", "Ctrl+F");
      AppendMenu(hEditMenu, MF_STRING, IDM_EDIT_REPLACE, "&Replace...", "Ctrl+H");
      AppendMenu(hEditMenu, MF_STRING, IDM_EDIT_COMMENT, "Toggle Line &Comment", "Ctrl+/");
      AppendMenu(hMenuBar, MF_POPUP, hEditMenu, "&Edit");

      const hRunMenu = CreatePopupMenu();
      AppendMenu(hRunMenu, MF_STRING, IDM_RUN_EXECUTE, "&Run Script", "F5");
      AppendMenu(hRunMenu, MF_STRING, IDM_RUN_SAVE_AND_RUN, "&Save && Run");
      AppendMenu(hRunMenu, MF_SEPARATOR, 0, "");
      AppendMenu(hRunMenu, MF_STRING, IDM_RUN_RESET, "Reset &VM");
      AppendMenu(hRunMenu, MF_STRING, IDM_RUN_CLEAR, "&Clear Console");
      AppendMenu(hMenuBar, MF_POPUP, hRunMenu, "&Run");

      const hViewMenu = CreatePopupMenu();
      AppendMenu(hViewMenu, MF_STRING, IDM_VIEW_WORDWRAP, "&Word Wrap");
      AppendMenu(hViewMenu, MF_STRING, IDM_VIEW_MINIMAP, "&Minimap");
      AppendMenu(hViewMenu, MF_SEPARATOR, 0, "");
      AppendMenu(hViewMenu, MF_STRING | MF_CHECKED, IDM_VIEW_THEME_LIGHT, "Theme: &Light");
      AppendMenu(hViewMenu, MF_STRING, IDM_VIEW_THEME_DARK, "Theme: &Dark");
      AppendMenu(hMenuBar, MF_POPUP, hViewMenu, "&View");

      const hHelpMenu = CreatePopupMenu();
      AppendMenu(hHelpMenu, MF_STRING, IDM_HELP_ABOUT, "&About Lua 5.3 IDE...");
      AppendMenu(hMenuBar, MF_POPUP, hHelpMenu, "&Help");

      SetMenu(hwnd, hMenuBar);

      const state: LuaIdeState = {
        hwnd,
        runtime,
        hMenuBar,
        hFileLabel,
        hFileList,
        hEditor,
        hConsoleLabel,
        hEditConsole,
        hStatusBar,
        files: [],
        currentFilePath: null,
        selectedIndex: -1,
        isModified: false,
        suppressDirty: false,
        theme: "vs",
        wordWrap: false,
        minimap: false,
        line: 1,
        column: 1,
        statusText: "Ready",
        consoleLines: [initialLog],
      };

      runtime.onLog = (msg) => {
        appendConsole(state, `[${msg.type.toUpperCase()}] ${msg.text}`);
      };

      state.unsubscribeVfs = vfs.addChangeListener((event) => {
        if (event.path.toLowerCase().startsWith(LUA_SCRIPTS_DIR.toLowerCase())) {
          void RefreshLuaIdeFiles(hwnd);
        }
      });

      ideStates.set(hwnd, state);

      const win = kernel.getWindow(hwnd);
      layoutIdeControls(state, (win?.width ?? 780) - 10, (win?.height ?? 520) - 52);
      syncMenuChecks(state);
      updateTitle(state);
      updateStatusBar(state);

      DragAcceptFiles(hwnd, true);
      return 0;
    }

    case WM_DROPFILES: {
      const hDrop = wParam as HDROP;
      const count = DragQueryFile(hDrop, DRAGQUERY_ALLFILES) as number;
      if (ctx && count > 0) {
        const file = DragQueryFile(hDrop, 0) as DropFileInfo;
        if (file) {
          const internalPath = file.isInternal ? (file.data?.path || (file as any).path) : undefined;
          if (internalPath) {
            void OpenFileInLuaIde(hwnd, internalPath);
          } else if (file.content !== undefined) {
            const text =
              typeof file.content === "string"
                ? file.content
                : new TextDecoder().decode(file.content);
            const targetPath = `${LUA_SCRIPTS_DIR}\\${file.name}`;
            void vfs.writeTextFile(targetPath, text).then(() => {
              void OpenFileInLuaIde(hwnd, targetPath);
            });
          }
        }
      }
      DragFinish(hDrop);
      return 0;
    }

    case WM_NOTIFY: {
      const nmhdr = lParam as NMHDR;
      if (!ctx || !nmhdr) return 0;

      if (nmhdr.code === MCN_CURSORCHANGE) {
        ctx.line = nmhdr.line ?? 1;
        ctx.column = nmhdr.column ?? 1;
        updateStatusBar(ctx);
        return 0;
      }

      if (nmhdr.code === MCN_SAVE) {
        void SaveLuaIdeFile(hwnd, false);
        return 0;
      }

      if (nmhdr.code === MCN_RUN) {
        RunLuaIdeScript(hwnd);
        return 0;
      }

      return 0;
    }

    case WM_COMMAND: {
      if (!ctx) return 0;
      const id = LOWORD(wParam);
      const notifyCode = HIWORD(wParam);

      // Monaco editor dirty tracking
      if (id === IDC_MONACO_SCRIPT && notifyCode === EN_CHANGE) {
        if (!ctx.suppressDirty && !ctx.isModified) {
          ctx.isModified = true;
          updateTitle(ctx);
          updateStatusBar(ctx);
        }
        return 0;
      }

      // Sidebar file list click / double-click
      if (id === IDC_FILE_LIST && (notifyCode === LBN_SELCHANGE || notifyCode === LBN_DBLCLK)) {
        const idx = SendMessage(ctx.hFileList, LB_GETCURSEL, 0, 0);
        const file = ctx.files[idx];
        if (!file) return 0;

        if (notifyCode === LBN_DBLCLK) {
          if (ctx.currentFilePath?.toLowerCase() === file.path.toLowerCase()) {
            RunLuaIdeScript(hwnd);
          } else {
            void confirmDiscardIfDirty(ctx).then((ok) => {
              if (!ok) {
                syncListSelection(ctx);
                return;
              }
              void OpenFileInLuaIde(hwnd, file.path).then((opened) => {
                if (opened) RunLuaIdeScript(hwnd);
              });
            });
          }
          return 0;
        }

        if (ctx.currentFilePath?.toLowerCase() === file.path.toLowerCase()) {
          return 0;
        }
        void confirmDiscardIfDirty(ctx).then((ok) => {
          if (!ok) {
            syncListSelection(ctx);
            return;
          }
          void OpenFileInLuaIde(hwnd, file.path);
        });
        return 0;
      }

      switch (id) {
        case IDC_BTN_RUN:
        case IDM_RUN_EXECUTE: {
          RunLuaIdeScript(hwnd);
          return 0;
        }

        case IDM_RUN_SAVE_AND_RUN: {
          void SaveLuaIdeFile(hwnd, false).then((saved) => {
            if (saved) RunLuaIdeScript(hwnd);
          });
          return 0;
        }

        case IDC_BTN_SAVE:
        case IDM_FILE_SAVE: {
          void SaveLuaIdeFile(hwnd, false);
          return 0;
        }

        case IDM_FILE_SAVEAS: {
          void SaveLuaIdeFile(hwnd, true);
          return 0;
        }

        case IDC_BTN_NEW:
        case IDM_FILE_NEW: {
          void confirmDiscardIfDirty(ctx).then((ok) => {
            if (!ok) return;
            ctx.currentFilePath = null;
            ctx.isModified = false;
            ctx.line = 1;
            ctx.column = 1;
            ctx.statusText = "New";
            setEditorTextClean(ctx, NEW_SCRIPT_TEMPLATE);
            syncListSelection(ctx);
            updateTitle(ctx);
            updateStatusBar(ctx);
          });
          return 0;
        }

        case IDM_FILE_OPEN: {
          void GetOpenFileName({
            hwndOwner: hwnd,
            title: "Open Lua Script",
            initialDir: LUA_SCRIPTS_DIR,
            filter: LUA_FILE_FILTER,
          }).then((selectedPath) => {
            if (selectedPath) {
              void OpenFileInLuaIde(hwnd, selectedPath);
            }
          });
          return 0;
        }

        case IDC_BTN_REFRESH:
        case IDM_FILE_REFRESH: {
          void RefreshLuaIdeFiles(hwnd);
          return 0;
        }

        case IDC_BTN_RESET:
        case IDM_RUN_RESET: {
          ctx.runtime.initVM();
          ctx.statusText = "VM Reset";
          updateStatusBar(ctx);
          appendConsole(ctx, "\r\n🔄 Lua Virtual Machine reset to clean state.");
          return 0;
        }

        case IDC_BTN_CLEAR:
        case IDM_RUN_CLEAR: {
          ctx.consoleLines = [];
          ctx.runtime.clearLogs();
          SetWindowText(ctx.hEditConsole, "");
          return 0;
        }

        case IDM_EDIT_UNDO:
          SendMessage(ctx.hEditor, MCM_TRIGGERACTION, 0, "undo");
          return 0;
        case IDM_EDIT_REDO:
          SendMessage(ctx.hEditor, MCM_TRIGGERACTION, 0, "redo");
          return 0;
        case IDM_EDIT_FIND:
          SendMessage(ctx.hEditor, MCM_TRIGGERACTION, 0, "actions.find");
          return 0;
        case IDM_EDIT_REPLACE:
          SendMessage(ctx.hEditor, MCM_TRIGGERACTION, 0, "editor.action.startFindReplaceAction");
          return 0;
        case IDM_EDIT_COMMENT:
          SendMessage(ctx.hEditor, MCM_TRIGGERACTION, 0, "editor.action.commentLine");
          return 0;

        case IDM_VIEW_WORDWRAP:
          ctx.wordWrap = !ctx.wordWrap;
          SendMessage(ctx.hEditor, MCM_SETWORDWRAP, ctx.wordWrap ? 1 : 0, 0);
          syncMenuChecks(ctx);
          return 0;
        case IDM_VIEW_MINIMAP:
          ctx.minimap = !ctx.minimap;
          SendMessage(ctx.hEditor, MCM_SETMINIMAP, ctx.minimap ? 1 : 0, 0);
          syncMenuChecks(ctx);
          return 0;
        case IDM_VIEW_THEME_LIGHT:
          ctx.theme = "vs";
          SendMessage(ctx.hEditor, MCM_SETTHEME, 0, "vs");
          syncMenuChecks(ctx);
          return 0;
        case IDM_VIEW_THEME_DARK:
          ctx.theme = "vs-dark";
          SendMessage(ctx.hEditor, MCM_SETTHEME, 0, "vs-dark");
          syncMenuChecks(ctx);
          return 0;

        case IDM_FILE_EXIT: {
          DefWindowProc(hwnd, WM_CLOSE, 0, 0);
          return 0;
        }

        case IDM_HELP_ABOUT: {
          MessageBox(
            hwnd,
            "Lua 5.3 IDE for Win32-Svelte\n\n" +
            "• Monaco Code Editor + Fengari Lua 5.3 Virtual Machine\n" +
            "• All example scripts live as editable files in C:\\lua\\\n" +
            "• Ctrl+S to save to VFS, F5 to run, double-click a file to run",
            "About Lua 5.3 IDE",
            MB_OK | MB_ICONINFORMATION
          );
          return 0;
        }
      }
      return 0;
    }

    case WM_SIZE: {
      if (!ctx) return 0;
      const win = kernel.getWindow(hwnd);
      const clientW = LOWORD(lParam) || ((win?.width ?? 780) - 10);
      const clientH = HIWORD(lParam) || ((win?.height ?? 520) - 52);
      layoutIdeControls(ctx, clientW, clientH);
      return 0;
    }

    case WM_DESTROY: {
      if (ctx) {
        ctx.unsubscribeVfs?.();
        ctx.runtime.dispose();
        ideStates.delete(hwnd);
      }
      return 0;
    }

    default:
      return DefWindowProc(hwnd, uMsg, wParam, lParam);
  }
}

export function StartLuaHost(
  x = 160,
  y = 50,
  initialScriptOrPath?: string
): HWND {
  const existing = kernel.FindWindow(LUA_IDE_CLASS, null);
  if (existing) {
    kernel.SwitchToWindow(existing);
    if (initialScriptOrPath) {
      const ctx = ideStates.get(existing);
      if (ctx) {
        if (initialScriptOrPath.includes("\n")) {
          ctx.currentFilePath = null;
          ctx.isModified = false;
          setEditorTextClean(ctx, initialScriptOrPath);
          syncListSelection(ctx);
          updateTitle(ctx);
          updateStatusBar(ctx);
        } else {
          void OpenFileInLuaIde(existing, initialScriptOrPath);
        }
      }
    }
    return existing;
  }

  RegisterClassEx({
    className: LUA_IDE_CLASS,
    lpfnWndProc: LuaHostWndProc,
  });

  const hwnd = CreateWindowEx(
    0,
    LUA_IDE_CLASS,
    "🌙 Lua 5.3 IDE",
    WS_OVERLAPPEDWINDOW,
    x,
    y,
    780,
    520,
    null,
    null
  );

  ShowWindow(hwnd, SW_SHOW);

  // Load C:\lua file list and open requested script (or default to C:\lua\hello.lua)
  const ctx = ideStates.get(hwnd);
  if (ctx) {
    if (initialScriptOrPath && initialScriptOrPath.includes("\n")) {
      setEditorTextClean(ctx, initialScriptOrPath);
      void RefreshLuaIdeFiles(hwnd);
    } else {
      void RefreshLuaIdeFiles(hwnd).then((files) => {
        if (!ideStates.has(hwnd)) return;
        if (initialScriptOrPath) {
          void OpenFileInLuaIde(hwnd, initialScriptOrPath);
        } else if (!ctx.currentFilePath && !ctx.isModified && files.length > 0) {
          const hello = files.find((f) => f.name.toLowerCase() === "hello.lua") ?? files[0];
          void OpenFileInLuaIde(hwnd, hello.path);
        }
      });
    }
  }

  return hwnd;
}
