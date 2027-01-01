import { Group, Vector3 } from "three";
import { Stage } from "../../src/busu3d/stage";
import { PAINTS } from "../../src/busu3d/moods";
import { Desk } from "./desk";
import { Dust } from "./dust";
import { Laptop } from "./laptop";
import { Lens } from "./lens";
import { snapshot } from "./snapshot";
import { Wool } from "./wool";

const FONT = "'Gabarito Variable'";
const BIG = `800 190px ${FONT}`;
const WORDS = `800 176px ${FONT}`;

function canvasIn(holder) {
  const canvas = document.createElement("canvas");
  canvas.style.cssText = "position:absolute;inset:0;width:100%;height:100%;display:block";
  holder.appendChild(canvas);
  canvas.getContext("webgl2", { alpha: true, antialias: false, preserveDrawingBuffer: true, powerPreference: "high-performance" });
  return canvas;
}

/** The app's own Stage, without its clock: here the film says what time it is. */
class Set {
  constructor(holder, options, log) {
    this.canvas = canvasIn(holder);
    const say = (kind) => (value) => log(kind, value);
    this.stage = new Stage(this.canvas, { calm: false, ...options }, {
      onCue: say("cue"), onKnock: say("knock"), onRustle: say("rustle"), onStep: say("step"), onHere: say("here"), onMoment: say("moment"), onNoteEaten: say("eaten"),
    });
    const { stage } = this;
    this.scene = stage.scene;
    this.camera = stage.camera;
    this.light = stage.light;
    this.rig = stage.rig;
    this.brain = stage.brain;
    this.mount = new Group();
    this.scene.add(this.mount);
    this.mount.add(this.rig);
    this.lens = new Lens(stage.renderer, options.scale ?? 1);
  }

  show(shown) {
    this.canvas.style.display = shown ? "block" : "none";
  }
}

export class World {
  constructor(st, density) {
    this.portrait = st.isPortrait;
    this.aspect = st.W / st.H;
    this.events = [];
    this.now = 0;
    const log = (kind, value) => this.events.push({ t: Number(this.now.toFixed(4)), kind, value });
    this.log = log;

    /* ─── The room ─── */
    const room = (this.room = new Set(st.glContainer, { room: true, numeralFont: BIG, sign: "busu busu", paperFont: FONT, density }, log));
    const { stage, scene, light } = room;
    stage.view = { eye: [0, 1.8, 10], aim: [0, 1.3, 0], busu: 0, near: 0 };
    this.small = new Desk(3840, 2400);
    this.small.draw(0, true);
    this.laptop = new Laptop(light, this.small.texture);
    this.dust = new Dust(light);
    this.dust.uniforms.uTall.value = st.H;
    scene.add(this.laptop, this.dust);
    this.words = {};
    for (const [key, text] of Object.entries({ wound: "wound up", worn: "worn out", stiff: "stiff" })) {
      this.words[key] = new Wool(light, WORDS, text, density * 0.8);
      scene.add(this.words[key].sign);
    }

    /* ─── The desktop ─── */
    const desktop = (this.desktop = new Set(st.glContainer, { room: false, screen: true, density, scale: 1.5 }, log));
    this.big = new Desk(st.W * 1.5, st.H * 1.5);
    this.big.draw(0, true);
    desktop.scene.background = this.big.texture;

    this.v = new Vector3();
    this.reset = snapshot(room, desktop, this.laptop, this.dust, this.words);
  }

  paints = PAINTS;
}
