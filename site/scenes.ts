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
  /** Where to look from. Wide windows and tall ones are different pictures. */
  wide: View;
  tall: View;
}

/** One day with Busu Busu, from the top of the page to the bottom. The last bit is the next morning. */
export const SCENES: Scene[] = [
  {
    id: "hello", paint: "dawn", props: "sign", mood: "focus", energy: 1,
    wide: { eye: [0, 1.7, 14.4], aim: [0, 0.12, 0], busu: 0, near: 0 },
    tall: { eye: [0, 2.2, 21], aim: [0, 1.1, 0], busu: 0, near: 0 },
  },
  {
    id: "tired", paint: "day", props: "number", mood: "focus", energy: 1,
    wide: { eye: [0, 2, 11.4], aim: [0, 1.9, 0], busu: 1.28, near: 0 },
    tall: { eye: [-0.05, 2, 27], aim: [-0.05, 3.1, 0], busu: 1.28, near: 0 },
  },
  {
    id: "visit", paint: "dusk", props: null, mood: "asking", energy: 0.6,
    wide: { eye: [0, 1.86, 11.1], aim: [0, 1.4, 0], busu: 1.24, near: 1 },
    tall: { eye: [0, 1.9, 16.6], aim: [0, 2.6, 0], busu: 0, near: 1 },
  },
  {
    id: "worry", paint: "dusk", props: null, mood: "focus", energy: 0.8,
    wide: { eye: [0, 1.9, 11.6], aim: [0, 2.15, 0], busu: 0, near: 0.4 },
    tall: { eye: [0, 1.9, 15.5], aim: [0, 2.45, 0], busu: 0, near: 0.6 },
  },
  {
    id: "manners", paint: "night", props: null, mood: "asleep", energy: 0.05,
    wide: { eye: [0, 1.9, 12.4], aim: [0, 1.5, 0], busu: 2.5, near: 0 },
    tall: { eye: [0, 1.9, 27], aim: [0, 5.2, 0], busu: 0, near: 0 },
  },
  {
    id: "download", paint: "night", props: null, mood: "focus", energy: 0.9,
    wide: { eye: [0, 1.8, 10.8], aim: [0, 1.3, 0], busu: -1.75, near: 0 },
    tall: { eye: [0, 1.9, 19], aim: [0, 3.1, 0], busu: 0, near: 0 },
  },
  {
    id: "coffee", paint: "dawn", props: null, mood: "asking", energy: 1,
    wide: { eye: [0, 2.2, 11.9], aim: [0, 2.4, 0], busu: 0, near: 0.9 },
    tall: { eye: [0, 2.2, 17], aim: [0, 2.5, 0], busu: 0, near: 0.9 },
  },
];

export const paintOf = (id: SceneId): DaySignal => SCENES.find((s) => s.id === id)?.paint ?? "day";
