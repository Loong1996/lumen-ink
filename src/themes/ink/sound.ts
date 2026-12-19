// Synthesize short, local sounds only in response to a deliberate gesture.
// No background audio, network request or autoplay is needed by the tour.
export function makeSounds() {
  let context: AudioContext | undefined;
  let volume: GainNode | undefined;
  let noise: AudioBuffer | undefined;
  function play(index: number, rain: boolean) {
    if (!window.AudioContext || document.hidden || index === 6) return;
    try {
      if (!context || context.state === 'closed') {
        context = new AudioContext();
        volume = context.createGain();
        volume.gain.value = 0.44;
        volume.connect(context.destination);
        noise = context.createBuffer(1, context.sampleRate * 2, context.sampleRate);
        const data = noise.getChannelData(0);
        for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;
      }
      const ctx = context;
      if (ctx.state === 'suspended') void ctx.resume().catch(() => {});
      const now = ctx.currentTime;
      function note(hz: number, start: number, length: number, peak: number, bend = 1) {
        const t = now + start;
        const oscillator = ctx.createOscillator();
        const envelope = ctx.createGain();
        oscillator.type = 'sine';
        oscillator.frequency.setValueAtTime(hz, t);
        oscillator.frequency.exponentialRampToValueAtTime(hz * bend, t + length);
        envelope.gain.setValueAtTime(0.0001, t);
        envelope.gain.exponentialRampToValueAtTime(peak, t + 0.012);
        envelope.gain.exponentialRampToValueAtTime(0.0001, t + length);
        oscillator.connect(envelope);
        envelope.connect(volume!);
        oscillator.start(t);
        oscillator.stop(t + length + 0.02);
      }
      function wash(hz: number, delay: number, attack: number, duration: number, gain: number) {
        const source = ctx.createBufferSource();
        source.buffer = noise!;
        source.loop = true;
        const filter = ctx.createBiquadFilter();
        filter.type = 'bandpass';
        const t = now + delay;
        filter.frequency.setValueAtTime(hz, t);
        filter.frequency.exponentialRampToValueAtTime(hz * 0.59, t + duration);
        filter.Q.value = 0.74;
        const amp = ctx.createGain();
        amp.gain.setValueAtTime(0, t);
        amp.gain.linearRampToValueAtTime(gain, t + attack);
        amp.gain.exponentialRampToValueAtTime(0.0001, t + duration);
        source.connect(filter);
        filter.connect(amp);
        amp.connect(volume!);
        source.start(t);
        source.stop(t + duration + 0.02);
      }
      if (index === 4) {
        // Slightly detuned partials beat against each other. Delay the impact
        // until the suspended timber actually meets the bell.
        for (const [hz, peak, seconds] of [
          [132, 0.24, 7.4],
          [134, 0.09, 5.9],
          [266, 0.17, 6.7],
          [346, 0.135, 4.5],
          [507, 0.103, 3.3],
          [794, 0.06, 2.8],
          [1398, 0.032, 1.7],
        ])
          note(hz, 0.39, seconds, peak);
        wash(831, 0.38, 0.01, 0.43, 0.28);
      } else if (index === 2) {
        [390, 528, 690].forEach((hz, i) => note(hz, 0.075 * i, 0.24, 0.087, 1.88));
      } else if (index === 1) {
        wash(540, 0.07, 0.19, 1.76, 0.36);
        wash(1800, 0.14, 0.08, 1, 0.08);
      } else if (index === 3 && rain) {
        wash(3160, 0, 0.63, 6.6, 0.13);
        wash(630, 0, 0.88, 5.7, 0.18);
      } else if (index === 0) {
        wash(660, 0, 0.43, 2.77, 0.28);
        wash(2100, 0.42, 0.47, 2.08, 0.061);
      } else if (index === 5) {
        note(438, 0, 2.1, 0.098);
        note(661, 0.12, 2.3, 0.061);
        note(880, 0.26, 2.62, 0.036);
      }
    } catch {
      // A browser may deny audio while the rest of the experience stays usable.
    }
  }
  function close() {
    if (context && context.state !== 'closed') void context.close().catch(() => {});
    context = undefined;
    volume = undefined;
    noise = undefined;
  }
  return { play, close };
}
