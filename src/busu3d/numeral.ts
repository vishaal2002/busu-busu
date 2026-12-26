import { BufferAttribute, BufferGeometry, Group, Mesh, Vector3, type InstancedBufferGeometry } from "three";
import { coatGeometry, emptyCoat, furUniforms, gatherLocks, newHair, plant, skinMaterial, strandMaterial, type FurUniforms } from "./fur";
import type { Light } from "./light";
import { clamp, seeded, Spring, type V3 } from "./math";

const W = 170;
const H = 190;
/** World height of a digit. */
export const DIGIT_HEIGHT = 2.5;
const UNIT = DIGIT_HEIGHT / 142;
const PUFF = 0.24;

interface Digit {
  hair: InstancedBufferGeometry;
  skin: BufferGeometry;
  /** Width in world units, so digits can sit snugly side by side. */
  width: number;
}

/** How far every pixel is from the edge of the glyph, by two chamfer passes. */
function distances(inside: Uint8Array): Float32Array {
  const d = new Float32Array(W * H);
  for (let i = 0; i < d.length; i++) d[i] = inside[i] ? 1e4 : 0;
  const relax = (i: number, j: number, cost: number) => {
    if (d[j] + cost < d[i]) d[i] = d[j] + cost;
  };
  for (let y = 1; y < H - 1; y++) for (let x = 1; x < W - 1; x++) {
    const i = y * W + x;
    relax(i, i - 1, 1); relax(i, i - W, 1); relax(i, i - W - 1, 1.414); relax(i, i - W + 1, 1.414);
  }
  for (let y = H - 2; y > 0; y--) for (let x = W - 2; x > 0; x--) {
    const i = y * W + x;
    relax(i, i + 1, 1); relax(i, i + W, 1); relax(i, i + W + 1, 1.414); relax(i, i + W - 1, 1.414);
  }
  return d;
}

/** Tuft a digit: read the glyph's shape, pillow it out, and plant hair on it. */
function tuft(char: string, font: string, density: number): Digit {
  const canvas = document.createElement("canvas");
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext("2d", { willReadFrequently: true });
  if (!ctx) throw new Error("no 2d canvas");
  ctx.font = font;
  ctx.textAlign = "center";
  ctx.textBaseline = "alphabetic";
  ctx.fillText(char, W / 2, H - 24);
  const pixels = ctx.getImageData(0, 0, W, H).data;
  const inside = new Uint8Array(W * H);
  let lo = W;
  let hi = 0;
  const spots: number[] = [];
  for (let i = 0; i < inside.length; i++) {
    if (pixels[i * 4 + 3] < 128) continue;
    inside[i] = 1;
    const x = i % W;
    lo = Math.min(lo, x);
    hi = Math.max(hi, x);
    spots.push(i);
  }
  const dist = distances(inside);
  const deep = 17;
  const height = (x: number, y: number): number => {
    const xi = clamp(x, 0, W - 2), yi = clamp(y, 0, H - 2);
    const x0 = Math.floor(xi), y0 = Math.floor(yi), fx = xi - x0, fy = yi - y0;
    const i = y0 * W + x0;
    const d = (dist[i] * (1 - fx) + dist[i + 1] * fx) * (1 - fy) + (dist[i + W] * (1 - fx) + dist[i + W + 1] * fx) * fy;
    const t = clamp(d / deep);
    return PUFF * Math.sqrt(1 - (1 - t) * (1 - t));
  };
  const place = (x: number, y: number, p: V3, n: V3) => {
    const z = height(x, y);
    const e = 1.4;
    const dx = (height(x + e, y) - height(x - e, y)) / (2 * e * UNIT);
    const dy = (height(x, y + e) - height(x, y - e)) / (2 * e * UNIT);
    const l = Math.hypot(dx, dy, 1);
    p[0] = (x - (lo + hi) / 2) * UNIT;
    p[1] = (H - 24 - y) * UNIT;
    p[2] = z;
    n[0] = -dx / l;
    n[1] = dy / l;
    n[2] = 1 / l;
  };

  const rand = seeded(char.charCodeAt(0) * 97);
  const count = Math.round(spots.length * 1.5 * density);
  const coat = emptyCoat(count);
  const clumps = new Float32Array(count);
  const hair = newHair();
  hair.color.setRGB(1, 1, 1);
  const p: V3 = [0, 0, 0];
  const n: V3 = [0, 0, 0];
  for (let i = 0; i < count; i++) {
    const spot = spots[Math.floor(rand() * spots.length)];
    place((spot % W) + rand() - 0.5, Math.floor(spot / W) + rand() - 0.5, p, n);
    hair.length = 0.13 * (0.7 + 0.6 * rand());
    hair.width = 0.0105 / Math.sqrt(density);
    hair.comb = [(rand() - 0.5) * 0.5, -0.45 + (rand() - 0.5) * 0.5, 0.05];
    hair.clump = 0.35 + 0.3 * rand();
    hair.curl = 0.02;
    plant(coat, clumps, i, p, n, hair, rand);
  }
  gatherLocks(coat, clumps, Math.round(count / 34), rand);

  const step = 3;
  const positions: number[] = [];
  const normals: number[] = [];
  const colors: number[] = [];
  const index: number[] = [];
  const seen = new Map<number, number>();
  const vertex = (x: number, y: number) => {
    const key = y * 1000 + x;
    const known = seen.get(key);
    if (known !== undefined) return known;
    place(x, y, p, n);
    positions.push(p[0], p[1], p[2] - 0.02);
    normals.push(n[0], n[1], n[2]);
    colors.push(1, 1, 1);
    const id = seen.size;
    seen.set(key, id);
    return id;
  };
  for (let y = 0; y < H - step; y += step) for (let x = 0; x < W - step; x += step) {
    if (!inside[y * W + x] || !inside[y * W + x + step] || !inside[(y + step) * W + x] || !inside[(y + step) * W + x + step]) continue;
    const a = vertex(x, y), b = vertex(x + step, y), c = vertex(x, y + step), d = vertex(x + step, y + step);
    index.push(a, c, b, b, c, d);
  }
  const skin = new BufferGeometry();
  skin.setAttribute("position", new BufferAttribute(new Float32Array(positions), 3));
  skin.setAttribute("normal", new BufferAttribute(new Float32Array(normals), 3));
  skin.setAttribute("aColor", new BufferAttribute(new Float32Array(colors), 3));
  skin.setIndex(index);
  return { hair: coatGeometry(coat, 3), skin, width: (hi - lo) * UNIT };
}

interface Slot {
  group: Group;
  fur: FurUniforms;
  hair: Mesh;
  skin: Mesh;
  char: string;
  next: string;
  grow: Spring;
  wobble: Spring;
}

/** The time left, as something you could bury your face in. */
export class Numeral extends Group {
  private readonly digits = new Map<string, Digit>();
  private readonly slots: Slot[];
  private readonly touch = new Vector3();
  /** 1 fluffed up, 0 lying flat. */
  readonly fluff = new Spring(1, 60, 9);
  width = 0;

  constructor(private readonly light: Light, private readonly font: string, private readonly density = 1) {
    super();
    this.slots = [0, 1].map(() => {
      const fur = furUniforms(light);
      fur.uSheen.value = 0.12;
      const hair = new Mesh(new BufferGeometry(), strandMaterial(fur));
      const skin = new Mesh(new BufferGeometry(), skinMaterial(fur));
      hair.frustumCulled = skin.frustumCulled = false;
      const group = new Group();
      group.add(skin, hair);
      group.visible = false;
      this.add(group);
      return { group, fur, hair, skin, char: "", next: "", grow: new Spring(0, 130, 13), wobble: new Spring(0, 160, 7) };
    });
  }

  private digit(char: string): Digit {
    let d = this.digits.get(char);
    if (!d) {
      d = tuft(char, this.font, this.density);
      this.digits.set(char, d);
    }
    return d;
  }

  /** Tuft digits ahead of time, one per call, so nothing hitches later. */
  warm(): boolean {
    for (const c of "0123456789") {
      if (this.digits.has(c)) continue;
      this.digit(c);
      return true;
    }
    return false;
  }

  show(value: number, instant = false): void {
    const text = String(clamp(Math.round(value), 0, 99));
    const chars = text.length === 1 ? ["", text] : [text[0], text[1]];
    this.slots.forEach((slot, i) => {
      if (slot.next === chars[i]) return;
      const old = Number(slot.next);
      slot.next = chars[i];
      if (chars[i] === slot.char) {
        // Turned back before the wool was cut: let it grow again.
        slot.grow.target = 1;
      } else if (instant || slot.char === "") {
        this.swap(slot);
        if (instant && slot.char) slot.grow.snap(1);
      } else {
        slot.grow.target = 0.3;
        slot.wobble.kick(Number(chars[i]) > old ? 2.4 : -2.4);
      }
    });
    this.arrange();
  }

  private swap(slot: Slot): void {
    slot.char = slot.next;
    slot.group.visible = slot.char !== "";
    if (slot.char) {
      const d = this.digit(slot.char);
      slot.hair.geometry = d.hair;
      slot.skin.geometry = d.skin;
    }
    slot.grow.target = 1;
    this.arrange();
  }

  /** Digits lean on each other, whatever their widths. */
  private arrange(): void {
    const gap = 0.06;
    const widths = this.slots.map((s) => (s.char ? this.digit(s.char).width : 0));
    this.width = widths[0] + widths[1] + (widths[0] && widths[1] ? gap : 0);
    let x = -this.width / 2;
    this.slots.forEach((slot, i) => {
      if (!slot.char) return;
      slot.group.position.x = x + widths[i] / 2;
      x += widths[i] + gap;
    });
  }

  /** A hand on the wool, in world space. Strength 0 means no hand. */
  stroke(at: Vector3, move: Vector3, strength: number): void {
    for (const slot of this.slots) {
      this.touch.copy(at);
      slot.group.worldToLocal(this.touch);
      slot.fur.uTouch.value.set(this.touch.x, this.touch.y, this.touch.z, strength > 0.01 ? 0.36 : 0);
      slot.fur.uStroke.value.set(move.x, move.y, move.z * 0.3, strength);
    }
  }

  /** Somebody sneezed. */
  gust(power: number): void {
    this.wind.kick(-power * 17);
    this.slots.forEach((slot, i) => slot.wobble.kick(power * (i === 0 ? 2.2 : 3)));
  }
  private readonly wind = new Spring(0, 60, 5);

  update(dt: number): void {
    this.wind.step(dt);
    this.fluff.step(dt);
    for (const slot of this.slots) {
      if (slot.next !== slot.char && slot.grow.value < 0.42) this.swap(slot);
      slot.grow.step(dt);
      slot.wobble.step(dt);
      const droop = 1 - this.fluff.value;
      slot.fur.uGrow.value = Math.max(slot.grow.value, 0.02) * (1 - droop * 0.25);
      slot.fur.uForce.value.set(slot.wobble.value * 0.5 + this.wind.value, -0.15 - droop * 0.9, 0);
      slot.fur.uWind.value = 0.05;
      slot.group.rotation.z = slot.wobble.value * 0.05;
    }
  }

  tint(r: number, g: number, b: number): void {
    for (const slot of this.slots) slot.fur.uTint.value.setRGB(r, g, b);
  }

  dispose(): void {
    for (const d of this.digits.values()) {
      d.hair.dispose();
      d.skin.dispose();
    }
  }
}

interface Letter {
  group: Group;
  grow: Spring;
  fur: FurUniforms;
  width: number;
  wobble: Spring;
}

/** Its name, one half on either side of it, or both halves piled up on its head. */
export class Sign extends Group {
  private readonly halves: Letter[][];
  private readonly shapes = new Map<string, Digit>();
  private readonly wind = new Spring(0, 60, 5);
  private size = 1;
  private shown = 0;
  private since = 0;

  constructor(light: Light, font: string, text: string, density = 1) {
    super();
    this.halves = text.split(" ").map((word) => [...word].map((char) => {
      let shape = this.shapes.get(char);
      if (!shape) this.shapes.set(char, (shape = tuft(char, font, density)));
      const fur = furUniforms(light);
      fur.uSheen.value = 0.12;
      fur.uWind.value = 0.05;
      const hair = new Mesh(shape.hair, strandMaterial(fur));
      const skin = new Mesh(shape.skin, skinMaterial(fur));
      hair.frustumCulled = skin.frustumCulled = false;
      const group = new Group();
      group.add(skin, hair);
      this.add(group);
      return { group, fur, width: shape.width, grow: new Spring(0, 110, 12), wobble: new Spring(0, 160, 7) };
    }));
    this.fit(5, false);
  }

  fit(half: number, stacked: boolean): void {
    const gap = 0.1;
    const longest = Math.max(...this.halves.map((word) => word.reduce((w, l) => w + l.width + gap, -gap)));
    const middle = stacked ? 0 : 1.28;
    const size = (this.size = Math.min((stacked ? half * 2 : half - middle) / longest, 1.15));
    this.halves.forEach((word, row) => {
      let x = stacked ? (-longest * size) / 2 : row === 0 ? -middle - longest * size : middle;
      for (const { group, width } of word) {
        group.position.set(x + (width * size) / 2, stacked ? 2.32 + (row === 0 ? 1.66 * size : 0) : 0, stacked ? -0.45 : -1);
        x += (width + gap) * size;
      }
    });
  }

  /** Somebody sneezed. */
  gust(power: number): void {
    this.wind.kick(-power * 17);
    this.halves.flat().forEach((l, i) => l.wobble.kick(power * (2 + (i % 3))));
  }

  /** 1 there, 0 gone. One letter after another. */
  show(shown: number): void {
    if (shown === this.shown) return;
    this.shown = shown;
    this.since = 0;
  }

  snap(shown: number): void {
    this.shown = shown;
    for (const l of this.halves.flat()) l.grow.snap(shown);
  }

  update(dt: number): void {
    this.since += dt;
    this.wind.step(dt);
    const letters = this.halves.flat();
    this.visible = this.shown > 0 || letters.some((l) => l.grow.value > 0.02);
    if (!this.visible) return;
    letters.forEach((l, i) => {
      // From the middle outwards.
      const far = Math.abs(i - (letters.length - 1) / 2);
      if (l.grow.target !== this.shown && this.since > far * 0.07) {
        l.grow.target = this.shown;
        l.wobble.kick(i % 2 ? 1.6 : -1.6);
      }
    });
    for (const { group, fur, wobble, grow } of letters) {
      group.scale.setScalar(Math.max(grow.step(dt), 0.02) * this.size);
      wobble.step(dt);
      fur.uForce.value.set(wobble.value * 0.5 + this.wind.value, -0.15, 0);
      group.rotation.z = wobble.value * 0.05;
    }
  }

  tint(r: number, g: number, b: number): void {
    for (const { fur } of this.halves.flat()) fur.uTint.value.setRGB(r, g, b);
  }

  dispose(): void {
    for (const shape of this.shapes.values()) {
      shape.hair.dispose();
      shape.skin.dispose();
    }
  }
}
