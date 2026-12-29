// Encode up to 30 seconds of resampled PCM in a fixed, uncompressed format.
export function wav16k(samples) {
  const frames = Math.min(samples.length, 30 * 16000);
  const bytes = new ArrayBuffer(44 + frames * 2);
  const view = new DataView(bytes);
  view.setUint32(0, 0x52494646); // RIFF
  view.setUint32(4, bytes.byteLength - 8, true);
  view.setUint32(8, 0x57415645); // WAVE
  view.setUint32(12, 0x666d7420); // fmt
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true);
  view.setUint16(22, 1, true);
  view.setUint32(24, 16000, true);
  view.setUint32(28, 32000, true);
  view.setUint16(32, 2, true);
  view.setUint16(34, 16, true);
  view.setUint32(36, 0x64617461); // data
  view.setUint32(40, frames * 2, true);
  for (let i = 0; i < frames; i++) {
    const n = Math.max(-1, Math.min(samples[i], 1));
    view.setInt16(44 + i * 2, n * (n < 0 ? 32768 : 32767), true);
  }
  return bytes;
}
