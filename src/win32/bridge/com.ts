import type { BridgeContext } from "./context";
import { comRuntime } from "../com/runtime";
import {
  type MULTI_QI,
  S_OK,
  E_POINTER,
  CLSCTX_ALL,
  CLSCTX_REMOTE_SERVER,
  RPC_E_SERVERUNAVAILABLE,
} from "../com/types";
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
      pServerInfoPtr: number,
      cmq: number,
      pResultsPtr: number
    ) => {
      if (!ctx.memory || !pResultsPtr) return E_POINTER;
      const view = new DataView(ctx.memory.buffer);
      const clsidStr = ctx.readGuidFromMemory(rclsidPtr);

      let serverName = "";
      if (pServerInfoPtr) {
        const pwszNamePtr = view.getUint32(pServerInfoPtr + 4, true);
        if (pwszNamePtr) {
          serverName = ctx.readWideString(pwszNamePtr, "CoCreateInstanceEx").trim();
        }
      }

      if (serverName && serverName !== "local") {
        // Remote DCOM activation is async and requires JSPI to suspend Wasm execution
        if (!ctx.jspiEnabled) {
          for (let i = 0; i < cmq; i++) {
            const offset = pResultsPtr + i * 12;
            view.setUint32(offset + 4, 0, true);
            view.setInt32(offset + 8, RPC_E_SERVERUNAVAILABLE, true);
          }
          return RPC_E_SERVERUNAVAILABLE;
        }

        const multiQi: MULTI_QI[] = [];
        for (let i = 0; i < cmq; i++) {
          const pIIDPtr = view.getUint32(pResultsPtr + i * 12, true);
          multiQi.push({ pIID: ctx.readGuidFromMemory(pIIDPtr) || IID_IUnknown, pItf: null as any, hr: -1 });
        }

        return comRuntime
          .CoCreateInstanceEx(clsidStr, null, dwClsCtx || CLSCTX_REMOTE_SERVER, { pwszName: serverName }, cmq, multiQi)
          .then((res) => {
            if (!ctx.memory) return E_POINTER;
            let allOk = res.hr === S_OK;
            for (let i = 0; i < cmq; i++) {
              const offset = pResultsPtr + i * 12;
              const qi = multiQi[i];
              if (res.hr === S_OK && qi.hr === S_OK && qi.pItf) {
                const proxyPtr = ctx.allocateWasmComProxy(qi.pItf);
                const liveView = new DataView(ctx.memory.buffer);
                liveView.setUint32(offset + 4, proxyPtr, true);
                liveView.setInt32(offset + 8, S_OK, true);
              } else {
                const hr = res.hr !== S_OK ? res.hr : qi.hr;
                const liveView = new DataView(ctx.memory.buffer);
                liveView.setUint32(offset + 4, 0, true);
                liveView.setInt32(offset + 8, hr, true);
                allOk = false;
              }
            }
            return res.hr !== S_OK ? res.hr : allOk ? S_OK : 1;
          });
      }

      let allOk = true;
      for (let i = 0; i < cmq; i++) {
        const offset = pResultsPtr + i * 12;
        const pIIDPtr = view.getUint32(offset, true);
        const riidStr = ctx.readGuidFromMemory(pIIDPtr) || IID_IUnknown;

        const res = comRuntime.CoCreateInstance(clsidStr, null, dwClsCtx || CLSCTX_ALL, riidStr);
        if (res.hr === S_OK && res.ppv) {
          const proxyPtr = ctx.allocateWasmComProxy(res.ppv);
          const liveView = new DataView(ctx.memory.buffer);
          liveView.setUint32(offset + 4, proxyPtr, true);
          liveView.setInt32(offset + 8, S_OK, true);
        } else {
          const liveView = new DataView(ctx.memory.buffer);
          liveView.setUint32(offset + 4, 0, true);
          liveView.setInt32(offset + 8, res.hr, true);
          allOk = false;
        }
      }

      return allOk ? S_OK : 1; // S_FALSE if some failed
    },
  };
}
