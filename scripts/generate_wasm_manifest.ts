#!/usr/bin/env npx tsx
import fs from "fs";
import path from "path";
import { fileURLToPath } from "url";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const ROOT_DIR = path.resolve(__dirname, "..");
const PUBLIC_DIR = path.join(ROOT_DIR, "public", "wasm-demo");
const PETZOLD_SRC_DIR = path.join(ROOT_DIR, "harness", "petzold", "programming-windows-5th-edition", "src");
const WINE_SRC_DIR = path.join(ROOT_DIR, "harness", "wine", "src");
const BUILD_DIRS = [
  path.join(ROOT_DIR, "harness", "petzold", "build"),
  path.join(ROOT_DIR, "harness", "wine", "build"),
  path.join(ROOT_DIR, "harness", "frhed", "build"),
];

fs.mkdirSync(PUBLIC_DIR, { recursive: true });

function walkDir(dir: string, callback: (filePath: string) => void) {
  if (!fs.existsSync(dir)) return;
  const entries = fs.readdirSync(dir, { withFileTypes: true });
  for (const entry of entries) {
    const fullPath = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      walkDir(fullPath, callback);
    } else {
      callback(fullPath);
    }
  }
}

// Map binary name to source path
const binToSrc = new Map<string, string>();
for (const srcRoot of [PETZOLD_SRC_DIR, WINE_SRC_DIR]) {
  walkDir(srcRoot, (filePath) => {
    if (/\.(c|cpp)$/i.test(filePath)) {
      const parent = path.basename(path.dirname(filePath));
      const binName = `${parent}.wasm`;
      binToSrc.set(binName, filePath);
    }
  });
}

const EMF_DESCRIPTIONS: Record<string, string> = {
  "emf2.emf": "EMF Demo 2 - Vector Cross & Rectangle",
  "emf3.emf": "EMF Demo 3 - Colored Vector Cross & Pen",
  "emf4.emf": "EMF Demo 4 - Vector Stretch Image",
  "emf7.emf": "EMF Demo 7 - Transformed Vector Metafile",
  "emf8.emf": "EMF Demo 8 - Vector Inch Ruler with Text & Ticks",
  "emf11.emf": "EMF Demo 11 - Metric Ruler Vector Metafile",
  "emf12.emf": "EMF Demo 12 - Inch Ruler Vector Metafile",
};

export interface WasmManifestEntry {
  name: string;
  size: number;
  chapter: string;
  description: string;
}

const entries: WasmManifestEntry[] = [];
const publicFiles = fs.existsSync(PUBLIC_DIR) ? fs.readdirSync(PUBLIC_DIR).sort() : [];

for (const f of publicFiles) {
  if (!f.endsWith(".wasm") && !f.endsWith(".emf") && !f.endsWith(".wmf")) {
    continue;
  }
  const p = path.join(PUBLIC_DIR, f);
  const size = fs.statSync(p).size;

  let chap = "";
  let desc = "";

  if (f.endsWith(".emf") || f.endsWith(".wmf")) {
    chap = "Chap18";
    desc =
      EMF_DESCRIPTIONS[f] ||
      (f.endsWith(".emf") ? "Enhanced Metafile Vector Image" : "Windows Metafile Vector Image");
  } else {
    const srcFile = binToSrc.get(f);
    if (srcFile) {
      const m = srcFile.match(/Chap\d+/);
      if (m) {
        chap = m[0];
      } else if (/[/\\]wine[/\\]/i.test(srcFile)) {
        chap = "Wine";
      }
    }

    if (!chap) {
      for (const buildDir of BUILD_DIRS) {
        walkDir(buildDir, (bf) => {
          if (path.basename(bf) === f) {
            const m = bf.match(/Chap\d+/);
            if (m) {
              chap = m[0];
            } else if (/[/\\]wine[/\\]/i.test(bf)) {
              chap = "Wine";
            }
          }
        });
      }
    }

    if (srcFile && fs.existsSync(srcFile)) {
      const content = fs.readFileSync(srcFile, "latin1");
      const tm = content.match(/TEXT\s*\(\s*\"([^\"]+)\"\s*\)/);
      if (tm) {
        desc = tm[1];
      }
    }
  }

  entries.push({
    name: f,
    size,
    chapter: chap || "Win32",
    description: desc || (f.endsWith(".emf") || f.endsWith(".wmf") ? f.slice(0, -4) : f.slice(0, -5)),
  });
}

const manifestJsonPath = path.join(PUBLIC_DIR, "manifest.json");
fs.writeFileSync(manifestJsonPath, JSON.stringify(entries, null, 2) + "\n");

console.log(`✓ Generated ${entries.length} WASM manifest entries in public/wasm-demo/manifest.json`);
