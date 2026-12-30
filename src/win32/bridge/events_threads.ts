import type { BridgeContext } from "./context";

export function eventsThreadsApis(ctx: BridgeContext, logWasmStub: (api: string, ...args: any[]) => void) {
  const spawnThread = (
    startAddress: number,
    argList: number,
    suspended = false
  ) => {
    const threadId = ++ctx.nextThreadId;
    if (!ctx.table) return threadId;
    const fn = ctx.table.get(startAddress);
    if (typeof fn === "function") {
      const threadInfo = {
        fnIdx: startAddress,
        arg: argList,
        active: !suspended,
        iterationCount: 0,
      };
      ctx.activeThreads.set(threadId, threadInfo);
      if (!suspended) {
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
    }
    return threadId;
  };

  const stopCurrentThread = () => {
    if (ctx.currentThreadInfo) {
      ctx.currentThreadInfo.active = false;
      if (ctx.currentThreadInfo.timerId) {
        clearTimeout(ctx.currentThreadInfo.timerId);
        ctx.currentThreadInfo.timerId = undefined;
      }
    }
  };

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
      logWasmStub("_beginthread", startAddress, _stackSize, argList);
      return spawnThread(startAddress, argList, false);
    },

    _beginthreadex: (
      _security: number,
      _stackSize: number,
      startAddress: number,
      argList: number,
      initflag: number,
      thrdaddr: number
    ) => {
      // shortcut: cooperative timer-based threads only; ResumeThread for CREATE_SUSPENDED is not yet bridged
      const threadId = spawnThread(startAddress, argList, (initflag & 0x00000004 /* CREATE_SUSPENDED */) !== 0);
      if (thrdaddr && ctx.memory) {
        new DataView(ctx.memory.buffer).setUint32(thrdaddr, threadId, true);
      }
      return threadId;
    },

    _endthread: () => {
      stopCurrentThread();
    },

    _endthreadex: (_retval: number) => {
      stopCurrentThread();
    },

    _wasm_thread_step: () => {
      return 0;
    },
  };
}
