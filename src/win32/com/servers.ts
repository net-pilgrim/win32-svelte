import { DispatchObject } from "./dispatch";
import { MessageBeep } from "../audio";
import { audio, vfs, kernel, SendMessage, DestroyWindow } from "../kernel.svelte";
import { GetWindowCanvas } from "../gdi";
import {
  WM_COMMAND,
  WM_PAINT,
  WM_LBUTTONDOWN,
  WM_LBUTTONUP,
  WM_RBUTTONDOWN,
  WM_RBUTTONUP,
  WM_MOUSEMOVE,
  MK_LBUTTON,
  MK_RBUTTON,
  MAKELPARAM,
} from "../constants";

/**
 * Automatable Server: Calc.Engine
 * CLSID: {3B8A8820-2E24-11D1-A2A9-00A0C9062910}
 */
export class CalcEngineServer extends DispatchObject {
  private lastResult = 0;

  public Add(a: number, b: number): number {
    this.lastResult = Number(a) + Number(b);
    return this.lastResult;
  }

  public Subtract(a: number, b: number): number {
    this.lastResult = Number(a) - Number(b);
    return this.lastResult;
  }

  public Multiply(a: number, b: number): number {
    this.lastResult = Number(a) * Number(b);
    return this.lastResult;
  }

  public Divide(a: number, b: number): number {
    if (Number(b) === 0) {
      throw new Error("Division by zero");
    }
    this.lastResult = Number(a) / Number(b);
    return this.lastResult;
  }

  public Eval(expression: string): number {
    // Sanitize arithmetic expression (only numbers, operators, parens, dots, spaces)
    const sanitized = String(expression).replace(/[^0-9+\-*/().\s]/g, "");
    if (!sanitized.trim()) return 0;
    try {
      // Safe math eval via Function
      const fn = new Function(`"use strict"; return (${sanitized});`);
      const val = fn();
      this.lastResult = typeof val === "number" ? val : 0;
      return this.lastResult;
    } catch {
      throw new Error(`Invalid mathematical expression: ${expression}`);
    }
  }

  public GetLastResult(): number {
    return this.lastResult;
  }

  public Clear(): number {
    this.lastResult = 0;
    return 0;
  }
}

/**
 * Automatable Server: Audio.Synthesizer
 * CLSID: {7C9B9930-2E24-11D1-A2A9-00A0C9062920}
 */
export class AudioSynthesizerServer extends DispatchObject {
  public PlayChord(): boolean {
    audio.playChord();
    return true;
  }

  public PlayDing(): boolean {
    audio.playDing();
    return true;
  }

  public PlayChime(): boolean {
    audio.playChime();
    return true;
  }

  public PlayTada(): boolean {
    audio.playTada();
    return true;
  }

  public PlayClick(): boolean {
    audio.playClick();
    return true;
  }

  public Beep(uType = 0): boolean {
    MessageBeep(Number(uType));
    return true;
  }
}

/**
 * Automatable Server: Notepad.Document
 * CLSID: {9D0C0040-2E24-11D1-A2A9-00A0C9062930}
 */
export class NotepadDocumentServer extends DispatchObject {
  private content = "";

  constructor(initialText = "") {
    super();
    this.content = initialText;
  }

  public GetText(): string {
    return this.content;
  }

  public SetText(text: string): boolean {
    this.content = String(text ?? "");
    return true;
  }

  public AppendText(text: string): boolean {
    this.content += String(text ?? "");
    return true;
  }

  public AppendLine(line: string): boolean {
    if (this.content.length > 0 && !this.content.endsWith("\n")) {
      this.content += "\r\n";
    }
    this.content += String(line ?? "") + "\r\n";
    return true;
  }

  public GetLineCount(): number {
    if (!this.content) return 0;
    const trimmed = this.content.endsWith("\n") ? this.content.slice(0, -1).replace(/\r$/, "") : this.content;
    if (!trimmed) return 0;
    return trimmed.split(/\r?\n/).length;
  }

  public Clear(): boolean {
    this.content = "";
    return true;
  }
}

/**
 * Automatable Server: Explorer.VFS
 * CLSID: {AE1D1150-2E24-11D1-A2A9-00A0C9062940}
 */
export class ExplorerVFSServer extends DispatchObject {
  public async GetFiles(dirPath = "C:\\"): Promise<string[]> {
    const entries = await vfs.getDirectoryEntries(dirPath);
    return entries.map((e) => e.name);
  }

  public async ReadFile(filePath: string): Promise<string> {
    const hFile = await vfs.CreateFile(filePath, 0x80000000, 0, 3, 0x80);
    if (hFile === 0) {
      throw new Error(`Failed to open file: ${filePath}`);
    }
    const res = await vfs.ReadFile(hFile, 1024 * 1024);
    await vfs.CloseHandle(hFile);
    return new TextDecoder().decode(res.buffer);
  }

  public async WriteFile(filePath: string, content: string): Promise<number> {
    const hFile = await vfs.CreateFile(filePath, 0x40000000, 0, 2, 0x80);
    if (hFile === 0) {
      throw new Error(`Failed to create file: ${filePath}`);
    }
    const res = await vfs.WriteFile(hFile, content);
    await vfs.CloseHandle(hFile);
    return res.bytesWritten;
  }

  public async DeleteFile(filePath: string): Promise<boolean> {
    return await vfs.DeleteFile(filePath);
  }
}

/**
 * Automatable Application Server: WavePlayer.Application
 * CLSID: {BF2E2260-2E24-11D1-A2A9-00A0C9062950}
 * Launches and controls the compiled C++ MFC WavePlayer WASM app via Win32 messages.
 */
export class WavePlayerAppServer extends DispatchObject {
  private hwnd: number | null = null;
  private currentTrack = 0;

  private findWindow(): number | null {
    if (this.hwnd && kernel.getWindow(this.hwnd)) return this.hwnd;
    const win = kernel.windows.find(
      (w) => w.className === "Win32WavePlayerMfcClass" && w.parentHwnd === null
    );
    this.hwnd = win ? win.hwnd : null;
    return this.hwnd;
  }

  public async Open(x = 180, y = 90): Promise<number> {
    const existing = this.findWindow();
    if (existing) {
      kernel.SwitchToWindow(existing);
      return existing;
    }
    const { StartWasmApp } = await import("../../samples/wasm_app");
    await StartWasmApp(Number(x), Number(y), "/wasm/waveplayer.wasm");
    const hwnd = this.findWindow();
    if (!hwnd) throw new Error("Failed to launch WavePlayer WASM application");
    this.currentTrack = 0;
    return hwnd;
  }

  public GetHwnd(): number {
    return this.findWindow() ?? 0;
  }

  public Play(): boolean {
    const hwnd = this.findWindow();
    if (!hwnd) return false;
    SendMessage(hwnd, WM_COMMAND, 5001 /* IDC_BTN_PLAY */, 0);
    return true;
  }

  public Pause(): boolean {
    const hwnd = this.findWindow();
    if (!hwnd) return false;
    SendMessage(hwnd, WM_COMMAND, 5002 /* IDC_BTN_PAUSE */, 0);
    return true;
  }

  public Stop(): boolean {
    const hwnd = this.findWindow();
    if (!hwnd) return false;
    SendMessage(hwnd, WM_COMMAND, 5003 /* IDC_BTN_STOP */, 0);
    return true;
  }

  public NextTrack(): number {
    const hwnd = this.findWindow();
    if (!hwnd) return -1;
    SendMessage(hwnd, WM_COMMAND, 5005 /* IDC_BTN_NEXT */, 0);
    this.currentTrack = (this.currentTrack + 1) % 4;
    return this.currentTrack;
  }

  public PrevTrack(): number {
    const hwnd = this.findWindow();
    if (!hwnd) return -1;
    SendMessage(hwnd, WM_COMMAND, 5004 /* IDC_BTN_PREV */, 0);
    this.currentTrack = (this.currentTrack + 3) % 4;
    return this.currentTrack;
  }

  public SelectTrack(index: number): number {
    const hwnd = this.findWindow();
    if (!hwnd) return -1;
    const target = ((Number(index) | 0) % 4 + 4) % 4;
    let guard = 0;
    while (this.currentTrack !== target && guard++ < 4) {
      this.NextTrack();
    }
    return this.currentTrack;
  }

  public ToggleVisualizer(): boolean {
    const hwnd = this.findWindow();
    if (!hwnd) return false;
    SendMessage(hwnd, WM_COMMAND, 5007 /* IDC_BTN_VIS */, 0);
    SendMessage(hwnd, WM_PAINT, 0, 0);
    return true;
  }

  public Close(): boolean {
    const hwnd = this.findWindow();
    if (!hwnd) return false;
    DestroyWindow(hwnd);
    this.hwnd = null;
    return true;
  }
}

/**
 * Automatable Application Server: Paint.Application
 * CLSID: {C03F3370-2E24-11D1-A2A9-00A0C9062960}
 * Launches and drives the compiled C++ MFC Windows 98 Paint WASM app via Win32 input & command messages.
 */
export class PaintAppServer extends DispatchObject {
  private static readonly CANVAS_X = 64; // TOOLBOX_W (58) + WORKSPACE_PAD (6)
  private static readonly CANVAS_Y = 6;
  private hwnd: number | null = null;

  private findWindow(): number | null {
    if (this.hwnd && kernel.getWindow(this.hwnd)) return this.hwnd;
    const win = kernel.windows.find(
      (w) => w.className === "MspaintMfcWasmClass" && w.parentHwnd === null
    );
    this.hwnd = win ? win.hwnd : null;
    return this.hwnd;
  }

  private clickClient(hwnd: number, x: number, y: number, right = false): void {
    const lp = MAKELPARAM(x | 0, y | 0);
    SendMessage(hwnd, right ? WM_RBUTTONDOWN : WM_LBUTTONDOWN, right ? MK_RBUTTON : MK_LBUTTON, lp);
    SendMessage(hwnd, right ? WM_RBUTTONUP : WM_LBUTTONUP, 0, lp);
  }

  private dragCanvas(hwnd: number, x0: number, y0: number, x1: number, y1: number): void {
    const p0 = MAKELPARAM((PaintAppServer.CANVAS_X + Number(x0)) | 0, (PaintAppServer.CANVAS_Y + Number(y0)) | 0);
    const p1 = MAKELPARAM((PaintAppServer.CANVAS_X + Number(x1)) | 0, (PaintAppServer.CANVAS_Y + Number(y1)) | 0);
    SendMessage(hwnd, WM_LBUTTONDOWN, MK_LBUTTON, p0);
    SendMessage(hwnd, WM_MOUSEMOVE, MK_LBUTTON, p1);
    SendMessage(hwnd, WM_LBUTTONUP, 0, p1);
    SendMessage(hwnd, WM_PAINT, 0, 0);
  }

  private selectTool(hwnd: number, toolIdx: number): void {
    const col = toolIdx % 2;
    const row = Math.floor(toolIdx / 2);
    this.clickClient(hwnd, 4 + col * 25 + 12, 4 + row * 25 + 12);
  }

  public async Open(x = 120, y = 40): Promise<number> {
    const existing = this.findWindow();
    if (existing) {
      kernel.SwitchToWindow(existing);
      return existing;
    }
    const { StartWasmApp } = await import("../../samples/wasm_app");
    await StartWasmApp(Number(x), Number(y), "/wasm/mspaint.wasm");
    const hwnd = this.findWindow();
    if (!hwnd) throw new Error("Failed to launch Paint WASM application");
    SendMessage(hwnd, WM_PAINT, 0, 0);
    return hwnd;
  }

  public GetHwnd(): number {
    return this.findWindow() ?? 0;
  }

  public SelectColor(paletteIndex: number, rightButton = false): boolean {
    const hwnd = this.findWindow();
    if (!hwnd) return false;
    const win = kernel.getWindow(hwnd);
    if (!win) return false;
    const canvas = GetWindowCanvas(hwnd);
    const clientH = canvas ? canvas.height : win.height;
    const colorTop = clientH - 22 - 46;
    const idx = Math.max(0, Math.min(27, Number(paletteIndex) | 0));
    const row = Math.floor(idx / 14);
    const col = idx % 14;
    this.clickClient(hwnd, 44 + col * 16 + 7, colorTop + 7 + row * 16 + 7, Boolean(rightButton));
    return true;
  }

  public DrawLine(x0: number, y0: number, x1: number, y1: number): boolean {
    const hwnd = this.findWindow();
    if (!hwnd) return false;
    this.selectTool(hwnd, 10 /* TOOL_LINE */);
    this.dragCanvas(hwnd, x0, y0, x1, y1);
    return true;
  }

  public DrawRect(x0: number, y0: number, x1: number, y1: number): boolean {
    const hwnd = this.findWindow();
    if (!hwnd) return false;
    this.selectTool(hwnd, 12 /* TOOL_RECT */);
    this.dragCanvas(hwnd, x0, y0, x1, y1);
    return true;
  }

  public DrawEllipse(x0: number, y0: number, x1: number, y1: number): boolean {
    const hwnd = this.findWindow();
    if (!hwnd) return false;
    this.selectTool(hwnd, 14 /* TOOL_ELLIPSE */);
    this.dragCanvas(hwnd, x0, y0, x1, y1);
    return true;
  }

  public FloodFill(x: number, y: number): boolean {
    const hwnd = this.findWindow();
    if (!hwnd) return false;
    this.selectTool(hwnd, 3 /* TOOL_FILL */);
    this.clickClient(hwnd, PaintAppServer.CANVAS_X + Number(x), PaintAppServer.CANVAS_Y + Number(y));
    SendMessage(hwnd, WM_PAINT, 0, 0);
    return true;
  }

  public InvertColors(): boolean {
    const hwnd = this.findWindow();
    if (!hwnd) return false;
    SendMessage(hwnd, WM_COMMAND, 1304 /* IDM_IMG_INVERT */, 0);
    SendMessage(hwnd, WM_PAINT, 0, 0);
    return true;
  }

  public FlipHorizontal(): boolean {
    const hwnd = this.findWindow();
    if (!hwnd) return false;
    SendMessage(hwnd, WM_COMMAND, 1301 /* IDM_IMG_FLIP_H */, 0);
    SendMessage(hwnd, WM_PAINT, 0, 0);
    return true;
  }

  public Clear(): boolean {
    const hwnd = this.findWindow();
    if (!hwnd) return false;
    SendMessage(hwnd, WM_COMMAND, 1305 /* IDM_IMG_CLEAR */, 0);
    SendMessage(hwnd, WM_PAINT, 0, 0);
    return true;
  }

  public Close(): boolean {
    const hwnd = this.findWindow();
    if (!hwnd) return false;
    DestroyWindow(hwnd);
    this.hwnd = null;
    return true;
  }
}
