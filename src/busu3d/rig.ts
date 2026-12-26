import { Color, Group, Quaternion, Vector3, type Mesh, type ShaderMaterial } from "three";
import { anatomy, type Design } from "./anatomy";
import { createMouth, createNose, Eye } from "./face";
import { FurPart } from "./fur";
import type { Light } from "./light";
import { clamp, Spring } from "./math";

/** What the face is doing. Every number is a target the muscles move towards. */
export interface Expression {
  /** 0 shut, 1 wide. */
  open: number;
  /** Lower lids pushed up by a smile. */
  squint: number;
  /** -1 worried, 1 stern. */
  slant: number;
  browUp: number;
  browTilt: number;
  smile: number;
  mouth: number;
  wide: number;
  pupil: number;
  skew: number;
}

/** How the body is held. Angles in radians. */
export interface Pose {
  headYaw: number;
  headPitch: number;
  headRoll: number;
  headUp: number;
  lean: number;
  tilt: number;
  turn: number;
  /** Positive is stretched tall, negative is squashed flat. */
  stretch: number;
  hop: number;
  /** 0 hangs at the side, 1 straight out, 2 straight up. */
  armL: number;
  armR: number;
  /** Swings the arms forward, across the belly. */
  reachL: number;
  reachR: number;
  /** 1 pricked up, 0 at rest, -1 hanging. */
  earL: number;
  earR: number;
  tail: number;
  /** All of Busu Busu at once: 0 is its usual size, 0.5 is half as big again. */
  size: number;
  /** 0 trim, 1 as round as a balloon. */
  fat: number;
  /** Metres off the floor, feet and all. */
  float: number;
  /** Metres to the side of where it lives. */
  slide: number;
}

const FACE: Expression = { open: 0.9, squint: 0, slant: 0, browUp: 0, browTilt: 0, smile: 0.55, mouth: 0, wide: 0.12, pupil: 0.5, skew: 0 };
const POSE: Pose = {
  headYaw: 0, headPitch: 0, headRoll: 0, headUp: 0, lean: 0, tilt: 0, turn: 0, stretch: 0, hop: 0,
  armL: 0, armR: 0, reachL: 0, reachR: 0, earL: 0, earR: 0, tail: 0, size: 0, fat: 0, float: 0, slide: 0,
};

type Springs<T> = { [K in keyof T]: Spring };
function springs<T extends object>(from: T, tune: (key: keyof T) => [number, number]): Springs<T> {
  const out = {} as Springs<T>;
  for (const key of Object.keys(from) as (keyof T)[]) {
    const [stiffness, damping] = tune(key);
    out[key] = new Spring(from[key] as number, stiffness, damping);
  }
  return out;
}

const HEAD_AT = new Vector3(0, 1.36, 0.05);
const BODY_AT = new Vector3(0, 0.58, 0);

/** Remembers where a part was, so its hair can trail behind it. */
interface Drag {
  part: FurPart;
  last: Vector3;
  lag: Vector3;
  speed: Vector3;
  weight: number;
}

/** Busu Busu itself: body parts, muscles, and the physics of everything floppy. */
export class Rig extends Group {
  readonly design: Design;
  readonly face = springs(FACE, (k) => (k === "open" ? [900, 48] : k === "pupil" ? [40, 11] : [210, 21]));
  readonly pose = springs(POSE, (k) => (k === "size" ? [84, 8.5] : k === "fat" ? [110, 9] : k === "float" ? [34, 7] : k === "slide" ? [60, 13] : k === "hop" ? [420, 24] : k === "stretch" ? [260, 13] : k.startsWith("ear") ? [90, 8] : k === "tail" ? [60, 7] : [95, 14]));
  /** Multiplies the opening of each eye: blinks and winks. */
  readonly blink = { l: 1, r: 1 };
  readonly gaze = new Vector3(0, 1.4, 6);
  breath = 0;
  /** 0 calm air, 1 a good shake. */
  ruffle = 0;
  /** How much of its own speed the hair feels: less when all of Busu Busu is travelling. */
  drag = 1;
  /** Extra turn of the whole body, for twirls. Radians. */
  whirl = 0;
  /** -1..1, one foot forward and the other back, when there is no floor. */
  paddle = 0;
  /**
   * Walking. Every half turn of the phase is one step: the foot that lifts
   * swings through and lands in front, while the other rolls from heel to toe.
   * `rise` is how high that takes the body, for shadows.
   */
  readonly gait = { phase: 0, amount: 0, rise: 0 };
  /** A hand on an ear: x is sideways, y is along it. They spring back. */
  readonly tugs = [0, 1].map(() => ({ x: new Spring(0, 130, 6), y: new Spring(0, 160, 7) }));

  readonly hips = new Group();
  readonly body: FurPart;
  readonly neck = new Group();
  readonly head: FurPart;
  readonly ears: [FurPart, FurPart];
  readonly arms: [FurPart, FurPart];
  readonly feet: [FurPart, FurPart];
  readonly brows: [FurPart, FurPart];
  readonly tail: FurPart;
  readonly eyes: [Eye, Eye];
  readonly nose: Mesh;
  readonly mouth: ReturnType<typeof createMouth>;

  private readonly parts: FurPart[];
  private readonly drags: Drag[];
  private readonly earSwing = [new Spring(0, 70, 5.5), new Spring(0, 70, 5.5)];
  private readonly earTip = [new Spring(0, 60, 5), new Spring(0, 60, 5)];
  private readonly tailSwing = new Spring(0, 50, 5);
  private readonly headLast = new Vector3();
  private readonly headSpeed = new Vector3();
  private readonly v = new Vector3();
  private readonly w = new Vector3();
  private readonly q = new Quaternion();
  private started = false;

  constructor(design: Design, private readonly light: Light, density = 1, segments = 5) {
    super();
    this.design = design;
    const plan = anatomy(design, density, segments);
    this.body = new FurPart(plan.body, light);
    this.head = new FurPart(plan.head, light);
    this.ears = [new FurPart(plan.ear(-1), light), new FurPart(plan.ear(1), light)];
    this.arms = [new FurPart(plan.arm(-1), light), new FurPart(plan.arm(1), light)];
    this.feet = [new FurPart(plan.foot(-1), light), new FurPart(plan.foot(1), light)];
    this.brows = [new FurPart(plan.brow(-1), light), new FurPart(plan.brow(1), light)];
    this.tail = new FurPart(plan.tail, light);

    const look = {
      deep: new Color(design.irisDeep),
      light: new Color(design.irisLight),
      white: new Color("#fff7f0"),
      fur: new Color(design.face).lerp(new Color(design.coat), 0.22),
      lash: new Color(design.lash),
    };
    this.eyes = [new Eye(design.eye.r, -1, look, light, density), new Eye(design.eye.r, 1, look, light, density)];
    this.nose = createNose(new Color(design.nose), light);
    this.mouth = createMouth(plan.head.surface, -0.215, 0.034, new Color(design.line), light);

    this.add(this.hips, ...this.feet);
    this.hips.add(this.body, this.neck, ...this.arms, this.tail);
    this.neck.add(this.head);
    this.head.add(...this.ears, ...this.brows, this.nose, this.mouth.mesh);
    [-1, 1].forEach((side, i) => {
      const eye = this.eyes[i];
      eye.ball.position.set(...plan.eyeAt(side));
      eye.ball.rotation.y = side * 0.2;
      eye.ball.scale.y = 1.08;
      this.head.add(eye.ball);
      const browX = design.eye.x * 1.02;
      this.brows[i].position.set(side * browX, 0, plan.skinAt(browX, design.eye.y + design.eye.r * 1.4)[2] + 0.055);
      this.brows[i].rotation.y = side * 0.35;
      this.feet[i].position.set(side * 0.25, 0.1, 0.14);
      this.feet[i].rotation.y = side * 0.28;
      this.arms[i].position.set(side * 0.37, 0.9, 0.1);
      this.ears[i].position.set(side * design.ear.x, design.head[1] * 0.66, -0.04);
    });
    this.nose.position.set(plan.noseAt[0], plan.noseAt[1], plan.noseAt[2] + 0.012);
    this.nose.scale.set(0.088, 0.058, 0.055);
    this.tail.position.set(0, 0.3, -0.36);

    // Which soft shadows belong to which part, so nothing shades itself.
    const own: [FurPart, number, number][] = [
      [this.head, 0, 2], [this.body, 2, 3], [this.ears[0], 3, 5], [this.ears[1], 5, 7],
      [this.arms[0], 7, 8], [this.arms[1], 8, 9], [this.feet[0], 9, 10], [this.feet[1], 10, 11],
      [this.tail, 11, 13], [this.brows[0], 0, 2], [this.brows[1], 0, 2],
    ];
    for (const [part, a, b] of own) {
      part.fur.uSelf.value.set(a, b);
      part.fur.uSheen.value = design.sheen;
    }
    this.parts = own.map(([p]) => p);
    this.drags = this.parts.map((part) => ({
      part, last: new Vector3(), lag: new Vector3(), speed: new Vector3(), weight: part === this.brows[0] || part === this.brows[1] ? 0.2 : 1,
    }));
    this.update(0);
  }

  /** Jump straight to the current targets. */
  settle(): void {
    for (const s of Object.values(this.face)) s.snap();
    for (const s of Object.values(this.pose)) s.snap();
    this.started = false;
    this.update(0);
  }

  update(dt: number): void {
    const { face, pose, design } = this;
    if (dt > 0) {
      for (const s of Object.values(face)) s.step(dt);
      for (const s of Object.values(pose)) s.step(dt);
    }
    const p = (k: keyof Pose) => pose[k].value;

    const fat = Math.max(p("fat"), -0.12);
    this.scale.setScalar(Math.max(1 + p("size"), 0.4));
    const { gait } = this;
    const go = gait.amount;
    const s = Math.sin(gait.phase);
    const c = Math.cos(gait.phase);
    const air = Math.abs(s);
    gait.rise = go * air * 0.13;
    const squash = p("stretch") + (air - 0.5) * 0.3 * go;
    const tall = 1 + squash * 0.22;
    const broad = 1 / Math.sqrt(Math.max(tall, 0.4));
    // Weight goes over the foot that is on the floor.
    this.hips.position.set(s * 0.05 * go, Math.max(p("hop"), 0) + gait.rise, 0);
    this.hips.scale.set(broad, tall, broad);
    this.hips.rotation.set(p("lean") * 0.5, p("turn") + c * 0.17 * go, p("tilt") * 0.5 - s * 0.075 * go);
    const b = this.breath;
    this.body.position.copy(BODY_AT);
    this.body.position.y += fat * 0.1;
    this.body.scale.set((1 + b * 0.022) * (1 + fat * 0.56), (1 + b * 0.012) * (1 + fat * 0.3), (1 + b * 0.05) * (1 + fat * 0.6));
    this.neck.position.set(HEAD_AT.x, HEAD_AT.y + fat * 0.2 + p("headUp") * 0.12 + b * 0.016 - 0.3, HEAD_AT.z);
    // The head stays on you while the shoulders swing.
    this.neck.rotation.set(p("headPitch") + p("lean") * 0.3 - (air - 0.6) * 0.09 * go, p("headYaw") - c * 0.13 * go, p("headRoll") + p("tilt") * 0.2 + s * 0.05 * go, "YXZ");
    this.head.position.y = 0.3;
    // Feet stay planted while the hips move, until the whole body leaves the floor.
    const dangle = clamp(p("float") * 2.4, 0, 0.8);
    this.feet.forEach((foot, i) => {
      const step = (i === 0 ? -1 : 1) * this.paddle;
      const swing = Math.max(i === 0 ? s : -s, 0) * go;
      const roll = (i === 0 ? c : -c) * go;
      foot.position.set(
        (i === 0 ? -1 : 1) * (0.25 + fat * 0.08),
        0.1 + Math.max(p("hop"), 0) * 0.92 + Math.max(step, 0) * 0.07 + gait.rise * 0.3 + swing * 0.2,
        0.14 + fat * 0.16 + step * 0.1 - roll * 0.2,
      );
      foot.rotation.x = dangle - step * 0.5 + roll * 0.6;
    });

    this.arms.forEach((arm, i) => {
      const side = i === 0 ? -1 : 1;
      const raise = (i === 0 ? p("armL") : p("armR")) + fat * 0.35;
      arm.position.set(side * (0.37 + fat * 0.27), 0.9 + fat * 0.1, 0.1);
      const reach = (i === 0 ? p("reachL") : p("reachR")) + (i === 0 ? c : -c) * 0.55 * go;
      arm.rotation.set(-reach * 1.35, 0, -side * (Math.PI - 0.55 - raise * 1.3), "XZY");
      arm.fur.uBend.value.set(-side * (0.25 + raise * 0.2), reach * 0.7);
    });

    // Ears and tail are thrown about by whatever the head just did.
    this.neck.getWorldPosition(this.v);
    this.v.y += 0.4;
    if (dt > 0 && this.started) {
      this.w.subVectors(this.v, this.headLast).divideScalar(dt);
      this.headSpeed.lerp(this.w, clamp(dt * 20));
    } else this.headSpeed.set(0, 0, 0);
    this.headLast.copy(this.v);
    const spin = pose.headYaw.velocity;
    const roll = pose.headRoll.velocity;
    this.ears.forEach((ear, i) => {
      const side = i === 0 ? -1 : 1;
      const mood = i === 0 ? p("earL") : p("earR");
      const out = design.ear.out - mood * 0.38;
      const swing = this.earSwing[i];
      const tip = this.earTip[i];
      swing.target = clamp(-this.headSpeed.y * 0.32 * side - this.headSpeed.x * 0.4 + roll * 0.1, -1.4, 1.4);
      tip.target = clamp(-this.headSpeed.z * 0.3 + spin * side * 0.12, -1, 1);
      swing.step(dt);
      tip.step(dt);
      const tug = this.tugs[i];
      const tugX = tug.x.step(dt);
      const tugY = tug.y.step(dt);
      ear.rotation.set(-0.12 - Math.max(-mood, 0) * 0.1, side * 0.35, -side * out - tugX * 0.7, "ZYX");
      ear.scale.set(1 - tugY * 0.14, 1 + tugY * 0.5, 1 - tugY * 0.14);
      const droop = design.ear.droop - mood * 1.25;
      ear.fur.uBend.value.set(side * droop * (1 - clamp(Math.abs(tugY)) * 0.6) + swing.value + tugX * 0.8, 0.35 + tip.value);
    });
    this.tailSwing.target = p("tail");
    this.tailSwing.step(dt);
    this.tail.position.z = -0.36 - fat * 0.28;
    this.tail.rotation.set(-1.15, 0, this.tailSwing.value * 0.75, "ZXY");
    this.tail.fur.uBend.value.set(-this.tailSwing.value * 0.8, 1.35);

    const f = (k: keyof Expression) => face[k].value;
    this.eyes.forEach((eye, i) => {
      const side = i === 0 ? -1 : 1;
      const lid = (i === 0 ? this.blink.l : this.blink.r) * clamp(f("open"), 0, 1.15);
      const squint = f("squint");
      const u = eye.uniforms;
      // Shut lids meet low when sleepy and high when smiling.
      const meet = -0.34 + squint * 0.42;
      const shut = 1 - clamp(lid);
      u.uLids.value.set(
        meet + (lid * (0.98 - meet)),
        -0.42 * lid + shut * (0.3 - squint * 0.95),
        Math.min(meet - lid * 0.62 + squint * 0.34 * lid, meet - 0.012),
        0.3 * lid * (1 - squint * 1.9) + shut * (0.3 - squint * 0.95),
      );
      u.uSlant.value = f("slant") * 0.5 * Math.min(1, lid * 1.4);
      u.uPupil.value = clamp(f("pupil"), 0.2, 0.78);
      eye.look(this.gaze, 1);
      const brow = this.brows[i];
      brow.position.y = design.eye.y + design.eye.r * (1.34 + f("browUp") * 0.32);
      brow.rotation.z = side * f("browTilt") * 0.5;
    });
    const m = this.mouth.uniforms;
    m.uSmile.value = f("smile");
    m.uOpen.value = clamp(f("mouth"), 0, 1.3);
    m.uWide.value = Math.max(f("wide"), 0.03);
    m.uSkew.value = f("skew");

    this.updateMatrixWorld(true);
    for (const drag of this.drags) this.trail(drag, dt);
    this.started = true;
    this.castShade();
  }

  /** Hair is light: it hangs, it lags, and it overshoots. */
  private trail(drag: Drag, dt: number): void {
    const { part, last, lag, speed } = drag;
    const reach = part.fur.uReach.value;
    this.v.set(0, reach === 1 ? 0 : reach * 0.7, 0);
    part.localToWorld(this.v);
    if (dt > 0 && this.started) {
      this.w.subVectors(this.v, last).divideScalar(dt).multiplyScalar(-0.3 * this.drag).clampLength(0, 1.1);
      const steps = Math.ceil(dt / 0.01);
      for (let i = 0; i < steps; i++) {
        const h = dt / steps;
        speed.addScaledVector(this.w.clone().sub(lag), 150 * h).multiplyScalar(Math.max(0, 1 - 13 * h));
        lag.addScaledVector(speed, h);
      }
    }
    last.copy(this.v);
    part.getWorldQuaternion(this.q).invert();
    part.fur.uForce.value.set(lag.x, lag.y - 0.24, lag.z).multiplyScalar(drag.weight).applyQuaternion(this.q);
    part.fur.uWind.value = 0.045 + this.ruffle * 0.5;
  }

  /** Describe the body to the light as a few soft spheres. */
  private castShade(): void {
    const occ = this.light.uOcc.value;
    const scale = this.getWorldScale(this.w).x;
    const put = (i: number, part: FurPart, x: number, y: number, z: number, r: number) => {
      this.v.set(x, y, z);
      const k = part.fur.uBend.value;
      if (y > 0 && k.lengthSq() > 1e-6) {
        const amount = k.length() / part.fur.uReach.value;
        const f = (1 - Math.cos(amount * y)) / amount;
        this.v.set((k.x / k.length()) * f, Math.sin(amount * y) / amount, (k.y / k.length()) * f);
      }
      part.localToWorld(this.v);
      occ[i].set(this.v.x, this.v.y, this.v.z, r * scale);
    };
    const [hx, hy] = this.design.head;
    put(0, this.head, -(hx - hy) * 1.05, 0, 0, hy * 1.04);
    put(1, this.head, (hx - hy) * 1.05, 0, 0, hy * 1.04);
    put(2, this.body, 0, 0, 0, 0.52 * (1 + Math.max(this.pose.fat.value, 0) * 0.5));
    this.ears.forEach((ear, i) => {
      const { length, width } = this.design.ear;
      put(3 + i * 2, ear, 0, length * 0.45, 0, width * 0.95);
      put(4 + i * 2, ear, 0, length * 0.8, 0, width * 1.05);
      put(7 + i, this.arms[i], 0, 0.36, 0, 0.15);
      put(9 + i, this.feet[i], 0, 0, 0.02, 0.19);
    });
    put(11, this.tail, 0, 0.35, 0, 0.17);
    put(12, this.tail, 0, 0.66, 0, 0.23);
  }

  get furParts(): readonly FurPart[] {
    return this.parts;
  }

  dispose(): void {
    this.parts.forEach((p) => p.dispose());
    for (const mesh of [this.nose, this.mouth.mesh, ...this.eyes.flatMap((e) => [e.ball, e.lid, e.hair])]) {
      mesh.geometry.dispose();
      (mesh.material as ShaderMaterial).dispose();
    }
  }
}
