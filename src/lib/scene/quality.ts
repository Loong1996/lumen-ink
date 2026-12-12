// Start conservatively on small screens. Adjust only after sustained slow or
// fast frames, so one expensive shader compilation doesn't change the scene.
export function createQuality() {
  const device = navigator as Navigator & { deviceMemory?: number; connection?: { saveData?: boolean } };
  const constrained =
    device.connection?.saveData ||
    (device.deviceMemory ?? 8) <= 2 ||
    (device.hardwareConcurrency > 0 && device.hardwareConcurrency <= 2);
  const compact = !!constrained || innerWidth < 768 || (device.deviceMemory ?? 8) <= 4;
  const maxLevel = constrained ? 0 : compact ? 1 : 2;
  let level = maxLevel;
  let elapsed = 0,
    frames = 0,
    fast = 0;
  return {
    compact,
    get name() {
      return ['low', 'medium', 'high'][level];
    },
    get density() {
      return [0.4, 0.72, 1][level];
    },
    get focus() {
      return [0, 0.76, 1][level];
    },
    pixelRatio(w: number, h: number) {
      const budget = [920000, 1900000, 4000000][level];
      return Math.min(devicePixelRatio || 1, [1, 1.5, 2][level], Math.sqrt(budget / Math.max(1, w * h)));
    },
    sample(dt: number) {
      if (document.hidden || dt <= 0 || dt >= 1) return false;
      elapsed += dt;
      frames++;
      if (elapsed < 2) return false;
      const fps = frames / elapsed;
      elapsed = frames = 0;
      fast = fps > 53 ? fast + 1 : 0;
      if (fps < 29 && level > 0) level--;
      else if (fast >= 5 && level < maxLevel) {
        level++;
        fast = 0;
      } else return false;
      return true;
    },
  };
}
