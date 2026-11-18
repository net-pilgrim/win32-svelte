export interface MonacoLanguageEntry {
  id: string;
  label: string;
  extensions: string[];
}

export const MONACO_LANGUAGE_CATALOG: MonacoLanguageEntry[] = [
  { id: "c", label: "C", extensions: ["c"] },
  { id: "cpp", label: "C++", extensions: ["cpp", "cc", "cxx", "h", "hpp", "hxx"] },
  { id: "win32-rc", label: "Win32 Resource (.rc)", extensions: ["rc", "rc2", "dlg"] },
  { id: "lua", label: "Lua", extensions: ["lua"] },
  { id: "javascript", label: "JavaScript", extensions: ["js", "mjs", "cjs", "jsx"] },
  { id: "typescript", label: "TypeScript", extensions: ["ts", "mts", "cts", "tsx"] },
  { id: "html", label: "HTML", extensions: ["html", "htm", "svelte"] },
  { id: "css", label: "CSS", extensions: ["css", "scss", "less"] },
  { id: "json", label: "JSON", extensions: ["json", "jsonc"] },
  { id: "sql", label: "SQL", extensions: ["sql"] },
  { id: "vb", label: "Visual Basic", extensions: ["vb", "bas", "cls", "frm", "vbp"] },
  { id: "markdown", label: "Markdown", extensions: ["md", "markdown"] },
  { id: "xml", label: "XML", extensions: ["xml", "svg", "manifest"] },
  { id: "yaml", label: "YAML", extensions: ["yaml", "yml"] },
  { id: "ini", label: "INI / Config", extensions: ["ini", "cfg", "conf", "inf"] },
  { id: "bat", label: "Batch", extensions: ["bat", "cmd"] },
  { id: "shell", label: "Shell", extensions: ["sh", "bash", "zsh"] },
  { id: "python", label: "Python", extensions: ["py"] },
  { id: "rust", label: "Rust", extensions: ["rs"] },
  { id: "plaintext", label: "Plain Text", extensions: ["txt", "log"] },
];

const EXT_TO_LANG = new Map<string, string>();
for (const entry of MONACO_LANGUAGE_CATALOG) {
  for (const ext of entry.extensions) {
    EXT_TO_LANG.set(ext.toLowerCase(), entry.id);
  }
}

/**
 * Extensions that Windows Explorer and the Documents menu open in Monaco Editor.
 */
export const CODE_EDITOR_EXTENSIONS = new Set<string>([
  "C",
  "H",
  "CPP",
  "CC",
  "CXX",
  "HPP",
  "HXX",
  "RC",
  "RC2",
  "LUA",
  "JS",
  "MJS",
  "CJS",
  "JSX",
  "TS",
  "MTS",
  "CTS",
  "TSX",
  "JSON",
  "HTML",
  "HTM",
  "CSS",
  "SCSS",
  "LESS",
  "SQL",
  "VB",
  "BAS",
  "CLS",
  "MD",
  "XML",
  "YAML",
  "YML",
  "INI",
  "BAT",
  "CMD",
  "SH",
  "PY",
  "RS",
]);

export function detectLanguageFromPath(filePath: string | null | undefined): string {
  if (!filePath) return "plaintext";
  const normalized = filePath.replace(/\\/g, "/");
  const baseName = normalized.split("/").pop() || "";
  const dotIdx = baseName.lastIndexOf(".");
  if (dotIdx <= 0 || dotIdx === baseName.length - 1) {
    return "plaintext";
  }
  const ext = baseName.slice(dotIdx + 1).toLowerCase();
  return EXT_TO_LANG.get(ext) ?? "plaintext";
}

export function getLanguageLabel(languageId: string | undefined): string {
  if (!languageId) return "Plain Text";
  const found = MONACO_LANGUAGE_CATALOG.find((e) => e.id === languageId);
  return found ? found.label : languageId;
}

export function isCodeFileExtension(ext: string | undefined | null): boolean {
  if (!ext) return false;
  return CODE_EDITOR_EXTENSIONS.has(ext.replace(/^\./, "").toUpperCase());
}
