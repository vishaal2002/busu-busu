import { Color } from "three";
import type { Groom, PartSpec, Surface } from "./fur";
import { bell, clamp, mix, smooth, type V3 } from "./math";

/** Everything that makes one creature different from another. */
export interface Design {
  coat: string;
  shade: string;
  face: string;
  dip: string;
  inner: string;
  blush: string;
  nose: string;
  line: string;
  lash: string;
  irisDeep: string;
  irisLight: string;
  fluff: number;
  head: V3;
  eye: { r: number; x: number; y: number };
  ear: { length: number; width: number; out: number; droop: number; x: number };
  tuft: number;
  curl: number;
  sheen: number;
}

export interface Anatomy {
  head: PartSpec;
  body: PartSpec;
  ear: (side: number) => PartSpec;
  arm: (side: number) => PartSpec;
  foot: (side: number) => PartSpec;
  tail: PartSpec;
  brow: (side: number) => PartSpec;
  eyeAt: (side: number) => V3;
  noseAt: V3;
  /** The skin of the face at a height and width. */
  skinAt: (x: number, y: number) => V3;
}

/** A round-ended tube standing on its base, for ears, arms and tails. */
function limb(length: number, radius: (t: number) => number, flat = 1): Surface {
  return (d, out) => {
    // Spend more of the surface on the sides than on the caps.
    const y = clamp(d[1] * 0.5 + 0.5);
    const around = Math.hypot(d[0], d[2]) || 1e-6;
    const r = radius(y);
    out[0] = (d[0] / around) * r;
    out[1] = y * length;
    out[2] = (d[2] / around) * r * flat;
  };
}
const round = (t: number) => Math.sqrt(clamp(1 - (2 * t - 1) ** 2));

/** `density` scales the number of hairs: 1 for the big window, less for the small one. */
export function anatomy(design: Design, density: number, segments: number): Anatomy {
  const c = {
    coat: new Color(design.coat),
    shade: new Color(design.shade),
    face: new Color(design.face),
    dip: new Color(design.dip),
    inner: new Color(design.inner),
    blush: new Color(design.blush),
  };
  const fluff = design.fluff;
  // Fewer hairs have to be wider ones, or the skin shows through.
  const wide = 0.0056 * Math.pow(1 / density, 0.5);
  const n = (count: number) => Math.round(count * density);

  const [hx, hy, hz] = design.head;
  const headSurface: Surface = (d, out) => {
    const cheek = 1 + 0.05 * bell((d[1] + 0.2) / 0.45);
    out[0] = d[0] * hx * cheek;
    out[1] = d[1] * hy * (d[1] > 0 ? 1.04 : 0.98);
    out[2] = d[2] * hz;
    if (d[2] > 0) {
      const g = bell(Math.hypot(d[0] / 0.42, (d[1] + 0.27) / 0.3)) * smooth(0, 0.35, d[2]);
      out[2] += 0.17 * g;
    }
  };

  const at = (x: number, y: number): V3 => {
    const d: V3 = [x / hx, y / hy, 0.8];
    const p: V3 = [0, 0, 0];
    for (let k = 0; k < 12; k++) {
      const l = Math.hypot(d[0], d[1], d[2]);
      headSurface([d[0] / l, d[1] / l, d[2] / l], p);
      d[0] = d[0] / l + (x - p[0]);
      d[1] = d[1] / l + (y - p[1]);
      d[2] /= l;
    }
    return p;
  };
  const eyeSkin = at(design.eye.x, design.eye.y);
  const eyeAt = (side: number): V3 => [eyeSkin[0] * side, eyeSkin[1], eyeSkin[2] - design.eye.r * 0.42];
  const noseAt = at(0, -0.075);
  const left = eyeAt(1);

  const headGroom: Groom = (p, d, normal, hair, rand) => {
    const ax = Math.abs(p[0]);
    const front = smooth(0.05, 0.6, d[2]);
    const ex = ax - left[0], ey = p[1] - left[1], ez = p[2] - left[2];
    const eye = Math.hypot(ex, ey, ez) / design.eye.r;
    const muzzle = front * bell(Math.hypot(p[0] / 0.4, (p[1] + 0.2) / 0.23));
    const mouth = front * bell(Math.hypot(p[0] / 0.24, (p[1] + 0.22) / 0.15));
    const crown = bell(Math.hypot(p[0] / 0.13, (p[2] - 0.1) / 0.2)) * smooth(0.55, 0.9, d[1]);
    const cheek = bell(Math.hypot((ax - hx * 0.86) / 0.26, (p[1] + 0.16) / 0.26));

    let length = fluff * (0.15 + 0.05 * rand());
    length *= mix(1, 0.32, muzzle) * mix(1, 0.42, mouth) * mix(1, 0.55, front * (1 - cheek));
    length *= 1 + 0.45 * cheek;
    length = mix(length, design.tuft * (0.6 + 0.4 * rand()), crown);
    length *= smooth(0.98, 1.6, eye) * 0.8 + 0.2;
    const nose = Math.hypot(p[0] / 0.085, (p[1] - noseAt[1]) / 0.06);
    hair.length = eye < 1.0 || nose < 1 ? 0 : length;
    hair.width = wide * mix(1, 0.62, Math.max(muzzle, mouth));

    // Hair flows out from the nose, over the crown and down the back.
    const nx = p[0], ny = p[1] - noseAt[1];
    const near = Math.hypot(nx, ny) || 1e-4;
    const flat = front * (0.5 + 0.9 * bell(near / 0.34));
    let cx = (nx / near) * flat + p[0] * 0.5, cy = (ny / near) * flat - 0.4 * (1 - front), cz = -0.4 * front;
    cy -= cheek * 0.5;
    cx += Math.sign(p[0]) * cheek * 0.5;
    if (eye < 2) {
      const away = (2 - eye) * 1.1;
      cx += Math.sign(p[0]) * (ex / design.eye.r) * away * 0.6;
      cy += (ey / design.eye.r) * away * 0.6;
    }
    cx += crown * 0.35;
    cz += crown * 0.45;
    // Keep only the part that runs along the skin.
    const dot = cx * normal[0] + cy * normal[1] + cz * normal[2];
    const loose = 0.24;
    hair.comb[0] = cx - dot * normal[0] + (rand() - 0.5) * loose;
    hair.comb[1] = cy - dot * normal[1] + (rand() - 0.5) * loose;
    hair.comb[2] = cz - dot * normal[2] + (rand() - 0.5) * loose;
    hair.curl = design.curl + crown * 0.1;
    hair.clump = mix(0.4, 0.2, front) * (0.6 + 0.8 * rand()) + crown * 0.3;

    // A pale mask around the eyes that runs into the muzzle.
    const mask = front * Math.max(smooth(2.05, 1.35, eye + (rand() - 0.5) * 0.35), smooth(0.35, 0.62, muzzle + (rand() - 0.5) * 0.12));
    hair.color.copy(c.coat).lerp(c.shade, smooth(0.1, 0.9, d[1] * 0.5 + 0.3 - d[2] * 0.35) * 0.7);
    hair.color.lerp(c.face, mask);
    hair.color.lerp(c.blush, 0.6 * front * bell(Math.hypot((ax - left[0] * 1.28) / 0.15, (p[1] - left[1] + design.eye.r * 1.35) / 0.095)));
    hair.color.lerp(c.dip, smooth(0.3, 0.6, crown));
  };

  const bodySurface: Surface = (d, out) => {
    const low = 1 + 0.2 * smooth(0.35, -0.6, d[1]);
    out[0] = d[0] * 0.44 * low;
    out[1] = d[1] * 0.52;
    out[2] = d[2] * 0.42 * low;
  };
  const bodyGroom: Groom = (p, d, normal, hair, rand) => {
    const front = smooth(0.1, 0.65, d[2]);
    const belly = front * smooth(1.0, 0.55, Math.hypot(p[0] / 0.36, (p[1] + 0.06) / 0.46) + (rand() - 0.5) * 0.12);
    hair.length = fluff * (0.16 + 0.05 * rand()) * mix(1, 0.62, belly);
    hair.width = wide * 1.05;
    const cy = -1.1;
    const dot = cy * normal[1];
    hair.comb[0] = p[0] * 0.5 - dot * normal[0] + (rand() - 0.5) * 0.3;
    hair.comb[1] = cy - dot * normal[1] + (rand() - 0.5) * 0.3;
    hair.comb[2] = -dot * normal[2] + (rand() - 0.5) * 0.3;
    hair.curl = design.curl;
    hair.clump = 0.3 + 0.25 * rand();
    hair.color.copy(c.coat).lerp(c.shade, smooth(0.2, -0.7, d[2]) * 0.7).lerp(c.face, belly);
  };

  const ear = (side: number): PartSpec => {
    const len = design.ear.length;
    const surface = limb(len, (t) => design.ear.width * Math.pow(round(t), 0.85) * mix(0.5, 1.12, smooth(0, 0.72, t)) + 0.004, 0.42);
    return {
      surface,
      count: n(9000),
      locks: 420,
      seed: 21 + side,
      segments,
      reach: len,
      groom: (p, d, normal, hair, rand) => {
        const t = clamp(p[1] / len);
        const inside = smooth(0.3, 0.75, d[2]) * smooth(0.06, 0.2, t) * smooth(0.95, 0.7, t) * smooth(0.95, 0.55, Math.abs(p[0]) / design.ear.width);
        hair.length = normal[1] < -0.35 ? 0 : fluff * mix(0.11, 0.21, smooth(0.3, 1, t)) * (0.8 + 0.4 * rand()) * mix(1, 0.4, inside);
        hair.width = wide;
        const cy = 1.25;
        const dot = cy * normal[1];
        hair.comb[0] = -dot * normal[0] + (rand() - 0.5) * 0.25;
        hair.comb[1] = cy - dot * normal[1] + (rand() - 0.5) * 0.25;
        hair.comb[2] = -dot * normal[2] + (rand() - 0.5) * 0.25;
        hair.curl = design.curl;
        hair.clump = 0.3 + 0.25 * rand();
        hair.color.copy(c.coat).lerp(c.shade, smooth(0.2, -0.6, d[2]) * 0.5).lerp(c.inner, inside);
        hair.color.lerp(c.dip, smooth(0.56, 0.74, t + (rand() - 0.5) * 0.16));
      },
    };
  };

  const arm = (side: number): PartSpec => {
    const len = 0.6;
    return {
      surface: limb(len, (t) => (0.1 + 0.06 * smooth(0.45, 0.85, t)) * Math.pow(round(t), 0.6) + 0.004, 0.92),
      count: n(4800),
      locks: 190,
      seed: 41 + side,
      segments,
      reach: len,
      groom: (p, _d, normal, hair, rand) => {
        const t = p[1] / len;
        hair.length = normal[1] < -0.35 ? 0 : fluff * mix(0.12, 0.085, smooth(0.6, 1, t)) * (0.8 + 0.4 * rand());
        hair.width = wide;
        const dot = normal[1];
        hair.comb[0] = -dot * normal[0] + (rand() - 0.5) * 0.3;
        hair.comb[1] = 1 - dot * normal[1] + (rand() - 0.5) * 0.3;
        hair.comb[2] = -dot * normal[2] + (rand() - 0.5) * 0.3;
        hair.curl = design.curl;
        hair.clump = 0.2 + 0.3 * rand();
        hair.color.copy(c.coat).lerp(c.dip, smooth(0.52, 0.72, t + (rand() - 0.5) * 0.16));
      },
    };
  };

  const foot = (side: number): PartSpec => ({
    surface: (d, out) => {
      const toe = 1 + 0.16 * smooth(-0.2, 0.9, d[2]);
      out[0] = d[0] * 0.19 * toe;
      out[1] = Math.max(d[1], -0.62) * 0.135 * toe;
      out[2] = d[2] * 0.27;
    },
    count: n(4200),
    locks: 170,
    seed: 61 + side,
    segments,
    groom: (p, d, normal, hair, rand) => {
      hair.length = d[1] < -0.55 ? 0.02 : fluff * 0.095 * (0.8 + 0.4 * rand());
      hair.width = wide;
      const dot = 0.8 * normal[2] - 0.35 * normal[1];
      hair.comb[0] = -dot * normal[0] + (rand() - 0.5) * 0.3;
      hair.comb[1] = -0.35 - dot * normal[1] + (rand() - 0.5) * 0.3;
      hair.comb[2] = 0.8 - dot * normal[2] + (rand() - 0.5) * 0.3;
      hair.curl = design.curl;
      hair.clump = 0.2 + 0.3 * rand();
      hair.color.copy(c.coat).lerp(c.dip, smooth(-0.06, 0.08, p[2] + (rand() - 0.5) * 0.08));
    },
  });

  const tailLength = 0.82;
  const tail: PartSpec = {
    surface: limb(tailLength, (t) => 0.135 * Math.pow(round(t), 0.7) * mix(0.6, 1.2, smooth(0, 0.7, t)) + 0.004),
    count: n(8600),
    locks: 300,
    seed: 81,
    segments,
    reach: tailLength,
    groom: (p, _d, normal, hair, rand) => {
      const t = p[1] / tailLength;
      hair.length = normal[1] < -0.35 ? 0 : fluff * mix(0.14, 0.32, smooth(0, 0.7, t)) * (0.75 + 0.4 * rand());
      hair.width = wide * 1.1;
      const dot = 1.05 * normal[1];
      hair.comb[0] = -dot * normal[0] + (rand() - 0.5) * 0.3;
      hair.comb[1] = 1.05 - dot * normal[1] + (rand() - 0.5) * 0.3;
      hair.comb[2] = -dot * normal[2] + (rand() - 0.5) * 0.3;
      hair.curl = design.curl;
      hair.clump = 0.3 + 0.25 * rand();
      hair.color.copy(c.coat).lerp(c.shade, 0.3).lerp(c.dip, smooth(0.5, 0.68, t + (rand() - 0.5) * 0.16));
    },
  };

  const brow = (side: number): PartSpec => ({
    surface: (d, out) => {
      out[0] = d[0] * 0.07;
      out[1] = d[1] * 0.012 - 0.03 * (d[0] * 0.85) ** 2;
      out[2] = d[2] * 0.014;
    },
    count: n(700),
    locks: 14,
    seed: 101 + side,
    segments,
    groom: (_p, d, normal, hair, rand) => {
      hair.length = 0.045 * (0.7 + 0.5 * rand());
      hair.width = wide * 0.8;
      hair.comb[0] = side * 1.5 + (rand() - 0.5) * 0.3 - normal[0] * d[0];
      hair.comb[1] = 0.35 + (rand() - 0.5) * 0.3;
      hair.comb[2] = 0;
      hair.curl = 0;
      hair.clump = 0.5;
      hair.color.copy(c.coat).lerp(c.shade, 0.5).multiplyScalar(0.72);
    },
  });

  return {
    head: { surface: headSurface, groom: headGroom, count: n(46000), locks: 1500, seed: 1, segments },
    body: { surface: bodySurface, groom: bodyGroom, count: n(24000), locks: 760, seed: 11, segments },
    ear,
    arm,
    foot,
    tail,
    brow,
    eyeAt,
    noseAt,
    skinAt: at,
  };
}
