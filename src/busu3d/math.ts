/** Small, allocation-light maths shared by the whole 3D side. */

export type V3 = [number, number, number];

export const clamp = (v: number, lo = 0, hi = 1) => Math.min(Math.max(v, lo), hi);
export const mix = (a: number, b: number, t: number) => a + (b - a) * t;
export const smooth = (lo: number, hi: number, v: number) => {
  const t = clamp((v - lo) / (hi - lo));
  return t * t * (3 - 2 * t);
};
/** A bump of height 1 at zero that has all but gone by 2. */
export const bell = (v: number) => Math.exp(-v * v);

/** Repeatable random numbers, so Busu Busu has the same coat every launch. */
export function seeded(seed: number): () => number {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** A damped spring that stays stable whatever the frame rate. */
export class Spring {
  value: number;
  target: number;
  velocity = 0;

  constructor(value = 0, public stiffness = 120, public damping = 14) {
    this.value = value;
    this.target = value;
  }

  step(dt: number): number {
    const steps = Math.max(1, Math.ceil(dt / 0.008));
    const h = dt / steps;
    for (let i = 0; i < steps; i++) {
      this.velocity += ((this.target - this.value) * this.stiffness - this.velocity * this.damping) * h;
      this.value += this.velocity * h;
    }
    return this.value;
  }

  kick(velocity: number): void {
    this.velocity += velocity;
  }

  snap(value = this.target): void {
    this.value = this.target = value;
    this.velocity = 0;
  }
}
