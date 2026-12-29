/** Saves the AI's weights compactly: 16-bit numbers with one scale, as base64 text. */
export interface AiFile {
  note: string;
  games: number;
  stage: string;
  policy: { scale: number; data: string };
  value: { scale: number; data: string };
}

function shrink(w: Float32Array): { scale: number; data: string } {
  const top = w.reduce((m, x) => Math.max(m, Math.abs(x)), 1e-9);
  const small = Int16Array.from(w, (x) => Math.round((x / top) * 32767));
  let text = '';
  for (const b of new Uint8Array(small.buffer)) text += String.fromCharCode(b);
  return { scale: top / 32767, data: btoa(text) };
}

function grow(x: { scale: number; data: string }): Float32Array {
  const bytes = Uint8Array.from(atob(x.data), (c) => c.charCodeAt(0));
  return Float32Array.from(new Int16Array(bytes.buffer), (v) => v * x.scale);
}

export function pack(policy: Float32Array, value: Float32Array, info: { games: number; stage: string }): AiFile {
  return { note: 'Trained by npm run train; see src/learn/worker.ts', ...info, policy: shrink(policy), value: shrink(value) };
}

export function unpack(f: AiFile): { policy: Float32Array; value: Float32Array } {
  return { policy: grow(f.policy), value: grow(f.value) };
}
