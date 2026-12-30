// Default manifest for in-repo Wine binaries; extended dynamically from
// public/wasm-demo/manifest.json when Petzold binaries are built locally.
export interface WasmManifestEntry {
  name: string;
  size: number;
  chapter: string;
  description: string;
}

export const WASM_FILES_MANIFEST: WasmManifestEntry[] = [
  { name: "calc.wasm", size: 638075, chapter: "Wine", description: "calc" },
  { name: "clock.wasm", size: 542999, chapter: "Wine", description: "clock" },
  { name: "frhed.wasm", size: 211275, chapter: "Win32", description: "Frhed Hex Editor" },
  { name: "notepad.wasm", size: 605929, chapter: "Wine", description: "notepad" },
  { name: "winefile.wasm", size: 50610, chapter: "Wine", description: "Wine File Manager" },
  { name: "winemine.wasm", size: 50595, chapter: "Wine", description: "winemine" },
];
