import type { BridgeContext } from "./context";
import { vfs } from "../kernel.svelte";

const WASI_ESUCCESS = 0;
const WASI_EBADF = 8;
const WASI_EEXIST = 20;
const WASI_EINVAL = 28;
const WASI_ENOENT = 44;
const WASI_ENOSYS = 52;
const WASI_ENOTEMPTY = 55;
const WASI_FILETYPE_CHARACTER_DEVICE = 2;
const WASI_FILETYPE_DIRECTORY = 3;
const WASI_FILETYPE_REGULAR_FILE = 4;
const WASI_PREOPEN_FD = 3;

interface WasiFdEntry {
  kind: "file" | "dir";
  path: string;
  data: Uint8Array;
  pos: number;
  dirty: boolean;
}

export function createWasiImports(ctx: BridgeContext): Record<string, any> {
  const decoder = new TextDecoder("utf-8");
  const encoder = new TextEncoder();

  // shortcut: synchronous WASI path_* syscalls operate on ctx.fileDataCache and mirror mutations to OPFS asynchronously
  const wasiDirs = new Set<string>(["/"]);
  const wasiFds = new Map<number, WasiFdEntry>([
    [WASI_PREOPEN_FD, { kind: "dir", path: "/", data: new Uint8Array(0), pos: 0, dirty: false }],
  ]);
  let nextFd = 4;

  const normalizePath = (baseDir: string, rel: string): string => {
    const raw = rel.replace(/\\/g, "/");
    const combined = raw.startsWith("/") ? raw : `${baseDir.replace(/\/+$/, "")}/${raw}`;
    const parts: string[] = [];
    for (const seg of combined.split("/")) {
      if (!seg || seg === ".") continue;
      if (seg === "..") parts.pop();
      else parts.push(seg);
    }
    return "/" + parts.join("/");
  };

  const toVfsPath = (norm: string): string =>
    "C:\\" + norm.replace(/^\/+/, "").replace(/\//g, "\\");

  const findCacheKey = (norm: string): string | undefined => {
    const vfsPath = toVfsPath(norm).toLowerCase();
    const normLower = norm.toLowerCase();
    for (const key of ctx.fileDataCache.keys()) {
      const kLower = key.toLowerCase();
      if (kLower === normLower || kLower === vfsPath) return key;
    }
    return undefined;
  };

  const readPathArg = (dirFd: number, pathPtr: number, pathLen: number): string | null => {
    const base = wasiFds.get(dirFd);
    if (!ctx.memory || !base || base.kind !== "dir") return null;
    const rel = decoder.decode(new Uint8Array(ctx.memory.buffer, pathPtr, pathLen));
    return normalizePath(base.path, rel);
  };

  const writeFilestat = (bufPtr: number, isDir: boolean, size: number) => {
    if (!ctx.memory || !bufPtr) return;
    const view = new DataView(ctx.memory.buffer);
    new Uint8Array(ctx.memory.buffer, bufPtr, 64).fill(0);
    view.setUint8(bufPtr + 16, isDir ? WASI_FILETYPE_DIRECTORY : WASI_FILETYPE_REGULAR_FILE);
    view.setBigUint64(bufPtr + 24, 1n, true); // nlink
    view.setBigUint64(bufPtr + 32, BigInt(size), true); // size
  };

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
      const view = new DataView(ctx.memory.buffer);
      const mem = new Uint8Array(ctx.memory.buffer);
      if (fd === 1 || fd === 2) {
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
      }
      const entry = wasiFds.get(fd);
      if (!entry || entry.kind !== "file") return WASI_EBADF;
      let totalWritten = 0;
      for (let i = 0; i < iovsLen; i++) {
        const ptr = view.getUint32(iovsPtr + i * 8, true);
        const len = view.getUint32(iovsPtr + i * 8 + 4, true);
        if (len > 0) {
          const needed = entry.pos + len;
          if (needed > entry.data.length) {
            const grown = new Uint8Array(needed);
            grown.set(entry.data);
            entry.data = grown;
          }
          entry.data.set(mem.subarray(ptr, ptr + len), entry.pos);
          entry.pos += len;
          totalWritten += len;
          entry.dirty = true;
        }
      }
      if (entry.dirty) {
        ctx.fileDataCache.set(toVfsPath(entry.path), new Uint8Array(entry.data));
      }
      view.setUint32(nwrittenPtr, totalWritten, true);
      return WASI_ESUCCESS;
    },

    fd_read: (fd: number, iovsPtr: number, iovsLen: number, nreadPtr: number) => {
      if (!ctx.memory) return WASI_EINVAL;
      const view = new DataView(ctx.memory.buffer);
      if (fd === 0) {
        view.setUint32(nreadPtr, 0, true);
        return WASI_ESUCCESS;
      }
      const entry = wasiFds.get(fd);
      if (!entry || entry.kind !== "file") return WASI_EBADF;
      const mem = new Uint8Array(ctx.memory.buffer);
      let totalRead = 0;
      for (let i = 0; i < iovsLen; i++) {
        const ptr = view.getUint32(iovsPtr + i * 8, true);
        const len = view.getUint32(iovsPtr + i * 8 + 4, true);
        const avail = Math.max(0, Math.min(len, entry.data.length - entry.pos));
        if (avail > 0) {
          mem.set(entry.data.subarray(entry.pos, entry.pos + avail), ptr);
          entry.pos += avail;
          totalRead += avail;
        }
      }
      view.setUint32(nreadPtr, totalRead, true);
      return WASI_ESUCCESS;
    },

    fd_close: (fd: number) => {
      if (fd <= 2) return WASI_ESUCCESS;
      const entry = wasiFds.get(fd);
      if (!entry) return WASI_EBADF;
      if (entry.kind === "file" && entry.dirty) {
        const vfsPath = toVfsPath(entry.path);
        const copy = new Uint8Array(entry.data);
        ctx.fileDataCache.set(vfsPath, copy);
        vfs.writeBinaryFile(vfsPath, copy).catch(() => {});
      }
      if (fd !== WASI_PREOPEN_FD) wasiFds.delete(fd);
      return WASI_ESUCCESS;
    },

    fd_seek: (fd: number, offset: bigint, whence: number, newOffsetPtr: number) => {
      const entry = wasiFds.get(fd);
      if (!entry || entry.kind !== "file") return WASI_EBADF;
      const base = whence === 0 ? 0 : whence === 1 ? entry.pos : entry.data.length;
      const next = Math.max(0, base + Number(offset));
      entry.pos = next;
      if (ctx.memory && newOffsetPtr) {
        new DataView(ctx.memory.buffer).setBigUint64(newOffsetPtr, BigInt(next), true);
      }
      return WASI_ESUCCESS;
    },

    fd_tell: (fd: number, offsetPtr: number) => {
      const entry = wasiFds.get(fd);
      if (!entry || entry.kind !== "file") return WASI_EBADF;
      if (ctx.memory && offsetPtr) {
        new DataView(ctx.memory.buffer).setBigUint64(offsetPtr, BigInt(entry.pos), true);
      }
      return WASI_ESUCCESS;
    },

    fd_fdstat_get: (fd: number, statPtr: number) => {
      if (!ctx.memory) return WASI_EINVAL;
      const view = new DataView(ctx.memory.buffer);
      if (fd <= 2) {
        view.setUint8(statPtr, WASI_FILETYPE_CHARACTER_DEVICE);
      } else {
        const entry = wasiFds.get(fd);
        if (!entry) return WASI_EBADF;
        view.setUint8(statPtr, entry.kind === "dir" ? WASI_FILETYPE_DIRECTORY : WASI_FILETYPE_REGULAR_FILE);
      }
      view.setUint16(statPtr + 2, 0, true);
      view.setBigUint64(statPtr + 8, 0xffffffffffffffffn, true);
      view.setBigUint64(statPtr + 16, 0xffffffffffffffffn, true);
      return WASI_ESUCCESS;
    },

    fd_fdstat_set_flags: (_fd: number, _flags: number) => WASI_ESUCCESS,

    fd_filestat_get: (fd: number, bufPtr: number) => {
      const entry = wasiFds.get(fd);
      if (!entry) return WASI_EBADF;
      writeFilestat(bufPtr, entry.kind === "dir", entry.data.length);
      return WASI_ESUCCESS;
    },

    fd_prestat_get: (fd: number, bufPtr: number) => {
      if (fd !== WASI_PREOPEN_FD) return WASI_EBADF;
      if (!ctx.memory) return WASI_EINVAL;
      const view = new DataView(ctx.memory.buffer);
      view.setUint8(bufPtr, 0); // __WASI_PREOPENTYPE_DIR
      view.setUint32(bufPtr + 4, 1, true); // pr_name_len ("/")
      return WASI_ESUCCESS;
    },

    fd_prestat_dir_name: (fd: number, pathPtr: number, pathLen: number) => {
      if (fd !== WASI_PREOPEN_FD) return WASI_EBADF;
      if (!ctx.memory) return WASI_EINVAL;
      const bytes = encoder.encode("/");
      new Uint8Array(ctx.memory.buffer, pathPtr, Math.min(pathLen, bytes.length)).set(
        bytes.subarray(0, Math.min(pathLen, bytes.length))
      );
      return WASI_ESUCCESS;
    },

    fd_advise: () => WASI_ESUCCESS,
    fd_sync: () => WASI_ESUCCESS,
    fd_datasync: () => WASI_ESUCCESS,

    fd_readdir: (fd: number, bufPtr: number, bufLen: number, cookie: bigint, bufUsedPtr: number) => {
      const entry = wasiFds.get(fd);
      if (!entry || entry.kind !== "dir" || !ctx.memory) return WASI_EBADF;
      const prefix = entry.path === "/" ? "/" : `${entry.path}/`;
      const children = new Map<string, boolean>();
      for (const d of wasiDirs) {
        if (d !== entry.path && d.startsWith(prefix)) {
          const rest = d.slice(prefix.length).split("/")[0];
          if (rest) children.set(rest, true);
        }
      }
      for (const key of ctx.fileDataCache.keys()) {
        const norm = normalizePath("/", key.replace(/^[A-Za-z]:/, ""));
        if (norm.startsWith(prefix)) {
          const parts = norm.slice(prefix.length).split("/");
          if (parts.length === 1 && parts[0]) children.set(parts[0], false);
          else if (parts[0]) children.set(parts[0], true);
        }
      }
      const list = Array.from(children.entries()).sort((a, b) => a[0].localeCompare(b[0]));
      const view = new DataView(ctx.memory.buffer);
      const mem = new Uint8Array(ctx.memory.buffer);
      let off = 0;
      const startIdx = Number(cookie);
      for (let i = startIdx; i < list.length; i++) {
        const [name, isDir] = list[i];
        const nameBytes = encoder.encode(name);
        const recSize = 24 + nameBytes.length;
        if (off + recSize > bufLen) break;
        view.setBigUint64(bufPtr + off + 0, BigInt(i + 1), true); // d_next
        view.setBigUint64(bufPtr + off + 8, BigInt(i + 1), true); // d_ino
        view.setUint32(bufPtr + off + 16, nameBytes.length, true); // d_namlen
        view.setUint8(bufPtr + off + 20, isDir ? WASI_FILETYPE_DIRECTORY : WASI_FILETYPE_REGULAR_FILE);
        mem.set(nameBytes, bufPtr + off + 24);
        off += recSize;
      }
      view.setUint32(bufUsedPtr, off, true);
      return WASI_ESUCCESS;
    },

    path_open: (
      dirFd: number,
      _dirFlags: number,
      pathPtr: number,
      pathLen: number,
      oFlags: number,
      _fsRightsBase: bigint,
      _fsRightsInheriting: bigint,
      _fdFlags: number,
      openedFdPtr: number
    ) => {
      const norm = readPathArg(dirFd, pathPtr, pathLen);
      if (!norm || !ctx.memory) return WASI_EBADF;
      const isDirFlag = (oFlags & 0x2 /* O_DIRECTORY */) !== 0;
      if (wasiDirs.has(norm)) {
        const fd = nextFd++;
        wasiFds.set(fd, { kind: "dir", path: norm, data: new Uint8Array(0), pos: 0, dirty: false });
        new DataView(ctx.memory.buffer).setUint32(openedFdPtr, fd, true);
        return WASI_ESUCCESS;
      }
      if (isDirFlag) return WASI_ENOENT;
      const cacheKey = findCacheKey(norm);
      const create = (oFlags & 0x1 /* O_CREAT */) !== 0;
      const excl = (oFlags & 0x4 /* O_EXCL */) !== 0;
      const trunc = (oFlags & 0x8 /* O_TRUNC */) !== 0;
      if (cacheKey && create && excl) return WASI_EEXIST;
      if (!cacheKey && !create) return WASI_ENOENT;
      const data = cacheKey && !trunc ? new Uint8Array(ctx.fileDataCache.get(cacheKey)!) : new Uint8Array(0);
      if (create || trunc) {
        ctx.fileDataCache.set(toVfsPath(norm), new Uint8Array(data));
      }
      const fd = nextFd++;
      wasiFds.set(fd, { kind: "file", path: norm, data, pos: 0, dirty: create || trunc });
      new DataView(ctx.memory.buffer).setUint32(openedFdPtr, fd, true);
      return WASI_ESUCCESS;
    },

    path_filestat_get: (dirFd: number, _flags: number, pathPtr: number, pathLen: number, bufPtr: number) => {
      const norm = readPathArg(dirFd, pathPtr, pathLen);
      if (!norm) return WASI_EBADF;
      if (wasiDirs.has(norm)) {
        writeFilestat(bufPtr, true, 0);
        return WASI_ESUCCESS;
      }
      const key = findCacheKey(norm);
      if (!key) return WASI_ENOENT;
      writeFilestat(bufPtr, false, ctx.fileDataCache.get(key)!.length);
      return WASI_ESUCCESS;
    },

    path_unlink_file: (dirFd: number, pathPtr: number, pathLen: number) => {
      const norm = readPathArg(dirFd, pathPtr, pathLen);
      if (!norm) return WASI_EBADF;
      const key = findCacheKey(norm);
      if (!key) return WASI_ENOENT;
      ctx.fileDataCache.delete(key);
      vfs.DeleteFile(toVfsPath(norm)).catch(() => {});
      return WASI_ESUCCESS;
    },

    path_create_directory: (dirFd: number, pathPtr: number, pathLen: number) => {
      const norm = readPathArg(dirFd, pathPtr, pathLen);
      if (!norm) return WASI_EBADF;
      if (wasiDirs.has(norm) || findCacheKey(norm)) return WASI_EEXIST;
      wasiDirs.add(norm);
      return WASI_ESUCCESS;
    },

    path_remove_directory: (dirFd: number, pathPtr: number, pathLen: number) => {
      const norm = readPathArg(dirFd, pathPtr, pathLen);
      if (!norm) return WASI_EBADF;
      if (norm === "/" || !wasiDirs.has(norm)) return WASI_ENOENT;
      const prefix = `${norm}/`;
      for (const d of wasiDirs) {
        if (d.startsWith(prefix)) return WASI_ENOTEMPTY;
      }
      for (const k of ctx.fileDataCache.keys()) {
        if (normalizePath("/", k.replace(/^[A-Za-z]:/, "")).startsWith(prefix)) return WASI_ENOTEMPTY;
      }
      wasiDirs.delete(norm);
      return WASI_ESUCCESS;
    },

    path_rename: (
      oldFd: number,
      oldPathPtr: number,
      oldPathLen: number,
      newFd: number,
      newPathPtr: number,
      newPathLen: number
    ) => {
      const oldNorm = readPathArg(oldFd, oldPathPtr, oldPathLen);
      const newNorm = readPathArg(newFd, newPathPtr, newPathLen);
      if (!oldNorm || !newNorm) return WASI_EBADF;
      const oldKey = findCacheKey(oldNorm);
      if (oldKey) {
        const bytes = ctx.fileDataCache.get(oldKey)!;
        ctx.fileDataCache.delete(oldKey);
        ctx.fileDataCache.set(toVfsPath(newNorm), bytes);
        vfs.DeleteFile(toVfsPath(oldNorm)).catch(() => {});
        vfs.writeBinaryFile(toVfsPath(newNorm), bytes).catch(() => {});
        return WASI_ESUCCESS;
      }
      if (wasiDirs.has(oldNorm)) {
        wasiDirs.delete(oldNorm);
        wasiDirs.add(newNorm);
        return WASI_ESUCCESS;
      }
      return WASI_ENOENT;
    },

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
