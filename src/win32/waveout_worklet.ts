import { PostMessage } from "./kernel.svelte";

export const MM_WOM_OPEN = 0x03bb;
export const MM_WOM_CLOSE = 0x03bc;
export const MM_WOM_DONE = 0x03bd;

export const WHDR_DONE = 0x00000001;
export const WHDR_PREPARED = 0x00000002;
export const WHDR_INQUEUE = 0x00000010;

export const CALLBACK_WINDOW = 0x00010000;
export const CALLBACK_FUNCTION = 0x00030000;

export interface WaveFormat {
  channels: number;
  sampleRate: number;
  bitsPerSample: number;
}

export interface WaveOutCallbacks {
  getMemory(): WebAssembly.Memory | null;
  getTable(): WebAssembly.Table | null;
}

interface PendingHeader {
  hdrId: number;
  pwh: number;
  timerId?: ReturnType<typeof setTimeout>;
}

interface WaveOutDevice {
  handle: number;
  format: WaveFormat;
  callbackTarget: number;
  callbackFlags: number;
  instance: number;
  paused: boolean;
  closed: boolean;
  pending: Map<number, PendingHeader>;
  ctx: AudioContext | null;
  node: AudioWorkletNode | null;
  ready: Promise<void> | null;
  queuedBeforeReady: Array<{ left: Float32Array; right: Float32Array; hdrId: number }>;
  callbacks: WaveOutCallbacks;
}

// Convert 8-bit unsigned or 16-bit signed PCM into stereo Float32 arrays, resampling if needed
export function decodePcmToStereoFloat32(
  raw: Uint8Array,
  format: WaveFormat,
  targetSampleRate: number
): { left: Float32Array; right: Float32Array; durationMs: number } {
  const ch = format.channels === 2 ? 2 : 1;
  const bps = format.bitsPerSample === 8 ? 8 : 16;
  const bytesPerSample = bps / 8;
  const frameBytes = ch * bytesPerSample;
  const srcFrames = Math.floor(raw.byteLength / frameBytes);
  const srcRate = Math.max(4000, format.sampleRate || 44100);
  const dstRate = Math.max(4000, targetSampleRate || srcRate);
  const durationMs = srcFrames > 0 ? Math.max(1, (srcFrames / srcRate) * 1000) : 1;

  if (srcFrames === 0) {
    return { left: new Float32Array(0), right: new Float32Array(0), durationMs: 1 };
  }

  const dv = new DataView(raw.buffer, raw.byteOffset, raw.byteLength);
  const readSample = (frameIdx: number, channelIdx: number): number => {
    const off = frameIdx * frameBytes + Math.min(channelIdx, ch - 1) * bytesPerSample;
    if (bps === 8) {
      return (raw[off] - 128) / 128;
    }
    return dv.getInt16(off, true) / 32768;
  };

  if (srcRate === dstRate) {
    const left = new Float32Array(srcFrames);
    const right = new Float32Array(srcFrames);
    for (let i = 0; i < srcFrames; i++) {
      left[i] = readSample(i, 0);
      right[i] = ch === 2 ? readSample(i, 1) : left[i];
    }
    return { left, right, durationMs };
  }

  const dstFrames = Math.max(1, Math.round((srcFrames * dstRate) / srcRate));
  const left = new Float32Array(dstFrames);
  const right = new Float32Array(dstFrames);
  const ratio = srcFrames / dstFrames;

  for (let i = 0; i < dstFrames; i++) {
    const pos = i * ratio;
    const idx0 = Math.min(srcFrames - 1, Math.floor(pos));
    const idx1 = Math.min(srcFrames - 1, idx0 + 1);
    const frac = pos - idx0;

    const l0 = readSample(idx0, 0);
    const l1 = readSample(idx1, 0);
    left[i] = l0 + (l1 - l0) * frac;

    if (ch === 2) {
      const r0 = readSample(idx0, 1);
      const r1 = readSample(idx1, 1);
      right[i] = r0 + (r1 - r0) * frac;
    } else {
      right[i] = left[i];
    }
  }
  return { left, right, durationMs };
}

class Win32WaveOutManager {
  private devices = new Map<number, WaveOutDevice>();
  private nextHandle = 1;
  private nextHdrId = 1;

  private dispatchCallback(dev: WaveOutDevice, msg: number, param1: number) {
    const mode = dev.callbackFlags & 0x00070000;
    if (mode === CALLBACK_WINDOW && dev.callbackTarget) {
      PostMessage(dev.callbackTarget, msg, dev.handle, param1);
    } else if (mode === CALLBACK_FUNCTION && dev.callbackTarget) {
      const tbl = dev.callbacks.getTable();
      const fn = tbl ? tbl.get(dev.callbackTarget) : null;
      if (typeof fn === "function") {
        try {
          fn(dev.handle, msg, dev.instance, param1, 0);
        } catch {}
      }
    }
  }

  private markHeaderDone(dev: WaveOutDevice, hdrId: number) {
    const entry = dev.pending.get(hdrId);
    if (!entry) return;
    dev.pending.delete(hdrId);
    if (entry.timerId) clearTimeout(entry.timerId);

    const mem = dev.callbacks.getMemory();
    if (mem && entry.pwh) {
      const view = new DataView(mem.buffer);
      const flags = view.getUint32(entry.pwh + 16, true);
      view.setUint32(entry.pwh + 16, (flags & ~WHDR_INQUEUE) | WHDR_DONE, true);
    }
    if (!dev.closed) {
      this.dispatchCallback(dev, MM_WOM_DONE, entry.pwh);
    }
  }

  private initWorklet(dev: WaveOutDevice) {
    if (typeof window === "undefined") return;
    const AudioCtx = window.AudioContext || (window as any).webkitAudioContext;
    if (!AudioCtx) return;

    try {
      const audioCtx = new AudioCtx();
      dev.ctx = audioCtx;
      if (audioCtx.state === "suspended") {
        audioCtx.resume().catch(() => {});
      }
      if (!audioCtx.audioWorklet) return;

      dev.ready = audioCtx.audioWorklet
        .addModule("/waveout-processor.js")
        .then(() => {
          if (dev.closed || !dev.ctx) return;
          const node = new AudioWorkletNode(dev.ctx, "win32-waveout-processor", {
            numberOfInputs: 0,
            numberOfOutputs: 1,
            outputChannelCount: [2],
          });
          node.port.onmessage = (e) => {
            if (e.data?.type === "done") {
              this.markHeaderDone(dev, e.data.hdrId);
            }
          };
          node.connect(dev.ctx.destination);
          dev.node = node;
          if (dev.paused) node.port.postMessage({ type: "pause" });
          for (const queued of dev.queuedBeforeReady) {
            node.port.postMessage({ type: "push", ...queued }, [
              queued.left.buffer,
              queued.right.buffer,
            ]);
          }
          dev.queuedBeforeReady = [];
        })
        .catch(() => {
          dev.node = null;
          // Drain queued items via timer fallback if worklet failed to load
          for (const queued of dev.queuedBeforeReady) {
            this.markHeaderDone(dev, queued.hdrId);
          }
          dev.queuedBeforeReady = [];
        });
    } catch {
      dev.ctx = null;
    }
  }

  public open(
    format: WaveFormat,
    callbackTarget: number,
    instance: number,
    flags: number,
    callbacks: WaveOutCallbacks
  ): number {
    const handle = this.nextHandle++;
    const dev: WaveOutDevice = {
      handle,
      format,
      callbackTarget,
      callbackFlags: flags,
      instance,
      paused: false,
      closed: false,
      pending: new Map(),
      ctx: null,
      node: null,
      ready: null,
      queuedBeforeReady: [],
      callbacks,
    };
    this.devices.set(handle, dev);
    this.initWorklet(dev);
    this.dispatchCallback(dev, MM_WOM_OPEN, 0);
    return handle;
  }

  public write(hwo: number, pwh: number): number {
    const dev = this.devices.get(hwo);
    if (!dev || dev.closed) return 5; // MMSYSERR_INVALHANDLE
    const mem = dev.callbacks.getMemory();
    if (!mem || !pwh) return 11; // MMSYSERR_INVALPARAM

    const view = new DataView(mem.buffer);
    const lpData = view.getUint32(pwh + 0, true);
    const dwBufferLength = view.getUint32(pwh + 4, true);
    const flags = view.getUint32(pwh + 16, true);
    view.setUint32(pwh + 16, (flags & ~WHDR_DONE) | WHDR_INQUEUE, true);

    const raw = new Uint8Array(mem.buffer, lpData, dwBufferLength);
    const targetRate = dev.ctx?.sampleRate || dev.format.sampleRate || 44100;
    const { left, right, durationMs } = decodePcmToStereoFloat32(raw, dev.format, targetRate);

    const hdrId = this.nextHdrId++;
    const pendingEntry: PendingHeader = { hdrId, pwh };
    dev.pending.set(hdrId, pendingEntry);

    if (dev.ctx && dev.ctx.state === "suspended") {
      dev.ctx.resume().catch(() => {});
    }

    if (dev.node) {
      dev.node.port.postMessage({ type: "push", left, right, hdrId }, [left.buffer, right.buffer]);
    } else if (dev.ready) {
      dev.queuedBeforeReady.push({ left, right, hdrId });
    } else {
      // Headless / Node fallback: simulate real-time buffer completion so MM_WOM_DONE drives streaming
      pendingEntry.timerId = setTimeout(() => {
        if (!dev.paused && !dev.closed) {
          this.markHeaderDone(dev, hdrId);
        }
      }, Math.min(Math.max(5, Math.round(durationMs)), 80));
    }

    return 0;
  }

  public pause(hwo: number): number {
    const dev = this.devices.get(hwo);
    if (!dev) return 5;
    dev.paused = true;
    dev.node?.port.postMessage({ type: "pause" });
    return 0;
  }

  public restart(hwo: number): number {
    const dev = this.devices.get(hwo);
    if (!dev) return 5;
    dev.paused = false;
    if (dev.ctx && dev.ctx.state === "suspended") {
      dev.ctx.resume().catch(() => {});
    }
    dev.node?.port.postMessage({ type: "restart" });
    return 0;
  }

  public reset(hwo: number): number {
    const dev = this.devices.get(hwo);
    if (!dev) return 5;
    dev.paused = false;
    dev.queuedBeforeReady = [];
    dev.node?.port.postMessage({ type: "reset" });
    for (const hdrId of Array.from(dev.pending.keys())) {
      this.markHeaderDone(dev, hdrId);
    }
    return 0;
  }

  public close(hwo: number): number {
    const dev = this.devices.get(hwo);
    if (!dev) return 5;
    this.reset(hwo);
    dev.closed = true;
    try {
      dev.node?.disconnect();
      dev.ctx?.close().catch(() => {});
    } catch {}
    dev.node = null;
    dev.ctx = null;
    this.devices.delete(hwo);
    this.dispatchCallback(dev, MM_WOM_CLOSE, 0);
    return 0;
  }

  public getActiveDeviceCount(): number {
    return this.devices.size;
  }
}

export const win32WaveOut = new Win32WaveOutManager();
