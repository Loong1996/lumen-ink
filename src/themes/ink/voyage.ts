// One route drives the chapter menu, the camera, native scroll and guided tour.
// Navigation labels describe the destination, action labels the current scene.
export const chapters = [
  { name: '松风起卷', action: '拂松惊雁', hint: '轻点松枝，唤起雁阵', next: '近看渔舟' },
  { name: '一叶轻舟', action: '撑篙', hint: '横拖小舟，或轻点船身', next: '探入荷塘' },
  { name: '荷下游鱼', action: '投饵', hint: '点一点水面，引鱼来游', next: '穿过石桥' },
  { name: '桥畔烟雨', action: '唤雨', hint: '轻点石桥，听雨落江面', next: '寻访山寺' },
  { name: '山寺晚钟', action: '撞钟', hint: '轻击铜钟，惊起山鸟', next: '飞越云海' },
  { name: '云海天灯', action: '放灯', hint: '写一句心愿，随灯升空', next: '回到书斋' },
  { name: '临窗落墨', action: '提笔', hint: '在宣纸上写画，钤印留存', next: '回到卷首' },
] as const;

export const lastChapter = chapters.length - 1;
export const clamp = (x: number) => Math.min(1, Math.max(0, x));
export function ease(low: number, high: number, value: number) {
  const t = clamp((value - low) / (high - low));
  return t * t * (3 - 2 * t);
}
// The bookroom is the last stop, entered through its window after the long
// descent. Keep the next button pointing there until the window is in view.
export function chapterAt(ratio: number) {
  const q = clamp(ratio) * lastChapter;
  return q >= 5.5 && q < 5.79 ? 5 : Math.round(q);
}

export function captionOpacity(ratio: number) {
  const q = ratio * lastChapter;
  if (q <= 4.5) return 1 - ease(4.045, 4.22, q);
  if (q <= 5.5) return ease(4.66, 4.86, q) * (1 - ease(5.14, 5.33, q));
  return ease(5.825, 5.946, q);
}
export const atRest = (index: number) => index / lastChapter;

// Spend a few seconds at each stop. The clock advances only while the scene
// is visible, and does not run ahead when a browser tab is backgrounded.
const rests = [4, 5, 7, 6, 6, 8, 6];
const crossings = [6, 6, 7, 8, 7, 8];
export const tourLength = rests.concat(crossings).reduce((a, b) => a + b, 0);
export function tourAt(seconds: number) {
  let elapsed = 0;
  for (let i = 0; i <= lastChapter; i++) {
    if (seconds <= elapsed + rests[i] || i === lastChapter)
      return { ratio: atRest(i), rest: i, age: seconds - elapsed };
    elapsed += rests[i];
    if (seconds < elapsed + crossings[i])
      return { ratio: atRest(i + ease(0, crossings[i], seconds - elapsed)), rest: -1, age: 0 };
    elapsed += crossings[i];
  }
  return { ratio: 1, rest: lastChapter, age: 0 };
}
export function tourStart(ratio: number) {
  if (ratio > 0.99) return 0;
  let cursor = 0;
  for (let i = 0; i < lastChapter; i++) {
    const part = ratio * lastChapter - i;
    if (part <= 0.01) return cursor;
    if (part < 0.99) {
      // Inverse smoothstep, so starting playback mid-flight never snaps.
      return cursor + rests[i] + crossings[i] * (0.5 - Math.sin(Math.asin(1 - 2 * part) / 3));
    }
    cursor += rests[i] + crossings[i];
  }
  return cursor;
}
