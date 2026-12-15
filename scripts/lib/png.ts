/** Minimal PNG encoder for the raw pixels pdf.js returns (no external dependency). */
import { deflateSync } from 'node:zlib';

const CRC_TABLE = (() => {
  const t = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    t[n] = c >>> 0;
  }
  return t;
})();

function crc32(buf: Uint8Array): number {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i++) c = CRC_TABLE[(c ^ buf[i]) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

function chunk(type: string, data: Uint8Array): Buffer {
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length);
  const td = Buffer.concat([Buffer.from(type, 'ascii'), Buffer.from(data)]);
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(td));
  return Buffer.concat([len, td, crc]);
}

/** kind: 1 = grayscale 1 bit/pixel, 2 = RGB, 3 = RGBA (pdf.js ImageKind). */
export function encodePng(width: number, height: number, kind: number, data: Uint8Array | Uint8ClampedArray): Buffer {
  const channels = kind === 3 ? 4 : 3;
  const rowLen = width * channels;
  const raw = Buffer.alloc((rowLen + 1) * height);
  for (let y = 0; y < height; y++) {
    raw[y * (rowLen + 1)] = 0; // filter: none
    for (let x = 0; x < width; x++) {
      const o = y * (rowLen + 1) + 1 + x * channels;
      if (kind === 1) {
        const bytesPerRow = (width + 7) >> 3;
        const bit = (data[y * bytesPerRow + (x >> 3)] >> (7 - (x & 7))) & 1;
        const v = bit ? 255 : 0;
        raw[o] = v; raw[o + 1] = v; raw[o + 2] = v;
      } else {
        const i = (y * width + x) * channels;
        for (let c = 0; c < channels; c++) raw[o + c] = data[i + c];
      }
    }
  }
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0);
  ihdr.writeUInt32BE(height, 4);
  ihdr[8] = 8; // bit depth
  ihdr[9] = channels === 4 ? 6 : 2; // colour type RGBA / RGB
  ihdr[10] = 0; ihdr[11] = 0; ihdr[12] = 0;
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk('IHDR', ihdr),
    chunk('IDAT', deflateSync(raw, { level: 9 })),
    chunk('IEND', new Uint8Array(0)),
  ]);
}
