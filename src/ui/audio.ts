let context: AudioContext | undefined;

export type SoundKind =
  | 'flip'
  | 'rare'
  | 'epic'
  | 'AC'
  | 'WA'
  | 'synergy'
  | 'focus'
  | 'medal'
  | 'combo-up'
  | 'tick';

const SOUND_CONFIG: Record<
  SoundKind,
  { notes: number[]; type: OscillatorType; step: number; duration: number; gain: number }
> = {
  flip: { notes: [440], type: 'square', step: 0.08, duration: 0.13, gain: 0.025 },
  rare: { notes: [659, 880, 1319], type: 'square', step: 0.08, duration: 0.13, gain: 0.025 },
  epic: { notes: [523, 659, 784, 1047, 1319], type: 'square', step: 0.07, duration: 0.16, gain: 0.025 },
  AC: { notes: [523, 659, 784, 1047], type: 'square', step: 0.08, duration: 0.13, gain: 0.025 },
  WA: { notes: [220, 164], type: 'square', step: 0.08, duration: 0.13, gain: 0.025 },
  synergy: { notes: [587, 784, 988], type: 'triangle', step: 0.065, duration: 0.11, gain: 0.03 },
  focus: { notes: [523, 698], type: 'triangle', step: 0.055, duration: 0.09, gain: 0.03 },
  medal: { notes: [440, 554, 659, 880], type: 'sawtooth', step: 0.075, duration: 0.16, gain: 0.02 },
  'combo-up': { notes: [622, 830], type: 'triangle', step: 0.045, duration: 0.08, gain: 0.025 },
  tick: { notes: [720], type: 'triangle', step: 0.03, duration: 0.035, gain: 0.012 },
};

export function sound(kind: SoundKind) {
  if (typeof window === 'undefined' || typeof AudioContext === 'undefined') return;
  try {
    context ??= new AudioContext();
    if (context.state === 'suspended') void context.resume();
    const { notes, type, step, duration, gain: peakGain } = SOUND_CONFIG[kind];
    notes.forEach((frequency, i) => {
      const oscillator = context!.createOscillator();
      const gain = context!.createGain();
      oscillator.type = type;
      oscillator.frequency.value = frequency;
      const at = context!.currentTime + i * step;
      gain.gain.setValueAtTime(peakGain, at);
      gain.gain.exponentialRampToValueAtTime(0.001, at + duration);
      oscillator.connect(gain).connect(context!.destination);
      oscillator.start(at);
      oscillator.stop(at + duration + 0.01);
    });
  } catch {
    // Ignore audio failures in restricted or headless environments.
  }
}
