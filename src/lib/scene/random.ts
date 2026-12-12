export function lcg(seed: number): () => number {
  let s = seed >>> 0;
  return () => {
    s = (Math.imul(s, 1664525) + 0x3c6ef35f) >>> 0;
    return s / 0x100000000;
  };
}
