/**
 * Timer signals built on native browser APIs: a short Web Audio chime (no media files), vibration where supported and
 * a tab-title notice while the page is hidden. Browsers only allow sound after the page received a user gesture,
 * so the audio context is unlocked when the cook starts a timer.
 */
type AudioContextConstructor = typeof AudioContext;

let context: AudioContext | null = null;

function audioContextClass(): AudioContextConstructor | undefined {
  if (typeof window === 'undefined') return undefined;
  return window.AudioContext ?? (window as unknown as { webkitAudioContext?: AudioContextConstructor }).webkitAudioContext;
}

/** Call from a click handler so later signals are allowed to play. */
export function primeTimerSound(): void {
  const Context = audioContextClass();
  if (!Context) return;
  try {
    context ??= new Context();
    if (context.state === 'suspended') void context.resume().catch(() => undefined);
  } catch {
    context = null;
  }
}

/** Plays a chime of three double beeps (about 3 seconds). Returns false when the browser cannot play it now. */
export function playTimerSound(): boolean {
  if (!context) primeTimerSound();
  const audio = context;
  if (!audio) return false;
  if (audio.state === 'suspended') void audio.resume().catch(() => undefined);
  try {
    const start = audio.currentTime + 0.05;
    const gain = audio.createGain();
    gain.connect(audio.destination);
    gain.gain.setValueAtTime(0.0001, start);
    for (let beep = 0; beep < 6; beep += 1) {
      const at = start + Math.floor(beep / 2) * 1 + (beep % 2) * 0.28;
      const oscillator = audio.createOscillator();
      oscillator.type = 'sine';
      oscillator.frequency.setValueAtTime(beep % 2 ? 1046.5 : 880, at);
      oscillator.connect(gain);
      gain.gain.setValueAtTime(0.0001, at);
      gain.gain.exponentialRampToValueAtTime(0.35, at + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.0001, at + 0.22);
      oscillator.start(at);
      oscillator.stop(at + 0.24);
    }
    window.setTimeout(() => gain.disconnect(), 3500);
    return audio.state === 'running';
  } catch {
    return false;
  }
}

export function vibrateForTimer(): boolean {
  if (typeof navigator === 'undefined' || typeof navigator.vibrate !== 'function') return false;
  try {
    return navigator.vibrate([400, 150, 400, 150, 400]);
  } catch {
    return false;
  }
}

export function canVibrate(): boolean {
  return typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function';
}
