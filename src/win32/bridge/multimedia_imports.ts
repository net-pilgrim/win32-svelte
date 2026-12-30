import { win32Midi } from "../midi";
import { win32WaveOut, WHDR_PREPARED } from "../waveout_worklet";
import { PostMessage } from "../kernel.svelte";

export interface MultimediaBridgeContext {
  memory: WebAssembly.Memory | null;
  table: WebAssembly.Table | null;
  nextTimerId: number;
  timerMap: Map<number, any>;
  fileDataCache?: Map<string, Uint8Array>;
  readCString(ptr: number): string;
  writeCString(ptr: number, str: string, maxLen: number): number;
  logWasmStub?(api: string, ...args: any[]): void;
  logStub?(api: string, ...args: any[]): void;
}

export function createMultimediaImports(ctx: MultimediaBridgeContext) {
  const log = (api: string, ...args: any[]) =>
    ctx.logWasmStub ? ctx.logWasmStub(api, ...args) : ctx.logStub?.(api, ...args);

  const mmioFiles = new Map<number, { fileName: string; data: Uint8Array; len: number; pos: number; dirty: boolean }>();
  let nextMmioHandle = 1;
  const ensureMmioCap = (f: { data: Uint8Array }, needed: number) => {
    if (needed <= f.data.length) return;
    const grown = new Uint8Array(Math.max(needed, f.data.length * 2, 256));
    grown.set(f.data);
    f.data = grown;
  };
  const writeU32LE = (buf: Uint8Array, off: number, val: number) => {
    buf[off] = val & 0xff;
    buf[off + 1] = (val >>> 8) & 0xff;
    buf[off + 2] = (val >>> 16) & 0xff;
    buf[off + 3] = (val >>> 24) & 0xff;
  };
  const readU32LE = (buf: Uint8Array, off: number) =>
    (buf[off] | (buf[off + 1] << 8) | (buf[off + 2] << 16) | (buf[off + 3] << 24)) >>> 0;
  const FOURCC_RIFF = 0x46464952;
  const FOURCC_LIST = 0x5453494c;
  const mmImports = {
    waveOutOpen: (phwo: number, _uDeviceID: number, pwfx: number, dwCallback: number, dwInstance: number, fdwOpen: number) => {
      let channels = 2;
      let sampleRate = 44100;
      let bitsPerSample = 16;
      if (ctx.memory && pwfx) {
        const view = new DataView(ctx.memory.buffer);
        channels = view.getUint16(pwfx + 2, true) || 2;
        sampleRate = view.getUint32(pwfx + 4, true) || 44100;
        bitsPerSample = view.getUint16(pwfx + 14, true) || 16;
      }
      const handle = win32WaveOut.open(
        { channels, sampleRate, bitsPerSample },
        dwCallback,
        dwInstance,
        fdwOpen,
        { getMemory: () => ctx.memory, getTable: () => ctx.table }
      );
      if (ctx.memory && phwo) {
        new DataView(ctx.memory.buffer).setUint32(phwo, handle, true);
      }
      return 0;
    },
    waveOutClose: (hwo: number) => win32WaveOut.close(hwo),
    waveOutPrepareHeader: (_hwo: number, pwh: number, _cbwh: number) => {
      if (ctx.memory && pwh) {
        const view = new DataView(ctx.memory.buffer);
        const flags = view.getUint32(pwh + 16, true);
        view.setUint32(pwh + 16, flags | WHDR_PREPARED, true);
      }
      return 0;
    },
    waveOutUnprepareHeader: (_hwo: number, pwh: number, _cbwh: number) => {
      if (ctx.memory && pwh) {
        const view = new DataView(ctx.memory.buffer);
        const flags = view.getUint32(pwh + 16, true);
        view.setUint32(pwh + 16, flags & ~WHDR_PREPARED, true);
      }
      return 0;
    },
    waveOutWrite: (hwo: number, pwh: number, _cbwh: number) => win32WaveOut.write(hwo, pwh),
    waveOutPause: (hwo: number) => win32WaveOut.pause(hwo),
    waveOutRestart: (hwo: number) => win32WaveOut.restart(hwo),
    waveOutReset: (hwo: number) => win32WaveOut.reset(hwo),

    waveInOpen: (phwi: number, uDeviceID: number, pwfx: number, dwCallback: number, dwInstance: number, fdwOpen: number) => {
      log("waveInOpen", phwi, uDeviceID);
      if (ctx.memory && phwi) {
        new DataView(ctx.memory.buffer).setUint32(phwi, 1, true);
      }
      return 0;
    },
    waveInClose: (hwi: number) => 0,
    waveInPrepareHeader: (hwi: number, pwh: number, cbwh: number) => {
      if (ctx.memory && pwh) {
        const view = new DataView(ctx.memory.buffer);
        const flags = view.getUint32(pwh + 16, true);
        view.setUint32(pwh + 16, flags | 2 /* WHDR_PREPARED */, true);
      }
      return 0;
    },
    waveInUnprepareHeader: (hwi: number, pwh: number, cbwh: number) => {
      if (ctx.memory && pwh) {
        const view = new DataView(ctx.memory.buffer);
        const flags = view.getUint32(pwh + 16, true);
        view.setUint32(pwh + 16, flags & ~2, true);
      }
      return 0;
    },
    waveInAddBuffer: (hwi: number, pwh: number, cbwh: number) => 0,
    waveInStart: (hwi: number) => 0,
    waveInStop: (hwi: number) => 0,
    waveInReset: (hwi: number) => 0,

    midiOutOpen: (phmo: number, uDeviceID: number, dwCallback: number, dwInstance: number, fdwOpen: number) => {
      return win32Midi.midiOutOpen(phmo, uDeviceID, ctx.memory?.buffer, dwCallback, dwInstance, fdwOpen);
    },
    midiOutClose: (hmo: number) => win32Midi.midiOutClose(hmo),
    midiOutReset: (hmo: number) => win32Midi.midiOutReset(hmo),
    midiOutShortMsg: (hmo: number, dwMsg: number) => win32Midi.midiOutShortMsg(hmo, dwMsg),
    midiOutLongMsg: (hmo: number, lpMidiOutHdr: number, uSize: number) => win32Midi.midiOutLongMsg(hmo, lpMidiOutHdr, uSize),
    midiOutGetNumDevs: () => win32Midi.midiOutGetNumDevs(),
    midiOutGetDevCapsA: (uDeviceID: number, pmoc: number, cbmoc: number) => {
      return win32Midi.midiOutGetDevCapsA(uDeviceID, ctx.memory?.buffer, pmoc, cbmoc);
    },
    midiOutGetDevCapsW: (uDeviceID: number, pmoc: number, cbmoc: number) => {
      return win32Midi.midiOutGetDevCapsW(uDeviceID, ctx.memory?.buffer, pmoc, cbmoc);
    },
    midiOutGetDevCaps: (...args: any[]) => mmImports.midiOutGetDevCapsA(args[0], args[1], args[2]),
    midiOutSetVolume: (hmo: number, dwVolume: number) => win32Midi.midiOutSetVolume(hmo, dwVolume),
    midiOutGetVolume: (hmo: number, pdwVolume: number) => {
      return win32Midi.midiOutGetVolume(hmo, ctx.memory?.buffer, pdwVolume);
    },

    timeGetTime: () => Math.floor(performance.now()),
    timeGetDevCaps: (ptc: number, cbtc: number) => {
      if (ptc && ctx.memory) {
        const view = new DataView(ctx.memory.buffer);
        view.setUint32(ptc, 1, true);
        view.setUint32(ptc + 4, 1000, true);
      }
      return 0;
    },
    timeBeginPeriod: (uPeriod: number) => 0,
    timeEndPeriod: (uPeriod: number) => 0,
    timeSetEvent: (uDelay: number, uResolution: number, lpTimeProc: number, dwUser: number, fuEvent: number) => {
      const timerId = ++ctx.nextTimerId;
      if (ctx.table && lpTimeProc) {
        const fn = ctx.table.get(lpTimeProc);
        if (typeof fn === "function") {
          const timer = setInterval(() => {
            try {
              fn(timerId, 0, dwUser, 0, 0);
            } catch (err) {
              console.error("timeSetEvent callback error:", err);
              clearInterval(timer);
            }
          }, Math.max(uDelay, 15));
          ctx.timerMap.set(timerId, timer as any);
        }
      }
      return timerId;
    },
    timeKillEvent: (uTimerID: number) => {
      if (ctx.timerMap.has(uTimerID)) {
        clearInterval(ctx.timerMap.get(uTimerID));
        ctx.timerMap.delete(uTimerID);
      }
      return 0;
    },

    mmioOpenA: (szFilename: number, _lpmmioinfo: number, fdwOpen: number) => {
      const fileName = szFilename && ctx.memory ? ctx.readCString(szFilename) : "";
      const isCreate = (fdwOpen & 0x1000 /* MMIO_CREATE */) !== 0;
      let existing: Uint8Array | undefined;
      if (!isCreate && fileName && ctx.fileDataCache) {
        const lower = fileName.toLowerCase();
        for (const [k, v] of ctx.fileDataCache.entries()) {
          if (k.toLowerCase() === lower) {
            existing = v;
            break;
          }
        }
      }
      if ((fdwOpen & 0x00010000 /* MMIO_EXIST */) !== 0) {
        return existing ? 1 : 0;
      }
      const data = existing ? new Uint8Array(existing) : new Uint8Array(0);
      const handle = nextMmioHandle++;
      mmioFiles.set(handle, { fileName, data, len: data.length, pos: 0, dirty: isCreate });
      return handle;
    },
    mmioClose: (hmmio: number, _fuClose: number) => {
      const f = mmioFiles.get(hmmio);
      if (!f) return 260; // MMIOERR_INVALIDFILE
      if (f.dirty && f.fileName && ctx.fileDataCache) {
        ctx.fileDataCache.set(f.fileName, f.data.slice(0, f.len));
      }
      mmioFiles.delete(hmmio);
      return 0;
    },
    mmioCreateChunk: (hmmio: number, pmmcki: number, fuCreate: number) => {
      const f = mmioFiles.get(hmmio);
      if (!f || !pmmcki || !ctx.memory) return 260;
      const dv = new DataView(ctx.memory.buffer);
      let ckid = dv.getUint32(pmmcki + 0, true);
      const cksize = dv.getUint32(pmmcki + 4, true);
      const fccType = dv.getUint32(pmmcki + 8, true);
      const isContainer = (fuCreate & 0x0020 /* MMIO_CREATERIFF */) !== 0 || (fuCreate & 0x0040 /* MMIO_CREATELIST */) !== 0;
      if ((fuCreate & 0x0020) !== 0) ckid = FOURCC_RIFF;
      else if ((fuCreate & 0x0040) !== 0) ckid = FOURCC_LIST;
      const headerSize = isContainer ? 12 : 8;
      ensureMmioCap(f, f.pos + headerSize);
      writeU32LE(f.data, f.pos, ckid);
      writeU32LE(f.data, f.pos + 4, cksize);
      if (isContainer) writeU32LE(f.data, f.pos + 8, fccType);
      const dataOffset = f.pos + 8;
      f.pos += headerSize;
      if (f.pos > f.len) f.len = f.pos;
      f.dirty = true;
      dv.setUint32(pmmcki + 0, ckid, true);
      dv.setUint32(pmmcki + 12, dataOffset, true);
      dv.setUint32(pmmcki + 16, 0x10000000 /* MMIO_DIRTY */, true);
      return 0;
    },
    mmioAscend: (hmmio: number, pmmcki: number, _fuAscend: number) => {
      const f = mmioFiles.get(hmmio);
      if (!f || !pmmcki || !ctx.memory) return 260;
      const dv = new DataView(ctx.memory.buffer);
      const dataOffset = dv.getUint32(pmmcki + 12, true);
      const flags = dv.getUint32(pmmcki + 16, true);
      if ((flags & 0x10000000 /* MMIO_DIRTY */) !== 0) {
        const size = Math.max(0, f.pos - dataOffset);
        dv.setUint32(pmmcki + 4, size, true);
        if (dataOffset >= 4) writeU32LE(f.data, dataOffset - 4, size);
        if (size & 1) {
          ensureMmioCap(f, f.pos + 1);
          f.data[f.pos++] = 0;
          if (f.pos > f.len) f.len = f.pos;
        }
        dv.setUint32(pmmcki + 16, flags & ~0x10000000, true);
        f.dirty = true;
      } else {
        const cksize = dv.getUint32(pmmcki + 4, true);
        f.pos = Math.min(f.len, dataOffset + cksize + (cksize & 1));
      }
      return 0;
    },
    mmioDescend: (hmmio: number, pmmcki: number, pmmckiParent: number, fuDescend: number) => {
      const f = mmioFiles.get(hmmio);
      if (!f || !pmmcki || !ctx.memory) return 260;
      const dv = new DataView(ctx.memory.buffer);
      const wantCkid = dv.getUint32(pmmcki + 0, true);
      const wantFcc = dv.getUint32(pmmcki + 8, true);
      let limit = f.len;
      if (pmmckiParent) {
        const pOff = dv.getUint32(pmmckiParent + 12, true);
        const pSize = dv.getUint32(pmmckiParent + 4, true);
        limit = Math.min(limit, pOff + pSize);
      }
      const findChunk = (fuDescend & 0x0010 /* MMIO_FINDCHUNK */) !== 0;
      const findRiff = (fuDescend & 0x0020 /* MMIO_FINDRIFF */) !== 0;
      const findList = (fuDescend & 0x0040 /* MMIO_FINDLIST */) !== 0;
      while (f.pos + 8 <= limit) {
        const ckid = readU32LE(f.data, f.pos);
        const cksize = readU32LE(f.data, f.pos + 4);
        const dataOffset = f.pos + 8;
        const isContainer = ckid === FOURCC_RIFF || ckid === FOURCC_LIST;
        const fccType = isContainer && dataOffset + 4 <= limit ? readU32LE(f.data, dataOffset) : 0;
        const matched =
          findRiff ? (ckid === FOURCC_RIFF && (!wantFcc || fccType === wantFcc))
          : findList ? (ckid === FOURCC_LIST && (!wantFcc || fccType === wantFcc))
          : findChunk ? (ckid === wantCkid)
          : true;
        if (matched) {
          dv.setUint32(pmmcki + 0, ckid, true);
          dv.setUint32(pmmcki + 4, cksize, true);
          if (isContainer) dv.setUint32(pmmcki + 8, fccType, true);
          dv.setUint32(pmmcki + 12, dataOffset, true);
          dv.setUint32(pmmcki + 16, 0, true);
          f.pos = isContainer ? dataOffset + 4 : dataOffset;
          return 0;
        }
        f.pos = dataOffset + cksize + (cksize & 1);
      }
      return 265; // MMIOERR_CHUNKNOTFOUND
    },
    mmioRead: (hmmio: number, pch: number, cch: number) => {
      const f = mmioFiles.get(hmmio);
      if (!f || !pch || !ctx.memory || cch < 0) return -1;
      const avail = Math.max(0, Math.min(cch, f.len - f.pos));
      if (avail > 0) {
        new Uint8Array(ctx.memory.buffer, pch, avail).set(f.data.subarray(f.pos, f.pos + avail));
        f.pos += avail;
      }
      return avail;
    },
    mmioWrite: (hmmio: number, pch: number, cch: number) => {
      const f = mmioFiles.get(hmmio);
      if (!f || !pch || !ctx.memory || cch < 0) return -1;
      if (cch > 0) {
        ensureMmioCap(f, f.pos + cch);
        f.data.set(new Uint8Array(ctx.memory.buffer, pch, cch), f.pos);
        f.pos += cch;
        if (f.pos > f.len) f.len = f.pos;
        f.dirty = true;
      }
      return cch;
    },
    mmioStringToFOURCCA: (sz: number, uFlags: number) => {
      const str = ctx.readCString(sz);
      const c0 = (str.charCodeAt(0) || 0) & 0xff;
      const c1 = (str.charCodeAt(1) || 0) & 0xff;
      const c2 = (str.charCodeAt(2) || 0) & 0xff;
      const c3 = (str.charCodeAt(3) || 0) & 0xff;
      return c0 | (c1 << 8) | (c2 << 16) | (c3 << 24);
    },

    mciSendStringA: (lpstrCommand: number, lpstrReturnString: number, uReturnLength: number, hwndCallback: number) => 0,
    mciGetErrorStringA: (mcierr: number, pszText: number, cchText: number) => {
      if (pszText && cchText > 0) {
        ctx.writeCString(pszText, "No error", cchText);
      }
      return 1;
    },
    mciSendCommandA: (mciId: number, uMsg: number, dwParam1: number, dwParam2: number) => {
      if (uMsg === 0x0803 /* MCI_OPEN */ && dwParam2 && ctx.memory) {
        new DataView(ctx.memory.buffer).setUint16(dwParam2 + 4, 1, true); // wDeviceID
      }
      return 0;
    },

    WSAStartup: (wVersionRequired: number, lpWSAData: number) => {
      log("WSAStartup", wVersionRequired, lpWSAData);
      if (lpWSAData && ctx.memory) {
        const view = new DataView(ctx.memory.buffer);
        view.setUint16(lpWSAData, wVersionRequired, true);
        view.setUint16(lpWSAData + 2, wVersionRequired, true);
        ctx.writeCString(lpWSAData + 4, "WASM Winsock 2.0", 256);
        ctx.writeCString(lpWSAData + 261, "Running", 128);
        view.setUint16(lpWSAData + 390, 32, true);
        view.setUint16(lpWSAData + 392, 1024, true);
      }
      return 0;
    },
    WSACleanup: () => 0,
    WSAGetLastError: () => 0,
    socket: (af: number, type: number, protocol: number) => 100,
    closesocket: (s: number) => 0,
    connect: (s: number, name: number, namelen: number) => 0,
    send: (s: number, buf: number, len: number, flags: number) => len,
    recv: (s: number, buf: number, len: number, flags: number) => {
      if (buf && ctx.memory && len >= 4) {
        const nowSec1900 = Math.floor(Date.now() / 1000) + 2208988800;
        new DataView(ctx.memory.buffer).setUint32(buf, nowSec1900, false); // network order (big endian)
        return 4;
      }
      return 0;
    },
    WSAAsyncSelect: (s: number, hWnd: number, wMsg: number, lEvent: number) => {
      setTimeout(() => {
        if (hWnd) {
          const lParam = 1; // FD_READ event, no error
          PostMessage(hWnd, wMsg, s, lParam);
        }
      }, 50);
      return 0;
    },
    inet_addr: (cp: number) => {
      if (!cp || !ctx.memory) return 0xffffffff;
      const parts = ctx.readCString(cp).trim().split(".");
      if (parts.length !== 4) return 0xffffffff;
      const octets = parts.map((p) => (/^\d+$/.test(p) ? Number(p) : -1));
      if (octets.some((n) => n < 0 || n > 255)) return 0xffffffff;
      return ((octets[0] | (octets[1] << 8) | (octets[2] << 16) | (octets[3] << 24)) >>> 0);
    },
    htons: (val: number) => ((val & 0xff) << 8) | ((val >> 8) & 0xff),
    htonl: (val: number) => (((val & 0xff) << 24) | ((val & 0xff00) << 8) | ((val >> 8) & 0xff00) | ((val >> 24) & 0xff)) >>> 0,
    ntohs: (val: number) => ((val & 0xff) << 8) | ((val >> 8) & 0xff),
    ntohl: (val: number) => (((val & 0xff) << 24) | ((val & 0xff00) << 8) | ((val >> 8) & 0xff00) | ((val >> 24) & 0xff)) >>> 0,
    gethostbyname: (name: number) => 0,

    InternetOpenA: (lpszAgent: number, dwAccessType: number, lpszProxy: number, lpszProxyBypass: number, dwFlags: number) => 1,
    InternetConnectA: (hInternet: number, lpszServerName: number, nServerPort: number, lpszUserName: number, lpszPassword: number, dwService: number, dwFlags: number, dwContext: number) => 2,
    InternetCloseHandle: (hInternet: number) => 1,
    InternetReadFile: (hFile: number, lpBuffer: number, dwNumberOfBytesToRead: number, lpdwNumberOfBytesRead: number) => {
      if (lpdwNumberOfBytesRead && ctx.memory) {
        new DataView(ctx.memory.buffer).setUint32(lpdwNumberOfBytesRead, 0, true);
      }
      return 1;
    },
    FtpSetCurrentDirectoryA: (hConnect: number, lpszDirectory: number) => 1,
    FtpFindFirstFileA: (hConnect: number, lpszSearchFile: number, lpFindFileData: number, dwFlags: number, dwContext: number) => 0,
    InternetFindNextFileA: (hFind: number, lpvFindData: number) => 0,
    FtpOpenFileA: (hConnect: number, lpszFileName: number, dwAccess: number, dwFlags: number, dwContext: number) => 3,
    FtpGetFileA: (hConnect: number, lpszRemoteFile: number, lpszNewFile: number, fFailIfExists: number, dwFlagsAndAttributes: number, dwFlags: number, dwContext: number) => 1,
  };
  return mmImports;
}
