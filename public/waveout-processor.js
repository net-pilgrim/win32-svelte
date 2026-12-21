// Web Audio AudioWorkletProcessor backing Win32 waveOut* PCM streaming
class Win32WaveOutProcessor extends AudioWorkletProcessor {
  constructor() {
    super();
    this.queue = [];
    this.readPos = 0;
    this.paused = false;

    this.port.onmessage = (event) => {
      const msg = event.data;
      if (!msg) return;
      if (msg.type === "push") {
        // { left: Float32Array, right: Float32Array, hdrId: number }
        this.queue.push({
          left: msg.left,
          right: msg.right,
          hdrId: msg.hdrId,
        });
      } else if (msg.type === "pause") {
        this.paused = true;
      } else if (msg.type === "restart") {
        this.paused = false;
      } else if (msg.type === "reset") {
        for (const item of this.queue) {
          this.port.postMessage({ type: "done", hdrId: item.hdrId });
        }
        this.queue = [];
        this.readPos = 0;
        this.paused = false;
      }
    };
  }

  process(_inputs, outputs) {
    const out = outputs[0];
    if (!out || out.length === 0) return true;
    const outL = out[0];
    const outR = out.length > 1 ? out[1] : null;
    const frames = outL.length;

    if (this.paused || this.queue.length === 0) {
      outL.fill(0);
      if (outR) outR.fill(0);
      return true;
    }

    let written = 0;
    while (written < frames && this.queue.length > 0) {
      const cur = this.queue[0];
      const avail = cur.left.length - this.readPos;
      const toCopy = Math.min(avail, frames - written);

      outL.set(cur.left.subarray(this.readPos, this.readPos + toCopy), written);
      if (outR) {
        outR.set(cur.right.subarray(this.readPos, this.readPos + toCopy), written);
      }

      written += toCopy;
      this.readPos += toCopy;

      if (this.readPos >= cur.left.length) {
        const finished = this.queue.shift();
        this.readPos = 0;
        this.port.postMessage({ type: "done", hdrId: finished.hdrId });
      }
    }

    if (written < frames) {
      outL.fill(0, written);
      if (outR) outR.fill(0, written);
    }

    return true;
  }
}

registerProcessor("win32-waveout-processor", Win32WaveOutProcessor);
