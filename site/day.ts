import type { Stage, View } from "../src/busu3d/stage";
import type { DaySignal } from "../src/state/store";
import { SCENES, type Fit, type SceneId } from "./scenes";

const LENS = Math.tan((12 * Math.PI) / 180);
/** How far in front of its rug Busu Busu is with its nose on the glass, in metres. */
const GLASS = 4.35;
/** From how high up tall windows look. */
const EYE_LEVEL = 2;
/** Air between the words and the wool, in pixels. */
const AIR = 10;
/** What the clock says at the top of the second scene. */
const START_MINUTES = 25;
/** The paint changes while the edge between two scenes crosses the middle of the window. */
const FROM = 0.72;
const TO = 0.28;

const clamp = (v: number) => Math.min(1, Math.max(0, v));
const ease = (t: number) => t * t * (3 - 2 * t);

/** Turns how far down the page you are into what Busu Busu is doing. */
export class Day {
  private index = -1;
  private edges: { top: number; height: number }[] = [];
  private view = 1;
  private size = "";
  private wide = true;

  constructor(private readonly stage: Stage, private readonly onScene: (id: SceneId, paint: DaySignal) => void) {}

  /** Call when the page or the window changes size. */
  measure(scroll: number): void {
    // On phones the browser's own bars come and go. Compose for when they are there.
    this.view = document.querySelector<HTMLElement>(".svh")?.offsetHeight || window.innerHeight;
    this.stage.setSafeHeight(this.view);
    const aspect = window.innerWidth / this.view;
    const size = `${window.innerWidth} ${this.view}`;
    const resized = size !== this.size;
    this.size = size;
    this.wide = aspect > 1;
    this.edges = SCENES.map(({ id }) => {
      const box = document.getElementById(id)?.getBoundingClientRect();
      return { top: (box?.top ?? 0) + scroll, height: box?.height ?? 1 };
    });
    this.stage.fitSign(this.wide ? SCENES[0].wide.eye[2] * LENS * aspect * 0.95 : 1.9, !this.wide);
    if (this.index >= 0) this.stage.setView(this.framing(this.index), resized);
    this.update(scroll);
  }

  update(scroll: number): void {
    const { edges, stage } = this;
    const view = window.innerHeight;
    if (edges.length === 0) return;
    let index = 0;
    while (index < edges.length - 1 && edges[index + 1].top - scroll < view / 2) index++;
    if (index !== this.index) this.enter(index);

    // Which two paints we are between.
    const edge = edges.findIndex((e, i) => i > 0 && (e.top - scroll) / view > TO);
    if (edge < 0) stage.setPaint(SCENES[SCENES.length - 1].paint);
    else {
      const t = clamp((FROM - (edges[edge].top - scroll) / view) / (FROM - TO));
      stage.setPaintBetween(SCENES[edge - 1].paint, SCENES[edge].paint, ease(t));
    }

    if (SCENES[index].id === "tired") {
      const { top, height } = edges[index];
      const through = clamp(((scroll - top) / Math.max(height - view, 1)) * 1.12 - 0.04);
      stage.setMinutes(Math.round(START_MINUTES * (1 - through)));
      stage.setMood(through >= 1 ? "asleep" : "focus", 1 - through);
    }
  }

  private enter(index: number): void {
    const first = this.index < 0;
    this.index = index;
    const scene = SCENES[index];
    const { stage } = this;
    stage.setDark(0);
    stage.setBreath(null);
    stage.setProps(scene.props, first && scene.props !== "sign");
    stage.setView(this.framing(index), first);
    stage.setMood(scene.mood, scene.energy);
    if (scene.id === "hello") stage.play("wave");
    if (scene.id === "worry") stage.play("tilt");
    if (scene.id === "download") stage.play("stretch", "wave");
    if (scene.id === "coffee") stage.play("clap");
    this.onScene(scene.id, scene.paint);
  }

  /** The closest look at a piece of the room that still leaves the words alone. */
  private between(id: SceneId, fit: Fit): View {
    const part = document.querySelector<HTMLElement>(`#${id} .part`);
    const from = part?.getBoundingClientRect().top ?? 0;
    const find = (words: string) => part?.querySelector(words)?.getBoundingClientRect();
    const bar = document.querySelector<HTMLElement>(".bar")?.offsetHeight ?? 0;
    const top = (fit.below === ".bar" || !fit.below ? bar : (find(fit.below)?.bottom ?? from + bar) - from) + AIR;
    const bottom = fit.above ? (find(fit.above)?.top ?? from + this.view) - from - AIR : Math.min(part?.offsetHeight ?? this.view, this.view);
    // Where there is hardly any, it stands half out of the picture instead of behind the words.
    const room = Math.max(bottom - top, this.view * 0.3);
    const metre = Math.min(room / (fit.high - fit.low), (window.innerWidth * 0.98) / (fit.half * 2), this.view * 0.32);
    const far = this.view / (2 * LENS * metre);
    const off = 1 - (Math.max(bottom - room, top) + room / 2) / (this.view / 2);
    const tilt = Math.atan(((fit.low + fit.high) / 2 - EYE_LEVEL) / far) - Math.atan(off * LENS);
    const eye = far + GLASS * fit.near;
    const x = fit.middle ?? 0;
    return { busu: fit.busu, near: fit.near, eye: [x, EYE_LEVEL, eye], aim: [x, EYE_LEVEL + Math.tan(tilt) * eye, 0] };
  }

  /** Squarer windows see it all from a little further back. */
  private framing(index: number): View {
    if (!this.wide) return this.between(SCENES[index].id, SCENES[index].tall);
    const { eye, ...rest } = SCENES[index].wide;
    const back = index === 0 ? 1 : Math.max(1, 1.45 / (window.innerWidth / this.view));
    return { ...rest, eye: [eye[0], eye[1], eye[2] * back] };
  }

  /** Back to how this part of the page began. */
  resume(): void {
    const scene = SCENES[Math.max(this.index, 0)];
    this.stage.setDark(0);
    this.stage.setBreath(null);
    this.stage.setMood(scene.mood, scene.energy);
  }
}
