import type { Mood } from "../src/busu3d/brain";
import type { View } from "../src/busu3d/stage";
import type { DaySignal } from "../src/state/store";

export type SceneId = "hello" | "tired" | "visit" | "worry" | "manners" | "download" | "coffee";

interface Scene {
  id: SceneId;
  paint: DaySignal;
  props: "sign" | "number" | null;
  mood: Mood;
  energy: number;
  /** Where to look from in a wide window. */
  wide: View;
  /** What has to fit between the words in a tall one. */
  tall: Fit;
}

/** A piece of the room, in metres, and the words it goes above or below. */
export interface Fit {
  busu: number;
  near: number;
  low: number;
  high: number;
  middle?: number;
  half: number;
  /** Nothing of it may be behind these. */
  below?: string;
  above?: string;
}

/** One day with Busu Busu, from the top of the page to the bottom. The last bit is the next morning. */
export const SCENES: Scene[] = [
  {
    id: "hello", paint: "dawn", props: "sign", mood: "focus", energy: 1,
    wide: { eye: [0, 1.7, 14.4], aim: [0, 0.12, 0], busu: 0, near: 0 },
    tall: { busu: 0, near: 0, low: -0.3, high: 4.5, half: 1.98, below: ".bar", above: "h1" },
  },
  {
    id: "tired", paint: "day", props: "number", mood: "focus", energy: 1,
    wide: { eye: [0, 2, 11.4], aim: [0, 1.9, 0], busu: 1.28, near: 0 },
    tall: { busu: 1.28, near: 0, low: -0.45, high: 2.6, middle: -0.05, half: 2.5, below: ".lead" },
  },
  {
    id: "visit", paint: "dusk", props: null, mood: "asking", energy: 0.6,
    wide: { eye: [0, 1.86, 11.1], aim: [0, 1.4, 0], busu: 1.24, near: 1 },
    tall: { busu: 0, near: 1, low: -0.05, high: 2.75, half: 1.3, below: ".answers" },
  },
  {
    id: "worry", paint: "dusk", props: null, mood: "focus", energy: 0.8,
    wide: { eye: [0, 1.9, 11.6], aim: [0, 2.15, 0], busu: 0, near: 0.4 },
    tall: { busu: 0, near: 0.6, low: -0.05, high: 2.75, half: 1.3, below: ".worry" },
  },
  {
    id: "manners", paint: "night", props: null, mood: "asleep", energy: 0.05,
    wide: { eye: [0, 1.9, 12.4], aim: [0, 1.5, 0], busu: 2.5, near: 0 },
    tall: { busu: 0, near: 0, low: -0.35, high: 2.1, half: 1.35, below: "dl" },
  },
  {
    id: "download", paint: "night", props: null, mood: "focus", energy: 0.9,
    wide: { eye: [0, 1.8, 10.8], aim: [0, 1.3, 0], busu: -1.75, near: 0 },
    tall: { busu: 0, near: 0, low: -0.35, high: 2.6, half: 1.4, below: "h2", above: ".card" },
  },
  {
    id: "coffee", paint: "dawn", props: null, mood: "asking", energy: 1,
    wide: { eye: [0, 2.2, 11.9], aim: [0, 2.4, 0], busu: 0, near: 0.9 },
    tall: { busu: 0, near: 0.9, low: 0.75, high: 2.7, half: 1.4, below: ".pill" },
  },
];

export const paintOf = (id: SceneId): DaySignal => SCENES.find((s) => s.id === id)?.paint ?? "day";
