/**
 * What a break sounds like: a shore, warm chords, a few plucked notes, and a
 * room for them to ring in. No recordings. Every wave is its own event, so it
 * never loops, and all the pitches come from one key, so nothing clashes.
 *
 * It only ever schedules against the clock of the context it is given, so the
 * same code can be rendered to a file and measured.
 */

/** Each part of a break has its own mix. "waves" is the shore on its own. */
export type Scene = "waves" | "arrive" | "breathe" | "away" | "move" | "rest";

export interface Soundscape {
  setVolume: (volume: number) => void;
  setScene: (scene: Scene) => void;
  /** 0 breathed out, 1 breathed in. The water follows the breath closely. */
  setBreath: (breath: number) => void;
  /** The breath turns. Can be followed with your eyes shut. */
  turn: (inward: boolean) => void;
  /** Calls you back from looking far away. */
  bell: () => void;
  /** Schedules everything that starts before this moment. */
  fill: (until: number) => void;
  stop: (seconds?: number) => void;
}

interface Mix {
  shore: number;
  /** How far off the water is: the cutoff over all of it, in Hz. */
  distance: number;
  pad: number;
  /** Cutoff over the chords. Lower is warmer. */
  warmth: number;
  chords: number[][];
  chordSeconds: number;
  /** Seconds between plucked notes, shortest and longest. Null for none. */
  plucks: [number, number] | null;
}

// Everything is in E major. Numbers are semitones above E2.
const HOME = [0, 12, 19, 26, 28];
const RELATIVE = [9, 16, 21, 24, 31];
const FOURTH = [5, 12, 21, 24, 28];
const FIFTH = [7, 14, 19, 24, 31];
const SHELL = [0, 7, 12, 19];
const PLUCKED = [24, 26, 28, 31, 33, 36, 38, 40];
/** Up and over, with rests. Good for walking to the kitchen. */
const STEPS = [24, 28, 31, null, 36, 31, null, 28, 26, 31, 33, null, 38, null, 33, 31];
const STEP_S = 0.34;
const pitch = (semitones: number) => 82.41 * 2 ** (semitones / 12);

const MIXES: Record<Scene, Mix> = {
  waves: { shore: 1, distance: 9000, pad: 0, warmth: 700, chords: [HOME], chordSeconds: 60, plucks: null },
  arrive: { shore: 0.62, distance: 6500, pad: 0.85, warmth: 950, chords: [HOME, FOURTH, RELATIVE, FIFTH], chordSeconds: 11, plucks: [1.6, 3.8] },
  breathe: { shore: 0.3, distance: 5200, pad: 0.8, warmth: 760, chords: [HOME, FOURTH], chordSeconds: 20, plucks: null },
  away: { shore: 0.5, distance: 1500, pad: 0.6, warmth: 430, chords: [SHELL], chordSeconds: 24, plucks: null },
  move: { shore: 0.4, distance: 8000, pad: 0.7, warmth: 1200, chords: [HOME, RELATIVE, FOURTH, FIFTH], chordSeconds: STEP_S * STEPS.length, plucks: [STEP_S, STEP_S] },
  rest: { shore: 0.5, distance: 6000, pad: 0.9, warmth: 1000, chords: [HOME, FOURTH], chordSeconds: 12, plucks: [2.4, 5] },
};

const NOISE_S = 13;
const ROOM_S = 3.8;
const POINTS = 64;
/** Waves are planned well ahead, because a hidden window's timers get lazy. */
const WAVES_AHEAD_S = 20;

const between = (a: number, b: number) => a + Math.random() * (b - a);
/** A shape over time, from a function of 0..1. */
const curve = (f: (t: number) => number) => Float32Array.from({ length: POINTS }, (_, i) => f(i / (POINTS - 1)));
/** Rises to 1 at `peak`, then falls away. Flat at both ends and at the top. */
const swell = (t: number, peak: number) => {
  const k = t < peak ? t / peak : (1 - t) / (1 - peak);
  return k * k * (3 - 2 * k);
};

/** Pink noise, different in each ear, with its tail folded over its head. */
function pinkNoise(ac: BaseAudioContext): AudioBuffer {
  const buffer = ac.createBuffer(2, ac.sampleRate * NOISE_S, ac.sampleRate);
  for (let ch = 0; ch < 2; ch++) {
    const data = buffer.getChannelData(ch);
    let [a, b, c] = [0, 0, 0];
    for (let i = 0; i < data.length; i++) {
      const white = Math.random() * 2 - 1;
      a = 0.99765 * a + white * 0.099046;
      b = 0.963 * b + white * 0.2965164;
      c = 0.57 * c + white * 1.0526913;
      data[i] = (a + b + c + white * 0.1848) * 0.16;
    }
    const fade = Math.floor(ac.sampleRate * 0.5);
    for (let i = 0; i < fade; i++) {
      const k = i / fade;
      const tail = data.length - fade + i;
      data[tail] = data[tail] * Math.sqrt(1 - k) + data[i] * Math.sqrt(k);
    }
  }
  return buffer;
}

/** A large soft room: an echo that gets darker as it fades. */
function roomEcho(ac: BaseAudioContext): AudioBuffer {
  const buffer = ac.createBuffer(2, Math.floor(ac.sampleRate * ROOM_S), ac.sampleRate);
  const early = ac.sampleRate * 0.018;
  for (let ch = 0; ch < 2; ch++) {
    const data = buffer.getChannelData(ch);
    let dull = 0;
    for (let i = 0; i < data.length; i++) {
      const t = i / data.length;
      const open = 0.5 * (1 - t) ** 2 + 0.04;
      dull += ((Math.random() * 2 - 1) - dull) * open;
      data[i] = i < early ? 0 : dull * Math.exp(-5.2 * t) / Math.sqrt(open);
    }
  }
  return buffer;
}

export function createSoundscape(ac: BaseAudioContext, destination: AudioNode, scene: Scene, volume: number): Soundscape {
  const noise = pinkNoise(ac);
  const start = ac.currentTime;
  let mix = MIXES[scene];

  /* ─── The desk: dry, and a send to the room ─── */
  const gain = (value: number, to: AudioNode) => {
    const node = ac.createGain();
    node.gain.value = value;
    node.connect(to);
    return node;
  };
  const filter = (type: BiquadFilterType, frequency: number, q: number, to: AudioNode) => {
    const node = ac.createBiquadFilter();
    node.type = type;
    node.frequency.value = frequency;
    node.Q.value = q;
    node.connect(to);
    return node;
  };
  const glide = (param: AudioParam, value: number, seconds: number) => param.setTargetAtTime(value, ac.currentTime, seconds);

  // Only there for the rare moment when everything peaks together.
  const limiter = ac.createDynamicsCompressor();
  limiter.threshold.value = -9;
  limiter.ratio.value = 8;
  limiter.knee.value = 9;
  limiter.attack.value = 0.01;
  limiter.release.value = 0.4;
  limiter.connect(destination);
  const out = gain(0, limiter);
  out.gain.setTargetAtTime(volume, start, 1.1);
  const room = ac.createConvolver();
  room.buffer = roomEcho(ac);
  room.connect(gain(0.9, out));

  // The deepest rumble is left out: small speakers rattle with it.
  const shore = filter("lowpass", mix.distance, 0.4, filter("highpass", 95, 0.5, out));
  const shoreLevel = gain(mix.shore, shore);
  shoreLevel.connect(gain(0.16, room));
  const warm = filter("lowpass", mix.warmth, 0.3, out);
  const padLevel = gain(mix.pad, warm);
  warm.connect(gain(0.55, room));

  /* ─── The shore ─── */
  const hiss = (at: number, seconds: number) => {
    const source = ac.createBufferSource();
    source.buffer = noise;
    source.loop = true;
    source.loopStart = 0.5;
    source.loopEnd = NOISE_S;
    source.start(at, between(0.5, NOISE_S - 1));
    if (seconds < Infinity) source.stop(at + seconds);
    return source;
  };

  // The sea that is always there, under the waves.
  const sea = hiss(start, Infinity);
  sea.connect(filter("lowpass", 340, 0.2, gain(0.16, shoreLevel)));

  /** One wave: it gathers, turns over, and drains back through the pebbles. */
  const wave = (at: number, seconds: number, size: number) => {
    const pan = ac.createStereoPanner();
    const from = between(-0.6, 0.6);
    pan.pan.setValueCurveAtTime(curve((t) => from * (1 - 1.5 * t)), at, seconds);
    pan.connect(shoreLevel);
    const source = hiss(at, seconds + 0.05);
    const layers: [BiquadFilterType, number, (t: number) => number, (t: number) => number][] = [
      ["lowpass", 0.5, (t) => 170 + 420 * swell(t, 0.42), (t) => 0.72 * swell(t, 0.42) ** 1.4],
      ["bandpass", 0.45, (t) => 480 + 1500 * swell(t, 0.47), (t) => 0.8 * swell(t, 0.47) ** 2],
      ["highpass", 0.3, (t) => 5200 - 2200 * swell(t, 0.5), (t) => 0.17 * (t < 0.36 ? 0 : swell((t - 0.36) / 0.64, 0.22) ** 1.5)],
    ];
    for (const [type, q, cutoff, level] of layers) {
      const voice = gain(0, pan);
      voice.gain.setValueCurveAtTime(curve((t) => level(t) * size), at, seconds);
      const shape = filter(type, cutoff(0), q, voice);
      shape.frequency.setValueCurveAtTime(curve(cutoff), at, seconds);
      source.connect(shape);
    }
  };

  // One more wave that never breaks by itself: it is the breath.
  const breathLevel = gain(0, shore);
  breathLevel.connect(gain(0.2, room));
  const breathBody = gain(0.1, breathLevel);
  const breathAir = gain(0, breathLevel);
  const bodyShape = filter("lowpass", 260, 0.5, breathBody);
  const airShape = filter("bandpass", 600, 0.5, breathAir);
  const breathSource = hiss(start, Infinity);
  breathSource.connect(bodyShape);
  breathSource.connect(airShape);

  /* ─── Chords and plucks: one group a scene, so a scene can fade out whole ─── */
  const group = () => ({ pad: gain(1, padLevel), plucks: gain(1, out), echo: gain(1, room) });
  let playing = group();

  const chord = (at: number, notes: number[], seconds: number) => {
    const rise = Math.min(seconds * 0.45, 5);
    const fall = 5;
    notes.forEach((semitones, i) => {
      const level = 0.055 / (1 + i * 0.16);
      const pan = ac.createStereoPanner();
      pan.pan.value = ((i % 2 === 0 ? -1 : 1) * i) / (notes.length * 1.4);
      pan.connect(playing.pad);
      const voice = gain(0, pan);
      // Notes arrive one after another, the way a hand rolls a chord.
      const t = at + i * 0.22;
      voice.gain.setValueAtTime(0, t);
      voice.gain.linearRampToValueAtTime(level, t + rise);
      voice.gain.setValueAtTime(level, t + Math.max(seconds - 0.5, rise));
      voice.gain.linearRampToValueAtTime(0, t + Math.max(seconds - 0.5, rise) + fall);
      for (const detune of [-5, 4]) {
        const osc = ac.createOscillator();
        osc.type = "triangle";
        osc.frequency.value = pitch(semitones);
        osc.detune.value = detune + between(-1.5, 1.5);
        osc.connect(voice);
        osc.start(t);
        osc.stop(t + Math.max(seconds - 0.5, rise) + fall + 0.05);
      }
    });
  };

  /** A thumb on a small wooden kalimba. */
  const pluck = (at: number, semitones: number, level: number) => {
    const pan = ac.createStereoPanner();
    pan.pan.value = between(-0.45, 0.45);
    pan.connect(gain(0.7, playing.plucks));
    pan.connect(gain(0.6, playing.echo));
    for (const [ratio, share, decay] of [[1, 1, 1.5], [2, 0.16, 0.7], [5.42, 0.1, 0.1]]) {
      const osc = ac.createOscillator();
      osc.frequency.value = pitch(semitones) * ratio;
      const voice = gain(0, pan);
      voice.gain.setValueAtTime(0.0001, at);
      voice.gain.exponentialRampToValueAtTime(level * share, at + 0.006);
      voice.gain.exponentialRampToValueAtTime(0.0001, at + decay);
      osc.connect(voice);
      osc.start(at);
      osc.stop(at + decay + 0.02);
    }
  };

  /** A note that breathes in and out rather than being struck. */
  const hum = (at: number, semitones: number, seconds: number, level: number) => {
    const osc = ac.createOscillator();
    osc.frequency.value = pitch(semitones);
    const voice = gain(0, out);
    voice.connect(gain(0.9, room));
    voice.gain.setValueCurveAtTime(curve((t) => level * swell(t, 0.3)), at, seconds);
    osc.connect(voice);
    osc.start(at);
    osc.stop(at + seconds + 0.02);
  };

  const strike = (at: number, level: number) => {
    // A bowl's partials are not harmonic, and each one is a pair slightly
    // apart, which is what makes it shimmer.
    for (const [ratio, share, decay] of [[0.5, 0.35, 7], [1, 1, 9], [2.76, 0.32, 5], [5.4, 0.1, 2.4], [8.93, 0.035, 1]]) {
      for (const beat of [-0.35, 0.35]) {
        const osc = ac.createOscillator();
        osc.frequency.value = pitch(24) * ratio + beat * ratio;
        const voice = gain(0, out);
        voice.connect(gain(0.7, room));
        voice.gain.setValueAtTime(0.0001, at);
        voice.gain.exponentialRampToValueAtTime((level * share) / 2, at + 0.012 + 0.03 / ratio);
        voice.gain.exponentialRampToValueAtTime(0.0001, at + decay);
        osc.connect(voice);
        osc.start(at);
        osc.stop(at + decay + 0.05);
      }
    }
  };

  /* ─── What comes next ─── */
  let nextWave = start + 0.2;
  let nextChord = start + 0.1;
  let nextPluck = start + 1.2;
  let count = { chord: 0, pluck: 0 };

  const fill = (until: number) => {
    for (; nextWave < until + WAVES_AHEAD_S; ) {
      const seconds = between(8, 12.5);
      wave(nextWave, seconds, between(0.55, 1));
      nextWave += seconds * between(0.58, 0.84);
    }
    for (; mix.pad > 0 && nextChord < until; count.chord++) {
      chord(nextChord, mix.chords[count.chord % mix.chords.length], mix.chordSeconds);
      nextChord += mix.chordSeconds;
    }
    for (; mix.plucks && nextPluck < until; count.pluck++) {
      const [least, most] = mix.plucks;
      const steady = least === most;
      const step = steady ? STEPS[count.pluck % STEPS.length] : PLUCKED[Math.floor(Math.random() * PLUCKED.length)];
      if (step !== null) pluck(nextPluck + (steady ? between(0, 0.012) : 0), step, between(0.035, 0.06));
      nextPluck += between(least, most);
    }
  };
  fill(start + 1);

  return {
    fill,
    setVolume: (v) => glide(out.gain, v, 0.4),
    setScene: (next) => {
      if (MIXES[next] === mix) return;
      const now = ac.currentTime;
      const old = playing;
      for (const node of Object.values(old)) node.gain.setTargetAtTime(0, now, 0.9);
      playing = group();
      mix = MIXES[next];
      glide(shoreLevel.gain, mix.shore, 1.2);
      glide(shore.frequency, mix.distance, 1.2);
      glide(padLevel.gain, mix.pad, 0.8);
      glide(warm.frequency, mix.warmth, 1.5);
      glide(breathLevel.gain, next === "breathe" ? 1 : 0, 1);
      count = { chord: 0, pluck: 0 };
      nextChord = now + 0.4;
      nextPluck = now + 1.4;
      fill(now + 1);
    },
    setBreath: (b) => {
      glide(bodyShape.frequency, 240 + 420 * b, 0.25);
      glide(airShape.frequency, 520 + 1500 * b, 0.25);
      glide(breathBody.gain, 0.12 + 0.55 * b, 0.25);
      glide(breathAir.gain, 0.02 + 0.62 * b * b, 0.25);
    },
    turn: (inward) => {
      const now = ac.currentTime + 0.02;
      const [first, second] = inward ? [19, 24] : [24, 12];
      hum(now, first, inward ? 2.2 : 2.6, 0.045);
      hum(now + 0.55, second, inward ? 3 : 4.2, 0.05);
    },
    bell: () => {
      strike(ac.currentTime + 0.02, 0.2);
      strike(ac.currentTime + 3.4, 0.11);
    },
    stop: (seconds = 1.6) => {
      const end = ac.currentTime + seconds;
      out.gain.cancelScheduledValues(ac.currentTime);
      glide(out.gain, 0, seconds / 4);
      sea.stop(end);
      breathSource.stop(end);
      setTimeout(() => limiter.disconnect(), seconds * 1000 + 100);
    },
  };
}
