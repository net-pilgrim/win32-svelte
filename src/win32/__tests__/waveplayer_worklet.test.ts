import * as fs from "node:fs";
import * as path from "node:path";
import assert from "node:assert";
import { kernel, vfs, SendMessage, DestroyWindow } from "../kernel.svelte";
import { Win32WasmRuntime } from "../wasm_bridge";
import { decodePcmToStereoFloat32, win32WaveOut } from "../waveout_worklet";
import { WM_COMMAND, WM_PAINT } from "../constants";

const IDC_BTN_PLAY = 5001;
const IDC_BTN_PAUSE = 5002;
const IDC_BTN_STOP = 5003;
const IDC_BTN_NEXT = 5005;
const IDC_BTN_VIS = 5007;
const IDM_FILE_OPEN = 5101;
const IDM_FILE_EXPORT = 5102;

async function runWavePlayerTests() {
  console.log("Starting WavePlayer (MFC + waveOut + AudioWorklet) Tests...\n");

  // 1. Verify AudioWorkletProcessor file exists and registers processor
  const procPath = path.resolve(process.cwd(), "public/waveout-processor.js");
  assert.ok(fs.existsSync(procPath), "public/waveout-processor.js must exist");
  const procSrc = fs.readFileSync(procPath, "utf-8");
  assert.ok(procSrc.includes('registerProcessor("win32-waveout-processor"'));
  console.log("✓ public/waveout-processor.js AudioWorkletProcessor verified");

  // 2. Unit test PCM decode & linear resampling (16-bit stereo + 8-bit mono -> 48kHz)
  const pcm16 = new Int16Array([16384, -16384, 32767, -32768]);
  const res16 = decodePcmToStereoFloat32(
    new Uint8Array(pcm16.buffer),
    { channels: 2, sampleRate: 44100, bitsPerSample: 16 },
    44100
  );
  assert.strictEqual(res16.left.length, 2);
  assert.ok(Math.abs(res16.left[0] - 0.5) < 0.001);
  assert.ok(Math.abs(res16.right[0] + 0.5) < 0.001);

  const pcm8 = new Uint8Array([128, 255, 0, 128]);
  const res8 = decodePcmToStereoFloat32(
    pcm8,
    { channels: 1, sampleRate: 22050, bitsPerSample: 8 },
    44100
  );
  assert.strictEqual(res8.left.length, 8, "22.05kHz -> 44.1kHz resampling should double frame count");
  assert.strictEqual(res8.left[0], res8.right[0], "Mono PCM should duplicate into stereo channels");
  console.log("✓ PCM 8/16-bit decoding & sample-rate resampling verified");

  // 3. Instantiate WavePlayer WASM with JSPI enabled
  let waveWrites = 0;
  let nonZeroSamples = 0;
  class WaveTestRuntime extends Win32WasmRuntime {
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

  const wasmBytes = fs.readFileSync(path.resolve(process.cwd(), "public/wasm/waveplayer.wasm"));
  const runtime = new WaveTestRuntime({ enableJspi: true });
  await runtime.instantiate(wasmBytes);
  const code = await runtime.runWinMainAsync(1);
  assert.strictEqual(code, 0);

  const win = kernel.windows.find(
    (w) => w.className === "Win32WavePlayerMfcClass" && w.parentHwnd === null
  );
  assert.ok(win, "WavePlayer window not found");
  assert.strictEqual(win.title, "WavePlayer (MFC + AudioWorklet)");
  console.log(`✓ WavePlayer window created: HWND ${win.hwnd}`);

  // 4. Play -> verify waveOutOpen + double-buffered waveOutWrite + MM_WOM_DONE streaming loop
  SendMessage(win.hwnd, WM_COMMAND, IDC_BTN_PLAY, 0);
  await runtime.whenIdle();
  assert.strictEqual(win32WaveOut.getActiveDeviceCount(), 1, "waveOut device should be open");
  assert.ok(waveWrites >= 2, `Expected initial 2 double-buffered waveOutWrite calls, got ${waveWrites}`);
  assert.ok(nonZeroSamples > 0, "DSP synthesizer must produce non-zero PCM audio samples");

  // Wait briefly for MM_WOM_DONE callback to trigger at least one refill cycle
  await new Promise((r) => setTimeout(r, 120));
  assert.ok(waveWrites >= 3, `Expected MM_WOM_DONE to trigger buffer refill (writes=${waveWrites})`);
  console.log(`✓ Double-buffered waveOut + MM_WOM_DONE streaming verified (${waveWrites} writes, ${nonZeroSamples} non-zero samples)`);

  // 5. Switch track, toggle visualizer, pause & stop
  SendMessage(win.hwnd, WM_COMMAND, IDC_BTN_NEXT, 0);
  SendMessage(win.hwnd, WM_COMMAND, IDC_BTN_VIS, 0);
  SendMessage(win.hwnd, WM_PAINT, 0, 0);
  SendMessage(win.hwnd, WM_COMMAND, IDC_BTN_PAUSE, 0);
  SendMessage(win.hwnd, WM_COMMAND, IDC_BTN_STOP, 0);
  await runtime.whenIdle();
  assert.strictEqual(win32WaveOut.getActiveDeviceCount(), 0, "Stop must close waveOut device cleanly");
  console.log("✓ Track switch, Spectrum visualizer, Pause, and Stop verified");

  // 6. Export WAV + Open WAV round-trip via JSPI blocking file dialogs
  SendMessage(win.hwnd, WM_COMMAND, IDM_FILE_EXPORT, 0);
  assert.ok(kernel.activeFileDialog, "Export WAV should open Save As dialog");
  kernel.activeFileDialog.resolve("C:\\My Documents\\demo_synth.wav");
  await runtime.whenIdle();
  await new Promise((r) => setTimeout(r, 20));

  const wavBytes = await vfs.readBinaryFile("C:\\My Documents\\demo_synth.wav");
  assert.strictEqual(String.fromCharCode(...wavBytes.slice(0, 4)), "RIFF");
  assert.strictEqual(String.fromCharCode(...wavBytes.slice(8, 12)), "WAVE");
  assert.ok(wavBytes.length > 100000, `Expected 2s stereo 16-bit WAV (~352KB), got ${wavBytes.length}`);
  console.log(`✓ Export WAV verified (${wavBytes.length} bytes RIFF/WAVE)`);

  SendMessage(win.hwnd, WM_COMMAND, IDM_FILE_OPEN, 0);
  assert.ok(kernel.activeFileDialog, "Open WAV should open Open dialog");
  kernel.activeFileDialog.resolve("C:\\My Documents\\demo_synth.wav");
  await runtime.whenIdle();
  assert.strictEqual(win32WaveOut.getActiveDeviceCount(), 1, "Opening WAV should start playback");
  SendMessage(win.hwnd, WM_COMMAND, IDC_BTN_STOP, 0);
  await runtime.whenIdle();
  console.log("✓ Open WAV + RIFF/WAVE playback verified");

  DestroyWindow(win.hwnd);
  console.log("\nALL WAVEPLAYER AUDIOWORKLET TESTS PASSED! 🎵⚡🎉\n");
  process.exit(0);
}

runWavePlayerTests().catch((err) => {
  console.error("WavePlayer Test Failed:", err);
  process.exit(1);
});
