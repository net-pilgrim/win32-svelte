import type { BridgeContext } from "./context";

const WASI_ESUCCESS = 0;
const WASI_EBADF = 8;
const WASI_EINVAL = 28;
const WASI_ENOSYS = 52;
const WASI_FILETYPE_CHARACTER_DEVICE = 2;

export function createWasiImports(ctx: BridgeContext): Record<string, any> {
  const decoder = new TextDecoder("utf-8");

  return {
    args_sizes_get: (argcPtr: number, argvBufSizePtr: number) => {
      if (!ctx.memory) return WASI_EINVAL;
      const view = new DataView(ctx.memory.buffer);
      view.setUint32(argcPtr, 0, true);
      view.setUint32(argvBufSizePtr, 0, true);
      return WASI_ESUCCESS;
    },

    args_get: (_argvPtr: number, _argvBufPtr: number) => WASI_ESUCCESS,

    environ_sizes_get: (countPtr: number, bufSizePtr: number) => {
      if (!ctx.memory) return WASI_EINVAL;
      const view = new DataView(ctx.memory.buffer);
      view.setUint32(countPtr, 0, true);
      view.setUint32(bufSizePtr, 0, true);
      return WASI_ESUCCESS;
    },

    environ_get: (_environPtr: number, _bufPtr: number) => WASI_ESUCCESS,

    clock_res_get: (_clockId: number, resolutionPtr: number) => {
      if (!ctx.memory) return WASI_EINVAL;
      const view = new DataView(ctx.memory.buffer);
      view.setBigUint64(resolutionPtr, 1_000_000n, true);
      return WASI_ESUCCESS;
    },

    clock_time_get: (clockId: number, _precision: bigint, timePtr: number) => {
      if (!ctx.memory) return WASI_EINVAL;
      const view = new DataView(ctx.memory.buffer);
      const ns =
        clockId === 1 /* CLOCK_MONOTONIC */
          ? BigInt(Math.floor((typeof performance !== "undefined" ? performance.now() : Date.now()) * 1e6))
          : BigInt(Date.now()) * 1_000_000n;
      view.setBigUint64(timePtr, ns, true);
      return WASI_ESUCCESS;
    },

    random_get: (bufPtr: number, bufLen: number) => {
      if (!ctx.memory) return WASI_EINVAL;
      const out = new Uint8Array(ctx.memory.buffer, bufPtr, bufLen);
      if (typeof globalThis.crypto !== "undefined" && typeof globalThis.crypto.getRandomValues === "function") {
        globalThis.crypto.getRandomValues(out);
      } else {
        for (let i = 0; i < bufLen; i++) {
          out[i] = (Math.random() * 256) | 0;
        }
      }
      return WASI_ESUCCESS;
    },

    fd_write: (fd: number, iovsPtr: number, iovsLen: number, nwrittenPtr: number) => {
      if (!ctx.memory) return WASI_EINVAL;
      if (fd !== 1 && fd !== 2) return WASI_EBADF;
      const view = new DataView(ctx.memory.buffer);
      const mem = new Uint8Array(ctx.memory.buffer);
      let totalWritten = 0;
      const chunks: string[] = [];

      for (let i = 0; i < iovsLen; i++) {
        const ptr = view.getUint32(iovsPtr + i * 8, true);
        const len = view.getUint32(iovsPtr + i * 8 + 4, true);
        if (len > 0) {
          chunks.push(decoder.decode(mem.subarray(ptr, ptr + len)));
          totalWritten += len;
        }
      }

      if (chunks.length > 0) {
        ctx.logString(fd === 2 ? "stderr" : "stdout", iovsPtr, chunks.join(""));
      }
      view.setUint32(nwrittenPtr, totalWritten, true);
      return WASI_ESUCCESS;
    },

    fd_read: (fd: number, _iovsPtr: number, _iovsLen: number, nreadPtr: number) => {
      if (!ctx.memory) return WASI_EINVAL;
      if (fd !== 0) return WASI_EBADF;
      const view = new DataView(ctx.memory.buffer);
      view.setUint32(nreadPtr, 0, true);
      return WASI_ESUCCESS;
    },

    fd_close: (fd: number) => (fd <= 2 ? WASI_ESUCCESS : WASI_EBADF),

    fd_seek: (_fd: number, _offset: bigint, _whence: number, newOffsetPtr: number) => {
      if (ctx.memory && newOffsetPtr) {
        new DataView(ctx.memory.buffer).setBigUint64(newOffsetPtr, 0n, true);
      }
      return WASI_EBADF;
    },

    fd_tell: (_fd: number, offsetPtr: number) => {
      if (ctx.memory && offsetPtr) {
        new DataView(ctx.memory.buffer).setBigUint64(offsetPtr, 0n, true);
      }
      return WASI_EBADF;
    },

    fd_fdstat_get: (fd: number, statPtr: number) => {
      if (!ctx.memory) return WASI_EINVAL;
      if (fd > 2) return WASI_EBADF;
      const view = new DataView(ctx.memory.buffer);
      view.setUint8(statPtr, WASI_FILETYPE_CHARACTER_DEVICE);
      view.setUint16(statPtr + 2, 0, true);
      view.setBigUint64(statPtr + 8, 0n, true);
      view.setBigUint64(statPtr + 16, 0n, true);
      return WASI_ESUCCESS;
    },

    fd_fdstat_set_flags: (_fd: number, _flags: number) => WASI_ESUCCESS,
    fd_filestat_get: (_fd: number, _bufPtr: number) => WASI_EBADF,
    fd_prestat_get: (_fd: number, _bufPtr: number) => WASI_EBADF,
    fd_prestat_dir_name: (_fd: number, _pathPtr: number, _pathLen: number) => WASI_EBADF,
    fd_advise: () => WASI_ESUCCESS,
    fd_sync: () => WASI_ESUCCESS,
    fd_datasync: () => WASI_ESUCCESS,
    fd_readdir: () => WASI_EBADF,

    path_open: () => WASI_ENOSYS,
    path_filestat_get: () => WASI_ENOSYS,
    path_unlink_file: () => WASI_ENOSYS,
    path_create_directory: () => WASI_ENOSYS,
    path_remove_directory: () => WASI_ENOSYS,
    path_rename: () => WASI_ENOSYS,
    sock_recv: () => WASI_ENOSYS,
    sock_send: () => WASI_ENOSYS,
    sock_shutdown: () => WASI_ENOSYS,

    poll_oneoff: (_inPtr: number, _outPtr: number, _nsubscriptions: number, neventsPtr: number) => {
      if (ctx.memory && neventsPtr) {
        new DataView(ctx.memory.buffer).setUint32(neventsPtr, 0, true);
      }
      return WASI_ESUCCESS;
    },

    sched_yield: () => WASI_ESUCCESS,

    proc_exit: (_code: number) => {
      ctx.handleGenericAppExit();
    },
  };
}
