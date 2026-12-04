/**
 * VB6 Form (.frm) File Parser
 * Parses visual form layout and extracts code section.
 */

export const TWIPS_PER_PIXEL = 15;

export interface VBControlDef {
  type: string;
  name: string;
  properties: Record<string, any>;
  children: VBControlDef[];
}

export interface VBFormDef {
  name: string;
  properties: Record<string, any>;
  controls: VBControlDef[];
  code: string;
}

export function parseVBValue(valStr: string): any {
  const s = valStr.trim();
  if (s.startsWith('"') && s.endsWith('"')) {
    return s.slice(1, -1);
  }
  if (s.toLowerCase() === "true" || s === "-1") return true;
  if (s.toLowerCase() === "false" || s === "0") return false;
  if (/^&H[0-9a-fA-F]+&?$/i.test(s)) {
    const hex = s.replace(/^&H/i, "").replace(/&$/, "");
    return parseInt(hex, 16);
  }
  const n = Number(s);
  if (!isNaN(n)) return n;
  return s;
}

export function parseVBForm(frmContent: string): VBFormDef {
  const lines = frmContent.replace(/\r\n/g, "\n").split("\n");
  let i = 0;

  let formName = "Form1";
  const formProperties: Record<string, any> = {};
  const controls: VBControlDef[] = [];
  const stack: Array<{ type: string; name: string; properties: Record<string, any>; children: VBControlDef[] }> = [];

  let inFormLayout = false;
  let layoutEnded = false;

  for (; i < lines.length; i++) {
    const rawLine = lines[i];
    const trimmed = rawLine.trim();

    if (!trimmed) continue;

    if (!inFormLayout) {
      const formMatch = trimmed.match(/^Begin\s+VB\.Form\s+(\w+)/i);
      if (formMatch) {
        formName = formMatch[1];
        inFormLayout = true;
        continue;
      }
    } else {
      if (trimmed.match(/^Begin\s+([\w\.]+)\s+(\w+)/i)) {
        const m = trimmed.match(/^Begin\s+([\w\.]+)\s+(\w+)/i)!;
        const ctrl: VBControlDef = {
          type: m[1],
          name: m[2],
          properties: {},
          children: [],
        };
        stack.push(ctrl);
        continue;
      }

      if (trimmed.match(/^End$/i)) {
        if (stack.length > 0) {
          const popped = stack.pop()!;
          if (stack.length > 0) {
            stack[stack.length - 1].children.push(popped);
          } else {
            controls.push(popped);
          }
        } else {
          // End of Form layout
          layoutEnded = true;
          i++;
          break;
        }
        continue;
      }

      // Property assignment
      const propMatch = trimmed.match(/^(\w+)\s*=\s*(.*)$/);
      if (propMatch) {
        const propName = propMatch[1];
        const propVal = parseVBValue(propMatch[2]);
        if (stack.length > 0) {
          stack[stack.length - 1].properties[propName] = propVal;
        } else {
          formProperties[propName] = propVal;
        }
      }
    }
  }

  // Collect code (skip Attribute lines)
  const codeLines: string[] = [];
  for (; i < lines.length; i++) {
    const line = lines[i];
    if (line.trim().startsWith("Attribute VB_")) continue;
    codeLines.push(line);
  }

  return {
    name: formName,
    properties: formProperties,
    controls,
    code: codeLines.join("\n").trim(),
  };
}
