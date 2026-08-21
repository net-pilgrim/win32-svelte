import type * as Monaco from "monaco-editor";

let monacoPromise: Promise<typeof Monaco> | null = null;
let environmentConfigured = false;

async function configureMonacoEnvironment(): Promise<void> {
  if (environmentConfigured) return;
  environmentConfigured = true;

  const [
    { default: EditorWorker },
    { default: JsonWorker },
    { default: CssWorker },
    { default: HtmlWorker },
    { default: TsWorker },
  ] = await Promise.all([
    import("monaco-editor/editor/editor.worker.js?worker"),
    import("monaco-editor/language/json/json.worker.js?worker"),
    import("monaco-editor/language/css/css.worker.js?worker"),
    import("monaco-editor/language/html/html.worker.js?worker"),
    import("monaco-editor/language/typescript/ts.worker.js?worker"),
  ]);

  (self as any).MonacoEnvironment = {
    getWorker(_moduleId: string, label: string) {
      if (label === "json") {
        return new JsonWorker();
      }
      if (label === "css" || label === "scss" || label === "less") {
        return new CssWorker();
      }
      if (label === "html" || label === "handlebars" || label === "razor") {
        return new HtmlWorker();
      }
      if (label === "typescript" || label === "javascript") {
        return new TsWorker();
      }
      return new EditorWorker();
    },
  };
}

function registerWin32RcLanguage(monaco: typeof Monaco): void {
  const alreadyRegistered = monaco.languages
    .getLanguages()
    .some((lang) => lang.id === "win32-rc");
  if (alreadyRegistered) return;

  monaco.languages.register({
    id: "win32-rc",
    extensions: [".rc", ".rc2", ".dlg"],
    aliases: ["Win32 Resource", "rc"],
  });

  monaco.languages.setMonarchTokensProvider("win32-rc", {
    keywords: [
      "DIALOG",
      "DIALOGEX",
      "MENU",
      "MENUEX",
      "POPUP",
      "MENUITEM",
      "SEPARATOR",
      "STRINGTABLE",
      "ACCELERATORS",
      "VERSIONINFO",
      "BEGIN",
      "END",
      "CAPTION",
      "FONT",
      "STYLE",
      "EXSTYLE",
      "CLASS",
      "LANGUAGE",
      "CONTROL",
      "LTEXT",
      "RTEXT",
      "CTEXT",
      "PUSHBUTTON",
      "DEFPUSHBUTTON",
      "CHECKBOX",
      "AUTOCHECKBOX",
      "RADIOBUTTON",
      "AUTORADIOBUTTON",
      "GROUPBOX",
      "EDITTEXT",
      "COMBOBOX",
      "LISTBOX",
      "SCROLLBAR",
      "ICON",
      "BITMAP",
      "CURSOR",
      "DISCARDABLE",
      "FIXED",
      "MOVEABLE",
      "PURE",
      "IMPURE",
      "PRELOAD",
      "LOADONCALL",
      "NOT",
    ],
    tokenizer: {
      root: [
        [/#\s*[a-zA-Z_]\w*/, "meta.preprocessor"],
        [/\/\/.*$/, "comment"],
        [/\/\*/, "comment", "@comment"],
        [/"([^"\\]|\\.)*"/, "string"],
        [/0[xX][0-9a-fA-F]+/, "number.hex"],
        [/\d+/, "number"],
        [/\b(WS|ES|BS|SS|DS|CBS|LBS|SBS|TCS|TVS|LVS|MF|IDC|IDM|IDD|IDS|IDI|IDB)_[A-Z0-9_]+\b/, "constant"],
        [
          /[a-zA-Z_]\w*/,
          {
            cases: {
              "@keywords": "keyword",
              "@default": "identifier",
            },
          },
        ],
        [/[{}()\[\],|]/, "delimiter"],
      ],
      comment: [
        [/[^\/*]+/, "comment"],
        [/\*\//, "comment", "@pop"],
        [/[\/*]/, "comment"],
      ],
    },
  });
}

export function loadMonaco(): Promise<typeof Monaco> {
  if (!monacoPromise) {
    monacoPromise = (async () => {
      await configureMonacoEnvironment();
      const monaco = await import("monaco-editor");
      registerWin32RcLanguage(monaco);
      return monaco;
    })();
  }
  return monacoPromise;
}
