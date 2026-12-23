let sharedAudioCtx: AudioContext | null = null;

function getAudioContext(): AudioContext | null {
  if (typeof window === 'undefined') return null;
  const AudioCtx =
    window.AudioContext ||
    (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  if (!AudioCtx) return null;

  if (!sharedAudioCtx) {
    sharedAudioCtx = new AudioCtx();
  }
  if (sharedAudioCtx.state === 'suspended') {
    sharedAudioCtx.resume().catch(() => {});
  }
  return sharedAudioCtx;
}

/**
 * Plays a realistic cascading bingo ball-tumbler / shuffle sound (~2.2s)
 * using Web Audio API with zero external asset dependencies.
 */
export function playShuffleSound(durationMs = 2200): void {
  const ctx = getAudioContext();
  if (!ctx) return;

  const start = ctx.currentTime;
  const totalSec = durationMs / 1000;
  const hits = 26;

  for (let i = 0; i < hits; i++) {
    const progress = i / hits;
    // Slight deceleration near the end as balls settle
    const offset = Math.pow(progress, 0.85) * (totalSec - 0.12);
    const t = start + offset;

    // Short percussive click/clack simulating bingo balls tumbling
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    const filter = ctx.createBiquadFilter();

    osc.type = 'triangle';
    const baseFreq = 260 + ((i * 97) % 340);
    osc.frequency.setValueAtTime(baseFreq, t);
    osc.frequency.exponentialRampToValueAtTime(110, t + 0.055);

    filter.type = 'bandpass';
    filter.frequency.setValueAtTime(750 + (i % 4) * 180, t);
    filter.Q.setValueAtTime(1.8, t);

    const volume = 0.14 * (1 - progress * 0.45);
    gain.gain.setValueAtTime(0.001, t);
    gain.gain.linearRampToValueAtTime(volume, t + 0.006);
    gain.gain.exponentialRampToValueAtTime(0.0008, t + 0.065);

    osc.connect(filter);
    filter.connect(gain);
    gain.connect(ctx.destination);

    osc.start(t);
    osc.stop(t + 0.075);
  }
}
