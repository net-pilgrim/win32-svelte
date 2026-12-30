import {
  RegOpenKeyEx,
  RegCreateKeyEx,
  RegCloseKey,
  RegQueryValueEx,
  RegSetValueEx,
  RegDeleteKey,
  RegDeleteValue,
  RegEnumValue,
} from "../registry";
import { kernel, type Win32Theme } from "../kernel.svelte";

const VALID_THEMES = new Set<string>(["classic", "xp-blue", "xp-olive", "xp-silver", "modern"]);

export interface RegistryBridgeContext {
  memory: WebAssembly.Memory | null;
  readWideString(ptr: number): string;
  readCString(ptr: number): string;
  writeWideString(ptr: number, str: string, maxLen?: number): number;
  writeCString(ptr: number, str: string, maxLen: number): number;
}

export function createRegistryImports(ctx: RegistryBridgeContext) {
  return {
    RegOpenKeyW: (
      hKey: number,
      lpSubKeyPtr: number,
      phkResultPtr: number
    ) => {
      const subKey = lpSubKeyPtr && ctx.memory ? ctx.readWideString(lpSubKeyPtr) : "";
      const phk = { val: 0 };
      const status = RegOpenKeyEx(hKey, subKey, 0, 0x20019, phk);
      if (status === 0 && phkResultPtr && ctx.memory) {
        new DataView(ctx.memory.buffer).setUint32(phkResultPtr, phk.val, true);
      }
      return status;
    },
    RegOpenKeyExW: (
      hKey: number,
      lpSubKeyPtr: number,
      ulOptions: number,
      samDesired: number,
      phkResultPtr: number
    ) => {
      const subKey = lpSubKeyPtr && ctx.memory ? ctx.readWideString(lpSubKeyPtr) : "";
      const phk = { val: 0 };
      const status = RegOpenKeyEx(hKey, subKey, ulOptions, samDesired, phk);
      if (status === 0 && phkResultPtr && ctx.memory) {
        new DataView(ctx.memory.buffer).setUint32(phkResultPtr, phk.val, true);
      }
      return status;
    },
    RegOpenKeyExA: (
      hKey: number,
      lpSubKeyPtr: number,
      ulOptions: number,
      samDesired: number,
      phkResultPtr: number
    ) => {
      const subKey = lpSubKeyPtr && ctx.memory ? ctx.readCString(lpSubKeyPtr) : "";
      const phk = { val: 0 };
      const status = RegOpenKeyEx(hKey, subKey, ulOptions, samDesired, phk);
      if (status === 0 && phkResultPtr && ctx.memory) {
        new DataView(ctx.memory.buffer).setUint32(phkResultPtr, phk.val, true);
      }
      return status;
    },

    RegCreateKeyExW: (
      hKey: number,
      lpSubKeyPtr: number,
      Reserved: number,
      _lpClassPtr: number,
      dwOptions: number,
      samDesired: number,
      _lpSec: number,
      phkResultPtr: number,
      lpdwDispPtr: number
    ) => {
      const subKey = lpSubKeyPtr && ctx.memory ? ctx.readWideString(lpSubKeyPtr) : "";
      const phk = { val: 0 };
      const disp = { val: 0 };
      const status = RegCreateKeyEx(hKey, subKey, Reserved, "", dwOptions, samDesired, null, phk, disp);
      if (status === 0 && ctx.memory) {
        const dv = new DataView(ctx.memory.buffer);
        if (phkResultPtr) dv.setUint32(phkResultPtr, phk.val, true);
        if (lpdwDispPtr) dv.setUint32(lpdwDispPtr, disp.val, true);
      }
      return status;
    },
    RegCreateKeyExA: (
      hKey: number,
      lpSubKeyPtr: number,
      Reserved: number,
      _lpClassPtr: number,
      dwOptions: number,
      samDesired: number,
      _lpSec: number,
      phkResultPtr: number,
      lpdwDispPtr: number
    ) => {
      const subKey = lpSubKeyPtr && ctx.memory ? ctx.readCString(lpSubKeyPtr) : "";
      const phk = { val: 0 };
      const disp = { val: 0 };
      const status = RegCreateKeyEx(hKey, subKey, Reserved, "", dwOptions, samDesired, null, phk, disp);
      if (status === 0 && ctx.memory) {
        const dv = new DataView(ctx.memory.buffer);
        if (phkResultPtr) dv.setUint32(phkResultPtr, phk.val, true);
        if (lpdwDispPtr) dv.setUint32(lpdwDispPtr, disp.val, true);
      }
      return status;
    },

    RegCloseKey: (hKey: number) => {
      return RegCloseKey(hKey);
    },

    RegCreateKeyW: (hKey: number, lpSubKeyPtr: number, phkResultPtr: number) => {
      const subKey = lpSubKeyPtr && ctx.memory ? ctx.readWideString(lpSubKeyPtr) : "";
      const phk = { val: 0 };
      const status = RegCreateKeyEx(hKey, subKey, 0, "", 0, 0xf003f, null, phk, { val: 0 });
      if (status === 0 && phkResultPtr && ctx.memory) {
        new DataView(ctx.memory.buffer).setUint32(phkResultPtr, phk.val, true);
      }
      return status;
    },

    RegDeleteKeyW: (hKey: number, lpSubKeyPtr: number) => {
      const subKey = lpSubKeyPtr && ctx.memory ? ctx.readWideString(lpSubKeyPtr) : "";
      return RegDeleteKey(hKey, subKey);
    },

    RegDeleteValueW: (hKey: number, lpValueNamePtr: number) => {
      const valName = lpValueNamePtr && ctx.memory ? ctx.readWideString(lpValueNamePtr) : "";
      return RegDeleteValue(hKey, valName);
    },

    RegEnumValueW: (
      hKey: number,
      dwIndex: number,
      lpValueNamePtr: number,
      lpcchValueNamePtr: number,
      _lpReserved: number,
      lpTypePtr: number,
      lpDataPtr: number,
      lpcbDataPtr: number
    ) => {
      const nameOut = { val: "" };
      const typeOut = { val: 0 };
      const dataOut = { val: null as any };
      const status = RegEnumValue(hKey, dwIndex, nameOut, typeOut, dataOut);
      if (status !== 0 || !ctx.memory) return status;
      const dv = new DataView(ctx.memory.buffer);
      if (lpValueNamePtr && lpcchValueNamePtr) {
        const maxCh = dv.getUint32(lpcchValueNamePtr, true);
        const written = ctx.writeWideString(lpValueNamePtr, nameOut.val, maxCh);
        dv.setUint32(lpcchValueNamePtr, written, true);
      }
      if (lpTypePtr) dv.setUint32(lpTypePtr, typeOut.val, true);
      if (lpcbDataPtr) {
        const maxBytes = dv.getUint32(lpcbDataPtr, true);
        if (typeOut.val === 4 /* REG_DWORD */) {
          if (lpDataPtr && maxBytes >= 4) dv.setUint32(lpDataPtr, Number(dataOut.val) >>> 0, true);
          dv.setUint32(lpcbDataPtr, 4, true);
        } else {
          const str = String(dataOut.val ?? "");
          const needed = (str.length + 1) * 2;
          if (lpDataPtr && maxBytes >= 2) ctx.writeWideString(lpDataPtr, str, Math.floor(maxBytes / 2));
          dv.setUint32(lpcbDataPtr, needed, true);
        }
      }
      return 0;
    },

    RegQueryValueW: (hKey: number, lpSubKeyPtr: number, lpDataPtr: number, lpcbDataPtr: number) => {
      const subKey = lpSubKeyPtr && ctx.memory ? ctx.readWideString(lpSubKeyPtr) : "";
      let targetKey = hKey;
      let opened = false;
      if (subKey) {
        const phk = { val: 0 };
        const st = RegOpenKeyEx(hKey, subKey, 0, 0x20019, phk);
        if (st !== 0) return st;
        targetKey = phk.val;
        opened = true;
      }
      const dataOut = { val: null as any };
      const st = RegQueryValueEx(targetKey, "", 0, { val: 0 }, dataOut);
      if (opened) RegCloseKey(targetKey);
      if (st !== 0 || !ctx.memory) return st;
      const str = String(dataOut.val ?? "");
      const needed = (str.length + 1) * 2;
      const dv = new DataView(ctx.memory.buffer);
      if (lpcbDataPtr) {
        const maxBytes = dv.getUint32(lpcbDataPtr, true);
        if (lpDataPtr && maxBytes >= 2) ctx.writeWideString(lpDataPtr, str, Math.floor(maxBytes / 2));
        dv.setUint32(lpcbDataPtr, needed, true);
      }
      return 0;
    },

    RegSetValueW: (hKey: number, lpSubKeyPtr: number, dwType: number, lpDataPtr: number, cbData: number) => {
      const subKey = lpSubKeyPtr && ctx.memory ? ctx.readWideString(lpSubKeyPtr) : "";
      let targetKey = hKey;
      let opened = false;
      if (subKey) {
        const phk = { val: 0 };
        const st = RegCreateKeyEx(hKey, subKey, 0, "", 0, 0xf003f, null, phk, { val: 0 });
        if (st !== 0) return st;
        targetKey = phk.val;
        opened = true;
      }
      const val = lpDataPtr && ctx.memory ? ctx.readWideString(lpDataPtr) : "";
      const st = RegSetValueEx(targetKey, "", 0, dwType || 1, val, cbData);
      if (opened) RegCloseKey(targetKey);
      return st;
    },

    SHGetValueW: (
      hKey: number,
      pszSubKeyPtr: number,
      pszValuePtr: number,
      pdwTypePtr: number,
      pvDataPtr: number,
      pcbDataPtr: number
    ) => {
      const subKey = pszSubKeyPtr && ctx.memory ? ctx.readWideString(pszSubKeyPtr) : "";
      const valName = pszValuePtr && ctx.memory ? ctx.readWideString(pszValuePtr) : "";
      const phk = { val: 0 };
      const st = RegOpenKeyEx(hKey, subKey, 0, 0x20019, phk);
      if (st !== 0) return st;
      const typeOut = { val: 0 };
      const dataOut = { val: null as any };
      const qst = RegQueryValueEx(phk.val, valName, 0, typeOut, dataOut);
      RegCloseKey(phk.val);
      if (qst !== 0 || !ctx.memory) return qst;
      const dv = new DataView(ctx.memory.buffer);
      if (pdwTypePtr) dv.setUint32(pdwTypePtr, typeOut.val, true);
      if (pcbDataPtr) {
        const maxBytes = dv.getUint32(pcbDataPtr, true);
        if (typeOut.val === 4 /* REG_DWORD */) {
          if (pvDataPtr && maxBytes >= 4) dv.setUint32(pvDataPtr, Number(dataOut.val) >>> 0, true);
          dv.setUint32(pcbDataPtr, 4, true);
        } else {
          const str = String(dataOut.val ?? "");
          if (pvDataPtr && maxBytes >= 2) ctx.writeWideString(pvDataPtr, str, Math.floor(maxBytes / 2));
          dv.setUint32(pcbDataPtr, (str.length + 1) * 2, true);
        }
      }
      return 0;
    },

    SHSetValueW: (
      hKey: number,
      pszSubKeyPtr: number,
      pszValuePtr: number,
      dwType: number,
      pvDataPtr: number,
      cbData: number
    ) => {
      const subKey = pszSubKeyPtr && ctx.memory ? ctx.readWideString(pszSubKeyPtr) : "";
      const valName = pszValuePtr && ctx.memory ? ctx.readWideString(pszValuePtr) : "";
      const phk = { val: 0 };
      const st = RegCreateKeyEx(hKey, subKey, 0, "", 0, 0xf003f, null, phk, { val: 0 });
      if (st !== 0) return st;
      let val: any = "";
      if (pvDataPtr && ctx.memory) {
        val = dwType === 4 ? new DataView(ctx.memory.buffer).getUint32(pvDataPtr, true) : ctx.readWideString(pvDataPtr);
      }
      const sst = RegSetValueEx(phk.val, valName, 0, dwType, val, cbData);
      RegCloseKey(phk.val);
      return sst;
    },

    SHDeleteEmptyKeyW: (hKey: number, pszSubKeyPtr: number) => {
      const subKey = pszSubKeyPtr && ctx.memory ? ctx.readWideString(pszSubKeyPtr) : "";
      return RegDeleteKey(hKey, subKey);
    },

    RegQueryValueExW: (
      hKey: number,
      lpValueNamePtr: number,
      _lpReserved: number,
      lpTypePtr: number,
      lpDataPtr: number,
      lpcbDataPtr: number
    ) => {
      const valName = lpValueNamePtr && ctx.memory ? ctx.readWideString(lpValueNamePtr) : "";
      const typeOut = { val: 0 };
      const dataOut = { val: undefined as any };
      const cbDataOut = { val: 0 };
      const status = RegQueryValueEx(hKey, valName, null, typeOut, dataOut, cbDataOut);
      if (status === 0 && ctx.memory) {
        const dv = new DataView(ctx.memory.buffer);
        if (lpTypePtr) dv.setUint32(lpTypePtr, typeOut.val, true);
        if (lpcbDataPtr) {
          const maxLen = dv.getUint32(lpcbDataPtr, true);
          if (lpDataPtr) {
            if (typeof dataOut.val === "number") {
              dv.setUint32(lpDataPtr, dataOut.val, true);
              dv.setUint32(lpcbDataPtr, 4, true);
            } else if (typeof dataOut.val === "string") {
              const written = ctx.writeWideString(lpDataPtr, dataOut.val, Math.floor(maxLen / 2));
              dv.setUint32(lpcbDataPtr, (written + 1) * 2, true);
            } else if (dataOut.val instanceof Uint8Array) {
              const copyLen = Math.min(maxLen, dataOut.val.length);
              new Uint8Array(ctx.memory.buffer, lpDataPtr, copyLen).set(dataOut.val.subarray(0, copyLen));
              dv.setUint32(lpcbDataPtr, copyLen, true);
            }
          } else {
            if (typeof dataOut.val === "number") dv.setUint32(lpcbDataPtr, 4, true);
            else if (typeof dataOut.val === "string") dv.setUint32(lpcbDataPtr, (dataOut.val.length + 1) * 2, true);
            else if (dataOut.val instanceof Uint8Array) dv.setUint32(lpcbDataPtr, dataOut.val.length, true);
          }
        }
      }
      return status;
    },
    RegQueryValueExA: (
      hKey: number,
      lpValueNamePtr: number,
      _lpReserved: number,
      lpTypePtr: number,
      lpDataPtr: number,
      lpcbDataPtr: number
    ) => {
      const valName = lpValueNamePtr && ctx.memory ? ctx.readCString(lpValueNamePtr) : "";
      const typeOut = { val: 0 };
      const dataOut = { val: undefined as any };
      const cbDataOut = { val: 0 };
      const status = RegQueryValueEx(hKey, valName, null, typeOut, dataOut, cbDataOut);
      if (status === 0 && ctx.memory) {
        const dv = new DataView(ctx.memory.buffer);
        if (lpTypePtr) dv.setUint32(lpTypePtr, typeOut.val, true);
        if (lpcbDataPtr) {
          const maxLen = dv.getUint32(lpcbDataPtr, true);
          if (lpDataPtr) {
            if (typeof dataOut.val === "number") {
              dv.setUint32(lpDataPtr, dataOut.val, true);
              dv.setUint32(lpcbDataPtr, 4, true);
            } else if (typeof dataOut.val === "string") {
              const written = ctx.writeCString(lpDataPtr, dataOut.val, maxLen);
              dv.setUint32(lpcbDataPtr, written + 1, true);
            } else if (dataOut.val instanceof Uint8Array) {
              const copyLen = Math.min(maxLen, dataOut.val.length);
              new Uint8Array(ctx.memory.buffer, lpDataPtr, copyLen).set(dataOut.val.subarray(0, copyLen));
              dv.setUint32(lpcbDataPtr, copyLen, true);
            }
          } else {
            if (typeof dataOut.val === "number") dv.setUint32(lpcbDataPtr, 4, true);
            else if (typeof dataOut.val === "string") dv.setUint32(lpcbDataPtr, dataOut.val.length + 1, true);
            else if (dataOut.val instanceof Uint8Array) dv.setUint32(lpcbDataPtr, dataOut.val.length, true);
          }
        }
      }
      return status;
    },

    RegSetValueExW: (
      hKey: number,
      lpValueNamePtr: number,
      Reserved: number,
      dwType: number,
      lpDataPtr: number,
      cbData: number
    ) => {
      const valName = lpValueNamePtr && ctx.memory ? ctx.readWideString(lpValueNamePtr) : "";
      let valData: any = "";
      if (lpDataPtr && ctx.memory) {
        const dv = new DataView(ctx.memory.buffer);
        if (dwType === 4 /* REG_DWORD */) {
          valData = dv.getUint32(lpDataPtr, true);
        } else if (dwType === 1 /* REG_SZ */ || dwType === 2 /* REG_EXPAND_SZ */) {
          valData = ctx.readWideString(lpDataPtr);
        } else {
          valData = new Uint8Array(ctx.memory.buffer.slice(lpDataPtr, lpDataPtr + cbData));
        }
      }
      if (valName === "Theme" && typeof valData === "string" && VALID_THEMES.has(valData)) {
        kernel.theme = valData as Win32Theme;
      }
      return RegSetValueEx(hKey, valName, Reserved, dwType, valData, cbData);
    },
    RegSetValueExA: (
      hKey: number,
      lpValueNamePtr: number,
      Reserved: number,
      dwType: number,
      lpDataPtr: number,
      cbData: number
    ) => {
      const valName = lpValueNamePtr && ctx.memory ? ctx.readCString(lpValueNamePtr) : "";
      let valData: any = "";
      if (lpDataPtr && ctx.memory) {
        const dv = new DataView(ctx.memory.buffer);
        if (dwType === 4 /* REG_DWORD */) {
          valData = dv.getUint32(lpDataPtr, true);
        } else if (dwType === 1 /* REG_SZ */ || dwType === 2 /* REG_EXPAND_SZ */) {
          valData = ctx.readCString(lpDataPtr);
        } else {
          valData = new Uint8Array(ctx.memory.buffer.slice(lpDataPtr, lpDataPtr + cbData));
        }
      }
      if (valName === "Theme" && typeof valData === "string" && VALID_THEMES.has(valData)) {
        kernel.theme = valData as Win32Theme;
      }
      return RegSetValueEx(hKey, valName, Reserved, dwType, valData, cbData);
    },
  };
}
