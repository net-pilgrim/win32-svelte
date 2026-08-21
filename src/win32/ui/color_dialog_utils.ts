/**
 * Win32 ChooseColor Common Dialog Utilities
 * Palette swatches and COLORREF / Hex conversions.
 */

export function colorRefToHex(colorRef: number): string {
  const r = colorRef & 0xff;
  const g = (colorRef >> 8) & 0xff;
  const b = (colorRef >> 16) & 0xff;
  return `#${r.toString(16).padStart(2, "0")}${g.toString(16).padStart(2, "0")}${b.toString(16).padStart(2, "0")}`;
}

export function hexToColorRef(hex: string): number {
  const clean = hex.startsWith("#") ? hex.slice(1) : hex;
  if (clean.length === 3) {
    const r = parseInt(clean[0] + clean[0], 16) || 0;
    const g = parseInt(clean[1] + clean[1], 16) || 0;
    const b = parseInt(clean[2] + clean[2], 16) || 0;
    return (b << 16) | (g << 8) | r;
  }
  const r = parseInt(clean.slice(0, 2), 16) || 0;
  const g = parseInt(clean.slice(2, 4), 16) || 0;
  const b = parseInt(clean.slice(4, 6), 16) || 0;
  return (b << 16) | (g << 8) | r;
}

export function normalizeColor(c: string | number | undefined): { hex: string; colorRef: number } {
  if (typeof c === "number") {
    return { hex: colorRefToHex(c), colorRef: c };
  }
  if (typeof c === "string" && c.trim()) {
    const hex = c.startsWith("#") ? c : `#${c}`;
    return { hex, colorRef: hexToColorRef(hex) };
  }
  return { hex: "#000000", colorRef: 0 };
}

// Authentic 48 Windows 95/98 Basic Colors (6 rows x 8 columns)
export const BASIC_COLORS: string[] = [
  "#ff8080", "#ffff80", "#80ff80", "#00ff80", "#80ffff", "#0080ff", "#ff80c0", "#ff80ff",
  "#ff0000", "#ffff00", "#80ff00", "#00ff40", "#00ffff", "#0080c0", "#8080c0", "#ff00ff",
  "#804040", "#ff8040", "#00ff00", "#008080", "#004080", "#8080ff", "#800040", "#ff0080",
  "#800000", "#ff8000", "#008000", "#008040", "#0000ff", "#000080", "#800080", "#8000ff",
  "#400000", "#804000", "#004000", "#004040", "#000080", "#000040", "#400040", "#400080",
  "#000000", "#808000", "#808040", "#808080", "#408080", "#c0c0c0", "#400040", "#ffffff",
];

export const DEFAULT_CUSTOM_COLORS: number[] = Array(16).fill(0x00ffffff);
