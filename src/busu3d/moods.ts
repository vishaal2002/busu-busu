import { Color } from "three";
import type { DaySignal } from "../state/store";

/** The studio is repainted four times a day. Everything but Busu Busu is one hue. */
export interface Paint {
  paper: Color;
  pool: Color;
  wool: Color;
  rug: Color;
  key: Color;
  sky: Color;
  ground: Color;
  rim: Color;
  /** Notes: the paper, and what they are written in. */
  page: string;
  ink: string;
}

const lit = (hex: string, power = 1) => new Color(hex).multiplyScalar(power);

export const PAINTS: Record<DaySignal, Paint> = {
  dawn: {
    paper: lit("#e2788b"), pool: lit("#ffc0b4"), wool: lit("#ffd3c6"), rug: lit("#d9647c"),
    key: lit("#ffe7d6", 1.5), sky: lit("#ffc9c4", 0.72), ground: lit("#ff9d8c", 0.42), rim: lit("#fff0d8", 3.6),
    page: "#ffe1d8", ink: "#47091c",
  },
  day: {
    paper: lit("#1d9a94"), pool: lit("#6fd9c8"), wool: lit("#a4efdc"), rug: lit("#1d8f8b"),
    key: lit("#fff3e2", 1.55), sky: lit("#b8efe6", 0.68), ground: lit("#d9b48f", 0.42), rim: lit("#fff6e6", 3.6),
    page: "#d3fff2", ink: "#022725",
  },
  dusk: {
    paper: lit("#e08a1e"), pool: lit("#ffcf5c"), wool: lit("#ffe08a"), rug: lit("#cf7a1c"),
    key: lit("#ffe2b8", 1.55), sky: lit("#ffd99a", 0.62), ground: lit("#e8794a", 0.42), rim: lit("#fff1cf", 4),
    page: "#ffedbd", ink: "#3a1a02",
  },
  night: {
    paper: lit("#141f4d"), pool: lit("#33509c"), wool: lit("#7f9df0"), rug: lit("#2b449a"),
    key: lit("#ffe6cc", 1.22), sky: lit("#8aa5f5", 0.55), ground: lit("#7a6aa8", 0.45), rim: lit("#a9c4ff", 4.4),
    page: "#d6defe", ink: "#16214f",
  },
};

/** A paint part of the way between two others. Words do not blend: they change over halfway. */
export function blend(a: Paint, b: Paint, t: number): Paint {
  const between = (key: "paper" | "pool" | "wool" | "rug" | "key" | "sky" | "ground" | "rim") => a[key].clone().lerp(b[key], t);
  const words = t < 0.5 ? a : b;
  return {
    paper: between("paper"), pool: between("pool"), wool: between("wool"), rug: between("rug"),
    key: between("key"), sky: between("sky"), ground: between("ground"), rim: between("rim"),
    page: words.page, ink: words.ink,
  };
}
