import {
  RegisterClassEx,
  CreateWindowEx,
  ShowWindow,
  DefWindowProc,
  PostQuitMessage,
  SendMessage,
  SetWindowText,
  GetWindowText,
  MessageBox,
  RunMessageLoop,
  CreateMenu,
  CreatePopupMenu,
  AppendMenu,
  SetMenu,
  CheckMenuItem,
  DragAcceptFiles,
  DragQueryFile,
  DragFinish,
  audio,
  vfs,
  kernel,
  PrintTextDocument,
  GetOpenFileName,
  GetSaveFileName,
} from "../win32/kernel.svelte";

import {
  WM_CREATE,
  WM_COMMAND,
  WM_NOTIFY,
  WM_DROPFILES,
  WM_CLOSE,
  WM_DESTROY,
  WS_OVERLAPPEDWINDOW,
  WS_VISIBLE,
  WS_CHILD,
  MF_STRING,
  MF_POPUP,
  MF_SEPARATOR,
  MF_CHECKED,
  MF_UNCHECKED,
  DRAGQUERY_ALLFILES,
  LOWORD,
  HIWORD,
  EN_CHANGE,
  MB_OK,
  MB_YESNO,
  IDYES,
  MB_ICONASTERISK,
  MB_ICONQUESTION,
  SW_SHOW,
  STATUSCLASSNAME,
  SB_SETTEXT,
  SB_SETPARTS,
  WC_MONACO,
  MCM_SETLANGUAGE,
  MCM_SETTHEME,
  MCM_SETWORDWRAP,
  MCM_SETMINIMAP,
  MCM_SETFONTSIZE,
  MCM_TRIGGERACTION,
  MCM_FORMATDOCUMENT,
  MCN_CURSORCHANGE,
  MCN_SAVE,
} from "../win32/constants";

import {
  detectLanguageFromPath,
  getLanguageLabel,
} from "../win32/monaco_languages";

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
} from "../win32/types";

export const MONACO_EDITOR_CLASS = "Win32MonacoEditor";

// Child control IDs
const IDC_MONACO_EDITOR = 4001;
const IDC_MONACO_STATUS = 4002;

// File menu IDs
const IDM_FILE_NEW = 4101;
const IDM_FILE_OPEN = 4102;
const IDM_FILE_SAVE = 4103;
const IDM_FILE_SAVEAS = 4104;
const IDM_FILE_PRINT = 4105;
const IDM_FILE_PRINTPREVIEW = 4106;
const IDM_FILE_EXIT = 4107;

// Edit menu IDs
const IDM_EDIT_UNDO = 4201;
const IDM_EDIT_REDO = 4202;
const IDM_EDIT_FIND = 4203;
const IDM_EDIT_REPLACE = 4204;
const IDM_EDIT_GOTOLINE = 4205;
const IDM_EDIT_SELECTALL = 4206;
const IDM_EDIT_FORMAT = 4207;
const IDM_EDIT_COMMENT = 4208;
const IDM_EDIT_PALETTE = 4209;

// View menu IDs
const IDM_VIEW_WORDWRAP = 4301;
const IDM_VIEW_MINIMAP = 4302;
const IDM_VIEW_THEME_LIGHT = 4310;
const IDM_VIEW_THEME_DARK = 4311;
const IDM_VIEW_THEME_HC = 4312;
const IDM_VIEW_ZOOM_IN = 4320;
const IDM_VIEW_ZOOM_OUT = 4321;
const IDM_VIEW_ZOOM_RESET = 4322;

// Language menu IDs
const LANGUAGE_MENU_ITEMS: Array<{ id: number; lang: string; label: string }> = [
  { id: 4401, lang: "c", label: "&C" },
  { id: 4402, lang: "cpp", label: "C&++" },
  { id: 4403, lang: "win32-rc", label: "Win32 &Resource (.rc)" },
  { id: 4404, lang: "lua", label: "&Lua" },
  { id: 4405, lang: "javascript", label: "&JavaScript" },
  { id: 4406, lang: "typescript", label: "&TypeScript" },
  { id: 4407, lang: "html", label: "&HTML" },
  { id: 4408, lang: "css", label: "C&SS" },
  { id: 4409, lang: "json", label: "JS&ON" },
  { id: 4410, lang: "sql", label: "S&QL" },
  { id: 4411, lang: "vb", label: "&Visual Basic" },
  { id: 4412, lang: "markdown", label: "&Markdown" },
  { id: 4413, lang: "xml", label: "&XML" },
  { id: 4414, lang: "plaintext", label: "&Plain Text" },
];

// Help menu IDs
const IDM_HELP_ABOUT = 4501;

const CODE_FILE_FILTER =
  "Code Files (*.c;*.h;*.cpp;*.lua;*.rc;*.js;*.ts;*.json;*.html;*.css;*.sql)|*.c;*.h;*.cpp;*.lua;*.rc;*.js;*.ts;*.json;*.html;*.css;*.sql|C/C++ Source (*.c;*.h;*.cpp;*.hpp)|*.c;*.h;*.cpp;*.hpp|Lua Scripts (*.lua)|*.lua|Win32 Resources (*.rc)|*.rc|Text Documents (*.txt;*.md)|*.txt;*.md|All Files (*.*)|*.*";

const WELCOME_SNIPPET = `/*
 * Monaco Code Editor for win32-svelte
 * ===================================
 * - Full Monaco Editor engine wrapped as a reusable Win32 control (MONACO_EDIT)
 * - Auto-detects language from file extensions (.c, .h, .lua, .rc, .js, .ts, .sql, ...)
 * - Backed by Origin Private File System (OPFS): File -> Open / Save / Ctrl+S
 * - Drag and drop files from Windows Explorer or your computer!
 */

#include <windows.h>

int WINAPI WinMain(HINSTANCE hInstance, HINSTANCE hPrevInstance, LPSTR lpCmdLine, int nCmdShow) {
    MessageBox(NULL, "Hello from Monaco Code Editor!", "win32-svelte", MB_OK | MB_ICONINFORMATION);
    return 0;
}
`;

export interface MonacoEditorState {
  hwnd: HWND;
  hwndEditor: HWND;
  hwndStatus: HWND;
  hMenuBar: HMENU;
  filePath: string | null;
  language: string;
  theme: "vs" | "vs-dark" | "hc-black";
  wordWrap: boolean;
  minimap: boolean;
  fontSize: number;
  isModified: boolean;
  line: number;
  column: number;
  selectionLength: number;
  suppressDirty: boolean;
}

const monacoStateByWindow = new Map<HWND, MonacoEditorState>();

function getFileName(filePath: string | null): string {
  if (!filePath) return "Untitled";
  return filePath.replace(/\\/g, "/").split("/").pop() || "Untitled";
}

function updateTitle(state: MonacoEditorState): void {
  const name = getFileName(state.filePath);
  const dirtyPrefix = state.isModified ? "*" : "";
  SetWindowText(state.hwnd, `${dirtyPrefix}${name} - Monaco Code Editor`);
}

function getThemeDisplayName(theme: "vs" | "vs-dark" | "hc-black"): string {
  if (theme === "vs-dark") return "Dark";
  if (theme === "hc-black") return "High Contrast";
  return "Light";
}

function updateStatusBar(state: MonacoEditorState): void {
  const pathText = state.filePath ?? "Untitled";
  const dirtySuffix = state.isModified ? " • Modified" : "";
  SendMessage(state.hwndStatus, SB_SETTEXT, 0, `${pathText}${dirtySuffix}`);

  const selText = state.selectionLength > 0 ? ` (${state.selectionLength} sel)` : "";
  SendMessage(state.hwndStatus, SB_SETTEXT, 1, `Ln ${state.line}, Col ${state.column}${selText}`);
  SendMessage(state.hwndStatus, SB_SETTEXT, 2, getLanguageLabel(state.language));
  SendMessage(state.hwndStatus, SB_SETTEXT, 3, `UTF-8 • ${getThemeDisplayName(state.theme)}`);
}

function syncMenuChecks(state: MonacoEditorState): void {
  CheckMenuItem(state.hMenuBar, IDM_VIEW_WORDWRAP, state.wordWrap ? MF_CHECKED : MF_UNCHECKED);
  CheckMenuItem(state.hMenuBar, IDM_VIEW_MINIMAP, state.minimap ? MF_CHECKED : MF_UNCHECKED);

  CheckMenuItem(state.hMenuBar, IDM_VIEW_THEME_LIGHT, state.theme === "vs" ? MF_CHECKED : MF_UNCHECKED);
  CheckMenuItem(state.hMenuBar, IDM_VIEW_THEME_DARK, state.theme === "vs-dark" ? MF_CHECKED : MF_UNCHECKED);
  CheckMenuItem(state.hMenuBar, IDM_VIEW_THEME_HC, state.theme === "hc-black" ? MF_CHECKED : MF_UNCHECKED);

  for (const item of LANGUAGE_MENU_ITEMS) {
    CheckMenuItem(state.hMenuBar, item.id, state.language === item.lang ? MF_CHECKED : MF_UNCHECKED);
  }
}

function setEditorLanguage(state: MonacoEditorState, lang: string): void {
  state.language = lang;
  SendMessage(state.hwndEditor, MCM_SETLANGUAGE, 0, lang);
  syncMenuChecks(state);
  updateStatusBar(state);
}

function setEditorTheme(state: MonacoEditorState, theme: "vs" | "vs-dark" | "hc-black"): void {
  state.theme = theme;
  SendMessage(state.hwndEditor, MCM_SETTHEME, 0, theme);
  syncMenuChecks(state);
  updateStatusBar(state);
}

function loadDocumentContent(
  state: MonacoEditorState,
  content: string,
  filePath: string | null,
  explicitLanguage?: string
): void {
  const lang = explicitLanguage ?? detectLanguageFromPath(filePath);
  state.filePath = filePath;
  state.isModified = false;
  state.line = 1;
  state.column = 1;
  state.selectionLength = 0;

  state.suppressDirty = true;
  try {
    SetWindowText(state.hwndEditor, content);
  } finally {
    state.suppressDirty = false;
  }

  setEditorLanguage(state, lang);
  updateTitle(state);
  updateStatusBar(state);
}

async function performSave(state: MonacoEditorState, forceSaveAs: boolean): Promise<boolean> {
  const text = GetWindowText(state.hwndEditor);
  let targetPath = forceSaveAs ? null : state.filePath;

  if (!targetPath) {
    const defaultName = state.filePath ? getFileName(state.filePath) : "Untitled.c";
    const initialDir = state.filePath
      ? state.filePath.replace(/[\\/][^\\/]+$/, "") || "C:\\My Documents"
      : "C:\\My Documents";
    targetPath = await GetSaveFileName({
      hwndOwner: state.hwnd,
      title: "Save File",
      initialDir,
      fileName: defaultName,
      filter: CODE_FILE_FILTER,
    });
    if (!targetPath) return false;
  }

  const ok = await vfs.writeTextFile(targetPath, text);
  if (ok) {
    state.filePath = targetPath;
    state.isModified = false;
    const detected = detectLanguageFromPath(targetPath);
    if (detected !== state.language) {
      setEditorLanguage(state, detected);
    }
    updateTitle(state);
    updateStatusBar(state);
    audio.playChime();
    return true;
  }

  await MessageBox(state.hwnd, `Error saving file to "${targetPath}".`, "Monaco Code Editor", MB_OK);
  return false;
}

export async function OpenFileInMonacoEditor(hwnd: HWND, filePath: string): Promise<boolean> {
  const state = monacoStateByWindow.get(hwnd);
  if (!state) return false;

  try {
    const content = await vfs.readTextFile(filePath);
    loadDocumentContent(state, content, filePath);
    audio.playChime();
    return true;
  } catch {
    await MessageBox(
      hwnd,
      `Cannot open file "${filePath}". File not found in virtual filesystem.`,
      "Monaco Code Editor",
      MB_OK
    );
    return false;
  }
}

export function getMonacoEditorState(hwnd: HWND): MonacoEditorState | undefined {
  return monacoStateByWindow.get(hwnd);
}

function MonacoEditorWndProc(
  hwnd: HWND,
  uMsg: UINT,
  wParam: WPARAM,
  lParam: LPARAM
): LRESULT {
  const state = monacoStateByWindow.get(hwnd);

  switch (uMsg) {
    case WM_CREATE: {
      const hMenuBar = CreateMenu();

      // File Menu
      const hMenuFile = CreatePopupMenu();
      AppendMenu(hMenuFile, MF_STRING, IDM_FILE_NEW, "&New", "Ctrl+N");
      AppendMenu(hMenuFile, MF_STRING, IDM_FILE_OPEN, "&Open...", "Ctrl+O");
      AppendMenu(hMenuFile, MF_STRING, IDM_FILE_SAVE, "&Save", "Ctrl+S");
      AppendMenu(hMenuFile, MF_STRING, IDM_FILE_SAVEAS, "Save &As...");
      AppendMenu(hMenuFile, MF_SEPARATOR, 0, "");
      AppendMenu(hMenuFile, MF_STRING, IDM_FILE_PRINT, "&Print...", "Ctrl+P");
      AppendMenu(hMenuFile, MF_STRING, IDM_FILE_PRINTPREVIEW, "Print Pre&view");
      AppendMenu(hMenuFile, MF_SEPARATOR, 0, "");
      AppendMenu(hMenuFile, MF_STRING, IDM_FILE_EXIT, "E&xit");
      AppendMenu(hMenuBar, MF_POPUP, hMenuFile, "&File");

      // Edit Menu
      const hMenuEdit = CreatePopupMenu();
      AppendMenu(hMenuEdit, MF_STRING, IDM_EDIT_UNDO, "&Undo", "Ctrl+Z");
      AppendMenu(hMenuEdit, MF_STRING, IDM_EDIT_REDO, "&Redo", "Ctrl+Y");
      AppendMenu(hMenuEdit, MF_SEPARATOR, 0, "");
      AppendMenu(hMenuEdit, MF_STRING, IDM_EDIT_FIND, "&Find...", "Ctrl+F");
      AppendMenu(hMenuEdit, MF_STRING, IDM_EDIT_REPLACE, "&Replace...", "Ctrl+H");
      AppendMenu(hMenuEdit, MF_STRING, IDM_EDIT_GOTOLINE, "&Go to Line...", "Ctrl+G");
      AppendMenu(hMenuEdit, MF_SEPARATOR, 0, "");
      AppendMenu(hMenuEdit, MF_STRING, IDM_EDIT_SELECTALL, "Select &All", "Ctrl+A");
      AppendMenu(hMenuEdit, MF_STRING, IDM_EDIT_FORMAT, "Format &Document", "Shift+Alt+F");
      AppendMenu(hMenuEdit, MF_STRING, IDM_EDIT_COMMENT, "Toggle Line &Comment", "Ctrl+/");
      AppendMenu(hMenuEdit, MF_SEPARATOR, 0, "");
      AppendMenu(hMenuEdit, MF_STRING, IDM_EDIT_PALETTE, "Command &Palette...", "F1");
      AppendMenu(hMenuBar, MF_POPUP, hMenuEdit, "&Edit");

      // View Menu
      const hMenuView = CreatePopupMenu();
      AppendMenu(hMenuView, MF_STRING, IDM_VIEW_WORDWRAP, "&Word Wrap");
      AppendMenu(hMenuView, MF_STRING | MF_CHECKED, IDM_VIEW_MINIMAP, "&Minimap");
      AppendMenu(hMenuView, MF_SEPARATOR, 0, "");
      AppendMenu(hMenuView, MF_STRING | MF_CHECKED, IDM_VIEW_THEME_LIGHT, "Theme: &Light (VS)");
      AppendMenu(hMenuView, MF_STRING, IDM_VIEW_THEME_DARK, "Theme: &Dark (VS Dark)");
      AppendMenu(hMenuView, MF_STRING, IDM_VIEW_THEME_HC, "Theme: &High Contrast");
      AppendMenu(hMenuView, MF_SEPARATOR, 0, "");
      AppendMenu(hMenuView, MF_STRING, IDM_VIEW_ZOOM_IN, "Zoom &In");
      AppendMenu(hMenuView, MF_STRING, IDM_VIEW_ZOOM_OUT, "Zoom &Out");
      AppendMenu(hMenuView, MF_STRING, IDM_VIEW_ZOOM_RESET, "&Reset Zoom");
      AppendMenu(hMenuBar, MF_POPUP, hMenuView, "&View");

      // Language Menu
      const hMenuLang = CreatePopupMenu();
      for (const item of LANGUAGE_MENU_ITEMS) {
        AppendMenu(hMenuLang, MF_STRING, item.id, item.label);
      }
      AppendMenu(hMenuBar, MF_POPUP, hMenuLang, "&Language");

      // Help Menu
      const hMenuHelp = CreatePopupMenu();
      AppendMenu(hMenuHelp, MF_STRING, IDM_HELP_ABOUT, "&About Monaco Code Editor");
      AppendMenu(hMenuBar, MF_POPUP, hMenuHelp, "&Help");

      SetMenu(hwnd, hMenuBar);

      // Reusable MONACO_EDIT Win32 control filling client area above the 22px status bar
      const hwndEditor = CreateWindowEx(
        0,
        WC_MONACO,
        WELCOME_SNIPPET,
        WS_CHILD | WS_VISIBLE,
        0,
        0,
        704,
        412,
        hwnd,
        IDC_MONACO_EDITOR,
        null,
        {
          dockFill: true,
          dockBottom: 22,
          language: "c",
          theme: "vs",
          wordWrap: "off",
          minimap: true,
          fontSize: 13,
        }
      );

      // Status Bar
      const hwndStatus = CreateWindowEx(
        0,
        STATUSCLASSNAME,
        "Ready",
        WS_CHILD | WS_VISIBLE,
        0,
        0,
        0,
        0,
        hwnd,
        IDC_MONACO_STATUS,
        null,
        null
      );
      SendMessage(hwndStatus, SB_SETPARTS, 4, [-1, 150, 140, 115]);

      const newState: MonacoEditorState = {
        hwnd,
        hwndEditor,
        hwndStatus,
        hMenuBar,
        filePath: null,
        language: "c",
        theme: "vs",
        wordWrap: false,
        minimap: true,
        fontSize: 13,
        isModified: false,
        line: 1,
        column: 1,
        selectionLength: 0,
        suppressDirty: false,
      };
      monacoStateByWindow.set(hwnd, newState);

      syncMenuChecks(newState);
      updateTitle(newState);
      updateStatusBar(newState);

      DragAcceptFiles(hwnd, true);
      return 0;
    }

    case WM_DROPFILES: {
      const hDrop = wParam as HDROP;
      const count = DragQueryFile(hDrop, DRAGQUERY_ALLFILES) as number;
      if (state && count > 0) {
        const file = DragQueryFile(hDrop, 0) as DropFileInfo;
        if (file) {
          const internalPath = file.isInternal ? (file.data?.path || (file as any).path) : undefined;
          if (internalPath) {
            void OpenFileInMonacoEditor(hwnd, internalPath);
          } else {
            const droppedPath =
              (file as any).path || file.data?.path || `C:\\My Documents\\${file.name}`;
            if (file.content !== undefined) {
              const text =
                typeof file.content === "string"
                  ? file.content
                  : new TextDecoder().decode(file.content);
              loadDocumentContent(state, text, droppedPath);
              audio.playChime();
            } else {
              void OpenFileInMonacoEditor(hwnd, droppedPath);
            }
          }
        }
      }
      DragFinish(hDrop);
      return 0;
    }

    case WM_NOTIFY: {
      const nmhdr = lParam as NMHDR;
      if (!state || !nmhdr) return 0;

      if (nmhdr.code === MCN_CURSORCHANGE) {
        state.line = nmhdr.line ?? 1;
        state.column = nmhdr.column ?? 1;
        state.selectionLength = nmhdr.selectionLength ?? 0;
        updateStatusBar(state);
        return 0;
      }

      if (nmhdr.code === MCN_SAVE) {
        void performSave(state, false);
        return 0;
      }

      return 0;
    }

    case WM_COMMAND: {
      if (!state) return 0;
      const cmdId = LOWORD(wParam);
      const notifyCode = HIWORD(wParam);

      // Editor text change notification
      if (cmdId === IDC_MONACO_EDITOR && notifyCode === EN_CHANGE) {
        if (!state.suppressDirty && !state.isModified) {
          state.isModified = true;
          updateTitle(state);
          updateStatusBar(state);
        }
        return 0;
      }

      // Language selection items
      const langItem = LANGUAGE_MENU_ITEMS.find((it) => it.id === cmdId);
      if (langItem) {
        setEditorLanguage(state, langItem.lang);
        return 0;
      }

      switch (cmdId) {
        case IDM_FILE_NEW: {
          if (state.isModified) {
            MessageBox(
              hwnd,
              "Discard unsaved changes and create a new file?",
              "Monaco Code Editor",
              MB_YESNO | MB_ICONQUESTION
            ).then((res) => {
              if (res === IDYES) {
                loadDocumentContent(state, "", null, "plaintext");
              }
            });
          } else {
            loadDocumentContent(state, "", null, "plaintext");
          }
          return 0;
        }

        case IDM_FILE_OPEN: {
          const initialDir = state.filePath
            ? state.filePath.replace(/[\\/][^\\/]+$/, "") || "C:\\wasm_application"
            : "C:\\wasm_application";
          GetOpenFileName({
            hwndOwner: hwnd,
            title: "Open Code File",
            initialDir,
            filter: CODE_FILE_FILTER,
          }).then((selectedPath) => {
            if (selectedPath) {
              void OpenFileInMonacoEditor(hwnd, selectedPath);
            }
          });
          return 0;
        }

        case IDM_FILE_SAVE: {
          void performSave(state, false);
          return 0;
        }

        case IDM_FILE_SAVEAS: {
          void performSave(state, true);
          return 0;
        }

        case IDM_FILE_PRINT: {
          const text = GetWindowText(state.hwndEditor);
          PrintTextDocument(text, getFileName(state.filePath), "dialog");
          return 0;
        }

        case IDM_FILE_PRINTPREVIEW: {
          const text = GetWindowText(state.hwndEditor);
          PrintTextDocument(text, getFileName(state.filePath), "preview");
          return 0;
        }

        case IDM_FILE_EXIT: {
          DefWindowProc(hwnd, WM_CLOSE, 0, 0);
          return 0;
        }

        // Edit actions
        case IDM_EDIT_UNDO:
          SendMessage(state.hwndEditor, MCM_TRIGGERACTION, 0, "undo");
          return 0;
        case IDM_EDIT_REDO:
          SendMessage(state.hwndEditor, MCM_TRIGGERACTION, 0, "redo");
          return 0;
        case IDM_EDIT_FIND:
          SendMessage(state.hwndEditor, MCM_TRIGGERACTION, 0, "actions.find");
          return 0;
        case IDM_EDIT_REPLACE:
          SendMessage(state.hwndEditor, MCM_TRIGGERACTION, 0, "editor.action.startFindReplaceAction");
          return 0;
        case IDM_EDIT_GOTOLINE:
          SendMessage(state.hwndEditor, MCM_TRIGGERACTION, 0, "editor.action.gotoLine");
          return 0;
        case IDM_EDIT_SELECTALL:
          SendMessage(state.hwndEditor, MCM_TRIGGERACTION, 0, "selectAll");
          return 0;
        case IDM_EDIT_FORMAT:
          SendMessage(state.hwndEditor, MCM_FORMATDOCUMENT, 0, 0);
          return 0;
        case IDM_EDIT_COMMENT:
          SendMessage(state.hwndEditor, MCM_TRIGGERACTION, 0, "editor.action.commentLine");
          return 0;
        case IDM_EDIT_PALETTE:
          SendMessage(state.hwndEditor, MCM_TRIGGERACTION, 0, "editor.action.quickCommand");
          return 0;

        // View toggles
        case IDM_VIEW_WORDWRAP:
          state.wordWrap = !state.wordWrap;
          SendMessage(state.hwndEditor, MCM_SETWORDWRAP, state.wordWrap ? 1 : 0, 0);
          syncMenuChecks(state);
          return 0;
        case IDM_VIEW_MINIMAP:
          state.minimap = !state.minimap;
          SendMessage(state.hwndEditor, MCM_SETMINIMAP, state.minimap ? 1 : 0, 0);
          syncMenuChecks(state);
          return 0;
        case IDM_VIEW_THEME_LIGHT:
          setEditorTheme(state, "vs");
          return 0;
        case IDM_VIEW_THEME_DARK:
          setEditorTheme(state, "vs-dark");
          return 0;
        case IDM_VIEW_THEME_HC:
          setEditorTheme(state, "hc-black");
          return 0;
        case IDM_VIEW_ZOOM_IN:
          state.fontSize = Math.min(28, state.fontSize + 1);
          SendMessage(state.hwndEditor, MCM_SETFONTSIZE, state.fontSize, 0);
          return 0;
        case IDM_VIEW_ZOOM_OUT:
          state.fontSize = Math.max(9, state.fontSize - 1);
          SendMessage(state.hwndEditor, MCM_SETFONTSIZE, state.fontSize, 0);
          return 0;
        case IDM_VIEW_ZOOM_RESET:
          state.fontSize = 13;
          SendMessage(state.hwndEditor, MCM_SETFONTSIZE, state.fontSize, 0);
          return 0;

        case IDM_HELP_ABOUT:
          MessageBox(
            hwnd,
            "Monaco Code Editor for Win32-Svelte\nPowered by Monaco Editor + Win32 MONACO_EDIT Control\n\nFeatures:\n• Syntax highlighting & auto-detection (C/C++, Lua, Win32 RC, JS/TS, SQL, HTML/CSS, JSON, VB, Markdown)\n• OPFS Virtual File System Open / Save / Drag & Drop\n• Command Palette (F1), Find/Replace, Minimap, Themes",
            "About Monaco Code Editor",
            MB_OK | MB_ICONASTERISK
          );
          return 0;
      }

      return 0;
    }

    case WM_DESTROY: {
      monacoStateByWindow.delete(hwnd);
      PostQuitMessage(0);
      return 0;
    }
  }

  return DefWindowProc(hwnd, uMsg, wParam, lParam);
}

export function StartMonacoEditor(x = 180, y = 45, initialFilePath?: string): HWND {
  // Reuse existing window if already open and load the requested file
  const existing = kernel.FindWindow(MONACO_EDITOR_CLASS, null);
  if (existing) {
    kernel.SwitchToWindow(existing);
    if (initialFilePath) {
      void OpenFileInMonacoEditor(existing, initialFilePath);
    }
    return existing;
  }

  RegisterClassEx({
    className: MONACO_EDITOR_CLASS,
    lpfnWndProc: MonacoEditorWndProc,
  });

  const title = initialFilePath
    ? `${getFileName(initialFilePath)} - Monaco Code Editor`
    : "Untitled - Monaco Code Editor";

  const hwnd = CreateWindowEx(
    0,
    MONACO_EDITOR_CLASS,
    title,
    WS_OVERLAPPEDWINDOW | WS_VISIBLE,
    x,
    y,
    720,
    500,
    null,
    null,
    null,
    null
  );

  ShowWindow(hwnd, SW_SHOW);

  if (initialFilePath) {
    void OpenFileInMonacoEditor(hwnd, initialFilePath);
  }

  RunMessageLoop();
  return hwnd;
}
