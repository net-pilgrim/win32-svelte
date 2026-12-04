import { kernel } from "../kernel.svelte";
import {
  colorRefToHex,
  hexToColorRef,
  normalizeColor,
  BASIC_COLORS,
  DEFAULT_CUSTOM_COLORS,
} from "../ui/color_dialog_utils";
import type { ChooseColorResult } from "../types";

async function runColorDialogTests() {
  console.log("Starting Win32 Color Dialog Tests...\n");

  console.log("Test 1: COLORREF <-> Hex string conversions...");
  // COLORREF is 0x00bbggrr
  // Pure Red: r=255, g=0, b=0 -> 0x000000ff
  if (hexToColorRef("#ff0000") !== 0x000000ff) {
    throw new Error(`Expected 0x000000ff for #ff0000, got 0x${hexToColorRef("#ff0000").toString(16)}`);
  }
  if (colorRefToHex(0x000000ff) !== "#ff0000") {
    throw new Error(`Expected #ff0000 for 0x000000ff, got ${colorRefToHex(0x000000ff)}`);
  }
  // Pure Green: r=0, g=255, b=0 -> 0x0000ff00
  if (hexToColorRef("#00ff00") !== 0x0000ff00) {
    throw new Error(`Expected 0x0000ff00 for #00ff00, got 0x${hexToColorRef("#00ff00").toString(16)}`);
  }
  if (colorRefToHex(0x0000ff00) !== "#00ff00") {
    throw new Error(`Expected #00ff00 for 0x0000ff00, got ${colorRefToHex(0x0000ff00)}`);
  }
  // Pure Blue: r=0, g=0, b=255 -> 0x00ff0000
  if (hexToColorRef("#0000ff") !== 0x00ff0000) {
    throw new Error(`Expected 0x00ff0000 for #0000ff, got 0x${hexToColorRef("#0000ff").toString(16)}`);
  }
  if (colorRefToHex(0x00ff0000) !== "#0000ff") {
    throw new Error(`Expected #0000ff for 0x00ff0000, got ${colorRefToHex(0x00ff0000)}`);
  }
  // Teal: #008080 -> r=0, g=128, b=128 -> 0x00808000
  if (hexToColorRef("#008080") !== 0x00808000) {
    throw new Error(`Expected 0x00808000 for #008080, got 0x${hexToColorRef("#008080").toString(16)}`);
  }
  console.log("✓ COLORREF <-> Hex string conversions match Win32 RGB macro layout");

  console.log("Test 2: normalizeColor helper...");
  const norm1 = normalizeColor(0x000000ff);
  if (norm1.hex !== "#ff0000" || norm1.colorRef !== 0x000000ff) {
    throw new Error("normalizeColor failed for numeric COLORREF");
  }
  const norm2 = normalizeColor("#008080");
  if (norm2.hex !== "#008080" || norm2.colorRef !== 0x00808000) {
    throw new Error("normalizeColor failed for hex string");
  }
  const norm3 = normalizeColor(undefined);
  if (norm3.hex !== "#000000" || norm3.colorRef !== 0) {
    throw new Error("normalizeColor failed for undefined");
  }
  console.log("✓ normalizeColor handles numeric COLORREF, hex string, and defaults");

  console.log("Test 3: Swatch palette verification...");
  if (BASIC_COLORS.length !== 48) {
    throw new Error(`Expected 48 basic colors, got ${BASIC_COLORS.length}`);
  }
  if (DEFAULT_CUSTOM_COLORS.length !== 16) {
    throw new Error(`Expected 16 custom color slots, got ${DEFAULT_CUSTOM_COLORS.length}`);
  }
  for (const c of BASIC_COLORS) {
    if (!/^#[0-9a-fA-F]{6}$/.test(c)) {
      throw new Error(`Invalid basic color format: ${c}`);
    }
  }
  console.log("✓ 48 basic color swatches and 16 custom color slots verified");

  console.log("Test 4: ChooseColor promise lifecycle on kernel...");
  const dialogPromise = kernel.ChooseColor({ title: "Custom Color", color: "#008080" });
  if (!kernel.activeColorDialog) {
    throw new Error("ChooseColor did not set kernel.activeColorDialog");
  }
  if (kernel.activeColorDialog.options.title !== "Custom Color") {
    throw new Error("Active color dialog title mismatch");
  }

  const expectedResult: ChooseColorResult = {
    color: "#ff00ff",
    colorRef: 0x00ff00ff,
    customColors: [...DEFAULT_CUSTOM_COLORS],
  };

  kernel.activeColorDialog.resolve(expectedResult);
  const resolved = await dialogPromise;

  if (!resolved || resolved.color !== "#ff00ff" || resolved.colorRef !== 0x00ff00ff) {
    throw new Error("ChooseColor did not resolve with expected color result");
  }
  if (kernel.activeColorDialog !== null) {
    throw new Error("kernel.activeColorDialog was not cleared after resolution");
  }
  console.log("✓ ChooseColor opens, resolves caller, and resets activeColorDialog");

  console.log("Test 5: ChooseColor cancellation handling...");
  const cancelPromise = kernel.ChooseColor({ color: "#123456" });
  const activeDlg = kernel.activeColorDialog;
  if (!activeDlg) {
    throw new Error("Active color dialog not set for cancel test");
  }
  (activeDlg as any).resolve(null);
  const cancelResult = await cancelPromise;
  if (cancelResult !== null) {
    throw new Error("Canceling dialog should resolve with null");
  }
  console.log("✓ Canceling ChooseColor resolves to null");

  console.log("\nALL COLOR DIALOG TESTS PASSED! 🎨⚡🎉");
}

runColorDialogTests().catch((err) => {
  console.error("Color Dialog Test Failure:", err);
  process.exit(1);
});
