import type { BridgeContext } from "./context";

export function eventsThreadsApis(ctx: BridgeContext, logWasmStub: (api: string, ...args: any[]) => void) {
  return {
    CreateEventA: (
      _lpEventAttributes: number,
      bManualReset: number,
      bInitialState: number,
      _lpName: number
    ) => {
      const handle = ++ctx.nextEventHandle;
      ctx.eventMap.set(handle, {
        manualReset: bManualReset !== 0,
        signaled: bInitialState !== 0,
      });
      return handle;
    },

    SetEvent: (hEvent: number) => {
      const ev = ctx.eventMap.get(hEvent);
      if (ev) {
        ev.signaled = true;
        ctx.notifyEventWaiters(hEvent);
        return 1;
      }
      return 0;
    },

    ResetEvent: (hEvent: number) => {
      const ev = ctx.eventMap.get(hEvent);
      if (ev) {
        ev.signaled = false;
        return 1;
      }
      return 0;
    },

    PulseEvent: (hEvent: number) => {
      const ev = ctx.eventMap.get(hEvent);
      if (ev) {
        ev.signaled = true;
        ctx.notifyEventWaiters(hEvent);
        ev.signaled = false;
        return 1;
      }
      return 0;
    },

    WaitForSingleObject: (hHandle: number, _dwMilliseconds: number) => {
      const ev = ctx.eventMap.get(hHandle);
      if (ev) {
        if (ev.signaled) {
          if (!ev.manualReset) {
            ev.signaled = false;
          }
          return 0; // WAIT_OBJECT_0
        }
        return 0x00000102; // WAIT_TIMEOUT
      }
      return 0;
    },

    _beginthread: (startAddress: number, _stackSize: number, argList: number) => {
      const threadId = ++ctx.nextThreadId;
      logWasmStub("_beginthread", startAddress, _stackSize, argList);
      if (!ctx.table) return threadId;
      const fn = ctx.table.get(startAddress);
      if (typeof fn === "function") {
        const threadInfo = {
          fnIdx: startAddress,
          arg: argList,
          active: true,
          iterationCount: 0,
        };
        ctx.activeThreads.set(threadId, threadInfo);
        const runThread = () => {
          if (!threadInfo.active) return;
          ctx.currentThreadInfo = threadInfo;
          try {
            fn(argList);
          } catch (e: any) {
            if (e && e.isThreadYield) {
              if (threadInfo.active) {
                (threadInfo as any).timerId = setTimeout(runThread, 30);
              }
            } else {
              console.error("Thread execution error:", e);
            }
          } finally {
            ctx.currentThreadInfo = null;
          }
        };
        (threadInfo as any).timerId = setTimeout(runThread, 10);
      }
      return threadId;
    },

    _endthread: () => {
      logWasmStub("_endthread");
    },

    _wasm_thread_step: () => {
      return 0;
    },
  };
}
