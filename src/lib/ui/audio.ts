interface LumenAmbientEngine {
  score: HTMLAudioElement;
  breeze: HTMLAudioElement;
  playing: boolean;
  sfx: Record<string, HTMLAudioElement>;
}

function ensureAmbientEngine(): LumenAmbientEngine {
  const win = window as unknown as {
    __lumenAmbient?: LumenAmbientEngine;
    __lumenPlaySfx?: (kind: string) => void;
  };
  if (!win.__lumenAmbient) {
    const score = new Audio('/lettra/audio/score-base.mp3');
    score.loop = true;
    score.volume = 0.34;
    score.preload = 'auto';

    const breeze = new Audio('/lettra/audio/hero-breeze.mp3');
    breeze.loop = true;
    breeze.volume = 0.28;
    breeze.preload = 'auto';

    const makeSfx = (url: string, vol: number) => {
      const a = new Audio(url);
      a.volume = vol;
      a.preload = 'auto';
      return a;
    };

    const sfx: Record<string, HTMLAudioElement> = {
      ripple: makeSfx('/lettra/audio/water-ripple.mp3', 0.38),
      hover: makeSfx('/lettra/audio/ui-hover.mp3', 0.16),
      press: makeSfx('/lettra/audio/ui-press.mp3', 0.24),
      on: makeSfx('/lettra/audio/toggle-on.mp3', 0.28),
      off: makeSfx('/lettra/audio/toggle-off.mp3', 0.28),
    };

    win.__lumenAmbient = { score, breeze, playing: false, sfx };
    win.__lumenPlaySfx = (kind: string) => {
      const eng = win.__lumenAmbient;
      if (!eng) return;
      // Toggle clicks play immediately; ambient hover/ripple SFX respect sound toggle!
      if (!eng.playing && kind !== 'on' && kind !== 'off') return;
      const clip = eng.sfx[kind];
      if (!clip) return;
      try {
        clip.currentTime = 0;
        clip.play().catch(() => {});
      } catch {
        // ignore autoplay restriction
      }
    };
  }
  return win.__lumenAmbient;
}

function toggleAmbientSoundscape(): boolean {
  const eng = ensureAmbientEngine();
  const win = window as unknown as { __lumenPlaySfx?: (kind: string) => void };
  eng.playing = !eng.playing;
  if (eng.playing) {
    win.__lumenPlaySfx?.('on');
    eng.score.play().catch(() => {});
    eng.breeze.play().catch(() => {});
  } else {
    win.__lumenPlaySfx?.('off');
    eng.score.pause();
    eng.breeze.pause();
  }
  return eng.playing;
}

export function bindAudio(signal: AbortSignal) {
  // Ambient Soundscape Button Sync
  const soundBtn = document.getElementById('ambient-sound-btn');
  const mobSoundBtn = document.getElementById('mob-sound-btn');
  const winAmb = (window as unknown as { __lumenAmbient?: LumenAmbientEngine }).__lumenAmbient;
  if (soundBtn) soundBtn.dataset.playing = winAmb?.playing ? 'true' : 'false';
  if (mobSoundBtn) mobSoundBtn.textContent = winAmb?.playing ? '风声 ●' : '风声';

  const handleSoundToggle = () => {
    const playing = toggleAmbientSoundscape();
    if (soundBtn) soundBtn.dataset.playing = playing ? 'true' : 'false';
    if (mobSoundBtn) mobSoundBtn.textContent = playing ? '风声 ●' : '风声';
  };
  soundBtn?.addEventListener('click', handleSoundToggle, { signal });
  mobSoundBtn?.addEventListener('click', handleSoundToggle, { signal });

  // Feedback follows the global audio toggle.
  document
    .querySelectorAll<HTMLElement>(
      '.lumen-dock-pill a, .lumen-dock-pill button, .lumen-frosted-pill, .hero-actions .lumen-pill'
    )
    .forEach((el) => {
      el.addEventListener(
        'pointerenter',
        () => {
          (window as unknown as { __lumenPlaySfx?: (k: string) => void }).__lumenPlaySfx?.('hover');
        },
        { passive: true, signal }
      );
      el.addEventListener(
        'pointerdown',
        () => {
          (window as unknown as { __lumenPlaySfx?: (k: string) => void }).__lumenPlaySfx?.('press');
        },
        { passive: true, signal }
      );
    });
}
