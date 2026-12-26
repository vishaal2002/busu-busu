import { Mesh, PlaneGeometry, ShaderMaterial, Vector3, type PerspectiveCamera } from "three";
import type { Brain } from "./brain";
import { clamp, mix, smooth } from "./math";
import type { Rig } from "./rig";

/**
 * The walk from the corner of the desktop to right in front of you.
 *
 * Nothing moves but Busu Busu: the window covers the screen and stays put. There is
 * an invisible floor under the desktop. Busu Busu crosses it at walking pace, so it
 * grows the way things do when they come towards you, slowly at first and then
 * all at once.
 */

/** Where Busu Busu is drawn when it is small. Has to match its own little window. */
export interface Portrait {
  /** How far away the eye is, how high, and the height it looks at. In metres. */
  far: number;
  high: number;
  aim: number;
  /** Pixels for one metre, one metre in front of the eye. */
  lens: number;
}

export interface Place {
  /** Between the feet, in canvas pixels. */
  x: number;
  y: number;
  /** Walk on from outside the screen instead of from there. */
  outside: boolean;
}

type Act = "nowhere" | "notice" | "drop" | "walk" | "here" | "turn" | "leave" | "climb" | "settle" | "home";

export interface VisitEvents {
  /** Standing in front of you, ready to talk. */
  onHere: () => void;
  /** Home again, looking just like the small one. */
  onGone: () => void;
}

/** How much of the window a full-size Busu Busu takes up, ears and all. */
const TALL = 0.75;
/** Room over its ears for a small hop, in px. */
const HEADROOM = 84;
/** Room next to it for what it has to say: metres to its cheek, then px of words. */
export const CHEEK = 1.2;
const WORDS = 460;
/** Ears to feet, in metres. */
const HEIGHT = 2.3;
/** The floor, measured up from the bottom of the window, and how much higher it is up close. */
const FLOOR = 42;
const TOES = 26;
/** Closer than this and its nose would touch the glass. */
const CLOSE = 4.1;

const NOTICE_S = 0.62;
const LAND_S = 0.24;
const TURN_S = 0.55;
const SETTLE_S = 0.5;
/** How hard the floor pulls, and the longest it takes to get there. */
const PULL = 26;
const LONGEST_S = 0.78;
/** Metres a second at a trot, and how long it takes to get there and to stop. */
const SPEED = 4.6;
const GET_GOING_S = 0.42;
const PULL_UP_S = 0.62;
/** It keeps looking at you for this long once it is there. */
const HELLO_S = 1.8;
/** Metres covered by one step, on short legs. */
const STRIDE = 0.86;
const STEPS = 48;

const SHADOW_VERTEX = /* glsl */ `
varying vec2 vP;
void main() { vP = position.xy * 2.0; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }
`;
const SHADOW_FRAGMENT = /* glsl */ `
uniform float uDark;
varying vec2 vP;
void main() {
  float r = length(vP);
  float a = exp(-r * r * 3.4) * (1.0 - smoothstep(0.7, 1.0, r));
  gl_FragColor = vec4(0.015, 0.03, 0.07, a * uDark);
}
`;

interface Spot {
  /** Metres to the side of the middle of the window. */
  x: number;
  /** Metres away, where 1 / away is how big it looks. */
  z: number;
}

export class Visit {
  readonly shadow: Mesh;
  private act: Act = "nowhere";
  private since = 0;
  private home: Place = { x: 0, y: 0, outside: true };
  private readonly path: { at: Spot; along: number }[] = [];
  private length = 0;
  private walked = 0;
  /** Metres off the floor, on a perch or on the way down from it. */
  lift = 0;
  private fall = { from: 0, to: 0, up: 0, pull: 0, long: 0 };
  private spot: Spot = { x: 0, z: 1 };
  private width = 1;
  private height = 1;
  private readonly v = new Vector3();
  /** Which way Busu Busu faces. The stage turns it there with some give. */
  heading = 0;

  constructor(private readonly portrait: Portrait, private readonly rig: Rig, private readonly brain: Brain, private readonly calm: boolean, private readonly events: VisitEvents) {
    this.shadow = new Mesh(new PlaneGeometry(1, 1), new ShaderMaterial({
      uniforms: { uDark: { value: 0 } }, vertexShader: SHADOW_VERTEX, fragmentShader: SHADOW_FRAGMENT, transparent: true, depthWrite: false,
    }));
    this.shadow.rotation.x = -Math.PI / 2;
    this.shadow.position.set(0, 0.012, 0.08);
    this.shadow.frustumCulled = false;
  }

  resize(width: number, height: number): void {
    this.width = width;
    this.height = height;
    if (this.act === "here") this.spot = this.front;
  }

  get walking(): boolean {
    return this.act === "walk" || this.act === "leave" || this.act === "turn";
  }

  /** Nothing to see. */
  get gone(): boolean {
    return this.act === "nowhere";
  }

  get here(): boolean {
    return this.act === "here";
  }

  /** Right in front of you, for trying out how much this machine can draw. */
  pose(): void {
    this.enter("here");
    this.spot = this.front;
  }

  hide(): void {
    this.enter("nowhere");
  }

  come(from: Place): void {
    this.home = from;
    this.lift = 0;
    this.heading = 0;
    if (this.calm) {
      this.pose();
      this.events.onHere();
      return;
    }
    const start = this.start;
    this.lay(start, this.front);
    this.spot = start;
    if (from.outside) {
      this.heading = this.bearing(0);
      this.enter("walk");
      return;
    }
    this.lift = this.perch;
    this.enter("notice");
    this.brain.play("startle");
  }

  leave(): void {
    if (this.act === "leave" || this.act === "turn" || this.act === "nowhere") return;
    if (this.calm) {
      this.enter("nowhere");
      this.events.onGone();
      return;
    }
    // It may have been sent away before it got here.
    this.lay(this.spot, this.start);
    this.lift = 0;
    this.enter("turn");
    this.heading = this.bearing(0);
  }

  /* ─── The floor ────────────────────────────────────────────────── */

  /** Pixels to the metre for the small one. */
  private get small(): number {
    return this.portrait.lens / this.portrait.far;
  }

  private get big(): number {
    return Math.min(this.height * TALL, this.height - FLOOR - TOES - HEADROOM) / HEIGHT;
  }

  /** The floor line. The small one's feet are on it when it sits at the bottom. */
  private get floor(): number {
    return this.height - FLOOR;
  }

  private get start(): Spot {
    const { x, outside } = this.home;
    const side = x < this.width / 2 ? -1 : 1;
    const from = outside ? this.width / 2 + side * (this.width / 2 + 130) : x;
    return { x: (from - this.width / 2) / this.small, z: 1 / this.small };
  }

  private get front(): Spot {
    // In the middle. On a narrow screen a little to the left, to make room for words.
    const short = Math.max(CHEEK * this.big + WORDS - this.width / 2, 0);
    return { x: -Math.min(short, this.width * 0.12) / this.big, z: 1 / this.big };
  }

  /** `z` here is a depth where one metre covers 1/z px. On the floor it is this many metres. */
  private away(z: number): number {
    return z * this.portrait.lens;
  }

  /** A curve that sets off sideways and ends up coming straight at you. */
  private lay(from: Spot, to: Spot): void {
    const near = Math.min(from.z, to.z);
    const far = Math.max(from.z, to.z);
    const outer = from.z > to.z ? from : to;
    const bend: Spot = { x: outer.x * 0.36, z: mix(near, far, 0.5) };
    this.path.length = 0;
    this.length = 0;
    this.walked = 0;
    let last = from;
    for (let i = 0; i <= STEPS; i++) {
      const t = i / STEPS;
      const u = 1 - t;
      const at = { x: u * u * from.x + 2 * u * t * bend.x + t * t * to.x, z: u * u * from.z + 2 * u * t * bend.z + t * t * to.z };
      this.length += Math.hypot(at.x - last.x, this.away(at.z - last.z));
      this.path[i] = { at, along: this.length };
      last = at;
    }
  }

  private along(metres: number): Spot {
    const { path } = this;
    let i = 1;
    while (i < path.length - 1 && path[i].along < metres) i++;
    const a = path[i - 1];
    const b = path[i];
    const t = clamp((metres - a.along) / Math.max(b.along - a.along, 1e-6));
    return { x: mix(a.at.x, b.at.x, t), z: mix(a.at.z, b.at.z, t) };
  }

  /** The way it is going, as it looks from here. */
  private bearing(metres: number): number {
    const a = this.along(metres);
    const b = this.along(Math.min(metres + 0.5, this.length));
    const sideways = b.x / b.z - a.x / a.z;
    // Turned towards you more than a map would have it: you want to see its face.
    const closer = (1 / b.z - 1 / a.z) * 2.3 + (this.act === "leave" || this.act === "turn" ? -1 : 1) * 14;
    return Math.atan2(sideways, closer);
  }

  /** Metres covered after so many seconds: gets going, keeps going, pulls up. */
  private pace(seconds: number): { gone: number; speed: number; done: boolean } {
    const ramps = (GET_GOING_S + PULL_UP_S) / 2;
    const speed = Math.min(SPEED, this.length / (ramps + 0.35));
    const cruise = Math.max(this.length / speed - ramps, 0);
    const total = GET_GOING_S + cruise + PULL_UP_S;
    if (seconds < GET_GOING_S) return { gone: (speed * seconds * seconds) / (2 * GET_GOING_S), speed: (speed * seconds) / GET_GOING_S, done: false };
    if (seconds < GET_GOING_S + cruise) return { gone: speed * (seconds - GET_GOING_S / 2), speed, done: false };
    const left = Math.max(total - seconds, 0);
    return { gone: this.length - (speed * left * left) / (2 * PULL_UP_S), speed: (speed * left) / PULL_UP_S, done: seconds >= total };
  }

  /* ─── One thing after another ──────────────────────────────────── */

  private enter(act: Act): void {
    this.act = act;
    this.since = 0;
  }

  /** Off a high perch, or back up to it. The arc is worked out from the ends. */
  private jump(from: number, to: number): void {
    const top = Math.max(from, to) + 0.34;
    const long = Math.sqrt((2 * (top - from)) / PULL) + Math.sqrt((2 * (top - to)) / PULL);
    // Nobody wants to watch a long fall.
    const hurry = Math.max(long / LONGEST_S, 1);
    this.fall = { from, to, up: Math.sqrt(2 * PULL * (top - from)) * hurry, pull: PULL * hurry * hurry, long: long / hurry };
    this.brain.onCue("hop");
  }

  update(dt: number): void {
    this.since += dt;
    const { rig, brain, since } = this;
    switch (this.act) {
      case "notice":
        if (this.lift < 0.25) this.lift *= Math.exp(-dt * 9);
        if (since < NOTICE_S) break;
        if (this.lift > 0.25) {
          this.jump(this.lift, 0);
          this.enter("drop");
        } else {
          this.lift = 0;
          this.setOff("walk");
        }
        break;
      case "drop":
      case "climb": {
        const { from, to, up, pull, long } = this.fall;
        const t = Math.min(since, long);
        this.lift = from + up * t - (pull * t * t) / 2;
        const landed = since - long;
        if (landed < 0) break;
        if (landed - dt < 0) {
          this.lift = to;
          rig.pose.stretch.kick(-13);
          brain.onCue("land");
        }
        if (landed < LAND_S) break;
        if (this.act === "drop") this.setOff("walk");
        else {
          this.heading = 0;
          this.enter("settle");
        }
        break;
      }
      case "walk":
      case "leave": {
        const { gone, speed, done } = this.pace(since);
        this.walked = gone;
        this.spot = this.along(gone);
        brain.effort = clamp(speed / SPEED);
        brain.stride = Math.PI * mix(2.2, SPEED / STRIDE, brain.effort);
        const left = this.length - gone;
        // The last couple of steps are for turning to face you.
        this.heading = this.bearing(gone) * (this.act === "walk" ? smooth(0.1, 2.4, left) : 1);
        if (done) this.arrive();
        break;
      }
      case "turn":
        brain.effort = 0.35;
        brain.stride = Math.PI * 4;
        if (since > TURN_S) this.setOff("leave");
        break;
      case "settle":
        if (this.perch < 0.25) this.lift += (this.perch - this.lift) * clamp(dt * 9);
        if (since < SETTLE_S) break;
        // Still drawn, until the small one has taken over.
        this.enter("home");
        this.events.onGone();
        break;
      default:
    }
    brain.walking = this.walking;
    brain.eyesOnYou = this.act === "walk" || (this.act === "here" && since < HELLO_S);
  }

  private setOff(act: "walk" | "leave"): void {
    this.enter(act);
    this.heading = this.bearing(0);
  }

  private arrive(): void {
    const { rig } = this;
    if (this.act === "walk") {
      this.enter("here");
      this.heading = 0;
      // All that fluff takes a moment longer to stop than Busu Busu does.
      rig.pose.lean.kick(3.2);
      rig.pose.stretch.kick(-7);
      rig.pose.headPitch.kick(1.4);
      this.events.onHere();
      return;
    }
    if (this.home.outside) {
      this.enter("nowhere");
      this.events.onGone();
      return;
    }
    this.heading = 0;
    if (this.perch > 0.25) {
      this.jump(0, this.perch);
      this.enter("climb");
    } else this.enter("settle");
  }

  /** How far above the floor it lives, in metres. */
  private get perch(): number {
    return Math.max(0, (this.floor - this.home.y) / this.small);
  }

  /** In the air, arms out. */
  get airborne(): boolean {
    return (this.act === "drop" || this.act === "climb") && this.since < this.fall.long;
  }

  /** 0 as small as it is at home, 1 as big as it gets. */
  get closeness(): number {
    const scale = 1 / this.spot.z;
    return clamp((scale - this.small) / Math.max(this.big - this.small, 1e-3));
  }

  /* ─── The eye ──────────────────────────────────────────────────── */

  /**
   * Points the camera so that Busu Busu lands on its spot. Busu Busu itself stays at the
   * middle of the world, so its hair only feels its own steps.
   */
  frame(camera: PerspectiveCamera): void {
    const { portrait, spot, width, height, rig, lift } = this;
    const near = this.closeness;
    const scale = 1 / spot.z;
    // Up close you look a little up at it, not down.
    const away = mix(portrait.far, CLOSE, near);
    const high = mix(portrait.high, 1.12, near) + lift;
    const aim = mix(portrait.aim, 1.2, near) + lift;
    const lens = scale * away;
    camera.position.set(0, high, away);
    camera.lookAt(0, aim, 0);
    camera.updateMatrixWorld();
    // Slide the picture until Busu Busu's feet are where they should be.
    this.v.set(0, lift, 0).applyMatrix4(camera.matrixWorldInverse);
    const x = width / 2 + spot.x * scale;
    const y = this.gone ? -4 * height : this.floor - TOES * near - lift * scale;
    const cx = x - (lens * this.v.x) / -this.v.z;
    const cy = y + (lens * this.v.y) / -this.v.z;
    const n = camera.near;
    camera.projectionMatrix.makePerspective((-cx / lens) * n, ((width - cx) / lens) * n, (cy / lens) * n, ((cy - height) / lens) * n, n, camera.far, camera.coordinateSystem);
    camera.projectionMatrixInverse.copy(camera.projectionMatrix).invert();

    const { shadow } = this;
    const hop = Math.max(rig.pose.hop.value, 0) + lift + rig.gait.rise;
    const size = 1.5 * rig.scale.x * (1 + hop * 0.35);
    shadow.scale.set(size, size * 0.74, 1);
    shadow.visible = !this.gone;
    (shadow.material as ShaderMaterial).uniforms.uDark.value = 0.5 * Math.exp(-hop * 1.7) * smooth(0, 0.16, near + (this.act === "walk" ? 0.1 : 0));
  }

  dispose(): void {
    this.shadow.geometry.dispose();
    (this.shadow.material as ShaderMaterial).dispose();
  }
}
