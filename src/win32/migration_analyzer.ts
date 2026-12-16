import { Win32WasmRuntime } from "./wasm_bridge";

export type ApiStatus = "supported" | "jspi-ready" | "missing";

export interface AnalyzedSymbol {
  name: string;
  subsystem: string;
  status: ApiStatus;
  note: string;
}

export interface RcAnalysisSummary {
  dialogs: number;
  menus: number;
  stringTables: number;
  accelerators: number;
  controls: string[];
}

export interface MigrationReport {
  sourceName: string;
  kind: "pe" | "wasm" | "rc" | "source";
  readinessScore: number;
  effortTier: "Low — Recompile Ready" | "Medium — Minor Bridge Gaps" | "High — Custom Porting Needed";
  totalSymbols: number;
  supported: AnalyzedSymbol[];
  jspiRecommended: AnalyzedSymbol[];
  missing: AnalyzedSymbol[];
  mfcSupported: string[];
  mfcMissing: string[];
  rcSummary?: RcAnalysisSummary;
  stubHeader: string;
}

const SUPPORTED_MFC_CLASSES = new Set([
  "CObject",
  "CCmdTarget",
  "CWnd",
  "CFrameWnd",
  "CWinApp",
  "CDC",
  "CPaintDC",
  "CClientDC",
  "CGdiObject",
  "CPen",
  "CBrush",
  "CFont",
  "CSize",
  "CPoint",
  "CRect",
  "CString",
  "CScrollBar",
  "CDocument",
  "CView",
  "CDocTemplate",
  "CSingleDocTemplate",
]);

const KNOWN_MFC_CLASSES = new Set([
  ...SUPPORTED_MFC_CLASSES,
  "CDialog",
  "CDialogEx",
  "CPropertySheet",
  "CPropertyPage",
  "CRecordset",
  "CDatabase",
  "CListCtrl",
  "CTreeCtrl",
  "CStatusBar",
  "CToolBar",
  "CMDIFrameWnd",
  "CMDIChildWnd",
  "CScrollView",
  "CFormView",
  "CEditView",
  "CFileDialog",
  "CColorDialog",
  "CFontDialog",
  "CPrintDialog",
  "CWinThread",
  "CArchive",
  "CFile",
  "CStdioFile",
  "CArray",
  "CList",
  "CMap",
]);

const JSPI_BLOCKING_APIS = new Set([
  "MessageBox",
  "MessageBoxA",
  "MessageBoxW",
  "GetOpenFileName",
  "GetOpenFileNameA",
  "GetOpenFileNameW",
  "GetSaveFileName",
  "GetSaveFileNameA",
  "GetSaveFileNameW",
  "ChooseColor",
  "ChooseColorA",
  "ChooseColorW",
  "DialogBox",
  "DialogBoxA",
  "DialogBoxParam",
  "DialogBoxParamA",
  "DialogBoxParamW",
  "SQLExecDirect",
  "SQLExecDirectA",
]);

let cachedSupportedApis: Set<string> | null = null;

export function getSupportedWin32Apis(): Set<string> {
  if (!cachedSupportedApis) {
    const rt = new Win32WasmRuntime();
    const imports = rt.getImportObject() as Record<string, Record<string, unknown>>;
    cachedSupportedApis = new Set([
      ...Object.keys(imports.win32 ?? {}),
      ...Object.keys(imports.wasi_snapshot_preview1 ?? {}),
    ]);
  }
  return cachedSupportedApis;
}

function classifySubsystem(name: string, dllHint?: string): string {
  if (dllHint) {
    const d = dllHint.toLowerCase().replace(/\.dll$/i, "");
    if (d.startsWith("user32")) return "User32";
    if (d.startsWith("gdi32")) return "GDI32";
    if (d.startsWith("kernel32")) return "Kernel32";
    if (d.startsWith("advapi32")) return "Advapi32";
    if (d.startsWith("comdlg32")) return "CommDlg";
    if (d.startsWith("comctl32")) return "CommCtrl";
    if (d.startsWith("odbc32")) return "ODBC32";
    if (d.startsWith("shell32")) return "Shell32";
    if (d.startsWith("winspool")) return "WinSpool";
    if (d.startsWith("ole32")) return "OLE/COM";
    if (d.startsWith("ws2_32") || d.startsWith("wsock32")) return "Winsock";
    if (d.startsWith("wininet")) return "WinINet";
    if (d.startsWith("winmm")) return "WinMM";
    return dllHint;
  }
  if (name.startsWith("SQL")) return "ODBC32";
  if (name.startsWith("Reg")) return "Advapi32";
  if (name.startsWith("Co") && /^Co[A-Z]/.test(name)) return "OLE/COM";
  if (name.startsWith("GetOpenFile") || name.startsWith("GetSaveFile") || name.startsWith("Choose") || name.startsWith("PrintDlg")) return "CommDlg";
  if (name.startsWith("Shell")) return "Shell32";
  if (name.startsWith("WSA") || ["socket", "connect", "send", "recv", "closesocket"].includes(name)) return "Winsock";
  if (name.startsWith("Internet") || name.startsWith("Ftp")) return "WinINet";
  if (name.startsWith("StartDoc") || name.startsWith("EndDoc") || name.startsWith("OpenPrinter") || name.startsWith("EnumPrinters")) return "WinSpool";
  if (name.startsWith("CreateFile") || name.startsWith("ReadFile") || name.startsWith("WriteFile") || name.startsWith("CloseHandle") || name.startsWith("Global") || name.startsWith("Virtual") || name.startsWith("GetTickCount")) return "Kernel32";
  if (/^(BeginPaint|EndPaint|BitBlt|Stretch|CreatePen|CreateSolidBrush|CreateFont|SelectObject|DeleteObject|Rectangle|Ellipse|MoveTo|LineTo|FillRect|TextOut|DrawText|SetPixel|GetPixel|SetBk|SetText|RoundRect|Polygon|Polyline)/.test(name)) return "GDI32";
  return "User32";
}

function isApiSupported(name: string, supportedSet: Set<string>): boolean {
  return (
    supportedSet.has(name) ||
    supportedSet.has(`${name}A`) ||
    supportedSet.has(`${name}W`)
  );
}

function buildStubHeader(missing: AnalyzedSymbol[]): string {
  if (missing.length === 0) {
    return "// No missing Win32 imports — ready to compile directly to WASM!\n";
  }
  const lines = [
    "/* Auto-generated Win32 WASM import stubs for missing symbols */",
    "#pragma once",
    "#include <windows.h>",
    "",
  ];
  for (const sym of missing) {
    lines.push(`WIN32_IMPORT("${sym.name}")`);
    lines.push(`DWORD WINAPI ${sym.name}(/* TODO: add signature from ${sym.subsystem} */);`);
    lines.push("");
  }
  return lines.join("\n");
}

function finalizeReport(
  sourceName: string,
  kind: MigrationReport["kind"],
  entries: Array<{ name: string; dll?: string }>,
  mfcFound: string[] = [],
  rcSummary?: RcAnalysisSummary
): MigrationReport {
  const supportedSet = getSupportedWin32Apis();
  const seen = new Set<string>();
  const supported: AnalyzedSymbol[] = [];
  const jspiRecommended: AnalyzedSymbol[] = [];
  const missing: AnalyzedSymbol[] = [];

  for (const { name, dll } of entries) {
    if (!name || seen.has(name)) continue;
    seen.add(name);
    const subsystem = classifySubsystem(name, dll);
    if (isApiSupported(name, supportedSet)) {
      if (JSPI_BLOCKING_APIS.has(name)) {
        const item: AnalyzedSymbol = {
          name,
          subsystem,
          status: "jspi-ready",
          note: "Blocking Win32 call — zero-rewrite via WebAssembly JSPI",
        };
        supported.push(item);
        jspiRecommended.push(item);
      } else {
        supported.push({
          name,
          subsystem,
          status: "supported",
          note: "Bridged natively in win32-svelte runtime",
        });
      }
    } else {
      missing.push({
        name,
        subsystem,
        status: "missing",
        note: `Implement or stub in ${subsystem} bridge`,
      });
    }
  }

  const mfcSupported: string[] = [];
  const mfcMissing: string[] = [];
  for (const cls of new Set(mfcFound)) {
    if (SUPPORTED_MFC_CLASSES.has(cls)) mfcSupported.push(cls);
    else mfcMissing.push(cls);
  }

  const totalUnits = supported.length + missing.length + mfcSupported.length + mfcMissing.length;
  const readyUnits = supported.length + mfcSupported.length;
  const readinessScore = totalUnits === 0 ? 100 : Math.round((readyUnits / totalUnits) * 100);

  let effortTier: MigrationReport["effortTier"] = "Low — Recompile Ready";
  if (readinessScore < 65) effortTier = "High — Custom Porting Needed";
  else if (readinessScore < 90 || missing.length > 0 || mfcMissing.length > 0) {
    effortTier = "Medium — Minor Bridge Gaps";
  }

  return {
    sourceName,
    kind,
    readinessScore,
    effortTier,
    totalSymbols: supported.length + missing.length,
    supported,
    jspiRecommended,
    missing,
    mfcSupported,
    mfcMissing,
    rcSummary,
    stubHeader: buildStubHeader(missing),
  };
}

// Parse Windows PE32 / PE32+ Import Directory Table (MZ -> PE\0\0 -> DataDirectory[1])
export function parsePeImports(bytes: Uint8Array): Array<{ name: string; dll: string }> {
  if (bytes.length < 0x40 || bytes[0] !== 0x4d || bytes[1] !== 0x5a) return [];
  const dv = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const peOffset = dv.getUint32(0x3c, true);
  if (peOffset + 24 > bytes.length) return [];
  if (
    bytes[peOffset] !== 0x50 ||
    bytes[peOffset + 1] !== 0x45 ||
    bytes[peOffset + 2] !== 0 ||
    bytes[peOffset + 3] !== 0
  ) {
    return [];
  }

  const numSections = dv.getUint16(peOffset + 6, true);
  const optHeaderSize = dv.getUint16(peOffset + 20, true);
  const optStart = peOffset + 24;
  if (optStart + optHeaderSize > bytes.length) return [];

  const optMagic = dv.getUint16(optStart, true);
  const isPe64 = optMagic === 0x20b;
  if (optMagic !== 0x10b && !isPe64) return [];

  const dataDirStart = optStart + (isPe64 ? 112 : 96);
  if (dataDirStart + 16 > bytes.length) return [];
  const importRva = dv.getUint32(dataDirStart + 8, true);
  if (!importRva) return [];

  const secStart = optStart + optHeaderSize;
  const sections: Array<{ va: number; vsize: number; raw: number; rsize: number }> = [];
  for (let i = 0; i < numSections; i++) {
    const s = secStart + i * 40;
    if (s + 40 > bytes.length) break;
    sections.push({
      vsize: dv.getUint32(s + 8, true),
      va: dv.getUint32(s + 12, true),
      rsize: dv.getUint32(s + 16, true),
      raw: dv.getUint32(s + 20, true),
    });
  }

  const rvaToOff = (rva: number): number => {
    for (const sec of sections) {
      const span = Math.max(sec.vsize, sec.rsize);
      if (rva >= sec.va && rva < sec.va + span) {
        return sec.raw + (rva - sec.va);
      }
    }
    return -1;
  };

  const readAsc = (off: number): string => {
    if (off < 0 || off >= bytes.length) return "";
    let end = off;
    while (end < bytes.length && bytes[end] !== 0 && end - off < 256) end++;
    return new TextDecoder("ascii").decode(bytes.subarray(off, end));
  };

  const results: Array<{ name: string; dll: string }> = [];
  let descOff = rvaToOff(importRva);
  if (descOff < 0) return [];

  while (descOff + 20 <= bytes.length) {
    const origFirstThunk = dv.getUint32(descOff + 0, true);
    const nameRva = dv.getUint32(descOff + 12, true);
    const firstThunk = dv.getUint32(descOff + 16, true);
    if (!origFirstThunk && !nameRva && !firstThunk) break;

    const dll = readAsc(rvaToOff(nameRva)) || "UNKNOWN.DLL";
    let thunkOff = rvaToOff(origFirstThunk || firstThunk);
    const step = isPe64 ? 8 : 4;

    while (thunkOff >= 0 && thunkOff + step <= bytes.length) {
      const low = dv.getUint32(thunkOff, true);
      const high = isPe64 ? dv.getUint32(thunkOff + 4, true) : 0;
      if (low === 0 && high === 0) break;
      const isOrdinal = isPe64 ? (high & 0x80000000) !== 0 : (low & 0x80000000) !== 0;
      if (!isOrdinal) {
        const hintNameOff = rvaToOff(low);
        if (hintNameOff >= 0 && hintNameOff + 2 < bytes.length) {
          const fnName = readAsc(hintNameOff + 2);
          if (fnName) results.push({ name: fnName, dll });
        }
      }
      thunkOff += step;
    }
    descOff += 20;
  }

  return results;
}

export function analyzeBinary(bytes: Uint8Array, sourceName: string): MigrationReport {
  // WASM binary (\0asm)
  if (bytes.length >= 8 && bytes[0] === 0 && bytes[1] === 0x61 && bytes[2] === 0x73 && bytes[3] === 0x6d) {
    const mod = new WebAssembly.Module(bytes as BufferSource);
    const imports = WebAssembly.Module.imports(mod).map((imp) => ({
      name: imp.name,
      dll: imp.module === "win32" ? undefined : imp.module,
    }));
    return finalizeReport(sourceName, "wasm", imports);
  }

  // Windows PE (.exe / .dll)
  if (bytes.length >= 0x40 && bytes[0] === 0x4d && bytes[1] === 0x5a) {
    const peImports = parsePeImports(bytes);
    return finalizeReport(sourceName, "pe", peImports);
  }

  // Fallback: treat as UTF-8 text source
  const text = new TextDecoder("utf-8").decode(bytes);
  return analyzeSourceText(text, sourceName);
}

const KNOWN_WIN32_UNBRIDGED_APIS = new Set([
  "CreateProcess", "CreateProcessA", "CreateProcessW",
  "CreateThread", "WaitForMultipleObjects", "EnterCriticalSection", "LeaveCriticalSection",
  "VirtualAlloc", "VirtualFree", "HeapAlloc", "HeapFree",
  "CreateNamedPipe", "CreateNamedPipeA", "DeviceIoControl",
  "SQLPrepare", "SQLPrepareA", "SQLBindParameter", "SQLEndTran", "SQLDriverConnect", "SQLDriverConnectA",
  "GetPrivateProfileString", "GetPrivateProfileStringA", "WritePrivateProfileString", "WritePrivateProfileStringA",
  "SHGetFolderPath", "SHGetFolderPathA", "CoCreateGuid", "OleInitialize",
  "InternetHttpOpenRequest", "HttpSendRequest", "HttpSendRequestA",
  "SetWindowsHookEx", "SetWindowsHookExA", "DirectDrawCreate", "Direct3DCreate9",
  "GdiplusStartup", "CreateToolhelp32Snapshot", "OpenProcess", "Shell_NotifyIcon", "Shell_NotifyIconA",
]);

export function analyzeSourceText(text: string, sourceName = "source.cpp"): MigrationReport {
  const lower = sourceName.toLowerCase();
  if (lower.endsWith(".rc")) {
    const dialogs = (text.match(/\bDIALOG(?:EX)?\b/g) || []).length;
    const menus = (text.match(/\bMENU\b/g) || []).length;
    const stringTables = (text.match(/\bSTRINGTABLE\b/g) || []).length;
    const accelerators = (text.match(/\bACCELERATORS\b/g) || []).length;
    const ctrlMatches = text.match(
      /\b(DEFPUSHBUTTON|PUSHBUTTON|LTEXT|RTEXT|CTEXT|EDITTEXT|LISTBOX|COMBOBOX|GROUPBOX|CHECKBOX|RADIOBUTTON|CONTROL|SysListView32|SysTreeView32|SysTabControl32|msctls_progress32|msctls_statusbar32)\b/g
    ) || [];
    const controls = Array.from(new Set(ctrlMatches));
    const rcSummary: RcAnalysisSummary = { dialogs, menus, stringTables, accelerators, controls };
    const impliedApis: Array<{ name: string }> = [];
    if (dialogs > 0) impliedApis.push({ name: "DialogBoxParamA" }, { name: "EndDialog" });
    if (menus > 0) impliedApis.push({ name: "LoadMenuA" }, { name: "SetMenu" });
    if (stringTables > 0) impliedApis.push({ name: "LoadStringA" });
    return finalizeReport(sourceName, "rc", impliedApis, [], rcSummary);
  }

  // Strip C/C++ comments to avoid false positives
  const stripped = text
    .replace(/\/\*[\s\S]*?\*\//g, " ")
    .replace(/\/\/[^\n]*/g, " ");

  const supportedSet = getSupportedWin32Apis();
  const foundApis: Array<{ name: string }> = [];
  const callRegex = /\b([A-Za-z_][A-Za-z0-9_]*)\s*\(/g;
  let m: RegExpExecArray | null;
  while ((m = callRegex.exec(stripped)) !== null) {
    const fn = m[1];
    if (isApiSupported(fn, supportedSet) || KNOWN_WIN32_UNBRIDGED_APIS.has(fn)) {
      foundApis.push({ name: fn });
    }
  }

  const mfcFound: string[] = [];
  const identRegex = /\b(C[A-Z][A-Za-z0-9_]+)\b/g;
  while ((m = identRegex.exec(stripped)) !== null) {
    if (KNOWN_MFC_CLASSES.has(m[1])) {
      mfcFound.push(m[1]);
    }
  }

  return finalizeReport(sourceName, "source", foundApis, mfcFound);
}

export function formatMigrationReportText(r: MigrationReport): string {
  const lines: string[] = [];
  lines.push(`=== Win32 / MFC Migration Readiness Report ===`);
  lines.push(`Target          : ${r.sourceName} (${r.kind.toUpperCase()})`);
  lines.push(`Readiness Score : ${r.readinessScore}%  [${r.effortTier}]`);
  lines.push(`Win32 APIs      : ${r.supported.length} supported / ${r.missing.length} missing (${r.totalSymbols} total)`);
  if (r.jspiRecommended.length > 0) {
    lines.push(`JSPI Zero-Rewrite: ${r.jspiRecommended.map((s) => s.name).join(", ")}`);
  }
  if (r.mfcSupported.length > 0 || r.mfcMissing.length > 0) {
    lines.push(`MFC Classes     : ${r.mfcSupported.length} supported (${r.mfcSupported.join(", ") || "none"})`);
    if (r.mfcMissing.length > 0) {
      lines.push(`MFC Gaps        : ${r.mfcMissing.join(", ")}`);
    }
  }
  if (r.rcSummary) {
    lines.push(
      `RC Resources    : ${r.rcSummary.dialogs} dialogs, ${r.rcSummary.menus} menus, ${r.rcSummary.stringTables} stringtables, controls=[${r.rcSummary.controls.join(", ")}]`
    );
  }
  if (r.missing.length > 0) {
    lines.push("");
    lines.push("Missing APIs:");
    for (const s of r.missing) {
      lines.push(`  - [${s.subsystem}] ${s.name}`);
    }
  }
  return lines.join("\r\n");
}
