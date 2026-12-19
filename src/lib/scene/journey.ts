// The typography, camera and native anchors share the same layout measurements.
// The variable-length writing section holds the camera on the bank at stop 3.
export function createJourneyReader() {
  const stops = Array.from(document.querySelectorAll<HTMLElement>('[data-camera-stop]'));
  const exit = document.getElementById('scene-exit');
  if (stops.length !== 4 || !exit) return () => 0;

  return () => {
    if (document.documentElement.dataset.scene === 'washi') return 0;
    const y = window.scrollY;
    const progress = (a: number, b: number) => Math.max(0, Math.min(1, (y - a) / Math.max(1, b - a)));

    for (let i = 1; i < stops.length; i++) {
      const end = stops[i].offsetTop;
      if (y < end) return i - 1 + progress(stops[i - 1].offsetTop, end);
    }
    if (exit.offsetHeight === 0) {
      const bottom = document.documentElement.scrollHeight - window.innerHeight;
      return y >= Math.min(exit.offsetTop, bottom) - 1 ? 4 : 3;
    }
    return 3 + progress(exit.offsetTop, exit.offsetTop + exit.offsetHeight);
  };
}
