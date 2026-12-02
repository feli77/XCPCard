let context: AudioContext | undefined;

export type SoundKind = 'flip' | 'rare' | 'AC' | 'WA' | 'synergy' | 'focus';

export function sound(kind: SoundKind) {
  if (typeof window === 'undefined' || typeof AudioContext === 'undefined') return;
  try {
    context ??= new AudioContext();
    if (context.state === 'suspended') void context.resume();
    const notes =
      kind === 'AC'
        ? [523, 659, 784, 1047]
        : kind === 'WA'
          ? [220, 164]
          : kind === 'rare'
            ? [659, 880, 1319]
            : kind === 'synergy'
              ? [587, 784, 988]
              : kind === 'focus'
                ? [523, 698]
                : [440];
    const isSoft = kind === 'synergy' || kind === 'focus';
    const step = kind === 'focus' ? 0.055 : kind === 'synergy' ? 0.065 : 0.08;
    const duration = kind === 'focus' ? 0.09 : kind === 'synergy' ? 0.11 : 0.13;
    notes.forEach((frequency, i) => {
      const oscillator = context!.createOscillator();
      const gain = context!.createGain();
      oscillator.type = isSoft ? 'triangle' : 'square';
      oscillator.frequency.value = frequency;
      const at = context!.currentTime + i * step;
      gain.gain.setValueAtTime(isSoft ? 0.03 : 0.025, at);
      gain.gain.exponentialRampToValueAtTime(0.001, at + duration);
      oscillator.connect(gain).connect(context!.destination);
      oscillator.start(at);
      oscillator.stop(at + duration + 0.01);
    });
  } catch {
    // Ignore audio failures in restricted or headless environments.
  }
}
