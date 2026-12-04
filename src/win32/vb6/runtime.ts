import { kernel, SendMessage } from "../kernel.svelte";
import { SW_SHOW, SW_HIDE, BST_CHECKED, BST_UNCHECKED, BM_SETCHECK } from "../constants";
import type { HWND } from "../types";

export class VBControl {
  constructor(public hwnd: HWND, public name: string) {}

  get Text(): string {
    return kernel.GetWindowText(this.hwnd);
  }
  set Text(val: any) {
    kernel.SetWindowText(this.hwnd, String(val ?? ""));
  }

  get Caption(): string {
    return this.Text;
  }
  set Caption(val: any) {
    this.Text = val;
  }

  get Enabled(): boolean {
    return !!kernel.getWindow(this.hwnd)?.enabled;
  }
  set Enabled(val: boolean) {
    kernel.EnableWindow(this.hwnd, !!val);
  }

  get Visible(): boolean {
    return !!kernel.getWindow(this.hwnd)?.visible;
  }
  set Visible(val: boolean) {
    kernel.ShowWindow(this.hwnd, val ? SW_SHOW : SW_HIDE);
  }

  get Value(): number {
    const win = kernel.getWindow(this.hwnd);
    return win?.controlState?.checked === BST_CHECKED ? 1 : 0;
  }
  set Value(val: number | boolean) {
    const isChecked = val === 1 || val === true;
    SendMessage(this.hwnd, BM_SETCHECK, isChecked ? BST_CHECKED : BST_UNCHECKED, 0);
  }
}

export const MsgBox = (prompt: any, _buttons?: number, title?: string): number => {
  kernel.MessageBox(null, String(prompt ?? ""), title || "Microsoft Visual Basic");
  return 1;
};

export const InputBox = async (prompt: string, title = "Input", defaultVal = ""): Promise<string> => {
  return defaultVal;
};

export const Val = (s: any): number => {
  if (typeof s === "number") return s;
  if (!s) return 0;
  const match = String(s).trim().match(/^[-+]?[0-9]*\.?[0-9]+/);
  return match ? parseFloat(match[0]) : 0;
};

export const Str = (n: any): string => {
  const num = Number(n);
  return num >= 0 ? ` ${num}` : `${num}`;
};

export const Mid = (s: string, start: number, len?: number): string => {
  const str = String(s ?? "");
  const idx = Math.max(0, start - 1);
  return len !== undefined ? str.substring(idx, idx + len) : str.substring(idx);
};

export const Left = (s: string, n: number): string => String(s ?? "").slice(0, Math.max(0, n));

export const Right = (s: string, n: number): string => {
  const str = String(s ?? "");
  return n <= 0 ? "" : str.slice(-n);
};

export const Len = (s: any): number => (s !== undefined && s !== null ? String(s).length : 0);

export const UCase = (s: string): string => String(s ?? "").toUpperCase();

export const LCase = (s: string): string => String(s ?? "").toLowerCase();

export const RGB = (r: number, g: number, b: number): number =>
  ((b & 0xff) << 16) | ((g & 0xff) << 8) | (r & 0xff);

export const DoEvents = (): Promise<void> => new Promise((resolve) => setTimeout(resolve, 0));

export const vbOKOnly = 0;
export const vbOKCancel = 1;
export const vbYesNo = 4;
export const vbCritical = 16;
export const vbExclamation = 48;
export const vbInformation = 64;
