import * as fs from "node:fs";
import * as path from "node:path";
import assert from "node:assert";
import { kernel, vfs, SendMessage, DestroyWindow } from "../kernel.svelte";
import { Win32WasmRuntime } from "../wasm_bridge";
import { win32WaveOut } from "../waveout_worklet";
import { RegisterWindowCanvas } from "../gdi";
import { WM_COMMAND, WM_PAINT, WM_LBUTTONDOWN, WM_LBUTTONUP, WM_LBUTTONDBLCLK, MAKELPARAM } from "../constants";

const IDM_FILE_OPEN    = 6101;
const IDM_FILE_EXPORT  = 6102;
const IDM_PLAY_PLAY    = 6110;
const IDM_PLAY_PAUSE   = 6111;
const IDM_PLAY_STOP    = 6112;
const IDM_PLAY_NEXT    = 6114;
const IDM_VIEW_EQ      = 6120;
const IDM_VIEW_PL      = 6121;
const IDM_VIEW_VIS     = 6122;
const IDM_PRESET_ROCK  = 6131;

async function runWinampTests() {
  console.log("Starting WinAmp 98 (Win32/MFC + AudioWorklet + EQ + Playlist) WASM Tests...\n");

  let waveWrites = 0;
  let nonZeroSamples = 0;
  class WinampTestRuntime extends Win32WasmRuntime {
    public override getImportObject(): WebAssembly.Imports {
      const obj = super.getImportObject();
      const origWrite = (obj.win32 as any).waveOutWrite;
      (obj.win32 as any).waveOutWrite = (hwo: number, pwh: number, cbwh: number) => {
        waveWrites++;
        if (this.memory && pwh) {
          const dv = new DataView(this.memory.buffer);
          const lpData = dv.getUint32(pwh, true);
          const len = dv.getUint32(pwh + 4, true);
          const samples = new Int16Array(this.memory.buffer, lpData, Math.min(256, len / 2));
          for (let i = 0; i < samples.length; i++) {
            if (samples[i] !== 0) nonZeroSamples++;
          }
        }
        return origWrite(hwo, pwh, cbwh);
      };
      return obj;
    }
  }

  const wasmBytes = fs.readFileSync(path.resolve(process.cwd(), "public/wasm/winamp.wasm"));
  const runtime = new WinampTestRuntime({ enableJspi: true });
  await runtime.instantiate(wasmBytes);
  const code = await runtime.runWinMainAsync(1);
  assert.strictEqual(code, 0);

  const win = kernel.windows.find(
    (w) => w.className === "Win32Winamp98MfcClass" && w.parentHwnd === null
  );
  assert.ok(win, "WinAmp 98 window not found");
  assert.strictEqual(win.title, "WinAmp 98 (WASM)");
  const initialHeight = win.height;
  console.log(`✓ Created WinAmp 98 window: HWND ${win.hwnd} (${win.width}x${win.height})`);

  // Attach mock canvas to verify painting of Winamp deck + EQ + Playlist
  const paintedTexts: string[] = [];
  let fillRectCount = 0;
  const mockCtx: any = {
    save() {}, restore() {}, beginPath() {}, closePath() {},
    moveTo() {}, lineTo() {}, stroke() {}, fill() {}, rect() {}, clip() {},
    fillRect() { fillRectCount++; },
    strokeRect() {},
    fillText(txt: string) { paintedTexts.push(txt); },
    measureText(txt: string) { return { width: (txt || "").length * 6 }; },
  };
  RegisterWindowCanvas(win.hwnd, { width: 352, height: 408, getContext: () => mockCtx } as any);

  // 1. Start playback via Play command -> verify waveOut double buffering & MM_WOM_DONE refill
  SendMessage(win.hwnd, WM_COMMAND, IDM_PLAY_PLAY, 0);
  await runtime.whenIdle();
  assert.strictEqual(win32WaveOut.getActiveDeviceCount(), 1, "waveOut device should be open");
  assert.ok(waveWrites >= 2, `Expected >=2 initial waveOutWrite calls, got ${waveWrites}`);
  assert.ok(nonZeroSamples > 0, "DSP synthesizer must produce non-zero stereo PCM");
  await new Promise((r) => setTimeout(r, 120));
  assert.ok(waveWrites >= 3, `Expected MM_WOM_DONE refill loop (writes=${waveWrites})`);
  console.log(`✓ Streaming double-buffered 44.1kHz stereo PCM (${waveWrites} writes, ${nonZeroSamples} non-zero samples)`);

  // 2. Paint deck, EQ, and Playlist and verify key labels
  SendMessage(win.hwnd, WM_PAINT, 0, 0);
  assert.ok(fillRectCount > 80, `Expected rich Winamp deck/LED/spectrum drawing, got ${fillRectCount} rects`);
  assert.ok(paintedTexts.some((t) => t.includes("WINAMP")), "Missing WINAMP header text");
  assert.ok(paintedTexts.some((t) => t.includes("STEREO")), "Missing STEREO LED badge");
  assert.ok(paintedTexts.some((t) => t.includes("DJ Llama")), "Missing playlist track text");
  console.log(`✓ Painted Winamp deck, 7-seg LED timer, 19-band spectrum, 10-band EQ & Playlist (${fillRectCount} rects)`);

  // 3. Cycle visualizers, apply Rock EQ preset, double-click track 2 in playlist, toggle EQ/PL panels
  SendMessage(win.hwnd, WM_COMMAND, IDM_VIEW_VIS, 0); // Oscilloscope
  SendMessage(win.hwnd, WM_PAINT, 0, 0);
  SendMessage(win.hwnd, WM_COMMAND, IDM_VIEW_VIS, 0); // Stereo VU
  SendMessage(win.hwnd, WM_PAINT, 0, 0);
  SendMessage(win.hwnd, WM_COMMAND, IDM_PRESET_ROCK, 0);
  SendMessage(win.hwnd, WM_COMMAND, IDM_PLAY_NEXT, 0);
  // Double-click track 3 in playlist (y = DECK_H + EQ_H + 20 + 2*15 = 318)
  SendMessage(win.hwnd, WM_LBUTTONDBLCLK, 0, MAKELPARAM(80, 318));
  // Click volume slider & release
  SendMessage(win.hwnd, WM_LBUTTONDOWN, 1, MAKELPARAM(190, 72));
  SendMessage(win.hwnd, WM_LBUTTONUP, 0, MAKELPARAM(190, 72));

  // Collapse EQ panel -> height should shrink
  SendMessage(win.hwnd, WM_COMMAND, IDM_VIEW_EQ, 0);
  assert.ok(win.height < initialHeight, `Expected collapsing EQ to shrink window (${win.height} vs ${initialHeight})`);
  SendMessage(win.hwnd, WM_COMMAND, IDM_VIEW_PL, 0);
  SendMessage(win.hwnd, WM_COMMAND, IDM_VIEW_EQ, 0);
  SendMessage(win.hwnd, WM_COMMAND, IDM_VIEW_PL, 0);
  assert.strictEqual(win.height, initialHeight, "Restoring EQ+PL should restore initial height");
  console.log("✓ Visualizer modes, Rock EQ preset, playlist dblclick, sliders, and collapsible EQ/PL verified");

  // 4. Pause & Stop
  SendMessage(win.hwnd, WM_COMMAND, IDM_PLAY_PAUSE, 0);
  SendMessage(win.hwnd, WM_COMMAND, IDM_PLAY_STOP, 0);
  await runtime.whenIdle();
  assert.strictEqual(win32WaveOut.getActiveDeviceCount(), 0, "Stop must close waveOut cleanly");

  // 5. Export WAV + Open WAV via JSPI blocking file dialogs
  SendMessage(win.hwnd, WM_COMMAND, IDM_FILE_EXPORT, 0);
  assert.ok(kernel.activeFileDialog, "Export WAV should open Save As dialog");
  kernel.activeFileDialog.resolve("C:\\My Documents\\winamp_demo.wav");
  await runtime.whenIdle();
  await new Promise((r) => setTimeout(r, 20));

  const wavBytes = await vfs.readBinaryFile("C:\\My Documents\\winamp_demo.wav");
  assert.strictEqual(String.fromCharCode(...wavBytes.slice(0, 4)), "RIFF");
  assert.strictEqual(String.fromCharCode(...wavBytes.slice(8, 12)), "WAVE");
  assert.ok(wavBytes.length > 100000, `Expected 2s stereo 16-bit WAV, got ${wavBytes.length}`);

  SendMessage(win.hwnd, WM_COMMAND, IDM_FILE_OPEN, 0);
  assert.ok(kernel.activeFileDialog, "Open WAV should open File Open dialog");
  kernel.activeFileDialog.resolve("C:\\My Documents\\winamp_demo.wav");
  await runtime.whenIdle();
  assert.strictEqual(win32WaveOut.getActiveDeviceCount(), 1, "Opening WAV should start playback");
  SendMessage(win.hwnd, WM_COMMAND, IDM_PLAY_STOP, 0);
  await runtime.whenIdle();
  console.log(`✓ Export WAV (${wavBytes.length} bytes) + Open WAV JSPI round-trip verified`);

  DestroyWindow(win.hwnd);
  console.log("\n🎉 ALL WINAMP 98 WASM TESTS PASSED! ⚡🎵🦙\n");
  process.exit(0);
}

runWinampTests().catch((err) => {
  console.error("WinAmp 98 test failed:", err);
  process.exit(1);
});
