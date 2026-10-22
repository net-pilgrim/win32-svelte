import type { BridgeContext } from "./context";
import { comRuntime } from "../com/runtime";
import { S_OK, E_POINTER, CLSCTX_ALL } from "../com/types";
import { IID_IUnknown } from "../com/guid";

export function comApis(ctx: BridgeContext) {
  return {
    CoInitialize: (_pvReserved: number) => {
      return comRuntime.CoInitialize();
    },

    CoInitializeEx: (_pvReserved: number, dwCoInit: number) => {
      return comRuntime.CoInitializeEx(null, dwCoInit);
    },

    CoUninitialize: () => {
      comRuntime.CoUninitialize();
    },

    CoCreateInstance: (
      rclsidPtr: number,
      _pUnkOuter: number,
      dwClsContext: number,
      riidPtr: number,
      ppvPtr: number
    ) => {
      if (!ctx.memory || !ppvPtr) return E_POINTER;
      const clsidStr = ctx.readGuidFromMemory(rclsidPtr);
      const riidStr = ctx.readGuidFromMemory(riidPtr) || IID_IUnknown;

      const res = comRuntime.CoCreateInstance(clsidStr, null, dwClsContext || CLSCTX_ALL, riidStr);
      if (res.hr !== S_OK || !res.ppv) {
        const view = new DataView(ctx.memory.buffer);
        view.setUint32(ppvPtr, 0, true);
        return res.hr;
      }

      const proxyPtr = ctx.allocateWasmComProxy(res.ppv);
      const view = new DataView(ctx.memory.buffer);
      view.setUint32(ppvPtr, proxyPtr, true);
      return S_OK;
    },

    CoCreateInstanceEx: (
      rclsidPtr: number,
      _punkOuter: number,
      dwClsCtx: number,
      _pServerInfoPtr: number,
      cmq: number,
      pResultsPtr: number
    ) => {
      if (!ctx.memory || !pResultsPtr) return E_POINTER;
      const view = new DataView(ctx.memory.buffer);
      let allOk = true;

      for (let i = 0; i < cmq; i++) {
        const offset = pResultsPtr + i * 12;
        const pIIDPtr = view.getUint32(offset, true);
        const riidStr = ctx.readGuidFromMemory(pIIDPtr) || IID_IUnknown;
        const clsidStr = ctx.readGuidFromMemory(rclsidPtr);

        const res = comRuntime.CoCreateInstance(clsidStr, null, dwClsCtx || CLSCTX_ALL, riidStr);
        if (res.hr === S_OK && res.ppv) {
          const proxyPtr = ctx.allocateWasmComProxy(res.ppv);
          view.setUint32(offset + 4, proxyPtr, true);
          view.setInt32(offset + 8, S_OK, true);
        } else {
          view.setUint32(offset + 4, 0, true);
          view.setInt32(offset + 8, res.hr, true);
          allOk = false;
        }
      }

      return allOk ? S_OK : 1; // S_FALSE if some failed
    },
  };
}
