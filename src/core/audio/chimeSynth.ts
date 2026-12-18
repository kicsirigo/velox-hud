let sharedAudioCtx: AudioContext | null = null;

function getOrCreateAudioContext(): AudioContext | null {
  if (typeof globalThis === 'undefined') return null;
  const win = globalThis as typeof globalThis & {
    AudioContext?: typeof AudioContext;
    webkitAudioContext?: typeof AudioContext;
  };
  const Ctor = win.AudioContext ?? win.webkitAudioContext;
  if (typeof Ctor !== 'function') return null;

  if (sharedAudioCtx === null || sharedAudioCtx.state === 'closed') {
    try {
      sharedAudioCtx = new Ctor();
    } catch {
      return null;
    }
  }
  return sharedAudioCtx;
}

/**
 * Synthesizes an offline dual-tone overspeed alert chime (880 Hz -> 1174.66 Hz,
 * 120 ms each, exponential gain ramp to 0.001 to prevent speaker pop).
 * Gracefully no-ops in headless / SSR / restricted audio environments.
 */
export async function playOverspeedChime(audioCtx?: AudioContext): Promise<void> {
  const ctx = audioCtx ?? getOrCreateAudioContext();
  if (!ctx) return;

  try {
    if (ctx.state === 'suspended') {
      await ctx.resume();
    }

    const now = ctx.currentTime;
    const toneDuration = 0.12;
    const frequencies = [880, 1174.66] as const;

    frequencies.forEach((freq, idx) => {
      const start = now + idx * toneDuration;
      const stop = start + toneDuration;

      const osc = ctx.createOscillator();
      const gain = ctx.createGain();

      osc.type = 'sine';
      osc.frequency.setValueAtTime(freq, start);

      gain.gain.setValueAtTime(0.001, start);
      gain.gain.linearRampToValueAtTime(0.18, start + 0.015);
      gain.gain.exponentialRampToValueAtTime(0.001, stop);

      osc.connect(gain);
      gain.connect(ctx.destination);

      osc.start(start);
      osc.stop(stop + 0.01);
    });
  } catch {
    // Graceful no-op when audio playback is blocked or unsupported.
  }
}
