import {
  RegisterClassEx,
  CreateWindowEx,
  ShowWindow,
  DefWindowProc,
  kernel,
} from "../kernel.svelte";
import {
  WM_CREATE,
  WM_COMMAND,
  WM_DESTROY,
  WS_OVERLAPPEDWINDOW,
  WS_VISIBLE,
  WS_CHILD,
  SW_SHOW,
  BS_PUSHBUTTON,
  BS_AUTOCHECKBOX,
  BS_AUTORADIOBUTTON,
  BS_GROUPBOX,
  ES_MULTILINE,
  BN_CLICKED,
  EN_CHANGE,
  HIWORD,
  LOWORD,
} from "../constants";
import type { HWND, WPARAM, LPARAM, LRESULT } from "../types";
import { parseVBForm, TWIPS_PER_PIXEL, type VBFormDef, type VBControlDef } from "./form_parser";
import { transpileVB6ToJS } from "./transpiler";
import * as runtime from "./runtime";
import { VBControl } from "./runtime";

export interface VBFormInstance {
  hwnd: HWND;
  formDef: VBFormDef;
  controls: Record<string, VBControl>;
  handlers: Record<string, Function>;
}

const FORBIDDEN_VB6_JS_IDENTIFIERS = new Set([
  "window",
  "document",
  "globalThis",
  "self",
  "top",
  "parent",
  "frames",
  "localStorage",
  "sessionStorage",
  "indexedDB",
  "fetch",
  "XMLHttpRequest",
  "WebSocket",
  "EventSource",
  "navigator",
  "location",
  "history",
  "cookie",
  "Function",
  "eval",
  "import",
  "process",
  "require",
  "module",
  "exports",
  "Reflect",
  "Proxy",
  "constructor",
  "__proto__",
  "prototype",
]);

const SHADOWED_GLOBALS = [
  "window",
  "document",
  "globalThis",
  "self",
  "top",
  "parent",
  "localStorage",
  "sessionStorage",
  "indexedDB",
  "fetch",
  "XMLHttpRequest",
  "WebSocket",
  "navigator",
  "location",
  "Function",
  "process",
  "require",
];

function assertSafeTranspiledVB6(jsCode: string): void {
  const stripped = jsCode
    .replace(/"(?:\\.|[^"\\])*"/g, '""')
    .replace(/\/\/[^\n]*/g, "");
  const tokens = stripped.match(/\b[A-Za-z_$][A-Za-z0-9_$]*\b/g) ?? [];
  for (const tok of tokens) {
    if (FORBIDDEN_VB6_JS_IDENTIFIERS.has(tok)) {
      throw new Error(`Blocked unsafe identifier '${tok}' in VB6 script`);
    }
  }
  if (/\[["'`](?:constructor|__proto__|prototype)["'`]\]/.test(jsCode)) {
    throw new Error("Blocked unsafe prototype property access in VB6 script");
  }
}

export function LoadVBForm(
  frmContent: string,
  options?: { x?: number; y?: number }
): VBFormInstance {
  const formDef = parseVBForm(frmContent);

  const formW = Math.round((formDef.properties.ClientWidth || 4800) / TWIPS_PER_PIXEL);
  const formH = Math.round((formDef.properties.ClientHeight || 3600) / TWIPS_PER_PIXEL);
  const formCaption = formDef.properties.Caption || formDef.name;

  const className = `VB6Form_${formDef.name}_${Date.now()}`;
  const controlsMap: Record<string, VBControl> = {};
  const idToName = new Map<number, string>();
  let nextId = 1001;

  let handlers: Record<string, Function> = {};
  let mainHwnd: HWND = 0;

  function WndProc(hwnd: HWND, msg: number, wParam: WPARAM, lParam: LPARAM): LRESULT {
    switch (msg) {
      case WM_CREATE: {
        mainHwnd = hwnd;

        for (const ctrl of formDef.controls) {
          const ctrlId = nextId++;
          idToName.set(ctrlId, ctrl.name);

          const x = Math.round((ctrl.properties.Left || 0) / TWIPS_PER_PIXEL);
          const y = Math.round((ctrl.properties.Top || 0) / TWIPS_PER_PIXEL);
          const w = Math.max(10, Math.round((ctrl.properties.Width || 1500) / TWIPS_PER_PIXEL));
          const h = Math.max(10, Math.round((ctrl.properties.Height || 375) / TWIPS_PER_PIXEL));
          const text = String(ctrl.properties.Caption || ctrl.properties.Text || "");

          let winClass = "STATIC";
          let style = WS_CHILD | WS_VISIBLE;

          const t = ctrl.type.toUpperCase();
          if (t === "VB.COMMANDBUTTON") {
            winClass = "BUTTON";
            style |= BS_PUSHBUTTON;
          } else if (t === "VB.TEXTBOX") {
            winClass = "EDIT";
            if (ctrl.properties.MultiLine) style |= ES_MULTILINE;
          } else if (t === "VB.LABEL") {
            winClass = "STATIC";
          } else if (t === "VB.CHECKBOX") {
            winClass = "BUTTON";
            style |= BS_AUTOCHECKBOX;
          } else if (t === "VB.OPTIONBUTTON") {
            winClass = "BUTTON";
            style |= BS_AUTORADIOBUTTON;
          } else if (t === "VB.FRAME") {
            winClass = "BUTTON";
            style |= BS_GROUPBOX;
          } else if (t === "VB.COMBOBOX") {
            winClass = "COMBOBOX";
          }

          const childHwnd = CreateWindowEx(
            0,
            winClass,
            text,
            style,
            x,
            y,
            w,
            h,
            hwnd,
            ctrlId
          );

          controlsMap[ctrl.name] = new VBControl(childHwnd, ctrl.name);
        }

        // Transpile VB6 code into JS
        if (formDef.code.trim()) {
          const transpiledJS = transpileVB6ToJS(formDef.code);

          // Extract function names
          const subMatches = Array.from(transpiledJS.matchAll(/async function\s+(\w+)/g)).map((m) => m[1]);

          const formProxy = new Proxy(controlsMap, {
            get(target, prop: string) {
              if (prop === "constructor" || prop === "__proto__" || prop === "prototype") return undefined;
              if (prop === "Caption") return kernel.GetWindowText(hwnd);
              return target[prop];
            },
            set(target, prop: string, value: any) {
              if (prop === "Caption") {
                kernel.SetWindowText(hwnd, String(value ?? ""));
                return true;
              }
              target[prop] = value;
              return true;
            },
          });

          const scopeKeys = [
            "form",
            ...Object.keys(controlsMap),
            "MsgBox",
            "InputBox",
            "Val",
            "Str",
            "Mid",
            "Left",
            "Right",
            "Len",
            "UCase",
            "LCase",
            "RGB",
            "DoEvents",
            "vbOKOnly",
            "vbOKCancel",
            "vbYesNo",
            "vbCritical",
            "vbExclamation",
            "vbInformation",
          ];

          const scopeValues = [
            formProxy,
            ...Object.values(controlsMap),
            runtime.MsgBox,
            runtime.InputBox,
            runtime.Val,
            runtime.Str,
            runtime.Mid,
            runtime.Left,
            runtime.Right,
            runtime.Len,
            runtime.UCase,
            runtime.LCase,
            runtime.RGB,
            runtime.DoEvents,
            runtime.vbOKOnly,
            runtime.vbOKCancel,
            runtime.vbYesNo,
            runtime.vbCritical,
            runtime.vbExclamation,
            runtime.vbInformation,
          ];

          try {
            assertSafeTranspiledVB6(transpiledJS);
            const allKeys = [...SHADOWED_GLOBALS, ...scopeKeys];
            const allValues = [...SHADOWED_GLOBALS.map(() => undefined), ...scopeValues];
            const factory = new Function(
              ...allKeys,
              `"use strict";
              ${transpiledJS}
              return {
                ${subMatches.map((n) => `"${n}": typeof ${n} === "function" ? ${n} : undefined`).join(",\n")}
              };
            `
            );
            handlers = factory(...allValues);
          } catch (err) {
            console.error("VB6 Transpilation Runtime Error:", err);
          }

          // Trigger Form_Load
          if (handlers.Form_Load) {
            handlers.Form_Load();
          }
        }
        return 0;
      }

      case WM_COMMAND: {
        const id = LOWORD(wParam);
        const code = HIWORD(wParam);
        const name = idToName.get(id);

        if (name) {
          if (code === BN_CLICKED || code === 0) {
            const clickHandler = handlers[`${name}_Click`];
            if (clickHandler) clickHandler();
          } else if (code === EN_CHANGE) {
            const changeHandler = handlers[`${name}_Change`];
            if (changeHandler) changeHandler();
          }
        }
        return 0;
      }

      case WM_DESTROY:
        return 0;

      default:
        return DefWindowProc(hwnd, msg, wParam, lParam);
    }
  }

  RegisterClassEx({
    className,
    lpfnWndProc: WndProc,
  });

  const posX = options?.x ?? 200;
  const posY = options?.y ?? 100;

  const hwnd = CreateWindowEx(
    0,
    className,
    formCaption,
    WS_OVERLAPPEDWINDOW,
    posX,
    posY,
    formW + 16,
    formH + 38,
    null,
    null
  );

  ShowWindow(hwnd, SW_SHOW);

  return {
    hwnd,
    formDef,
    controls: controlsMap,
    handlers,
  };
}
