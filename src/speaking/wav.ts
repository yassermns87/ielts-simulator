/**
 * Converts a recording (WebM/Opus, MP4...) to 16 kHz mono 16-bit WAV pieces, as Azure's
 * short-audio API requires (at most 30 seconds per request with pronunciation assessment).
 * Pieces are cut in the quietest moment near the limit, so words are rarely split.
 */

export const RATE = 16000;

export interface WavPiece {
  /** Base64 WAV file. */
  wav: string;
  durationSec: number;
}

/** Chooses cut points: each piece at most maxSec long, cut at the quietest 20 ms frame in its last `window` seconds. */
export function cutPoints(samples: Float32Array, rate: number, maxSec = 25, windowSec = 5): number[] {
  const cuts: number[] = [0];
  const frame = Math.round(rate * 0.02);
  let start = 0;
  while (samples.length - start > maxSec * rate) {
    const hi = start + maxSec * rate;
    const lo = Math.max(start + rate, hi - windowSec * rate);
    let best = hi;
    let bestEnergy = Infinity;
    for (let i = lo; i + frame <= hi; i += frame) {
      let e = 0;
      for (let j = i; j < i + frame; j++) e += samples[j] * samples[j];
      if (e < bestEnergy) { bestEnergy = e; best = i + Math.floor(frame / 2); }
    }
    cuts.push(best);
    start = best;
  }
  cuts.push(samples.length);
  return cuts;
}

/** 16-bit PCM WAV file for mono samples in [-1, 1]. */
export function encodeWav(samples: Float32Array, rate = RATE): Uint8Array {
  const bytes = new Uint8Array(44 + samples.length * 2);
  const v = new DataView(bytes.buffer);
  const text = (o: number, s: string) => { for (let i = 0; i < s.length; i++) v.setUint8(o + i, s.charCodeAt(i)); };
  text(0, 'RIFF'); v.setUint32(4, 36 + samples.length * 2, true); text(8, 'WAVE');
  text(12, 'fmt '); v.setUint32(16, 16, true); v.setUint16(20, 1, true); v.setUint16(22, 1, true);
  v.setUint32(24, rate, true); v.setUint32(28, rate * 2, true); v.setUint16(32, 2, true); v.setUint16(34, 16, true);
  text(36, 'data'); v.setUint32(40, samples.length * 2, true);
  for (let i = 0; i < samples.length; i++) {
    const s = Math.max(-1, Math.min(1, samples[i]));
    v.setInt16(44 + i * 2, s < 0 ? s * 0x8000 : s * 0x7fff, true);
  }
  return bytes;
}

export function toBase64(bytes: Uint8Array): string {
  let s = '';
  for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(s);
}

/** Decodes a recording and returns WAV pieces ready to send. */
export async function recordingToWavPieces(blob: Blob, maxSec = 25): Promise<WavPiece[]> {
  const ctx = new AudioContext();
  let decoded: AudioBuffer;
  try {
    decoded = await ctx.decodeAudioData(await blob.arrayBuffer());
  } finally {
    void ctx.close();
  }
  const length = Math.max(1, Math.ceil(decoded.duration * RATE));
  const off = new OfflineAudioContext(1, length, RATE);
  const src = off.createBufferSource();
  src.buffer = decoded;
  src.connect(off.destination);
  src.start();
  const mono = (await off.startRendering()).getChannelData(0);
  const cuts = cutPoints(mono, RATE, maxSec);
  const out: WavPiece[] = [];
  for (let i = 0; i < cuts.length - 1; i++) {
    const piece = mono.subarray(cuts[i], cuts[i + 1]);
    if (piece.length < RATE * 0.5) continue; // too short to assess
    out.push({ wav: toBase64(encodeWav(piece)), durationSec: Math.round((piece.length / RATE) * 10) / 10 });
  }
  return out;
}
