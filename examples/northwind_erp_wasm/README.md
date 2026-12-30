# Northwind Order & Invoice Manager (MFC + .rc + ODBC + JSPI)

Enterprise legacy-migration showcase compiled from C++ MFC (`<afxwin.h>`, `<sql.h>`) and a Win32 `.rc` resource script to WebAssembly (`wasm32-wasi` + `wasi-libc` + MinGW-w64 headers via `mk/wasm.mk`).

## Highlights
- **Zero-rewrite blocking Win32 calls via WebAssembly JSPI**:
  - `SQLExecDirectA` (live ODBC `SELECT` / `INSERT` / `DELETE` against `Supabase_Demo`)
  - `if (DialogBoxParamA(..., IDD_NEW_ORDER, ...) == IDOK)` (compiled from `northwind.rc`)
  - `if (MessageBoxA(..., MB_YESNO) == IDYES)` (delete confirmation)
  - `if (GetSaveFileNameA(&ofn))` (CSV export without `OFN_ENABLEHOOK`)
- **Live Classic Win98 ↔ Modern Fluent skin toggle** via `RegSetValueExA` (`HKCU\Software\win32-svelte\Theme`) on the exact same `.wasm` binary.

## Building

```bash
npm run build:northwind
```
