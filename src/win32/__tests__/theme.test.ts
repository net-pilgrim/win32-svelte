import { kernel, SetTheme, GetTheme, type Win32Theme } from "../kernel.svelte";
import fs from "fs";
import path from "path";

console.log("Starting Win32 XP Window Decoration Theme Engine Tests...\n");

// Test 1: Default theme
console.log("Test 1: Verifying default theme setting...");
if (kernel.theme !== "xp-blue") {
  throw new Error(`Expected default theme to be 'xp-blue', got '${kernel.theme}'`);
}
console.log("✓ Default theme is 'xp-blue'");

// Test 2: Theme switching via SetTheme & GetTheme
console.log("Test 2: Testing SetTheme and GetTheme API...");
const themes: Win32Theme[] = ["classic", "xp-olive", "xp-silver", "modern", "xp-blue"];
for (const theme of themes) {
  SetTheme(theme);
  if (GetTheme() !== theme || kernel.theme !== theme) {
    throw new Error(`Failed to switch theme to '${theme}'`);
  }
}
console.log("✓ SetTheme & GetTheme correctly switch between classic, xp-olive, xp-silver, and xp-blue");

// Test 3: Verifying themes.css selectors and definitions
console.log("Test 3: Verifying themes.css rules...");
const cssPath = path.resolve(process.cwd(), "src/win32/ui/themes.css");
if (!fs.existsSync(cssPath)) {
  throw new Error("themes.css file does not exist");
}
const cssContent = fs.readFileSync(cssPath, "utf-8");

const requiredSelectors = [
  ".theme-xp-blue",
  ".theme-xp-olive",
  ".theme-xp-silver",
  ".title-bar",
  ".title-bar-controls",
  'button[aria-label="Close"]',
  'button[aria-label="Minimize"]',
  'button[aria-label="Maximize"]',
  ".taskbar",
  ".start-button",
  ".start-menu-container",
  ":-webkit-scrollbar",
  "scrollbar-color",
  "button:focus",
];

for (const sel of requiredSelectors) {
  if (!cssContent.includes(sel)) {
    throw new Error(`themes.css missing required selector: '${sel}'`);
  }
}
console.log("✓ themes.css contains all required Luna Blue, Olive, Silver, and button vector styling");

console.log("\nALL THEME ENGINE TESTS PASSED! 🎨🪟⚡🎉\n");
