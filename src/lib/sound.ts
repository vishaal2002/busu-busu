/**
 * Busu Busu's voice — a tiny synthesized foley kit built entirely on the Web Audio
 * API. No sample files: every sound is generated from oscillators and filtered
 * noise so it stays weightless, tunable, and premium rather than cartoonish.
 *
 * Everything is deliberately soft (low master gain, gentle envelopes). Sounds
 * are best-effort — if the audio context can't start (autoplay policy, no
 * device) we fail silent and never throw into the render loop.
 */

import type { Cue } from "../busu3d/brain";
import { createSoundscape, type Scene, type Soundscape } from "./soundscape";

const MUTE_KEY = "busu.muted";

let ctx: AudioContext | null = null;
let master: GainNode | null = null;
let muted = readMuted();
/** Shared white-noise buffer reused by every footstep — cheap and jitter-free. */
let noiseBuffer: AudioBuffer | null = null;

function readMuted(): boolean {
  try {
    return localStorage.getItem(MUTE_KEY) === "1";
  } catch {
    return false;
  }
}

export function isMuted(): boolean {
  return muted;
}

export function setMuted(next: boolean): void {
  muted = next;
  try {
    localStorage.setItem(MUTE_KEY, next ? "1" : "0");
  } catch {
    /* private mode — in-memory only */
  }
}

function ensureContext(): AudioContext | null {
  if (muted) return null;
  if (!ctx) {
    const Ctor =
      window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!Ctor) return null;
    try {
      ctx = new Ctor();
      master = ctx.createGain();
      master.gain.value = 0.5;
      master.connect(ctx.destination);
      const secs = 0.4;
      const buf = ctx.createBuffer(1, Math.floor(ctx.sampleRate * secs), ctx.sampleRate);
      const data = buf.getChannelData(0);
      for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;
      noiseBuffer = buf;
    } catch {
      ctx = null;
      return null;
    }
  }
  if (ctx.state === "suspended") ctx.resume().catch(() => {});
  return ctx;
}

/**
 * Browsers gate audio behind a user gesture. Call once from a pointer/key
 * handler to unlock the context ahead of the first programmatic sound.
 */
export function primeAudio(): void {
  ensureContext();
}

/** A single soft footfall: a filtered-noise tap with a fast, rounded decay. */
export function footstep(strength = 1): void {
  const ac = ensureContext();
  if (!ac || !master || !noiseBuffer) return;
  const now = ac.currentTime;

  const src = ac.createBufferSource();
  src.buffer = noiseBuffer;

  const band = ac.createBiquadFilter();
  band.type = "bandpass";
  // Small per-step wobble keeps a walk cycle from sounding like a metronome.
  band.frequency.value = 230 + Math.random() * 120;
  band.Q.value = 1.1;

  const low = ac.createBiquadFilter();
  low.type = "lowpass";
  low.frequency.value = 900;

  const g = ac.createGain();
  const peak = 0.06 * strength;
  g.gain.setValueAtTime(0.0001, now);
  g.gain.exponentialRampToValueAtTime(peak, now + 0.008);
  g.gain.exponentialRampToValueAtTime(0.0001, now + 0.13);

  src.connect(band).connect(low).connect(g).connect(master);
  src.start(now);
  src.stop(now + 0.16);
}

/** A soft, grounded "here I am" thud when the walk lands. */
export function arrival(): void {
  const ac = ensureContext();
  if (!ac || !master) return;
  const now = ac.currentTime;

  const osc = ac.createOscillator();
  osc.type = "sine";
  osc.frequency.setValueAtTime(200, now);
  osc.frequency.exponentialRampToValueAtTime(120, now + 0.18);

  const g = ac.createGain();
  g.gain.setValueAtTime(0.0001, now);
  g.gain.exponentialRampToValueAtTime(0.11, now + 0.02);
  g.gain.exponentialRampToValueAtTime(0.0001, now + 0.34);

  osc.connect(g).connect(master);
  osc.start(now);
  osc.stop(now + 0.36);
}

/** Two-note glimmer, used when a card/bubble appears. `up` reverses it on exit. */
function chime(up: boolean, gain = 0.05): void {
  const ac = ensureContext();
  if (!ac || !master) return;
  const now = ac.currentTime;
  const notes = up ? [523.25, 783.99] : [659.25, 392.0]; // C5→G5 / E5→G4

  notes.forEach((freq, i) => {
    const t = now + i * 0.07;
    const osc = ac.createOscillator();
    osc.type = "triangle";
    osc.frequency.value = freq;
    const g = ac.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(gain, t + 0.015);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 0.3);
    osc.connect(g).connect(master!);
    osc.start(t);
    osc.stop(t + 0.32);
  });
}

export function appear(): void {
  chime(true);
}

export function disappear(): void {
  chime(false, 0.035);
}

/** One soft marimba note, for things that worked. */
export function note(step = 0): void {
  const ac = ensureContext();
  if (!ac || !master) return;
  const now = ac.currentTime;
  const scale = [523.25, 587.33, 698.46, 783.99, 880];
  [[1, 0.075, 0.42], [3.98, 0.016, 0.12]].forEach(([ratio, gain, decay]) => {
    const osc = ac.createOscillator();
    osc.type = "sine";
    osc.frequency.value = scale[step % scale.length] * ratio;
    const g = ac.createGain();
    g.gain.setValueAtTime(0.0001, now);
    g.gain.exponentialRampToValueAtTime(gain, now + 0.006);
    g.gain.exponentialRampToValueAtTime(0.0001, now + decay);
    osc.connect(g).connect(master!);
    osc.start(now);
    osc.stop(now + decay + 0.03);
  });
}

/* ─── Busu Busu's throat ────────────────────────────────────────────────── */

interface Sung {
  /** Pitch at the start, the middle and the end, in Hz. */
  pitch: [number, number, number];
  at?: number;
  long: number;
  /** Mouth opening: a higher first formant sounds more open. */
  open?: number;
  gain?: number;
  rough?: number;
}

/** Small creature noises: a buzzy source through two mouth shapes. */
function sing(notes: Sung[]): void {
  const ac = ensureContext();
  if (!ac || !master) return;
  for (const { pitch, at = 0, long, open = 700, gain = 0.06, rough = 0 } of notes) {
    const t = ac.currentTime + at;
    const osc = ac.createOscillator();
    osc.type = "sawtooth";
    osc.frequency.setValueAtTime(pitch[0], t);
    osc.frequency.linearRampToValueAtTime(pitch[1], t + long * 0.4);
    osc.frequency.linearRampToValueAtTime(pitch[2], t + long);
    if (rough > 0) {
      const flutter = ac.createOscillator();
      flutter.frequency.value = 27;
      const depth = ac.createGain();
      depth.gain.value = rough;
      flutter.connect(depth).connect(osc.frequency);
      flutter.start(t);
      flutter.stop(t + long);
    }
    const g = ac.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(gain, t + Math.min(0.03, long * 0.3));
    g.gain.setValueAtTime(gain, t + long * 0.55);
    g.gain.exponentialRampToValueAtTime(0.0001, t + long);
    [[open, 5], [open * 2.6, 7]].forEach(([freq, q]) => {
      const mouth = ac.createBiquadFilter();
      mouth.type = "bandpass";
      mouth.frequency.setValueAtTime(freq * 0.7, t);
      mouth.frequency.linearRampToValueAtTime(freq, t + long * 0.4);
      mouth.frequency.linearRampToValueAtTime(freq * 0.75, t + long);
      mouth.Q.value = q;
      osc.connect(mouth).connect(g);
    });
    g.connect(master);
    osc.start(t);
    osc.stop(t + long + 0.02);
  }
}

/** A puff of filtered noise, for fur, feet and sneezes. */
function puff(freq: number, long: number, gain: number, at = 0): void {
  const ac = ensureContext();
  if (!ac || !master || !noiseBuffer) return;
  const t = ac.currentTime + at;
  const src = ac.createBufferSource();
  src.buffer = noiseBuffer;
  const band = ac.createBiquadFilter();
  band.type = "bandpass";
  band.frequency.value = freq;
  band.Q.value = 0.8;
  const g = ac.createGain();
  g.gain.setValueAtTime(0.0001, t);
  g.gain.exponentialRampToValueAtTime(gain, t + long * 0.2);
  g.gain.exponentialRampToValueAtTime(0.0001, t + long);
  src.connect(band).connect(g).connect(master);
  src.start(t);
  src.stop(t + long);
}

const CUES: Record<Cue, () => void> = {
  hop: () => sing([{ pitch: [420, 620, 700], long: 0.14, open: 800, gain: 0.045 }]),
  land: () => {
    footstep(1.4);
    footstep(1.1);
  },
  greet: () => sing([{ pitch: [440, 560, 520], long: 0.16, open: 760 }, { pitch: [560, 760, 690], at: 0.17, long: 0.24, open: 980 }]),
  yawn: () => sing([{ pitch: [330, 470, 210], long: 1.35, open: 1050, gain: 0.05 }]),
  sneeze: () => {
    sing([{ pitch: [700, 980, 520], long: 0.16, open: 1300, gain: 0.07 }]);
    puff(3200, 0.2, 0.16, 0.03);
  },
  shake: () => [0, 0.12, 0.24, 0.36, 0.48].forEach((at, i) => puff(1500 - i * 120, 0.11, 0.07 - i * 0.009, at)),
  giggle: () => sing([0, 1, 2, 3, 4].map((i) => ({ pitch: [640 + i * 24, 760 + i * 20, 600] as [number, number, number], at: i * 0.13, long: 0.1, open: 1050, gain: 0.05 }))),
  boop: () => sing([{ pitch: [520, 880, 760], long: 0.13, open: 1150, gain: 0.07 }]),
  hum: () => sing([{ pitch: [300, 350, 320], long: 0.42, open: 420, gain: 0.05 }]),
  scratch: () => [0, 0.09, 0.18, 0.27, 0.36, 0.45, 0.54].forEach((at) => puff(2300, 0.06, 0.035, at)),
  tada: () => sing([{ pitch: [420, 560, 540], long: 0.14, open: 800 }, { pitch: [560, 900, 840], at: 0.15, long: 0.5, open: 1200, gain: 0.07 }]),
  puff: () => [0, 0.3, 0.6, 0.9].forEach((at, i) => puff(700 + i * 260, 0.36, 0.035 + i * 0.012, at)),
  twirl: () => {
    puff(900, 0.35, 0.05, 0.1);
    sing([{ pitch: [480, 820, 640], at: 0.12, long: 0.4, open: 950, gain: 0.045 }]);
  },
  peek: () => sing([{ pitch: [620, 900, 720], long: 0.26, open: 1200, gain: 0.07 }]),
  clap: () => [0.15, 0.51, 0.88].forEach((at) => puff(1250, 0.07, 0.09, at)),
  dizzy: () => sing([0, 1, 2, 3].map((i) => ({ pitch: [430 - i * 30, 560 - i * 40, 380 - i * 30] as [number, number, number], at: i * 0.42, long: 0.38, open: 600, gain: 0.04 }))),
  blast: () => {
    sing([{ pitch: [820, 1100, 420], long: 0.3, open: 1400, gain: 0.09 }]);
    puff(2600, 0.38, 0.24, 0.03);
    puff(500, 0.4, 0.16, 0.05);
  },
  munch: () => {
    [0, 0.3, 0.61, 0.92, 1.23].forEach((at, i) => {
      puff(2900 - i * 350, 0.09, 0.1, at);
      puff(1300, 0.06, 0.07, at + 0.07);
    });
    sing([{ pitch: [260, 180, 330], at: 1.6, long: 0.18, open: 380, gain: 0.06 }]);
  },
  burp: () => sing([{ pitch: [150, 190, 120], long: 0.34, open: 520, gain: 0.09, rough: 34 }]),
  deflate: () => {
    sing([{ pitch: [900, 640, 190], long: 1.5, open: 1500, gain: 0.045, rough: 90 }]);
    [0, 0.3, 0.6, 0.9, 1.2].forEach((at, i) => puff(2400 - i * 380, 0.38, 0.09 - i * 0.013, at));
  },
};

/** Whatever the body just did, heard. */
export function cue(name: Cue): void {
  CUES[name]();
}

/** One more breath into the balloon, 0 empty to 1 full. */
export function blow(full: number): void {
  puff(600 + full * 1500, 0.24, 0.05 + full * 0.03);
}

/** Paper coming off the line, or landing on it. */
export function rustle(): void {
  [0, 0.05, 0.12].forEach((at, i) => puff(3600 - i * 500, 0.07, 0.04, at));
}

/** Wool against something solid. */
export function thud(hardness: number): void {
  puff(260 + Math.random() * 90, 0.09, Math.min(0.03 + hardness * 0.025, 0.14));
}

/** Busu Busu's purr, for as long as it is being stroked. Returns a stop handle. */
export function purr(): () => void {
  const ac = ensureContext();
  if (!ac || !master) return () => {};
  const now = ac.currentTime;
  const osc = ac.createOscillator();
  osc.type = "triangle";
  osc.frequency.value = 62;
  const flutter = ac.createOscillator();
  flutter.frequency.value = 23;
  const depth = ac.createGain();
  depth.gain.value = 0.05;
  const g = ac.createGain();
  g.gain.setValueAtTime(0, now);
  g.gain.linearRampToValueAtTime(0.075, now + 0.25);
  flutter.connect(depth).connect(g.gain);
  osc.connect(g).connect(master);
  osc.start(now);
  flutter.start(now);
  return () => {
    const t = ac.currentTime;
    g.gain.cancelScheduledValues(t);
    g.gain.setTargetAtTime(0, t, 0.09);
    depth.gain.setTargetAtTime(0, t, 0.06);
    osc.stop(t + 0.6);
    flutter.stop(t + 0.6);
  };
}

/* ─── Waves in the background ──────────────────────────────────────── */

const WAVES_KEY = "busu.waves";

/** 0 to 1. Zero means silence while you work. */
export function wavesVolume(): number {
  try {
    return Math.min(Math.max(Number(localStorage.getItem(WAVES_KEY) ?? 0), 0), 1) || 0;
  } catch {
    return 0;
  }
}

export function saveWavesVolume(volume: number): void {
  try {
    localStorage.setItem(WAVES_KEY, String(volume));
  } catch {
    /* private mode */
  }
}

const SILENCE: Soundscape = {
  setVolume() {}, setScene() {}, setBreath() {}, turn() {}, bell() {}, fill() {}, stop() {},
};
const LOOK_AHEAD_S = 2.5;

/** Starts the shore, and whatever else the scene calls for. Runs until stopped. */
export function startSoundscape(scene: Scene, volume: number): Soundscape {
  const ac = ensureContext();
  if (!ac || !master) return SILENCE;
  const playing = createSoundscape(ac, master, scene, volume);
  const timer = setInterval(() => playing.fill(ac.currentTime + LOOK_AHEAD_S), 500);
  return {
    ...playing,
    stop: (seconds) => {
      clearInterval(timer);
      playing.stop(seconds);
    },
  };
}
