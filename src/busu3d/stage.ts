import { Color, NeutralToneMapping, PerspectiveCamera, Plane, Raycaster, Scene, Vector2, Vector3, WebGLRenderer } from "three";
import type { DaySignal } from "../state/store";
import { Brain, type Cue, type Gesture, type Mood } from "./brain";
import { DESIGN } from "./designs";
import { createLight } from "./light";
import { clamp, Spring } from "./math";
import { blend, PAINTS, type Paint } from "./moods";
import { LINE_Z, NoteLine, type Pinned, type PinnedNote } from "./notes";
import { Numeral, Sign } from "./numeral";
import { PomPoms, type Ball, type Bumper } from "./pompoms";
import { Rig } from "./rig";
import { Room } from "./room";
import { CHEEK, Visit, type Place, type Portrait } from "./visit";
import { WOOL } from "./wool";

export type Shot = "home" | "week" | "aside" | "notes" | "break";
export type Spot = "nose" | "head" | "belly" | "foot" | "ear" | "ball" | "numeral" | "note" | null;

export interface Session {
  id: string;
  /** Length in minutes. */
  minutes: number;
  light: DaySignal;
  /** Column in the week, 0 to 6. */
  day: number;
}

/** Somewhere to look from that is not one of the app's own screens. */
export interface View {
  eye: [number, number, number];
  aim: [number, number, number];
  /** Where Busu Busu stands, from side to side. */
  busu: number;
  /** 0 on its rug, 1 with its nose on the glass. */
  near: number;
}

export interface StageOptions {
  /** A room with a floor, or just Busu Busu on nothing. */
  room: boolean;
  /** On nothing, but with the whole screen to walk about in. */
  screen?: boolean;
  /** The font of the big number. Left out, there is no number. */
  numeralFont?: string;
  /** Its name in wool, on either side of it. In `numeralFont`. */
  sign?: string;
  /** How much hair everything has: 1 is all of it. */
  density?: number;
  /** The font notes are written in. Left out, there is no paper. */
  paperFont?: string;
  calm: boolean;
}

export interface StageEvents {
  onCue?: (cue: Cue) => void;
  /** Stroking began or stopped. */
  onPet?: (petting: boolean) => void;
  onTap?: (spot: Spot) => void;
  /** Dragged off its feet, on the desktop. Say no and it stays where it is. */
  onPickUp?: () => boolean;
  onPutDown?: () => void;
  onKnock?: (hardness: number) => void;
  /** The pointer rests on a finished session, or has left it. */
  onHover?: (id: string | null) => void;
  /** The numeral was turned like a dial, by this many minutes in all. */
  onWind?: (minutes: number, done: boolean) => void;
  /** Busu Busu got something, or ended up, somewhere worth a word. */
  onMoment?: (moment: Moment) => void;
  /** Busu Busu is right up against the glass, or has gone back to its rug. */
  onNear?: (near: boolean) => void;
  /** Blown up a little further, 0 to 1. */
  onBlow?: (full: number) => void;
  /** A note was brought forward to read, or let go of again. */
  onNoteOpen?: (id: string | null) => void;
  /** Paper on the move. */
  onRustle?: () => void;
  /** A note has been eaten, so it is done. */
  onNoteEaten?: (id: string) => void;
  /** A foot came down. 1 is a small Busu Busu's step. */
  onStep?: (weight: number) => void;
  /** It has walked right up to you, or all the way back. */
  onHere?: () => void;
  onGone?: () => void;
}

/** Things that only happen if you play. */
export type Moment = "blast" | "dizzy" | "popped" | "balanced" | "near";

const SHOTS: Record<Shot, { eye: [number, number, number]; aim: [number, number, number]; busu: number }> = {
  home: { eye: [0, 1.86, 9.7], aim: [0, 1.36, 0], busu: 1.28 },
  week: { eye: [0, 1.95, 12.1], aim: [0, 1.27, 0], busu: 2.2 },
  notes: { eye: [0, 1.86, 9.7], aim: [0, 1.36, 0], busu: 1.86 },
  aside: { eye: [0, 1.86, 9.7], aim: [0, 1.36, 0], busu: 1.86 },
  break: { eye: [0, 1.75, 8.4], aim: [0, 1.25, 0], busu: 1.2 },
};
const NUMERAL_X = -1.12;
const COLUMN = 0.6;
const COLUMN_START = -3.05;
/** On the desktop Busu Busu is framed in a square this many pixels wide, feet on its lower edge. */
const PORTRAIT = 264;
const LENS = 24;
const EYE: Portrait = { far: 7.7, high: 1.55, aim: 1.32, lens: PORTRAIT / 2 / Math.tan((LENS * Math.PI) / 360) };
/** From the lower edge of that square up to the soles of its feet. */
const SOLES = (() => {
  const down = Math.atan((EYE.high - EYE.aim) / EYE.far);
  const y = EYE.far * Math.sin(down) - EYE.high * Math.cos(down);
  return PORTRAIT / 2 + (EYE.lens * y) / (EYE.far * Math.cos(down) + EYE.high * Math.sin(down));
})();
/** How long a frame of the biggest Busu Busu may take, and what it may cost in sharpness. */
const FRAME_MS = 8;
const SHARPNESS = [1, 0.85, 0.7, 0.58];
/** Room for a day's stack below the words, in metres of studio. */
const STACK_LIMIT = 2.3;

/** Where Busu Busu stands when it has come right up to the glass. */
const GLASS = { x: 0.74, z: 4.35 };
/** Pull an ear this far, in px, and the rest of Busu Busu comes along. */
const EAR_GIVES = 64;
/** How high up the hand has it, in metres: the point it swings from. */
const GRIP = 1.7;
/** With nobody at the pointer this long, Busu Busu may come and look for them. */
const LONELY_S = 14;
/** Seconds of holding that fill the balloon, and that it stays full. */
const BLOW_S = 1.9;
const FULL_S = 3;
const BALANCE_S = 5.5;
/** Small habits that anything more interesting may interrupt. */
const IDLE: ReadonlySet<Gesture> = new Set(["look", "twitch", "tilt", "scratch", "nod", "puff", "peekaboo", "twirl", "stretch", "yawn", "sneeze", "hop"]);

export const ballRadius = (minutes: number) => clamp(0.13 + 0.026 * Math.sqrt(Math.max(minutes, 1)), 0.15, 0.36);

/** Busu Busu's studio: one canvas, one creature, and everything it can bump into. */
export class Stage {
  readonly rig: Rig;
  readonly brain: Brain;
  private readonly renderer: WebGLRenderer;
  private readonly scene = new Scene();
  private readonly camera = new PerspectiveCamera(LENS, 1.5, 0.1, 60);
  private readonly light = createLight();
  private readonly room: Room | null = null;
  private readonly numeral: Numeral | null = null;
  private readonly sign: Sign | null = null;
  private readonly balls: PomPoms | null = null;
  private readonly notes: NoteLine | null = null;
  private readonly walk: Visit | null = null;
  private readonly ray = new Raycaster();
  private readonly calm: boolean;

  private shot: Shot = "home";
  private view: View | null = null;
  private readonly eye = [new Spring(0, 34, 11), new Spring(1.72, 34, 11), new Spring(9, 34, 11)];
  private readonly aim = [new Spring(0, 34, 11), new Spring(1.2, 34, 11), new Spring(0, 34, 11)];
  private readonly busuX = new Spring(1.24, 40, 11);
  /** 0 on the rug, 1 with its nose on the glass. */
  private readonly near = new Spring(0, 8, 5.4);
  /** The camera makes way for a big Busu Busu. */
  private readonly berth = new Spring(0, 30, 11);
  private readonly shiver = new Spring(0, 300, 9);
  private readonly dim = new Spring(1, 6, 5);
  private readonly facing = new Spring(0, 80, 14);
  private paint: Paint = PAINTS.day;
  private sessions: Session[] = [];

  private readonly pointer = new Vector2(9, 9);
  private pointerSeen = -99;
  private readonly hand = new Vector3();
  private readonly handLast = new Vector3();
  private readonly handMove = new Vector3();
  private handForce = 0;
  private over: Spot = null;
  private held: { ball: Ball; plane: Plane } | null = null;
  private press: { x: number; y: number; spot: Spot; wound: number; moved: boolean; time: number } | null = null;
  private stroked = 0;
  private purring = false;

  private clock = 0;
  private last = 0;
  private frame = 0;
  private lastDraw = 0;
  private lively = 3;
  private slow = 0;
  private quality = 1;
  private running = false;
  private width = 1;
  private height = 1;
  private readonly v = new Vector3();
  private readonly w = new Vector3();

  constructor(private readonly canvas: HTMLCanvasElement, options: StageOptions, private readonly events: StageEvents = {}) {
    this.calm = options.calm;
    this.renderer = new WebGLRenderer({ canvas, antialias: true, alpha: !options.room, powerPreference: options.room || options.screen ? "default" : "low-power" });
    this.renderer.toneMapping = NeutralToneMapping;
    if (!options.room) this.renderer.setClearColor(0x000000, 0);
    const large = options.room || options.screen;
    const density = options.density ?? 1;
    this.rig = new Rig(DESIGN, this.light, large ? density : 0.34, large ? 4 : 3);
    this.brain = new Brain(this.rig);
    this.brain.calm = options.calm;
    this.brain.onCue = (cue) => {
      if (cue === "blast") this.sneeze();
      if (cue === "land") this.land();
      events.onCue?.(cue);
    };
    this.brain.onStep = () => events.onStep?.(1 + (this.walk?.closeness ?? 0) * 2);
    this.scene.add(this.rig);
    if (options.room) {
      this.room = new Room(this.light, density);
      this.balls = new PomPoms(this.light, 72, 900);
      this.balls.onKnock = (h) => {
        if (h > 0.6) events.onKnock?.(h);
      };
      this.scene.add(this.room, this.balls);
      if (options.paperFont) {
        this.notes = new NoteLine(this.light, options.paperFont, options.calm);
        this.scene.add(this.notes);
      }
      if (options.numeralFont) {
        this.numeral = new Numeral(this.light, options.numeralFont, density);
        this.numeral.position.set(NUMERAL_X, 0, -1.15);
        this.scene.add(this.numeral);
        if (options.sign) {
          this.sign = new Sign(this.light, options.numeralFont, options.sign, density);
          this.numeral.visible = false;
          this.scene.add(this.sign);
        }
      }
    } else {
      this.busuX.snap(0);
    }
    if (options.screen) {
      this.walk = new Visit(EYE, this.rig, this.brain, options.calm, { onHere: () => events.onHere?.(), onGone: () => events.onGone?.() });
      this.scene.add(this.walk.shadow);
    }
    this.setPaint("day");
    this.resize();
    this.listen();
  }

  /* ─── What the app tells the stage ─────────────────────────────── */

  setPaint(signal: DaySignal): void {
    this.repaint(PAINTS[signal]);
  }

  /** Part of the way from one time of day to another. */
  setPaintBetween(from: DaySignal, to: DaySignal, t: number): void {
    this.repaint(from === to || t <= 0 ? PAINTS[from] : t >= 1 ? PAINTS[to] : blend(PAINTS[from], PAINTS[to], t));
  }

  private repaint(p: Paint): void {
    if (p === this.paint && this.painted) return;
    this.paint = p;
    this.painted = true;
    this.light.uKeyColor.value.copy(p.key);
    this.light.uSkyColor.value.copy(p.sky);
    this.light.uGroundColor.value.copy(p.ground);
    this.light.uRimColor.value.copy(p.rim);
    if (this.room) {
      this.room.paint.value.copy(p.paper);
      this.room.pool.value.copy(p.pool);
      this.room.rugFur.uTint.value.copy(p.rug);
    }
    this.numeral?.tint(p.wool.r, p.wool.g, p.wool.b);
    this.sign?.tint(p.wool.r, p.wool.g, p.wool.b);
    this.notes?.tint(p.page, p.ink, p.wool);
    this.stir();
  }

  private painted = false;

  setMinutes(minutes: number, instant = false): void {
    this.numeral?.show(minutes, instant || this.calm);
    this.stir(1.5);
  }

  /** Lay the wool of the numeral flat while time is not running. */
  setResting(resting: boolean): void {
    if (this.numeral) this.numeral.fluff.target = resting ? 0 : 1;
    this.stir(1.5);
  }

  setMood(mood: Mood, energy: number): void {
    this.brain.energy = clamp(energy);
    if (this.brain.mood !== mood) {
      this.brain.mood = mood;
      this.stir();
    }
  }

  /** 0 breathed out, 1 breathed in. Null leaves Busu Busu to breathe alone. */
  setBreath(breath: number | null): void {
    this.brain.breathing = breath;
    this.stir(0.5);
  }

  /** Off to somewhere: -1 left, 1 right, 0 stands and faces you again. */
  setWalking(dir: -1 | 0 | 1): void {
    this.brain.walking = dir !== 0;
    this.facing.target = dir * 1.05;
    this.stir();
  }

  /* ─── Visiting ─────────────────────────────────────────────────── */

  /**
   * Draws Busu Busu at its biggest a few times, so everything is ready and as sharp
   * as this machine can keep up with. Do it while nobody can see the canvas.
   */
  warm(): void {
    const { walk, renderer } = this;
    if (!walk) return;
    const gl = renderer.getContext();
    const pixel = new Uint8Array(4);
    const draw = () => {
      const from = performance.now();
      this.advance(1 / 60);
      renderer.render(this.scene, this.camera);
      // Reading a pixel back waits until the picture is really finished.
      gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, pixel);
      return performance.now() - from;
    };
    walk.pose();
    draw();
    for (const quality of SHARPNESS) {
      this.quality = quality;
      this.resize();
      draw();
      const took = [draw(), draw(), draw(), draw(), draw()].sort((a, b) => a - b);
      if (took[2] < FRAME_MS) break;
    }
    walk.hide();
    this.rig.settle();
    renderer.clear();
  }

  /** Comes over from where its body stands: the middle of its lower edge, in canvas pixels. */
  come(from: Place): void {
    // Let it get into the same pose as the small one first.
    for (let i = 0; i < 24; i++) this.advance(1 / 24);
    this.walk?.come({ ...from, y: from.y - SOLES });
    this.facing.snap(this.walk?.heading ?? 0);
    this.stir();
  }

  leave(): void {
    this.walk?.leave();
    this.stir();
  }

  /** 0 lights up, 1 lights out. */
  setDark(dark: number): void {
    this.dim.target = 1 - dark * 0.82;
    if (this.calm) this.dim.snap();
    this.stir(4);
  }

  play(...gestures: Gesture[]): void {
    const [first, ...rest] = gestures;
    this.brain.then(...rest);
    this.brain.play(first);
    this.stir();
  }

  setShot(shot: Shot, instant = false): void {
    this.view = null;
    const changed = shot !== this.shot;
    this.shot = shot;
    this.frameShot(instant || this.calm);
    if (this.numeral) this.numeral.visible = shot === "home";
    this.goHome();
    this.notes?.show(shot === "notes");
    if (changed) {
      this.layBalls();
      if (shot !== "break") this.brain.play("hop");
    }
    this.stir(5);
  }

  /** Look from anywhere. The app's own screens are left alone until the next `setShot`. */
  setView(view: View, instant = false): void {
    this.view = view;
    this.frameShot(instant || this.calm);
    this.near.target = view.near;
    if (instant || this.calm) this.near.snap();
    this.stir(1.5);
  }

  /** What stands around it: the number, its name in wool, or nothing. */
  setProps(props: "number" | "sign" | null, instant = false): void {
    this.props = { number: props === "number" ? 1 : 0, sign: props === "sign" ? 1 : 0 };
    if (instant || this.calm) {
      this.numberGrow.snap(this.props.number);
      this.sign?.snap(this.props.sign);
    }
    this.stir();
  }
  private props = { number: 1, sign: 0 };
  private readonly numberGrow = new Spring(1, 120, 13);

  /** Wool grows out of the floor, and sinks back into it. */
  private growProps(dt: number): void {
    if (this.numeral) {
      this.numberGrow.target = this.props.number;
      const size = this.numberGrow.step(dt);
      this.numeral.visible = size > 0.02;
      this.numeral.scale.setScalar(Math.max(size, 0.02));
    }
    this.sign?.show(this.props.sign);
  }

  /** Makes the sign as wide as there is room for, in metres, or two rows of it. */
  fitSign(half: number, stacked: boolean): void {
    this.sign?.fit(half, stacked);
  }

  /** Everything finished in the week on show; `today` is the column to play in. */
  setSessions(sessions: Session[], today: number): void {
    const known = new Set(this.sessions.map((s) => s.id));
    const fresh = known.size > 0 && sessions.some((s) => !known.has(s.id));
    this.sessions = sessions;
    this.today = today;
    if (fresh) this.play("tada", "twirl");
    this.layBalls(fresh);
    this.stir(4);
  }
  private today = 6;

  /* ─── Pom-poms ─────────────────────────────────────────────────── */

  private layBalls(celebrate = false): void {
    const { balls } = this;
    if (!balls) return;
    const week = this.shot === "week";
    // The floor is cleared while there is a lot to read over it.
    const wanted = this.shot === "notes" || this.shot === "aside" ? [] : this.sessions.filter((s) => week || s.day === this.today);
    const ids = new Set(wanted.map((s) => s.id));
    balls.keepOnly((b) => ids.has(b.id));
    if (week || (this.balanced && !ids.has(this.balanced.ball.id))) this.balanced = this.unbalance();
    const there = new Map(balls.balls.map((b) => [b.id, b]));
    const heights = new Array<number>(7).fill(0);
    const full = new Array<number>(7).fill(0);
    for (const s of wanted) full[s.day] += ballRadius(s.minutes) * 1.84;
    const shrink = week ? Math.min(1, STACK_LIMIT / Math.max(...full, 0.1)) : 1;
    wanted.forEach((s, i) => {
      const radius = ballRadius(s.minutes) * shrink;
      let ball = there.get(s.id);
      if (!ball) {
        const a = i * 2.4 + 0.6;
        const at = week
          ? new Vector3(COLUMN_START + s.day * COLUMN, 4 + i * 0.12, -0.6)
          : new Vector3(clamp(-1.5 + (i % 6) * 0.42 + Math.sin(a) * 0.25, -2.4, 0.4), celebrate ? 3.4 : radius, 0.55 + Math.cos(a) * 0.6);
        ball = balls.drop({ id: s.id, radius, color: new Color(WOOL[s.light]), at });
      }
      ball.radius = radius;
      if (week) {
        const y = heights[s.day] + radius * 0.94;
        heights[s.day] += radius * 1.84;
        ball.home = new Vector3(COLUMN_START + s.day * COLUMN, y, -0.6);
        if (this.calm) ball.at.copy(ball.home);
      } else if (ball.home && ball !== this.balanced?.ball) {
        ball.home = null;
        ball.speed.set((Math.random() - 0.5) * 1.5, 1.2, 1 + Math.random());
      }
      ball.asleep = false;
    });
  }

  /** Where a day's label goes, in canvas pixels. */
  columnAt(day: number): { x: number; y: number } {
    this.v.set(COLUMN_START + day * COLUMN, 0, 0.05);
    return this.project(this.v);
  }

  /** Just over its head, however big it is and wherever it has gone. */
  topOfBusu(): { x: number; y: number } {
    const { rig, balanced } = this;
    const hat = balanced ? balanced.ball.radius * 1.7 : 0;
    return this.project(this.v.set(rig.position.x, rig.position.y + 2.28 * rig.scale.x + hat, rig.position.z));
  }

  /** Next to its cheek, for words that would not fit over its ears. */
  besideBusu(): { x: number; y: number } {
    const { rig } = this;
    return this.project(this.v.set(rig.position.x + CHEEK * rig.scale.x, rig.position.y + 1.36 * rig.scale.x, rig.position.z));
  }

  /** Called after every frame, for words that stay with something in the room. */
  readonly followers = new Set<() => void>();

  /* ─── Moments ──────────────────────────────────────────────────── */

  /** Walk right up to the glass and look out. */
  comeCloser(invited = true): void {
    if (this.calm || !this.room || this.view || this.shot !== "home" || this.near.target === 1 || this.brain.air > 0) return;
    if (this.balanced) this.balanced = this.unbalance();
    this.near.target = 1;
    this.invited = invited;
    this.leaveAt = Infinity;
    this.events.onNear?.(true);
    this.stir();
  }

  goHome(): void {
    this.leaveAt = Infinity;
    if (this.near.target === 0) return;
    this.near.target = 0;
    this.events.onNear?.(false);
    this.stir();
  }
  private invited = true;
  private leaveAt = Infinity;
  private nextVisit = 70 + Math.random() * 60;

  /** There and back, and the odd visit nobody asked for. */
  private visit(): void {
    const { near, brain, clock } = this;
    const moving = Math.abs(near.velocity) > 0.16;
    if (this.view) {
      brain.walking = moving;
      return;
    }
    if (near.target === 1 && !moving && near.value > 0.85 && this.leaveAt === Infinity) {
      brain.play("peer");
      // It only says something if you called it over.
      if (this.invited) this.events.onMoment?.("near");
      this.leaveAt = clock + 6;
    }
    // Company is a good reason to stay.
    if (near.target === 1 && (brain.petting > 0.1 || this.press)) this.leaveAt = Math.max(this.leaveAt, clock + 3);
    if (clock > this.leaveAt) this.goHome();
    brain.walking = moving;
    if (this.shot !== "home" || clock < this.nextVisit) return;
    this.nextVisit = clock + 200 + Math.random() * 200;
    if (clock - this.pointerSeen > LONELY_S && !brain.busy && (brain.mood === "focus" || brain.mood === "asking")) this.comeCloser(false);
  }

  /** It moves the furniture. */
  private sneeze(): void {
    this.numeral?.gust(1);
    this.sign?.gust(1);
    this.notes?.gust(-4.5, 2.6);
    this.balls?.jolt(this.rig.position.x + 0.6, 1.6, 5);
    this.shiver.kick(1.1);
    this.events.onMoment?.("blast");
    this.stir(4);
  }

  private land(): void {
    const heavy = this.rig.scale.x - 1;
    if (heavy < 0.1) return;
    this.balls?.jolt(this.rig.position.x, 1 + heavy * 6);
    this.notes?.gust(heavy * 2, heavy);
    this.shiver.kick(heavy * 1.2);
  }

  /** Let go of the balloon. */
  private letGo(): void {
    const { brain } = this;
    const full = brain.air;
    brain.air = 0;
    this.fullFor = 0;
    if (full < 0.45) {
      this.rig.pose.stretch.kick(-5);
      this.play("giggle");
      return;
    }
    this.play("deflate", "dizzy");
    this.events.onMoment?.("popped");
  }
  private fullFor = 0;

  private blowUp(dt: number): void {
    const { press, brain } = this;
    if (this.calm || !press || press.spot !== "belly" || brain.air === 0 && (press.moved || this.clock - press.time < 0.32)) return;
    const before = Math.floor(brain.air * 7);
    brain.air = Math.min(1, brain.air + dt / BLOW_S);
    brain.pull = brain.pullSide = 0;
    if (Math.floor(brain.air * 7) !== before) this.events.onBlow?.(brain.air);
    if (brain.air === 1) this.fullFor += dt;
    if (this.fullFor > FULL_S) {
      this.press = null;
      this.letGo();
    }
    this.stir();
  }

  private balanced: { ball: Ball; until: number } | null = null;

  private unbalance(): null {
    const kept = this.balanced;
    this.brain.balancing = false;
    if (!kept) return null;
    kept.ball.home = null;
    kept.ball.asleep = false;
    kept.ball.speed.set(-1.4 - Math.random() * 1.6, 4.2, 1.2);
    return null;
  }

  /** The top of its head, tilt and all. */
  private crown(out: Vector3): Vector3 {
    return this.rig.head.localToWorld(out.set(0, 0.54, 0.02));
  }

  private balance(): void {
    const { balanced, brain } = this;
    if (!balanced) return;
    const { ball } = balanced;
    this.crown(this.v);
    this.v.y += ball.radius * 0.72;
    ball.home?.copy(this.v);
    // It rides with the head, a little late.
    ball.at.lerp(this.v, 0.55);
    ball.speed.multiplyScalar(0.5);
    ball.asleep = false;
    if (this.clock < balanced.until && brain.mood !== "asleep" && this.near.target === 0) return;
    this.balanced = this.unbalance();
    this.play("toss", "clap");
  }

  /* ─── Notes ────────────────────────────────────────────────────── */

  /** Newest first. */
  setNotes(notes: PinnedNote[]): void {
    this.notes?.set(notes);
    this.stir(2);
  }

  /** The free part of the canvas, in pixels: the notes fit themselves to it. */
  setNotesRoom(left: number, top: number, bottom: number): void {
    const { notes } = this;
    if (!notes) return;
    const at = (x: number, y: number, z: number, out: Vector3) => this.unproject(x, y, z, out);
    const a = at(left, top, LINE_Z, new Vector3());
    const b = at(left, bottom, LINE_Z, new Vector3());
    notes.setRoom(a.x, SHOTS.notes.busu - 0.95, a.y - 0.1, b.y);
    // An opened note takes the whole left side, words and all.
    const z = 1.7;
    const top2 = at(0, this.height * 0.13, z, new Vector3());
    const low = at(0, bottom - 84, z, new Vector3());
    const left2 = at(left, 0, z, new Vector3());
    const side = Math.min(top2.y - low.y, 1.9);
    notes.stand.size = side;
    notes.stand.at.set(left2.x + side / 2 + 0.1, top2.y, z);
    notes.origin.copy(at(left + 160, top - 30, 0.6, new Vector3()));
    this.stir();
  }

  /** From canvas pixels to a depth in the room, as seen once the camera settles. */
  private unproject(x: number, y: number, z: number, out: Vector3): Vector3 {
    const cam = this.camera.clone();
    cam.position.set(this.eye[0].target, this.eye[1].target, this.eye[2].target);
    cam.lookAt(this.aim[0].target, this.aim[1].target, this.aim[2].target);
    cam.updateMatrixWorld();
    out.set((x / this.width) * 2 - 1, 1 - (y / this.height) * 2, 0.5).unproject(cam).sub(cam.position);
    return out.multiplyScalar((z - cam.position.z) / out.z).add(cam.position);
  }

  openNote(id: string | null): void {
    if (!this.notes) return;
    if (id) this.notes.open(id);
    else this.notes.close();
    this.events.onNoteOpen?.(id);
    this.events.onRustle?.();
    this.stir();
  }

  /** The keyboard's way of pointing at a note. */
  pointAtNote(id: string | null): void {
    if (!this.notes) return;
    this.keyed = id;
    this.notes.hovered = id;
    if (id) this.notes.reveal(id);
    this.stir();
  }
  private keyed: string | null = null;

  /** Done with it. */
  feedNote(id: string): void {
    const pinned = this.notes?.find(id);
    if (!pinned) return;
    this.notes?.feed(pinned);
    this.events.onRustle?.();
    this.stir();
  }

  /** Something written down only to be rid of it: from a spot on the canvas, down the hatch. */
  devour(text: string, x: number, y: number): void {
    if (!this.notes) return;
    this.unproject(x, y, 1.2, this.w);
    this.notes.toss({ id: `gone ${this.clock}`, text, peg: WOOL.day }, this.w, 1.3);
    this.events.onRustle?.();
    this.stir();
  }

  /** A note was finished somewhere else. Busu Busu still gets it. */
  nibble(): void {
    this.brain.meal = Math.min(1, this.brain.meal + 0.3);
    this.play("munch");
  }

  /** The next new note comes back out of Busu Busu instead of off your desk. */
  spitOut(): void {
    if (!this.notes) return;
    this.notes.origin.copy(this.mouth());
    this.brain.meal = Math.max(0, this.brain.meal - 0.3);
    this.play("sneeze");
  }

  /** The middle of a note's lower edge, in canvas pixels. */
  footOfNote(id: string): { x: number; y: number } | null {
    const p = this.notes?.find(id);
    return p ? this.project(this.v.set(p.at.x.value, p.at.y.value - p.size.value, p.at.z.value)) : null;
  }

  private mouth(): Vector3 {
    const { rig } = this;
    rig.nose.getWorldPosition(this.lips);
    this.lips.y -= 0.12 * rig.scale.y;
    return this.lips;
  }
  private readonly lips = new Vector3();

  /** You are typing. Busu Busu is all ears. */
  hark(): void {
    if (this.calm) return;
    this.harkUntil = this.clock + 1.3;
    const i = Math.random() < 0.5 ? 0 : 1;
    this.rig.tugs[i].y.kick(2.6);
    this.rig.tugs[i].x.kick((Math.random() - 0.5) * 3);
    this.stir(1);
  }
  private harkUntil = -1;

  /** The numeral's box, in canvas pixels. */
  numeralBox(): { x: number; y: number; width: number; height: number } {
    const half = (this.numeral?.width ?? 0) / 2 + 0.08;
    const a = this.project(this.v.set(NUMERAL_X - half, 2.15, -1));
    const b = this.project(this.v.set(NUMERAL_X + half, 0, -1));
    return { x: a.x, y: a.y, width: b.x - a.x, height: b.y - a.y };
  }

  /** The top of a session's pom-pom, in canvas pixels. */
  topOf(id: string): { x: number; y: number } | null {
    const ball = this.balls?.balls.find((b) => b.id === id);
    return ball ? this.project(this.v.copy(ball.at).setY(ball.at.y + ball.radius)) : null;
  }

  private project(p: Vector3): { x: number; y: number } {
    p.project(this.camera);
    return { x: ((p.x + 1) / 2) * this.width, y: ((1 - p.y) / 2) * this.height };
  }

  /* ─── Hands ────────────────────────────────────────────────────── */

  /** Pointer in canvas pixels, or null when it has left. */
  point(x: number | null, y = 0): void {
    if (x === null) {
      this.pointer.set(9, 9);
      this.over = null;
      return;
    }
    this.pointer.set((x / this.width) * 2 - 1, 1 - (y / this.height) * 2);
    this.pointerSeen = this.clock;
    this.stir(1.5);
  }

  /** What is under the pointer. */
  get spot(): Spot {
    return this.over;
  }

  private sphere(x: number, y: number, z: number, r: number, out: Vector3): boolean {
    const { origin, direction } = this.ray.ray;
    this.w.set(x, y, z).sub(origin);
    const along = this.w.dot(direction);
    const off = this.w.lengthSq() - along * along;
    if (along < 0 || off > r * r) return false;
    out.copy(direction).multiplyScalar(along - Math.sqrt(r * r - off)).add(origin);
    return true;
  }

  private noteUnder: string | null = null;
  private grabbed: string | null = null;
  private earSide = 0;

  private feel(): void {
    this.ray.setFromCamera(this.pointer, this.camera);
    const { rig } = this;
    this.over = null;
    if (Math.abs(this.pointer.x) > 1.02 || Math.abs(this.pointer.y) > 1.02) return;
    let near = Infinity;
    const hit = this.v;
    const consider = (spot: Spot, x: number, y: number, z: number, r: number) => {
      if (!this.sphere(x, y, z, r, hit)) return;
      const d = hit.distanceTo(this.camera.position);
      if (d >= near) return;
      near = d;
      this.over = spot;
      this.hand.copy(hit);
    };
    const occ = this.light.uOcc.value;
    consider("head", occ[0].x, occ[0].y, occ[0].z, occ[0].w * 1.1);
    consider("head", occ[1].x, occ[1].y, occ[1].z, occ[1].w * 1.1);
    consider("belly", occ[2].x, occ[2].y, occ[2].z, occ[2].w * 1.05);
    for (const i of [3, 4, 5, 6]) {
      consider("ear", occ[i].x, occ[i].y, occ[i].z, occ[i].w * 1.1);
      if (this.over === "ear" && near === hit.distanceTo(this.camera.position)) this.earSide = i < 5 ? 0 : 1;
    }
    for (const i of [9, 10]) consider("foot", occ[i].x, occ[i].y, occ[i].z, occ[i].w);
    rig.nose.getWorldPosition(this.handMove);
    consider("nose", this.handMove.x, this.handMove.y, this.handMove.z, 0.11 * rig.scale.x);
    for (const b of this.balls?.balls ?? []) consider("ball", b.at.x, b.at.y, b.at.z, b.radius * 1.05);
    const page = this.notes?.hit(this.ray.ray) ?? null;
    this.noteUnder = page && page.distance < near ? page.id : null;
    if (page && this.noteUnder) {
      this.over = "note";
      this.hand.copy(this.ray.ray.direction).multiplyScalar(page.distance).add(this.ray.ray.origin);
    }
    if (this.over || !this.room) return;
    // Otherwise the hand is on the numeral, the rug, or nothing.
    const { origin, direction } = this.ray.ray;
    if (this.numeral?.visible) {
      const t = (-0.95 - origin.z) / direction.z;
      this.hand.copy(direction).multiplyScalar(t).add(origin);
      if (Math.abs(this.hand.x - NUMERAL_X) < this.numeral.width / 2 + 0.05 && this.hand.y > 0 && this.hand.y < 2.6) {
        this.over = "numeral";
        return;
      }
    }
    const t = (0.08 - origin.y) / direction.y;
    if (t > 0) this.hand.copy(direction).multiplyScalar(t).add(origin);
  }

  private listen(): void {
    const c = this.canvas;
    c.addEventListener("pointermove", this.onMove);
    c.addEventListener("pointerdown", this.onDown);
    c.addEventListener("pointerup", this.onUp);
    c.addEventListener("pointercancel", this.onUp);
    c.addEventListener("pointerleave", this.onLeave);
    c.addEventListener("wheel", this.onWheel, { passive: true });
    document.addEventListener("visibilitychange", this.onVisible);
  }

  private readonly onVisible = () => {
    if (document.hidden) this.halt();
    else if (this.running) this.wake();
  };

  private readonly onMove = (e: PointerEvent) => {
    const box = this.canvas.getBoundingClientRect();
    this.point(e.clientX - box.left, e.clientY - box.top);
    const { press } = this;
    if (!press) return;
    // Let go somewhere we could not hear it.
    if (e.buttons === 0) {
      this.onUp();
      return;
    }
    if (this.inHand) {
      const seconds = Math.max((e.timeStamp - this.inHand.at) / 1000, 0.004);
      const speed = (e.screenX - this.inHand.x) / seconds;
      this.swing.target = this.calm ? 0 : clamp(-speed / 1500, -0.75, 0.75);
      this.inHand = { x: e.screenX, at: e.timeStamp };
      this.stir();
      return;
    }
    const dx = e.clientX - press.x;
    const dy = e.clientY - press.y;
    const pulled = Math.hypot(dx, dy);
    if (pulled > 5) press.moved = true;
    if (!this.room && press.spot && pulled > (press.spot === "ear" ? EAR_GIVES : 6) && this.brain.air < 0.3 && this.events.onPickUp?.()) {
      this.inHand = { x: e.screenX, at: e.timeStamp };
      this.brain.air = 0;
      this.brain.pull = this.brain.pullSide = 0;
      for (const tug of this.rig.tugs) tug.x.target = tug.y.target = 0;
      this.brain.carried = 0;
      this.events.onCue?.("hop");
      return;
    }
    if (press.spot === "numeral" && press.moved) {
      const minutes = Math.round((dx - dy) / 14);
      if (minutes !== press.wound) {
        press.wound = minutes;
        this.events.onWind?.(minutes, false);
      }
    } else if (press.spot === "note" && press.moved && !this.carried && this.grabbed && this.notes) {
      this.carried = this.notes.find(this.grabbed) ?? null;
      if (this.carried) {
        this.notes.hold(this.grabbed);
        this.events.onNoteOpen?.(null);
        this.events.onRustle?.();
      }
    } else if (press.spot === "ear") {
      const tug = this.rig.tugs[this.earSide];
      tug.x.target = clamp(dx / 90, -1.6, 1.6);
      tug.y.target = clamp(-dy / 110, -0.6, 1.5);
    } else if ((press.spot === "belly" || press.spot === "foot") && this.brain.air === 0) {
      this.brain.pull = clamp(-dy / 130, -1.1, 1.5);
      this.brain.pullSide = clamp(-dx / 220, -0.8, 0.8);
    }
  };

  private readonly onWheel = (e: WheelEvent) => {
    const turn = Math.abs(e.deltaX) > Math.abs(e.deltaY) ? e.deltaX : e.deltaY;
    if (this.notes?.haul(turn * 0.006)) this.stir(1.5);
  };

  private readonly onLeave = () => {
    if (!this.press) this.point(null);
  };

  private readonly onDown = (e: PointerEvent) => {
    if (e.button !== 0) return;
    const box = this.canvas.getBoundingClientRect();
    this.point(e.clientX - box.left, e.clientY - box.top);
    this.camera.updateMatrixWorld();
    this.feel();
    this.grabbed = this.noteUnder;
    this.press = { x: e.clientX, y: e.clientY, spot: this.over, wound: 0, moved: false, time: this.clock };
    if (!this.over) return;
    this.canvas.setPointerCapture(e.pointerId);
    if (this.over === "ball" && this.balls) {
      const ball = this.touched();
      if (!ball) return;
      this.camera.getWorldDirection(this.v).negate();
      this.held = { ball, plane: new Plane().setFromNormalAndCoplanarPoint(this.v, ball.at) };
      this.handLast.copy(ball.at);
    }
  };

  private readonly onUp = () => {
    const { press, held } = this;
    this.press = null;
    this.held = null;
    if (this.inHand) {
      this.inHand = null;
      this.brain.carried = null;
      this.swing.target = 0;
      this.rig.pose.stretch.kick(-9);
      this.events.onCue?.("land");
      this.play("shake");
      this.events.onPutDown?.();
      this.stir();
      return;
    }
    if (held) {
      held.ball.speed.clampLength(0, 9);
      held.ball.asleep = false;
    }
    if (this.carried) {
      this.dropNote(this.carried);
      this.carried = null;
      return;
    }
    if (press?.spot === "ear") {
      const tug = this.rig.tugs[this.earSide];
      const far = Math.hypot(tug.x.target, tug.y.target);
      tug.x.target = tug.y.target = 0;
      if (far > 0.5) {
        this.play(Math.random() < 0.6 ? "boop" : "shake");
        return;
      }
    }
    if (this.brain.air > 0) {
      this.letGo();
      return;
    }
    if (held && this.settleOnHead(held.ball)) return;
    const pulled = Math.abs(this.brain.pull) > 0.35;
    this.brain.pull = 0;
    this.brain.pullSide = 0;
    if (!press) return;
    if (press.spot === "numeral" && press.moved) {
      this.events.onWind?.(press.wound, true);
      return;
    }
    if (pulled) {
      this.rig.pose.stretch.kick(-6);
      this.play("giggle");
    } else if (!press.moved && this.clock - press.time < 0.6) {
      if (press.spot === "note" && this.grabbed) {
        this.openNote(this.notes?.opened?.note.id === this.grabbed ? null : this.grabbed);
        return;
      }
      if (this.notes?.opened) this.openNote(null);
      const twice = this.clock - this.tapped.at < 0.42 && this.tapped.spot === press.spot;
      this.tapped = { at: this.clock, spot: press.spot, count: this.clock - this.tapped.at < 1.1 && this.tapped.spot === press.spot ? this.tapped.count + 1 : 1 };
      if (press.spot === "nose" && this.tapped.count >= 3) {
        this.tapped.count = 0;
        this.play("blast");
        return;
      }
      if (twice && press.spot === "head") {
        this.comeCloser();
        return;
      }
      if (press.spot === "nose") this.play("boop");
      else if (press.spot === "ear") this.play("twitch");
      else if (press.spot === "belly") this.play("giggle");
      else if (press.spot === "foot") this.play("hop");
      else if (press.spot === "head") this.play("nod");
      this.events.onTap?.(press.spot);
    }
  };

  private tapped: { at: number; spot: Spot; count: number } = { at: -9, spot: null, count: 0 };
  private carried: Pinned | null = null;
  /** Busu Busu itself, being carried: where the hand was last. */
  private inHand: { x: number; at: number } | null = null;
  private readonly swing = new Spring(0, 46, 4.6);

  /** Let go near the mouth and it is gone. Anywhere else, back on the line. */
  private dropNote(p: Pinned): void {
    if (this.brain.hungry > 0.5) this.feedNote(p.note.id);
    else {
      this.notes?.release(p);
      this.events.onRustle?.();
    }
  }

  /** Put down on its head, a pom-pom stays there. For a while. */
  private settleOnHead(ball: Ball): boolean {
    if (this.calm || this.near.target === 1 || this.shot === "week") return false;
    this.crown(this.v);
    const { x, y } = this.project(this.w.copy(ball.at));
    const head = this.project(this.v);
    const metre = this.height / 4.1;
    if (Math.abs(x - head.x) > 0.6 * metre || y > head.y + 0.3 * metre || y < head.y - 1 * metre) return false;
    if (this.balanced) this.balanced = this.unbalance();
    ball.home = new Vector3().copy(ball.at);
    this.balanced = { ball, until: this.clock + BALANCE_S };
    this.brain.balancing = true;
    this.events.onMoment?.("balanced");
    this.stir();
    return true;
  }

  /** Round and round and round. */
  private readonly circling = { last: 0, sum: 0 };
  private spinning(dt: number): void {
    const { circling, brain } = this;
    const at = this.crown(this.v).setY(this.v.y - 0.5 * this.rig.scale.y).project(this.camera);
    const x = (this.pointer.x - at.x) * this.width;
    const y = (this.pointer.y - at.y) * this.height;
    const angle = Math.atan2(y, x);
    let step = angle - circling.last;
    if (step > Math.PI) step -= Math.PI * 2;
    if (step < -Math.PI) step += Math.PI * 2;
    circling.last = angle;
    circling.sum *= Math.max(0, 1 - dt * 0.22);
    if (this.over === "head" || this.press || Math.abs(this.pointer.x) > 1 || Math.hypot(x, y) > this.height * 1.1) return;
    circling.sum += step;
    if (Math.abs(circling.sum) < Math.PI * 4.4 || brain.walking || brain.air > 0 || brain.balancing || (brain.doing && !IDLE.has(brain.doing))) return;
    circling.sum = 0;
    this.play("dizzy");
    this.events.onMoment?.("dizzy");
  }

  /** The pom-pom nearest to where the hand landed. */
  private touched(): Ball | null {
    let best: Ball | null = null;
    let near = Infinity;
    for (const b of this.balls?.balls ?? []) {
      const gap = b.at.distanceTo(this.hand) - b.radius;
      if (gap < near) [best, near] = [b, gap];
    }
    return best;
  }

  private hovered: string | null = null;
  private hover(): void {
    const id = this.over === "ball" && !this.held ? (this.touched()?.id ?? null) : null;
    if (id === this.hovered) return;
    this.hovered = id;
    this.events.onHover?.(id);
  }

  private handle(dt: number): void {
    const { brain } = this;
    this.blowUp(dt);
    this.spinning(dt);
    this.balance();
    if (this.clock - this.pointerSeen < 8 || this.press) this.feel();
    this.hover();
    this.handMove.subVectors(this.hand, this.handLast);
    const pace = dt > 0 ? this.handMove.length() / dt : 0;
    let hungry = 0;
    if (this.carried && this.notes) {
      const z = 0.95;
      this.ray.setFromCamera(this.pointer, this.camera);
      const { origin, direction } = this.ray.ray;
      this.v.copy(direction).multiplyScalar((z - origin.z) / direction.z).add(origin);
      const gap = this.w.copy(this.v).sub(this.mouth()).setZ(0).length();
      hungry = 1 - clamp((gap - 0.45) / 1.1);
      this.interest.copy(this.v);
      this.v.y += this.carried.size.value * 0.42;
      this.notes.move(this.carried, this.v);
      this.stir(1);
    }
    const flying = this.notes?.pinned.find((p) => p.place === "eaten");
    if (flying) {
      hungry = 1;
      this.interest.copy(flying.mesh.position);
    }
    brain.hungry += (hungry - brain.hungry) * clamp(dt * 11);
    if (hungry < 0.01 && brain.hungry < 0.02) brain.hungry = 0;
    if (this.notes && !this.keyed) this.notes.hovered = this.over === "note" && !this.carried ? this.noteUnder : null;
    if (this.over === "note" && !this.carried && pace > 0.6) {
      const p = this.notes?.find(this.noteUnder);
      p?.swing.kick(clamp(this.handMove.x * 1.6, -0.5, 0.5));
      p?.flap.kick(-clamp(pace * 0.03, 0, 0.25));
    }
    if (this.carried || flying) {
      brain.interest = this.interest;
      this.handLast.copy(this.hand);
      return;
    }
    if (this.held && this.balls) {
      const { ball, plane } = this.held;
      this.ray.setFromCamera(this.pointer, this.camera);
      if (this.ray.ray.intersectPlane(plane, this.v)) {
        this.v.y = Math.max(this.v.y, ball.radius);
        ball.asleep = false;
        ball.speed.subVectors(this.v, ball.at).multiplyScalar(14);
        ball.spin.set(ball.speed.z, 0, -ball.speed.x);
      }
      brain.interest = ball.at;
      return;
    }

    const onFur = (this.over === "head" || this.over === "nose" || this.over === "ear") && (!this.press || this.press.spot === "head" || this.press.spot === "nose");
    // Only a moving hand strokes: Busu Busu turning under a still one does not count.
    const stroke = onFur && pace > 0.25 && pace < 14 && this.clock - this.pointerSeen < 0.12 ? 1 : 0;
    this.stroked = clamp(this.stroked + (stroke ? dt * 1.9 : -dt * 1.1), 0, 1.25);
    const pet = clamp((this.stroked - 0.35) / 0.5);
    brain.petting += (pet - brain.petting) * clamp(dt * 7);
    brain.petSide = clamp((this.hand.x - this.rig.position.x) * 1.8, -1, 1);
    const petting = brain.petting > 0.35;
    if (petting !== this.purring) {
      this.purring = petting;
      this.events.onPet?.(petting);
    }
    if (petting) this.stir(1);

    this.handForce += ((this.over || this.room ? clamp(pace * 0.4, 0.25, 1) : 0) * (Math.abs(this.pointer.x) <= 1 ? 1 : 0) - this.handForce) * clamp(dt * 9);
    this.handMove.normalize();
    const touching = this.over === "head" || this.over === "nose" || this.over === "belly" || this.over === "foot" || this.over === "ear";
    for (const part of this.rig.furParts) {
      if (!touching) {
        part.fur.uTouch.value.w = 0;
        continue;
      }
      this.v.copy(this.hand);
      part.worldToLocal(this.v);
      part.fur.uTouch.value.set(this.v.x, this.v.y, this.v.z, 0.2);
      this.w.copy(this.handMove).transformDirection(part.matrixWorld.clone().invert());
      part.fur.uStroke.value.set(this.w.x, this.w.y, this.w.z, this.handForce);
    }
    this.numeral?.stroke(this.hand, this.handMove, this.over === "numeral" ? this.handForce : 0);
    this.room?.brush(this.hand, this.handMove, this.over ? 0 : this.handForce);
    // A hand moving through the wool sends loose balls rolling.
    if (!this.over && pace > 2) for (const b of this.balls?.balls ?? []) {
      if (b.home || b.at.distanceTo(this.hand) > b.radius + 0.12) continue;
      b.asleep = false;
      b.speed.addScaledVector(this.handMove, Math.min(pace, 8) * 0.05);
    }
    this.handLast.copy(this.hand);

    const loose = this.balls?.balls.find((b) => !b.asleep && !b.home && b.speed.lengthSq() > 0.25);
    if (this.clock < this.harkUntil) brain.interest = this.interest.set(-1.6, 2.1, 2);
    else if (loose) {
      brain.interest = loose.at;
      this.stir(1);
    } else if (this.clock - this.pointerSeen < 3.5 && Math.abs(this.pointer.x) <= 1) {
      this.ray.setFromCamera(this.pointer, this.camera);
      const { origin, direction } = this.ray.ray;
      this.interest.copy(direction).multiplyScalar((2.4 - origin.z) / direction.z).add(origin);
      brain.interest = this.interest;
    } else if (!this.outside) brain.interest = null;
  }
  private readonly interest = new Vector3();
  private outside = false;

  /** The companion watches the pointer anywhere on the screen. -1..1 each way. */
  lookTowards(x: number, y: number): void {
    this.outside = true;
    this.interest.set(x * 3.4, 1.35 - y * 2, 2.6);
    this.brain.interest = this.interest;
  }

  lookAbout(): void {
    this.outside = false;
    this.brain.interest = null;
  }

  /* ─── Camera and clockwork ─────────────────────────────────────── */

  private frameShot(instant: boolean): void {
    if (!this.room) {
      // Fit the ears and a hop inside a small square window.
      this.eye[1].snap(EYE.high);
      this.eye[2].snap(EYE.far);
      this.aim[1].snap(EYE.aim);
      return;
    }
    const shot = this.view ?? SHOTS[this.shot];
    // Tall windows step back so nothing falls off the sides.
    const back = this.view ? 1 : Math.max(1, 1.5 / this.camera.aspect);
    shot.eye.forEach((v, i) => (this.eye[i].target = i === 2 ? v * back : v));
    shot.aim.forEach((v, i) => (this.aim[i].target = v));
    this.busuX.target = shot.busu;
    if (instant) [...this.eye, ...this.aim, this.busuX].forEach((s) => s.snap());
    if (this.balls) {
      this.balls.bounds.eye = shot.eye[2] * back;
      this.balls.bounds.slope = Math.tan((this.camera.fov * Math.PI) / 360) * this.camera.aspect * 0.98;
    }
  }

  /**
   * How much of the canvas, from the top, can always be seen. Pictures are composed
   * for that part; the rest is more floor, for when a phone's browser puts its bars away.
   */
  setSafeHeight(height: number | null): void {
    if (height === this.safeHeight) return;
    this.safeHeight = height;
    this.resize();
  }
  private safeHeight: number | null = null;

  resize(): void {
    this.width = this.canvas.clientWidth || 1;
    this.height = this.canvas.clientHeight || 1;
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2) * this.quality);
    this.renderer.setSize(this.width, this.height, false);
    if (this.room) {
      const safe = this.safeHeight;
      if (safe && safe < this.height) this.camera.setViewOffset(this.width, safe, 0, 0, this.width, this.height);
      else {
        this.camera.clearViewOffset();
        this.camera.aspect = this.width / this.height;
        this.camera.updateProjectionMatrix();
      }
    } else if (this.walk) this.walk.resize(this.width, this.height);
    else {
      // Same lens, more air around it: room for ears and hops.
      const s = PORTRAIT;
      this.camera.setViewOffset(s, s, (s - this.width) / 2, s - this.height, this.width, this.height);
    }
    this.frameShot(true);
    this.stir();
    // Sizing a canvas wipes it, so fill it again before anyone sees.
    if (this.running) this.renderer.render(this.scene, this.camera);
  }

  /** Something is happening: draw at full rate for a while. */
  stir(seconds = 2.5): void {
    this.lively = Math.max(this.lively, seconds);
    if (this.running && !this.frame && !document.hidden) this.wake();
  }

  start(): void {
    this.running = true;
    this.brain.camera.set(0, 1.7, 9);
    this.wake();
  }

  /** Stop drawing altogether, for when nobody can see. `start` picks up again. */
  sleep(): void {
    this.running = false;
    this.halt();
  }

  private wake(): void {
    this.last = 0;
    if (!this.frame) this.frame = requestAnimationFrame(this.tick);
  }

  private halt(): void {
    cancelAnimationFrame(this.frame);
    this.frame = 0;
  }

  /** The one walking across the screen needs the machine more than this one does. */
  upstaged = false;

  /** Full rate while anything moves, a gentle idle when it does not. */
  private get rate(): number {
    const active = this.lively > 0 || this.brain.busy || this.held !== null || this.brain.walking || (this.balls?.awake ?? false)
      || (this.notes?.busy ?? false) || Math.abs(this.near.velocity) > 0.02;
    if (this.walk) return this.walk.gone ? 4 : 240;
    if (this.upstaged) return 10;
    if (this.calm) return active ? 60 : 4;
    if (!this.room) return active ? 40 : 20;
    // Behind another window, half as often is plenty.
    return active ? 60 : document.hasFocus() ? 24 : 12;
  }

  private readonly tick = (now: number) => {
    this.frame = requestAnimationFrame(this.tick);
    if (this.last === 0) this.last = now - 16;
    const wait = 1000 / this.rate;
    if (now - this.lastDraw < wait - 3) return;
    const spent = now - this.lastDraw;
    this.lastDraw = now;
    const dt = Math.min((now - this.last) / 1000, 0.06);
    this.last = now;
    this.lively -= dt;
    this.govern(spent, wait);
    this.advance(dt);
    this.renderer.render(this.scene, this.camera);
    for (const follow of this.followers) follow();
    if (this.numeral && this.clock > 1 && this.lively < 0) this.numeral.warm();
  };

  /** Give up sharpness, then hair, before giving up smoothness. */
  private govern(spent: number, wait: number): void {
    // A new size takes a moment, and never in the middle of a walk.
    if (wait > 20 || spent > 200 || (this.walk && !this.walk.here)) return;
    this.slow = clamp(this.slow + (spent > 24 ? 1 : -0.6), 0, 60);
    if (this.slow < 45 || this.quality <= 0.55) return;
    this.slow = 0;
    this.quality *= 0.82;
    this.resize();
  }

  private advance(dt: number): void {
    this.clock += dt;
    this.light.uTime.value = this.clock;
    for (const s of this.eye) s.step(dt);
    for (const s of this.aim) s.step(dt);
    this.busuX.step(dt);
    this.dim.step(dt);
    this.near.step(dt);
    // Straight back and up a little, so the floor stays where it was.
    this.berth.target = (this.shot === "home" || this.shot === "break") && this.room && this.near.target === 0 ? clamp(this.rig.scale.x - 1.06 + this.rig.pose.float.value * 0.5, 0, 0.6) : 0;
    const way = this.berth.step(dt);
    this.shiver.step(dt);
    const sway = this.calm || !this.room || Math.abs(this.pointer.x) > 1 ? 0 : 1;
    this.camera.position.set(this.eye[0].value + this.pointer.x * 0.22 * sway, this.eye[1].value + this.pointer.y * 0.1 * sway + this.shiver.value * 0.06 + way * 0.8, this.eye[2].value + way * 2.4);
    this.v.set(this.aim[0].value, this.aim[1].value + way * 0.8, this.aim[2].value);
    this.camera.lookAt(this.v);
    this.camera.updateMatrixWorld();
    const { walk } = this;
    if (walk) {
      walk.update(dt);
      walk.frame(this.camera);
      this.facing.target = walk.heading;
      this.brain.falling = walk.airborne;
      const puffed = 1 + walk.closeness * 0.16;
      for (const part of this.rig.furParts) part.fur.uGrow.value = puffed;
    }
    this.brain.camera.copy(this.camera.position);

    const { rig, room } = this;
    if (room) this.visit();
    this.brain.grown = room && this.shot === "home" && this.brain.mood === "asking" && this.near.target === 0 ? 0.24 : 0;
    const near = this.near.value;
    const { float, slide } = rig.pose;
    const x = this.busuX.value + (this.view ? 0 : GLASS.x - this.busuX.value) * near;
    rig.position.set(x + slide.value * (room ? 1 : 0.35), (room ? 0.07 * (1 - near) : 0) + Math.max(float.value, 0) * (room ? 1 : 0.6) + (walk?.lift ?? 0), GLASS.z * near);
    // Held by the scruff, the rest of it hangs and swings.
    this.swing.target *= Math.exp(-dt * 7);
    rig.rotation.z = this.swing.step(dt);
    rig.position.x += Math.sin(rig.rotation.z) * GRIP;
    rig.position.y += (1 - Math.cos(rig.rotation.z)) * GRIP;
    rig.drag = 1 - 0.85 * clamp(Math.abs(this.near.velocity) * 2);
    this.facing.step(dt);
    rig.rotation.y = this.facing.value - (room ? x * 0.13 : 0) + rig.whirl;
    const hurry = this.busuX.velocity;
    this.handle(dt);
    this.brain.update(dt);
    if (Math.abs(hurry) > 0.4) rig.pose.tilt.target -= clamp(hurry * 0.12, -0.35, 0.35);
    rig.update(dt);
    if (room) {
      room.rug.position.x = this.busuX.value;
      if (this.sign?.visible) room.word.value.set(0, 30);
      else room.word.value.set(NUMERAL_X, this.numeral?.visible ? this.numeral.width / 2 : -9);
      const d = this.dim.value;
      room.dim.value = d;
      this.light.uKeyColor.value.copy(this.paint.key).multiplyScalar(d);
      this.light.uSkyColor.value.copy(this.paint.sky).multiplyScalar(d);
    }
    if (this.view) this.growProps(dt);
    this.numeral?.update(dt);
    this.sign?.update(dt);
    const eaten = this.notes?.update(dt, this.mouth(), this.dim.value);
    if (eaten) this.swallow(eaten);
    if (this.balls) {
      const { x, y, z } = rig.position;
      const s = rig.scale.x;
      this.bumpers[0] = [x, y + 0.55 * s, z, (0.62 + rig.pose.fat.value * 0.22) * s];
      this.bumpers[1] = [x, y + 1.43 * s, z + 0.05, 0.74 * s];
      this.bumpers[2] = [x - 0.25 * s, y + 0.08, z + 0.3 * s, 0.24 * s];
      this.bumpers[3] = [x + 0.25 * s, y + 0.08, z + 0.3 * s, 0.24 * s];
      this.balls.update(dt, this.bumpers);
      this.bat();
    }
  }

  private swallow(id: string): void {
    const { brain } = this;
    brain.hungry = 0;
    brain.meal = Math.min(1, brain.meal + 0.3);
    this.notes?.set(this.notes.pinned.filter((p) => p.note.id !== id).map((p) => p.note));
    if (brain.meal > 0.55) this.play("munch", "burp");
    else this.play("munch");
    this.events.onNoteEaten?.(id);
  }

  private readonly bumpers: Bumper[] = [[0, 0, 0, 0], [0, 0, 0, 0], [0, 0, 0, 0], [0, 0, 0, 0]];
  private nextBat = 0;

  /** A ball rolling close by is too good to ignore. */
  private bat(): void {
    if (!this.balls || this.clock < this.nextBat || this.brain.busy || this.brain.mood !== "focus" || this.held) return;
    const x = this.rig.position.x;
    for (const b of this.balls.balls) {
      if (b.asleep || b.home || b.speed.lengthSq() < 0.5 || Math.hypot(b.at.x - x, b.at.z - 0.3) > 1.05) continue;
      const side = Math.sign(b.at.x - x) || 1;
      this.brain.play("kick", side);
      b.speed.set(side * 3.2, 2.6, 0.9);
      this.nextBat = this.clock + 2.5;
      return;
    }
  }

  dispose(): void {
    this.running = false;
    this.halt();
    const c = this.canvas;
    c.removeEventListener("pointermove", this.onMove);
    c.removeEventListener("pointerdown", this.onDown);
    c.removeEventListener("pointerup", this.onUp);
    c.removeEventListener("pointercancel", this.onUp);
    c.removeEventListener("pointerleave", this.onLeave);
    c.removeEventListener("wheel", this.onWheel);
    document.removeEventListener("visibilitychange", this.onVisible);
    this.rig.dispose();
    this.room?.dispose();
    this.numeral?.dispose();
    this.sign?.dispose();
    this.notes?.dispose();
    this.balls?.dispose();
    this.walk?.dispose();
    this.renderer.dispose();
  }
}
