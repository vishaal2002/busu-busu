import { clamp } from "../../src/busu3d/math";
import { reseed } from "./random";
import { shotList } from "./shots";
import { World } from "./world";

export const FPS = 30;
/** The world moves in steps this small, whatever is being asked of it. */
const STEP = 1 / 480;
/** The shutter is open for half of every frame, as on film. */
const OPEN = 8;

const fresh = () => ({ jumps: 0, slammed: false, black: 0, word: null, breath: 0, sun: null, up: null, rise: 0, reach: 0, drops: 0, ask: Infinity, letters: 0 });

export class Player {
  constructor(st, { density = 1, pictures = 16 } = {}) {
    this.st = st;
    this.pictures = pictures;
    this.w = new World(st, density);
    Object.assign(this.w, { W: st.W, H: st.H });
    this.shot = null;
    this.steps = 0;
  }

  shotAt(time) {
    return shotList.find((s) => time < s.end) ?? shotList.at(-1);
  }

  enter(shot) {
    const { w } = this;
    w.reset();
    Object.assign(w, fresh());
    reseed([...shot.name].reduce((n, c) => n * 31 + c.charCodeAt(0), 7));
    this.shot = shot;
    this.fired = 0;
    this.steps = -Math.round(shot.warm / STEP);
    w.now = shot.start;
    for (const word of Object.values(w.words)) word.sign.visible = false;
    shot.setup(w);
    if (w.word) {
      const [key, rows] = w.word;
      this.wool = w.words[key];
      if (typeof rows[0] === "number") this.wool.line(...rows);
      else this.wool.lay(rows);
      const { wool } = w.room.stage.paint;
      this.wool.sign.tint(wool.r, wool.g, wool.b);
    } else this.wool = null;
    for (const set of [w.room, w.desktop]) {
      set.show(set === w[shot.set]);
      set.rig.settle();
      set.stage.advance(0);
    }
    // Long enough for everything to come to rest before anyone looks.
    while (this.steps < 0) this.step(1 / 120);
  }

  get local() {
    return this.steps * STEP;
  }

  step(size = STEP) {
    const { w, shot } = this;
    const before = this.local;
    this.steps = Math.round(this.steps + size / STEP);
    const t = Math.min(this.steps, this.steps) * STEP;
    const dt = t - before;
    w.now = shot.start + t;
    while (this.fired < shot.cues.length && shot.cues[this.fired][0] <= t) shot.cues[this.fired++][1](w);
    if (this.wool && t >= 0.02 && !this.wool.sign.shown) {
      this.wool.sign.show(1);
      w.log("film", "wool");
    }
    shot.step?.(w, t, dt);
    const set = w[shot.set];
    const { stage, light, brain } = set;
    brain.nextHabit = Infinity;
    stage.advance(dt);
    shot.after?.(w);
    const { lamp } = w;
    light.uKeyColor.value.copy(stage.paint.key).multiplyScalar(lamp.key);
    light.uSkyColor.value.copy(stage.paint.sky).multiplyScalar(lamp.sky);
    light.uRimColor.value.copy(stage.paint.rim).multiplyScalar(lamp.rim);
    if (w.sun !== null) light.uKeyDir.value.set(-0.5 + w.sun * 0.55, 0.74 - Math.abs(w.sun) * 0.22, 0.62).normalize();
    if (shot.set === "room") {
      stage.room.dim.value = lamp.paper;
      this.wool?.update(dt);
      if (w.laptop.visible) {
        w.laptop.update(stage.paint);
        for (const { color } of w.laptop.coats) color.value.multiplyScalar(0.85);
      }
      w.dust.uniforms.uColor.value.copy(stage.paint.rim);
      w.dust.uniforms.uShown.value = w.dustLevel;
    }
  }

  aim(t) {
    const { w, shot } = this;
    const set = w[shot.set];
    const { camera } = set;
    if (!shot.cam) return { scene: set.scene, camera, focus: 10, aperture: 0 };
    const c = shot.cam(t, w.portrait, w);
    // Somebody is holding it, very carefully.
    const s = shot.start + t;
    const sway = (f, p) => Math.sin(s * f + p) * 0.6 + Math.sin(s * f * 2.3 + p * 2) * 0.4;
    const far = Math.hypot(c.eye[0] - c.aim[0], c.eye[1] - c.aim[1], c.eye[2] - c.aim[2]);
    camera.clearViewOffset();
    camera.fov = c.fov;
    camera.aspect = w.aspect;
    camera.updateProjectionMatrix();
    camera.position.set(c.eye[0] + sway(0.7, 1) * far * 0.0022, c.eye[1] + sway(0.9, 4) * far * 0.0018, c.eye[2]);
    camera.up.set(Math.sin(c.roll ?? 0), Math.cos(c.roll ?? 0), 0);
    w.v.set(...c.aim);
    w.v.x += sway(0.6, 2) * far * 0.0012;
    w.v.y += sway(0.8, 3) * far * 0.0012;
    camera.lookAt(w.v);
    camera.updateMatrixWorld();
    const forward = camera.getWorldDirection(w.v).clone();
    const focus = forward.dot(w.v.set(...c.focus).sub(camera.position));
    return { scene: set.scene, camera, focus, aperture: c.aperture };
  }

  /** Brings the world to this moment, playing the shot again from the top if it has to go back. */
  seek(time) {
    const shot = this.shotAt(time);
    const goal = Math.round(clamp(time - shot.start, 0, 99) / STEP);
    if (shot !== this.shot || goal < this.steps) this.enter(shot);
    while (this.steps < goal) this.step();
    return this.local;
  }

  draw(time, only = null) {
    if (only) this.shotAt = () => only;
    const t = this.seek(time);
    const { w, shot, pictures } = this;
    const look = shot.look(t, w);
    let open = 0;
    w[shot.set].lens.expose(pictures, (k) => {
      const due = Math.floor((k * OPEN) / pictures);
      while (open < due) {
        this.step();
        open++;
      }
      return this.aim(this.local);
    }, look, time);
    return { shot, t, look };
  }

  /** Runs the whole film without a picture, and returns everything that could be heard. */
  listen() {
    const { events } = this.w;
    const heard = [];
    for (const shot of shotList) {
      events.length = 0;
      this.enter(shot);
      const goal = Math.round((shot.end - shot.start) / STEP);
      while (this.steps < goal) this.step();
      // What happened while it was getting ready is not in the picture.
      heard.push(...events.filter((e) => e.t >= shot.start && e.t < shot.end));
    }
    events.length = 0;
    this.shot = null;
    return heard;
  }
}
