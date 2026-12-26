import { Vector3 } from "three";
import { clamp, mix, smooth } from "./math";
import type { Expression, Pose, Rig } from "./rig";

/** What Busu Busu is up to. The app sets this; everything else follows from it. */
export type Mood = "focus" | "paused" | "asking" | "breathe" | "away" | "move" | "asleep" | "proud";
export type Gesture =
  | "hop" | "wave" | "yawn" | "sneeze" | "shake" | "giggle" | "boop" | "tilt" | "stretch"
  | "twitch" | "look" | "dance" | "scratch" | "startle" | "nod" | "kick" | "sulk"
  | "tada" | "puff" | "twirl" | "peekaboo" | "clap" | "dizzy" | "blast" | "munch" | "burp" | "deflate" | "peer" | "toss";

interface Look {
  face: Partial<Expression>;
  pose: Partial<Pose>;
}

/** Tired and rested are the two ends of one scale: this is the timer. */
function working(energy: number): Look {
  const tired = 1 - energy;
  const heavy = tired * tired;
  return {
    face: {
      open: mix(0.92, 0.4, heavy), squint: mix(0.12, 0, tired), slant: mix(0, -0.55, heavy),
      browUp: mix(0.1, -0.25, heavy), browTilt: mix(0, -0.5, heavy), smile: mix(0.62, 0.05, tired), mouth: 0,
      wide: mix(0.13, 0.085, tired), pupil: mix(0.58, 0.46, tired), skew: 0,
    },
    pose: { headPitch: mix(-0.02, 0.17, heavy), headUp: mix(0.1, -0.7, heavy), lean: mix(0, 0.12, heavy), stretch: mix(0.05, -0.2, heavy), earL: mix(0.3, -0.75, tired), earR: mix(0.3, -0.75, tired) },
  };
}

const LOOKS: Record<Exclude<Mood, "focus">, Look> = {
  paused: { face: { open: 0.72, squint: 0.3, smile: 0.45, wide: 0.11, pupil: 0.5 }, pose: { stretch: -0.24, headUp: -0.3, headRoll: 0.09, earL: -0.35, earR: -0.35, lean: -0.05 } },
  asking: { face: { open: 1, squint: 0, slant: -0.3, browUp: 0.9, browTilt: -0.4, smile: 0.75, mouth: 0.12, wide: 0.13, pupil: 0.72 }, pose: { headUp: 0.35, headPitch: -0.09, headRoll: 0.12, earL: 0.7, earR: 0.7, reachL: 0.75, reachR: 0.75, stretch: 0.1 } },
  breathe: { face: { open: 0.02, squint: 0.35, browUp: 0.15, smile: 0.42, wide: 0.1 }, pose: { earL: -0.1, earR: -0.1 } },
  away: { face: { open: 0.02, squint: 0.1, smile: 0.3, wide: 0.1 }, pose: { turn: 0, headUp: -0.1, earL: -0.3, earR: -0.3 } },
  move: { face: { open: 0.95, squint: 0.35, browUp: 0.5, smile: 0.95, mouth: 0.42, wide: 0.145, pupil: 0.6 }, pose: { earL: 0.4, earR: 0.4 } },
  asleep: { face: { open: 0, squint: 0, browUp: -0.1, smile: 0.2, mouth: 0.05, wide: 0.07 }, pose: { headPitch: 0.3, headUp: -0.95, headRoll: 0.16, stretch: -0.42, earL: -0.95, earR: -0.95, lean: 0.12 } },
  proud: { face: { open: 0.35, squint: 0.9, browUp: 0.6, smile: 1, mouth: 0.5, wide: 0.15 }, pose: { headPitch: -0.12, earL: 0.8, earR: 0.8, armL: 0.9, armR: 0.9, stretch: 0.15 } },
};

const REST_POSE: Pose = {
  headYaw: 0, headPitch: 0, headRoll: 0, headUp: 0, lean: 0, tilt: 0, turn: 0, stretch: 0, hop: 0,
  armL: 0, armR: 0, reachL: 0, reachR: 0, earL: 0, earR: 0, tail: 0, size: 0, fat: 0, float: 0, slide: 0,
};
const REST_FACE: Expression = { open: 0.9, squint: 0.1, slant: 0, browUp: 0, browTilt: 0, smile: 0.5, mouth: 0, wide: 0.12, pupil: 0.55, skew: 0 };

/** Called every frame of a gesture with 0..1 progress; returns what to override. */
type Move = (t: number, side: number) => Look & {
  ruffle?: number;
  /** Turn of the whole body, in radians. Ends on a full circle or on nothing. */
  whirl?: number;
  /** Where the eyes go instead, off to the side and up from the head. */
  eyes?: [number, number];
};
const arc = (t: number) => Math.sin(clamp(t) * Math.PI);
/** Rises over `a`, holds, falls over the last `b`. */
const hold = (t: number, a: number, b: number) => clamp(Math.min(t / a, (1 - t) / b));
const ease = (t: number) => smooth(0, 1, t);
/** These add to how big Busu Busu already is. Everything else in a gesture takes over. */
const ADDS: ReadonlySet<keyof Pose> = new Set(["size", "fat"]);

const GESTURES: Record<Gesture, { seconds: number; move: Move; sound?: Cue; at?: number }> = {
  hop: {
    seconds: 0.72, sound: "hop",
    move: (t) => {
      const crouch = arc(t / 0.28) * (t < 0.28 ? 1 : 0);
      const air = arc((t - 0.26) / 0.44) * (t > 0.26 && t < 0.7 ? 1 : 0);
      const land = arc((t - 0.7) / 0.3) * (t > 0.7 ? 1 : 0);
      return { face: { squint: 0.7, smile: 1, mouth: 0.45 * air + 0.1, browUp: 0.7 }, pose: { stretch: air * 0.5 - crouch * 0.85 - land * 0.8, hop: air * 0.52, armL: air * 1.6, armR: air * 1.6, earL: 0.5, earR: 0.5 } };
    },
  },
  wave: {
    seconds: 1.7, sound: "greet",
    move: (t, side) => {
      const up = hold(t, 0.16, 0.18);
      const flap = Math.sin(t * 26) * 0.24;
      const arm = up * (1.65 + flap);
      return { face: { squint: 0.75 * up, smile: 1, mouth: 0.42 * up, browUp: 0.7 * up }, pose: { headRoll: side * 0.16 * up, [side > 0 ? "armR" : "armL"]: arm, earL: 0.5, earR: 0.5 } };
    },
  },
  yawn: {
    seconds: 2.6, sound: "yawn", at: 0.2,
    move: (t) => {
      const w = hold(t, 0.32, 0.3);
      const k = w * w * (3 - 2 * w);
      return { face: { open: 0.75 - 0.75 * k, squint: 0.2 * k, slant: -0.4 * k, browUp: 0.8 * k, browTilt: -0.7 * k, mouth: 1.15 * k, wide: 0.1, smile: 0.15 }, pose: { headPitch: -0.3 * k + 0.1 * (1 - k), stretch: 0.32 * k, armL: 1.25 * k, armR: 0.5 * k, earL: -0.8 * k, earR: -0.8 * k } };
    },
  },
  sneeze: {
    seconds: 1.35, sound: "sneeze", at: 0.56,
    move: (t) => {
      const build = t < 0.56 ? (t / 0.56) ** 1.5 : 0;
      const burst = t >= 0.56 ? Math.exp(-(t - 0.56) * 9) : 0;
      return { face: { open: build > 0.25 || burst > 0.1 ? 0.08 : 0.8, squint: 0.4, browUp: build * 0.9 - burst, browTilt: -build * 0.8, mouth: build * 0.4 + burst * 0.5, wide: 0.08, smile: 0 }, pose: { headPitch: -0.32 * build + 0.55 * burst, headUp: build * 0.4 - burst, stretch: build * 0.25 - burst * 0.9, earL: build * 0.6 - burst * 1.6, earR: build * 0.6 - burst * 1.6 }, ruffle: burst };
    },
  },
  shake: {
    seconds: 1.25, sound: "shake", at: 0.12,
    move: (t) => {
      const k = hold(t, 0.15, 0.35);
      const w = Math.sin(t * 52);
      return { face: { open: 0.05, squint: 0.4, smile: 0.4, mouth: 0.1 }, pose: { headRoll: w * 0.3 * k, headYaw: Math.sin(t * 52 + 0.8) * 0.42 * k, turn: Math.sin(t * 52 - 1.1) * 0.2 * k, stretch: -0.15 * k, tail: w * k }, ruffle: k };
    },
  },
  giggle: {
    seconds: 1.3, sound: "giggle",
    move: (t) => {
      const k = hold(t, 0.12, 0.25);
      const j = Math.abs(Math.sin(t * 22));
      return { face: { open: 0.12, squint: 1, smile: 1, mouth: (0.4 + 0.4 * j) * k, browUp: 0.7, wide: 0.14 }, pose: { stretch: (j - 0.6) * 0.34 * k, headPitch: -0.12 * k, reachL: 0.95 * k, reachR: 0.95 * k, earL: 0.3, earR: 0.3 } };
    },
  },
  boop: {
    seconds: 0.95, sound: "boop",
    move: (t) => {
      const hit = Math.exp(-t * 7);
      const after = hold((t - 0.25) / 0.75, 0.3, 0.3);
      return { face: { open: t < 0.12 ? 0.05 : 1, squint: 0.5 * after, browUp: 1 - hit, smile: 0.9 * after, mouth: 0.18 * (1 - after), pupil: 0.72, wide: 0.1 }, pose: { headPitch: -0.3 * hit, stretch: -0.45 * hit, earL: 0.9 * hit + 0.4, earR: 0.9 * hit + 0.4 } };
    },
  },
  tilt: { seconds: 2.2, sound: "hum", move: (t, side) => { const k = hold(t, 0.2, 0.25); return { face: { browUp: 0.7 * k, browTilt: 0.2 * k, smile: 0.4, pupil: 0.68 }, pose: { headRoll: side * 0.34 * k, [side > 0 ? "earL" : "earR"]: 0.85 * k } }; } },
  stretch: {
    seconds: 2.4, sound: "hum",
    move: (t, side) => {
      const k = hold(t, 0.3, 0.3);
      const e = k * k * (3 - 2 * k);
      return { face: { open: 0.75 - 0.7 * e, squint: 0.8 * e, smile: 0.7, browUp: 0.5 * e }, pose: { armL: 1.75 * e, armR: 1.75 * e, stretch: 0.6 * e, tilt: side * 0.22 * Math.sin(t * Math.PI * 2) * e, headPitch: -0.2 * e } };
    },
  },
  twitch: { seconds: 0.45, move: (t, side) => ({ face: {}, pose: { [side > 0 ? "earR" : "earL"]: Math.sin(t * 24) * 0.8 * (1 - t) } }) },
  look: { seconds: 2.4, move: (t, side) => { const k = hold(t, 0.14, 0.16); return { face: { browUp: 0.35 * k }, pose: { headYaw: side * 0.55 * k, headPitch: -0.12 * k } }; } },
  dance: {
    seconds: 2.8, sound: "greet",
    move: (t) => {
      const k = hold(t, 0.08, 0.1);
      const beat = t * 2.8 * 2.1 * Math.PI;
      const s = Math.sin(beat);
      return { face: { squint: 0.95, open: 0.25, smile: 1, mouth: 0.45, wide: 0.15, browUp: 0.6 }, pose: { tilt: s * 0.3 * k, headRoll: -s * 0.2 * k, turn: Math.sin(beat / 2) * 0.35 * k, stretch: -Math.abs(Math.cos(beat)) * 0.32 * k + 0.1, armL: (1.1 + s * 0.6) * k, armR: (1.1 - s * 0.6) * k, tail: s, earL: 0.4, earR: 0.4, hop: Math.max(0, Math.abs(s) - 0.4) * 0.16 * k } };
    },
  },
  scratch: {
    seconds: 1.9, sound: "scratch",
    move: (t, side) => {
      const k = hold(t, 0.18, 0.2);
      const r = Math.sin(t * 58) * 0.13;
      return { face: { open: 0.3, squint: 0.65, smile: 0.7, skew: side * 0.5 * k }, pose: { headRoll: side * -0.3 * k, [side > 0 ? "armR" : "armL"]: (1.55 + r) * k, [side > 0 ? "earR" : "earL"]: (r * 3 - 0.2) * k, stretch: r * 0.2 * k } };
    },
  },
  startle: { seconds: 0.9, sound: "hop", move: (t) => { const k = Math.exp(-t * 4); return { face: { open: 1.15, browUp: 1, mouth: 0.35 * k, wide: 0.06, smile: 0, pupil: 0.32 }, pose: { stretch: 0.6 * k, hop: 0.3 * arc(t / 0.45) * (t < 0.45 ? 1 : 0), earL: 1, earR: 1, armL: 0.8 * k, armR: 0.8 * k } }; } },
  nod: { seconds: 0.9, move: (t) => ({ face: { squint: 0.6, smile: 0.8 }, pose: { headPitch: Math.sin(t * 13) * 0.2 * (1 - t) } }) },
  kick: { seconds: 0.6, move: (t, side) => { const k = arc(t); return { face: { squint: 0.4, smile: 0.9, mouth: 0.25 }, pose: { [side > 0 ? "reachR" : "reachL"]: 1.4 * k, turn: -side * 0.35 * k, lean: 0.25 * k, stretch: -0.15 * k } }; } },
  sulk: { seconds: 2.2, sound: "hum", move: (t) => { const k = hold(t, 0.2, 0.3); return { face: { open: 0.6, slant: -0.8 * k, browTilt: -0.9 * k, smile: -0.5 * k, wide: 0.08 }, pose: { headPitch: 0.2 * k, earL: -0.9 * k, earR: -0.9 * k, stretch: -0.2 * k } }; } },
  /** Look at me, I am enormous. */
  tada: {
    seconds: 2.3, sound: "tada", at: 0.16,
    move: (t) => {
      const crouch = arc(t / 0.18) * (t < 0.18 ? 1 : 0);
      const k = ease(hold((t - 0.14) / 0.86, 0.16, 0.24));
      const wave = Math.sin(t * 34) * 0.14 * k;
      return { face: { open: 0.4, squint: 0.95 * k, smile: 1, mouth: 0.75 * k, browUp: 0.9, wide: 0.16 }, pose: { size: 0.36 * k - 0.12 * crouch, stretch: 0.2 * k - 0.8 * crouch, armL: 1.08 * k + wave, armR: 1.08 * k - wave, earL: 1.1 * k, earR: 1.1 * k, headPitch: -0.14 * k, tail: Math.sin(t * 40) * k } };
    },
  },
  /** One enormous breath, just to see. */
  puff: {
    seconds: 3, sound: "puff", at: 0.06,
    move: (t) => {
      const k = t < 0.62 ? ease(t / 0.45) : 1 - ease((t - 0.62) / 0.3);
      const held = t > 0.4 && t < 0.62 ? 1 : 0;
      return { face: { open: mix(0.9, 1.1, k), browUp: 0.9 * k, squint: 0, smile: 0.1, mouth: held ? 0.04 : 0.24 * (t < 0.4 ? k : 1 - k), wide: 0.055, pupil: 0.42 }, pose: { size: 0.17 * k, fat: 0.62 * k, headUp: 0.3 * k, headPitch: -0.1 * k, armL: 0.55 * k, armR: 0.55 * k, earL: 0.5 * k, earR: 0.5 * k, stretch: held * Math.sin(t * 90) * 0.05 } };
    },
  },
  twirl: {
    seconds: 1.25, sound: "twirl",
    move: (t, side) => {
      const k = hold(t, 0.2, 0.24);
      return { whirl: side * Math.PI * 2 * ease((t - 0.12) / 0.68), face: { squint: 0.85, open: 0.4, smile: 1, mouth: 0.35 * k, browUp: 0.6 }, pose: { armL: 1.05 * k, armR: 1.05 * k, hop: 0.16 * arc((t - 0.12) / 0.6), stretch: 0.3 * k - 0.5 * arc(t / 0.14) * (t < 0.14 ? 1 : 0), earL: 0.4, earR: 0.4, headYaw: 0 } };
    },
  },
  /** Turns its back. You cannot see it. Then you can. */
  peekaboo: {
    seconds: 3, sound: "peek", at: 0.64,
    move: (t, side) => {
      const away = ease(t / 0.16);
      const back = ease((t - 0.56) / 0.1);
      const giggle = away * (1 - back) * Math.sin(t * 60) * 0.06;
      const out = ease((t - 0.6) / 0.07) * (1 - ease((t - 0.84) / 0.16));
      return { whirl: side * Math.PI * (away + back), eyes: away - back > 0.3 ? undefined : [0, 0], face: { open: 1.1 - 0.7 * ease((t - 0.8) / 0.1), squint: out * 0.6, browUp: out, smile: 1, mouth: out * 0.85, wide: 0.15, pupil: 0.7 }, pose: { stretch: -0.45 * away * (1 - back) + giggle + 0.35 * out, headYaw: 0, size: 0.22 * out, armL: 1.1 * out, armR: 1.1 * out, earL: -0.5 * away * (1 - back) + out, earR: -0.5 * away * (1 - back) + out, tail: Math.sin(t * 50) * away, headPitch: -0.1 * out } };
    },
  },
  clap: {
    seconds: 1.5, sound: "clap", at: 0.14,
    move: (t) => {
      const k = hold(t, 0.12, 0.16);
      const beat = Math.abs(Math.sin(t * 13));
      return { face: { squint: 0.9, open: 0.3, smile: 1, mouth: 0.4 * k, browUp: 0.7 }, pose: { reachL: 1.05 * k, reachR: 1.05 * k, armL: (beat * 2.6 - 2) * k, armR: (beat * 2.6 - 2) * k, stretch: beat * 0.18 * k, hop: beat * 0.05 * k, earL: 0.6, earR: 0.6 } };
    },
  },
  dizzy: {
    seconds: 3, sound: "dizzy",
    move: (t) => {
      const k = hold(t, 0.08, 0.35);
      const a = t * 21;
      return { eyes: [Math.cos(a) * 4 * k, Math.sin(a) * 4 * k], face: { open: 1, squint: 0, slant: -0.4 * k, browUp: 0.4, browTilt: -0.7 * k, smile: -0.25 * k, mouth: 0.22 * k, wide: 0.09, pupil: 0.34 }, pose: { headRoll: Math.sin(a * 0.5) * 0.26 * k, headPitch: Math.cos(a * 0.5) * 0.14 * k, tilt: Math.cos(a * 0.5) * 0.3 * k, stretch: -0.12 * k, armL: 0.5 * k, armR: 0.5 * k, earL: Math.sin(a * 0.5) * 0.7, earR: -Math.sin(a * 0.5) * 0.7 } };
    },
  },
  /** The sneeze that moves the furniture. The stage listens for its cue. */
  blast: {
    seconds: 2.7, sound: "blast", at: 0.6,
    move: (t) => {
      const build = t < 0.6 ? (t / 0.6) ** 1.3 : 0;
      const gasp = t < 0.6 ? Math.max(0, Math.sin(t * 26)) * build : 0;
      const burst = t >= 0.6 ? Math.exp(-(t - 0.6) * 9) : 0;
      return { face: { open: burst > 0.08 ? 0.02 : mix(0.8, 0.12, build), squint: 0.4 + burst * 0.5, browUp: build - burst, browTilt: -build, slant: -0.6 * build, mouth: 0.15 + build * 0.35 + gasp * 0.4 + burst * 0.8, wide: 0.09 + burst * 0.05, smile: 0 }, pose: { size: 0.26 * build + 0.02 * gasp, fat: 0.45 * build - 0.1 * burst, headPitch: -0.42 * build + 0.65 * burst, headUp: build * 0.7 - burst * 1.3, stretch: build * 0.4 - burst * 1.4, armL: build * 0.9 + burst * 0.5, armR: build * 0.9 + burst * 0.5, earL: build * 0.8 - burst * 2, earR: build * 0.8 - burst * 2, slide: 0.34 * burst }, ruffle: burst + gasp * 0.2 };
    },
  },
  munch: {
    seconds: 2.5, sound: "munch",
    move: (t) => {
      const chew = t < 0.62 ? Math.abs(Math.sin(t * 25)) : 0;
      const k = hold(t, 0.05, 0.2);
      const swallow = arc((t - 0.62) / 0.2) * (t > 0.62 && t < 0.82 ? 1 : 0);
      return { face: { open: t < 0.62 ? 0.45 : 0.1, squint: 0.8 * k, browUp: 0.5 * k, smile: 0.5 + 0.5 * (t > 0.7 ? 1 : 0), mouth: chew * 0.34, wide: t < 0.62 ? 0.1 + chew * 0.03 : 0.14, skew: Math.sin(t * 25) * 0.7 * (t < 0.62 ? 1 : 0) }, pose: { headPitch: chew * 0.1 - swallow * 0.22, headUp: -swallow * 0.5, stretch: chew * -0.1 + swallow * 0.4, fat: swallow * 0.35, reachL: 0.8 * k, reachR: 0.8 * k, armL: 0.35 * k, armR: 0.35 * k, earL: chew * 0.4, earR: chew * 0.4, headRoll: Math.sin(t * 12) * 0.06 * k } };
    },
  },
  burp: {
    seconds: 1.5, sound: "burp", at: 0.26,
    move: (t) => {
      const pop = t > 0.26 ? Math.exp(-(t - 0.26) * 8) : 0;
      const after = hold((t - 0.45) / 0.55, 0.25, 0.3);
      return { face: { open: 1.05 - 0.5 * after, browUp: 0.5 + pop * 0.5, squint: after * 0.8, smile: after, mouth: pop * 0.6 + after * 0.12, wide: 0.1, pupil: 0.5 }, pose: { headPitch: -0.24 * pop, stretch: 0.4 * pop - 0.2 * (t < 0.26 ? t / 0.26 : 0), reachL: after * 1.1, reachR: after * 1.1, earL: pop, earR: pop } };
    },
  },
  /** Let go of a full balloon, and it goes everywhere. */
  deflate: {
    seconds: 2.2, sound: "deflate",
    move: (t, side) => {
      const left = (1 - clamp(t / 0.72)) ** 0.8;
      const fly = t < 0.72 ? 1 : 0;
      return { whirl: side * Math.PI * 4 * ease(t / 0.74), ruffle: left, face: { open: 1.1, browUp: 1, smile: 0, mouth: 0.3 + 0.5 * left, wide: 0.07, pupil: 0.32 }, pose: { size: 0.15 * left, fat: 1.25 * left, slide: Math.sin(t * 15) * 0.62 * left * side, float: fly * (0.3 + Math.abs(Math.sin(t * 9)) * 0.42) * Math.min(1, left * 2.2), tilt: Math.cos(t * 15) * 0.7 * left, armL: 1.3 * left, armR: 1.3 * left, earL: -0.8 * left, earR: -0.8 * left, stretch: t > 0.72 ? -0.9 * arc((t - 0.72) / 0.28) : 0.2, headYaw: 0 } };
    },
  },
  /** Nose to the glass: hello in there. */
  peer: {
    seconds: 5, sound: "hum", at: 0.3,
    move: (t, side) => {
      const k = ease(hold(t, 0.1, 0.1));
      const roll = Math.sin(clamp((t - 0.24) / 0.5) * Math.PI * 2) * 0.24 * side;
      const sniff = t > 0.55 && t < 0.72 ? Math.abs(Math.sin(t * 70)) : 0;
      const pleased = ease((t - 0.74) / 0.08);
      return { eyes: [0, 0], face: { open: mix(1.12, 0.3, pleased), squint: pleased * 0.95, browUp: 0.75 * k, smile: 0.45 + 0.55 * pleased, mouth: 0.42 * pleased, wide: 0.12, pupil: 0.74 }, pose: { lean: 0.16 * k, headPitch: 0.02 - sniff * 0.05, headRoll: roll * k, earL: 0.5 + roll * 2, earR: 0.5 - roll * 2, stretch: 0.1 * k + sniff * 0.05, reachL: 0.4 * k, reachR: 0.4 * k } };
    },
  },
  toss: {
    seconds: 0.8, sound: "hop",
    move: (t) => {
      const k = arc(t);
      return { face: { squint: 0.7, smile: 1, mouth: 0.4 * k, browUp: 0.8 }, pose: { headPitch: 0.35 * (t < 0.3 ? t / 0.3 : 0) - 0.4 * k, stretch: 0.6 * k - (t < 0.25 ? 0.6 : 0), hop: 0.22 * k, armL: 1.5 * k, armR: 1.5 * k } };
    },
  },
};

export type Cue =
  | "hop" | "land" | "greet" | "yawn" | "sneeze" | "shake" | "giggle" | "boop" | "hum" | "scratch"
  | "tada" | "puff" | "twirl" | "peek" | "clap" | "dizzy" | "blast" | "munch" | "burp" | "deflate";

/** How long a good meal shows. */
const DIGEST_S = 70;

/** Decides what the body does next. Owns no pixels and no clocks of its own. */
export class Brain {
  mood: Mood = "focus";
  /** 1 fresh, 0 worn out. While you focus this falls with the time left. */
  energy = 1;
  /** Stay put: honour "reduce motion". */
  calm = false;
  /** 0..1, set from outside while breathing together. */
  breathing: number | null = null;
  /** On the way somewhere. */
  walking = false;
  /** How fast the legs go, in radians a second: half a turn is one step. */
  stride = 13;
  /** 0 shuffling, 1 a proper trot. */
  effort = 1;
  /** Looks at you while it walks, instead of where it is going. */
  eyesOnYou = false;
  /** Off a high perch, arms out. */
  falling = false;
  /** Every time a foot lands. */
  onStep: () => void = () => {};
  /** 0..1, how much Busu Busu is being stroked right now. */
  petting = 0;
  /** Which way the hand is, so Busu Busu can lean into it. */
  petSide = 0;
  /** Pulled up or pressed down by the pointer. */
  pull = 0;
  pullSide = 0;
  /** 0..1, blown up like a balloon for as long as somebody keeps going. */
  air = 0;
  /** 0..1, how close something good to eat is to the mouth. */
  hungry = 0;
  /** 0..1, how much has been eaten lately. It goes down by itself. */
  meal = 0;
  /** Bigger than usual for as long as the stage says so. */
  grown = 0;
  /** Seconds spent off the ground in somebody's hand. Null when not. */
  carried: number | null = null;
  /** A pom-pom is on its head. */
  balancing = false;
  /** Something worth watching, in the world. Null means look about. */
  interest: Vector3 | null = null;
  readonly camera = new Vector3(0, 1.6, 8);
  onCue: (cue: Cue) => void = () => {};

  private time = 0;
  private gesture: { name: Gesture; t: number; side: number; cued: boolean } | null = null;
  private queue: Gesture[] = [];
  private nextBlink = 1.5;
  private blinkAt = -1;
  private nextHabit = 5;
  private readonly glance = new Vector3();
  private nextGlance = 0;
  private readonly at = new Vector3();
  private readonly facing = new Vector3();

  constructor(private readonly rig: Rig) {}

  get busy(): boolean {
    return this.gesture !== null || this.petting > 0.05 || Math.abs(this.pull) > 0.01 || this.air > 0 || this.hungry > 0.05 || this.balancing || this.carried !== null || this.falling || this.rig.gait.amount > 0;
  }

  /** Do something now. A new gesture replaces whatever was going on. */
  play(name: Gesture, side = Math.random() < 0.5 ? -1 : 1): void {
    if (this.calm && name !== "nod") return;
    this.gesture = { name, t: 0, side, cued: false };
  }

  /** What it is in the middle of, if anything. */
  get doing(): Gesture | null {
    return this.gesture?.name ?? null;
  }

  then(...names: Gesture[]): void {
    this.queue = names;
  }

  private habit(): Gesture | null {
    const r = Math.random();
    if (this.mood === "asleep") return r < 0.4 ? "twitch" : null;
    if (this.mood === "asking") return r < 0.36 ? "wave" : r < 0.6 ? "hop" : r < 0.74 ? "clap" : r < 0.88 ? "twirl" : "tilt";
    if (this.mood === "paused") return r < 0.3 ? "stretch" : r < 0.6 ? "scratch" : r < 0.8 ? "look" : "yawn";
    if (this.mood === "proud") return r < 0.4 ? "dance" : r < 0.6 ? "twirl" : r < 0.8 ? "clap" : "hop";
    if (this.mood !== "focus") return null;
    if (this.energy < 0.3) return r < 0.42 ? "yawn" : r < 0.7 ? "twitch" : r < 0.85 ? "scratch" : "stretch";
    return r < 0.3 ? "twitch" : r < 0.52 ? "look" : r < 0.64 ? "tilt" : r < 0.73 ? "scratch" : r < 0.79 ? "puff" : r < 0.85 ? "peekaboo" : r < 0.9 ? "twirl" : r < 0.95 ? "sneeze" : "stretch";
  }

  update(dt: number): void {
    this.time += dt;
    const { rig, time } = this;
    const look = this.mood === "focus" ? working(this.energy) : LOOKS[this.mood];
    const face: Expression = { ...REST_FACE, ...look.face };
    const pose: Pose = { ...REST_POSE, ...look.pose };
    let ruffle = 0;
    let whirl = 0;
    let eyes: [number, number] | undefined;

    this.meal = Math.max(0, this.meal - dt / DIGEST_S);
    pose.size = this.grown + this.meal * 0.16;
    pose.fat = this.meal * 0.62;

    // Breathing: slow and deep asleep, together with you on a break.
    if (this.breathing !== null) {
      const b = this.breathing;
      rig.breath = b * 3.2 - 0.4;
      pose.headUp += b * 0.7;
      pose.stretch += b * 0.24 - 0.08;
      pose.armL += b * 0.5;
      pose.armR += b * 0.5;
      pose.headPitch += 0.06 - b * 0.17;
      pose.earL += b * 0.5;
      pose.earR += b * 0.5;
    } else {
      const pace = this.mood === "asleep" ? 0.9 : this.mood === "move" ? 3 : 1.7;
      rig.breath = this.calm ? 0 : Math.sin(time * pace) * (this.mood === "asleep" ? 1.5 : 0.8);
    }

    if (this.walking && !this.calm) {
      const { effort } = this;
      Object.assign(face, { open: 0.95, squint: 0.35, smile: 0.9, mouth: 0.2 * effort, browUp: 0.4, slant: 0 });
      Object.assign(pose, { stretch: 0.05, headUp: 0.25, headPitch: -0.04, lean: 0.3 * effort, earL: 0.25, earR: 0.25, armL: 0.42, armR: 0.42, reachL: 0.1, reachR: 0.1 });
      pose.tail = Math.sin(time * 11);
    } else if (this.mood === "move" && !this.calm) {
      const beat = time * 7.4;
      const s = Math.sin(beat);
      pose.tilt += s * 0.2;
      pose.stretch += -Math.abs(Math.cos(beat)) * 0.22 + 0.1;
      pose.hop += Math.max(0, Math.abs(s) - 0.35) * 0.16;
      pose.reachL += Math.max(s, 0) * 0.9;
      pose.reachR += Math.max(-s, 0) * 0.9;
      pose.armL += 0.3;
      pose.armR += 0.3;
      pose.tail = s;
    } else if (!this.calm) {
      // Nobody stands perfectly still.
      pose.tilt += Math.sin(time * 0.47) * 0.03;
      pose.headRoll += Math.sin(time * 0.61 + 1) * 0.025;
      pose.tail = Math.sin(time * (this.mood === "asking" ? 9 : 1.1)) * (this.mood === "asleep" ? 0.1 : this.mood === "asking" ? 0.9 : 0.45 * this.energy + 0.1);
    }

    if (this.walking) {
      rig.neck.getWorldPosition(this.at);
      if (this.eyesOnYou) {
        rig.gaze.copy(this.camera);
        pose.headYaw = clamp(-rig.rotation.y * 0.55, -0.6, 0.6);
      } else rig.gaze.set(this.at.x + Math.sin(rig.rotation.y) * 5, this.at.y, this.at.z + Math.cos(rig.rotation.y) * 5);
    } else this.watch(dt, pose);

    if (this.gesture) {
      const g = this.gesture;
      const plan = GESTURES[g.name];
      g.t += dt / plan.seconds;
      if (!g.cued && g.t >= (plan.at ?? 0)) {
        g.cued = true;
        if (plan.sound) this.onCue(plan.sound);
      }
      if (g.t >= 1) {
        if (g.name === "hop") this.onCue("land");
        const next = this.queue.shift();
        this.gesture = next ? { name: next, t: 0, side: -g.side, cued: false } : null;
      } else {
        const m = plan.move(g.t, g.side);
        Object.assign(face, m.face);
        for (const [k, v] of Object.entries(m.pose)) {
          const key = k as keyof Pose;
          if (ADDS.has(key)) pose[key] += v;
          else pose[key] = key === "headYaw" || key === "headRoll" ? pose[key] * 0.4 + v : v;
        }
        ruffle = m.ruffle ?? 0;
        whirl = m.whirl ?? 0;
        eyes = m.eyes;
      }
    } else if (!this.busy && !this.calm && !this.walking && time > this.nextHabit) {
      const name = this.habit();
      if (name) this.play(name);
      this.nextHabit = time + (this.mood === "asking" ? 3.2 : this.mood === "proud" ? 0.4 : 5 + Math.random() * 8);
    }

    // Being stroked beats everything else going on.
    const pet = this.petting;
    if (pet > 0.01) {
      face.open = mix(face.open, 0.06, pet);
      face.squint = mix(face.squint, 0.95, pet);
      face.smile = mix(face.smile, 0.85, pet);
      face.browUp = mix(face.browUp, 0.35, pet);
      face.mouth = mix(face.mouth, 0, pet);
      pose.headRoll += this.petSide * -0.22 * pet;
      pose.headPitch += -0.1 * pet;
      pose.headUp += 0.3 * pet;
      pose.earL = mix(pose.earL, -0.5, pet);
      pose.earR = mix(pose.earR, -0.5, pet);
      pose.tail = Math.sin(time * 5) * pet;
      // The longer this goes on, the fluffier it gets.
      pose.size += 0.12 * pet;
      ruffle = Math.max(ruffle, 0.12 * pet);
    }
    if (this.balancing && !this.gesture) {
      const s = Math.sin(time * 3.1);
      Object.assign(face, { open: 1.05, squint: 0, browUp: 0.9, smile: 0.15, mouth: 0.06, wide: 0.06, pupil: 0.5 });
      pose.tilt = s * 0.1;
      pose.headRoll = -s * 0.07;
      pose.headPitch = -0.04;
      pose.headYaw = 0;
      pose.armL = 0.95 + s * 0.3;
      pose.armR = 0.95 - s * 0.3;
      pose.earL = pose.earR = -0.2;
      eyes = [0, 5];
    }
    if (this.hungry > 0.01) {
      const h = this.hungry;
      face.mouth = Math.max(face.mouth, 0.95 * h);
      face.wide = mix(face.wide, 0.13, h);
      face.browUp = mix(face.browUp, 0.9, h);
      face.open = mix(face.open, 1.05, h);
      face.pupil = mix(face.pupil, 0.75, h);
      pose.reachL += 1 * h;
      pose.reachR += 1 * h;
      pose.armL += 0.5 * h;
      pose.armR += 0.5 * h;
      pose.earL = pose.earR = mix(pose.earL, 0.9, h);
      pose.stretch += 0.25 * h;
      pose.lean += 0.12 * h;
    }
    if (this.air > 0) {
      const a = this.air;
      const strain = Math.sin(time * 46) * 0.03 * smooth(0.6, 1, a);
      const bob = smooth(0.7, 1, a);
      pose.fat += a * 1.3 + strain;
      pose.size += a * 0.15 + strain;
      pose.float = bob * (0.42 + Math.sin(time * 2.2) * 0.08);
      pose.tilt = Math.sin(time * 1.7) * 0.16 * bob;
      pose.armL = 0.5 * a + Math.sin(time * 17) * 0.35 * bob;
      pose.armR = 0.5 * a - Math.sin(time * 17) * 0.35 * bob;
      pose.earL = pose.earR = 0.2 + a * 0.7;
      Object.assign(face, { open: 1.1, squint: 0, browUp: a, smile: 0, mouth: 0.06 + 0.1 * a, wide: mix(0.09, 0.045, a), pupil: mix(0.55, 0.34, a) });
    }
    if (this.pull !== 0) {
      pose.stretch += this.pull;
      pose.tilt += this.pullSide * 0.5;
      face.browUp = 1;
      face.open = 1.05;
      face.mouth = clamp(Math.abs(this.pull) * 0.5, 0, 0.5);
      face.wide = 0.07;
      face.pupil = 0.4;
      pose.earL = pose.earR = clamp(this.pull, -1, 1);
    }

    // Off the ground: a moment of doubt, and then it is the best thing ever.
    this.walk(dt);
    rig.paddle = 0;
    if (this.falling) {
      Object.assign(face, { open: 1.12, squint: 0, slant: 0, browUp: 1, mouth: 0.55, wide: 0.11, smile: 0.8, pupil: 0.6 });
      Object.assign(pose, { stretch: 0.45, headPitch: 0.05, armL: 1.35, armR: 1.35, earL: 0.8, earR: 0.8, lean: 0, tilt: 0, hop: 0 });
      rig.paddle = Math.sin(time * 15);
    }
    if (this.carried !== null) {
      this.carried += dt;
      const fun = smooth(0.5, 1, this.carried);
      const flap = this.calm ? 0 : Math.sin(time * 19) * mix(0.4, 0.2, fun);
      Object.assign(face, {
        open: mix(1.12, 0.5, fun), squint: 0.85 * fun, slant: 0, browUp: 1, browTilt: 0, smile: fun,
        mouth: mix(0.3, 0.62, fun), wide: mix(0.06, 0.15, fun), pupil: mix(0.34, 0.66, fun),
      });
      Object.assign(pose, {
        stretch: 0.62, headUp: 0.35, headPitch: -0.05, headYaw: 0, headRoll: 0, lean: 0, tilt: 0, turn: 0, hop: 0,
        armL: 1.05 + flap, armR: 1.05 - flap, earL: 0.75, earR: 0.75, tail: Math.sin(time * 16), float: 0.35,
      });
      if (!this.calm) rig.paddle = Math.sin(time * 13);
    }

    for (const k of Object.keys(face) as (keyof Expression)[]) rig.face[k].target = face[k];
    for (const k of Object.keys(pose) as (keyof Pose)[]) rig.pose[k].target = pose[k];
    rig.whirl = whirl;
    if (eyes) {
      rig.neck.getWorldPosition(this.at);
      if (eyes[0] === 0 && eyes[1] === 0) rig.gaze.copy(this.camera);
      else rig.gaze.set(this.at.x + eyes[0], this.at.y + 0.3 + eyes[1], this.at.z + 4);
    }
    rig.ruffle += (ruffle - rig.ruffle) * clamp(dt * 14);
    this.blink(dt);
  }

  /** Legs. They finish the step they are on, however suddenly it stops. */
  private walk(dt: number): void {
    const { gait } = this.rig;
    const going = this.walking && !this.calm;
    if (going && gait.amount < 0.02) gait.phase = 0;
    gait.amount += ((going ? mix(0.55, 1, this.effort) : 0) - gait.amount) * (1 - Math.exp(-dt * (going ? 12 : 9)));
    if (gait.amount < 0.005) gait.amount = 0;
    if (!going) return;
    const before = Math.floor(gait.phase / Math.PI);
    gait.phase += dt * this.stride;
    if (Math.floor(gait.phase / Math.PI) !== before) this.onStep();
  }

  /** Eyes go first, the head follows, and the pointer is only sometimes interesting. */
  private watch(dt: number, pose: Pose): void {
    const { rig } = this;
    rig.neck.getWorldPosition(this.at);
    if (this.eyesOnYou) this.glance.copy(this.camera);
    else if (this.interest) this.glance.copy(this.interest);
    else if (this.time > this.nextGlance) {
      const you = Math.random() < (this.mood === "asking" ? 0.9 : 0.55);
      if (you) this.glance.copy(this.camera);
      else this.glance.set(this.at.x + (Math.random() - 0.5) * 7, this.at.y + (Math.random() - 0.35) * 2.6, this.at.z + 4);
      this.nextGlance = this.time + 1.2 + Math.random() * 3.4;
    }
    const quick = 1 - Math.exp(-dt * 11);
    rig.gaze.lerp(this.glance, this.calm ? 1 : quick);
    if (this.mood === "breathe" || this.mood === "away" || this.mood === "asleep") return;
    this.facing.subVectors(this.glance, this.at);
    const yaw = Math.atan2(this.facing.x, this.facing.z) - (rig.rotation.y - rig.whirl);
    const pitch = Math.atan2(this.facing.y - 0.35, Math.hypot(this.facing.x, this.facing.z));
    const keen = this.interest ? 0.62 : 0.4;
    pose.headYaw += clamp(yaw * keen, -0.62, 0.62);
    pose.headPitch += clamp(-pitch * keen * 0.8, -0.32, 0.32);
    pose.turn += clamp(yaw * 0.12, -0.2, 0.2);
  }

  private blink(dt: number): void {
    const { rig } = this;
    if (this.blinkAt < 0) {
      this.nextBlink -= dt;
      if (this.nextBlink <= 0) {
        this.blinkAt = 0;
        // Tired eyes blink slowly, and more often.
        this.nextBlink = Math.random() < 0.16 ? 0.14 : 1.8 + Math.random() * 3.6 * (0.5 + this.energy * 0.5);
      }
      rig.blink.l = rig.blink.r = 1;
      return;
    }
    const slow = this.mood === "focus" ? mix(2.6, 1, clamp(this.energy * 1.6)) : 1;
    this.blinkAt += dt / slow;
    const t = this.blinkAt;
    const shut = t < 0.07 ? t / 0.07 : t < 0.1 ? 1 : 1 - (t - 0.1) / 0.13;
    rig.blink.l = rig.blink.r = 1 - clamp(shut);
    if (t > 0.23) this.blinkAt = -1;
  }
}
