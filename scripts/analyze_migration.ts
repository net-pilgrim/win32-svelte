#!/usr/bin/env npx tsx
import * as fs from "node:fs";
import * as path from "node:path";
import {
  analyzeBinary,
  analyzeSourceText,
  formatMigrationReportText,
  type MigrationReport,
} from "../src/win32/migration_analyzer";

const args = process.argv.slice(2);
const asJson = args.includes("--json");
const targets = args.filter((a) => !a.startsWith("--"));

if (targets.length === 0) {
  console.error("Usage: npm run analyze -- <file-or-dir> [--json]");
  process.exit(1);
}

function collectFiles(p: string): string[] {
  const stat = fs.statSync(p);
  if (stat.isFile()) return [p];
  const out: string[] = [];
  for (const entry of fs.readdirSync(p, { withFileTypes: true })) {
    if (entry.name.startsWith(".") || entry.name === "node_modules") continue;
    const full = path.join(p, entry.name);
    if (entry.isDirectory()) out.push(...collectFiles(full));
    else if (/\.(c|cpp|h|hpp|rc|wasm|exe|dll)$/i.test(entry.name)) out.push(full);
  }
  return out;
}

const reports: MigrationReport[] = [];
for (const t of targets) {
  for (const file of collectFiles(path.resolve(t))) {
    const ext = path.extname(file).toLowerCase();
    const label = path.relative(process.cwd(), file) || path.basename(file);
    if (ext === ".wasm" || ext === ".exe" || ext === ".dll") {
      reports.push(analyzeBinary(new Uint8Array(fs.readFileSync(file)), label));
    } else {
      reports.push(analyzeSourceText(fs.readFileSync(file, "utf-8"), label));
    }
  }
}

if (asJson) {
  console.log(JSON.stringify(reports, null, 2));
} else {
  for (const r of reports) {
    console.log(formatMigrationReportText(r));
    console.log("");
  }
}
process.exit(0);
