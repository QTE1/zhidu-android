type AudioWindow = Window & {
  AudioContext?: typeof AudioContext;
  webkitAudioContext?: typeof AudioContext;
};

const PENTATONIC_OFFSETS = [0, 2, 4, 7, 9, 12, 14, 16, 19, 21, 24] as const;

let cachedCtx: AudioContext | null = null;
let cachedCtor: typeof AudioContext | null = null;

export function resetAudioContextForTests(): void {
  if (cachedCtx && typeof cachedCtx.close === 'function') {
    try {
      void cachedCtx.close();
    } catch {
      // Ignore close errors in teardown/tests
    }
  }
  cachedCtx = null;
  cachedCtor = null;
}

function getAudioContext(): AudioContext | null {
  if (typeof window === 'undefined') {
    return null;
  }
  try {
    const w = window as unknown as AudioWindow;
    const Ctor = w.AudioContext ?? w.webkitAudioContext;
    if (!Ctor) {
      return null;
    }
    if (!cachedCtx || cachedCtor !== Ctor) {
      cachedCtx = new Ctor();
      cachedCtor = Ctor;
    }
    if (cachedCtx.state === 'suspended' && typeof cachedCtx.resume === 'function') {
      void cachedCtx.resume().catch(() => {});
    }
    return cachedCtx;
  } catch {
    return null;
  }
}

function triggerMarimbaNote(
  ctx: AudioContext,
  freq: number,
  startTime: number,
  peakGain: number,
  decaySec: number
): void {
  const osc = ctx.createOscillator();
  const gain = ctx.createGain();

  osc.type = 'sine';
  osc.frequency.setValueAtTime(freq, startTime);

  gain.gain.setValueAtTime(0.0001, startTime);
  gain.gain.linearRampToValueAtTime(peakGain, startTime + 0.005);
  gain.gain.exponentialRampToValueAtTime(0.0001, startTime + decaySec);

  osc.connect(gain);
  gain.connect(ctx.destination);
  osc.start(startTime);
  osc.stop(startTime + decaySec + 0.04);

  // Subtle 2x crystal overtone
  const overtoneOsc = ctx.createOscillator();
  const overtoneGain = ctx.createGain();
  overtoneOsc.type = 'triangle';
  overtoneOsc.frequency.setValueAtTime(freq * 2, startTime);

  overtoneGain.gain.setValueAtTime(0.0001, startTime);
  overtoneGain.gain.linearRampToValueAtTime(peakGain * 0.23, startTime + 0.004);
  overtoneGain.gain.exponentialRampToValueAtTime(0.0001, startTime + Math.min(decaySec * 0.56, 0.22));

  overtoneOsc.connect(overtoneGain);
  overtoneGain.connect(ctx.destination);
  overtoneOsc.start(startTime);
  overtoneOsc.stop(startTime + decaySec + 0.04);
}

export function playCorrectChord(combo: number, muted: boolean): void {
  if (muted) return;
  const ctx = getAudioContext();
  if (!ctx) return;

  try {
    const now = ctx.currentTime;
    const safeCombo = Number.isFinite(combo) ? combo : 1;
    const clampedIndex = Math.min(
      Math.max(Math.floor(safeCombo) - 1, 0),
      PENTATONIC_OFFSETS.length - 1
    );
    const semitones = PENTATONIC_OFFSETS[clampedIndex];
    const root = 523.25 * Math.pow(2, semitones / 12); // C5 base

    const triad = [root, root * 1.25, root * 1.5];
    triad.forEach((freq, idx) => {
      triggerMarimbaNote(ctx, freq, now + idx * 0.032, 0.11, 0.32);
    });

    if (safeCombo >= 5) {
      triggerMarimbaNote(ctx, root * 2.25, now + 0.096, 0.085, 0.36);
    }
  } catch {
    // Graceful no-op if Web Audio nodes fail
  }
}

export function playKillSweep(muted: boolean): void {
  if (muted) return;
  const ctx = getAudioContext();
  if (!ctx) return;

  try {
    const now = ctx.currentTime;
    const arpeggio = [523.25, 659.25, 783.99, 1046.5];
    arpeggio.forEach((freq, idx) => {
      triggerMarimbaNote(ctx, freq, now + idx * 0.045, 0.115, 0.45);
    });
  } catch {
    // Graceful no-op
  }
}

export function playWrongTone(muted: boolean): void {
  if (muted) return;
  const ctx = getAudioContext();
  if (!ctx) return;

  try {
    const now = ctx.currentTime;
    const notes = [329.63, 261.63]; // E4 -> C4 soft muted descent
    notes.forEach((freq, idx) => {
      const startTime = now + idx * 0.07;
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(freq, startTime);

      gain.gain.setValueAtTime(0.0001, startTime);
      gain.gain.linearRampToValueAtTime(0.075, startTime + 0.006);
      gain.gain.exponentialRampToValueAtTime(0.0001, startTime + 0.18);

      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(startTime);
      osc.stop(startTime + 0.22);
    });
  } catch {
    // Graceful no-op
  }
}
