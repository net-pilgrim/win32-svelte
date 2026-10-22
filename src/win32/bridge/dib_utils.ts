import type { ParsedDibInfo } from "./types";

export function createSyntheticBmp(width: number, height: number, topDown = false): Uint8Array {
  const absHeight = Math.abs(height);
  const rowBytes = Math.floor(((width * 8 + 31) & ~31) / 8);
  const imageSize = rowBytes * absHeight;
  const numColors = 256;
  const headerSize = 40;
  const paletteSize = numColors * 4;
  const bfOffBits = 14 + headerSize + paletteSize;
  const fileSize = bfOffBits + imageSize;

  const buf = new Uint8Array(fileSize);
  const view = new DataView(buf.buffer);

  // BITMAPFILEHEADER (14 bytes)
  view.setUint16(0, 0x4D42, true); // 'BM'
  view.setUint32(2, fileSize, true);
  view.setUint16(6, 0, true);
  view.setUint16(8, 0, true);
  view.setUint32(10, bfOffBits, true);

  // BITMAPINFOHEADER (40 bytes)
  view.setUint32(14, headerSize, true);
  view.setInt32(18, width, true);
  view.setInt32(22, topDown ? -absHeight : absHeight, true);
  view.setUint16(26, 1, true); // planes
  view.setUint16(28, 8, true); // 8 bpp
  view.setUint32(30, 0, true); // BI_RGB
  view.setUint32(34, imageSize, true);
  view.setInt32(38, 2835, true);
  view.setInt32(42, 2835, true);
  view.setUint32(46, numColors, true);
  view.setUint32(50, numColors, true);

  // Palette: 256 grayscale entries
  let palOffset = 54;
  for (let i = 0; i < 256; i++) {
    buf[palOffset + 0] = i; // B
    buf[palOffset + 1] = i; // G
    buf[palOffset + 2] = i; // R
    buf[palOffset + 3] = 0;
    palOffset += 4;
  }

  // Pixels: test pattern (checker / gradient)
  for (let y = 0; y < absHeight; y++) {
    const rowOffset = bfOffBits + y * rowBytes;
    for (let x = 0; x < width; x++) {
      buf[rowOffset + x] = ((x ^ y) & 0x7f) + 64;
    }
  }

  return buf;
}

export function parseDibInfo(view: DataView, pbmiPtr: number): ParsedDibInfo {
  const biSize = view.getUint32(pbmiPtr + 0, true);
  let width = 0;
  let height = 0;
  let planes = 1;
  let bitCount = 0;
  let compression = 0; // BI_RGB
  let clrUsed = 0;
  const headerSize = biSize;

  if (biSize === 12) { // BITMAPCOREHEADER
    width = view.getUint16(pbmiPtr + 4, true);
    height = view.getUint16(pbmiPtr + 6, true);
    planes = view.getUint16(pbmiPtr + 8, true);
    bitCount = view.getUint16(pbmiPtr + 10, true);
  } else { // BITMAPINFOHEADER (40), BITMAPV4HEADER (108), BITMAPV5HEADER (124)
    width = view.getInt32(pbmiPtr + 4, true);
    height = view.getInt32(pbmiPtr + 8, true);
    planes = view.getUint16(pbmiPtr + 12, true);
    bitCount = view.getUint16(pbmiPtr + 14, true);
    compression = view.getUint32(pbmiPtr + 16, true);
    clrUsed = view.getUint32(pbmiPtr + 32, true);
  }

  const isTopDown = height < 0;
  const absHeight = Math.abs(height);

  let numColors = clrUsed;
  if (numColors === 0 && bitCount <= 8) {
    numColors = 1 << bitCount;
  }

  const palettePtr = pbmiPtr + headerSize;
  return {
    biSize,
    width,
    height: absHeight,
    isTopDown,
    planes,
    bitCount,
    compression,
    numColors,
    palettePtr,
    headerSize,
  };
}

export function renderDibToCanvas(
  memBuffer: ArrayBuffer,
  pbmiPtr: number,
  pBitsPtr: number
): HTMLCanvasElement | null {
  const view = new DataView(memBuffer);
  const info = parseDibInfo(view, pbmiPtr);
  if (!info.width || !info.height || typeof document === "undefined") return null;

  const canvas = document.createElement("canvas");
  canvas.width = info.width;
  canvas.height = info.height;
  const ctx = canvas.getContext("2d");
  if (!ctx) return null;

  const imgData = ctx.createImageData(info.width, info.height);
  const dst = imgData.data;

  const isCore = info.biSize === 12;
  const paletteEntrySize = isCore ? 3 : 4;
  const paletteU8 = new Uint8Array(memBuffer, info.palettePtr, info.numColors * paletteEntrySize);

  const rowBytes = Math.floor(((info.width * info.bitCount + 31) & ~31) / 8);
  const srcU8 = new Uint8Array(memBuffer);

  for (let row = 0; row < info.height; row++) {
    const srcRow = info.isTopDown ? row : (info.height - 1 - row);
    const srcRowOffset = pBitsPtr + srcRow * rowBytes;
    const dstRowOffset = row * (info.width * 4);

    if (info.bitCount === 1) {
      for (let x = 0; x < info.width; x++) {
        const byteVal = srcU8[srcRowOffset + (x >> 3)];
        const bit = (byteVal >> (7 - (x & 7))) & 1;
        const palIdx = bit * paletteEntrySize;
        const dstIdx = dstRowOffset + x * 4;
        dst[dstIdx + 0] = paletteU8[palIdx + 2];
        dst[dstIdx + 1] = paletteU8[palIdx + 1];
        dst[dstIdx + 2] = paletteU8[palIdx + 0];
        dst[dstIdx + 3] = 255;
      }
    } else if (info.bitCount === 4) {
      for (let x = 0; x < info.width; x++) {
        const byteVal = srcU8[srcRowOffset + (x >> 1)];
        const nibble = (x & 1) === 0 ? (byteVal >> 4) : (byteVal & 0x0f);
        const palIdx = nibble * paletteEntrySize;
        const dstIdx = dstRowOffset + x * 4;
        dst[dstIdx + 0] = paletteU8[palIdx + 2];
        dst[dstIdx + 1] = paletteU8[palIdx + 1];
        dst[dstIdx + 2] = paletteU8[palIdx + 0];
        dst[dstIdx + 3] = 255;
      }
    } else if (info.bitCount === 8) {
      for (let x = 0; x < info.width; x++) {
        const palEntry = srcU8[srcRowOffset + x];
        const palIdx = palEntry * paletteEntrySize;
        const dstIdx = dstRowOffset + x * 4;
        dst[dstIdx + 0] = paletteU8[palIdx + 2];
        dst[dstIdx + 1] = paletteU8[palIdx + 1];
        dst[dstIdx + 2] = paletteU8[palIdx + 0];
        dst[dstIdx + 3] = 255;
      }
    } else if (info.bitCount === 24) {
      for (let x = 0; x < info.width; x++) {
        const srcIdx = srcRowOffset + x * 3;
        const dstIdx = dstRowOffset + x * 4;
        dst[dstIdx + 0] = srcU8[srcIdx + 2];
        dst[dstIdx + 1] = srcU8[srcIdx + 1];
        dst[dstIdx + 2] = srcU8[srcIdx + 0];
        dst[dstIdx + 3] = 255;
      }
    } else if (info.bitCount === 32) {
      for (let x = 0; x < info.width; x++) {
        const srcIdx = srcRowOffset + x * 4;
        const dstIdx = dstRowOffset + x * 4;
        dst[dstIdx + 0] = srcU8[srcIdx + 2];
        dst[dstIdx + 1] = srcU8[srcIdx + 1];
        dst[dstIdx + 2] = srcU8[srcIdx + 0];
        dst[dstIdx + 3] = 255;
      }
    }
  }

  ctx.putImageData(imgData, 0, 0);
  return canvas;
}
