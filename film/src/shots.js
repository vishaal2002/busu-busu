import { Color, Vector3 } from "three";
import { clamp, mix, smooth } from "../../src/busu3d/math";
import { blend, PAINTS } from "../../src/busu3d/moods";
import { WOOL } from "../../src/busu3d/wool";
import { SHOTS } from "./timeline";
import { TYPED } from "./desk";

const ease = (t) => smooth(0, 1, t);
const outExpo = (t) => (t >= 1 ? 1 : 1 - 2 ** (-10 * clamp(t)));
const inOut = (t) => { const k = clamp(t); return k < 0.5 ? 8 * k ** 4 : 1 - (-2 * k + 2) ** 4 / 2; };
const mixV = (a, b, t) => a.map((v, i) => mix(v, b[i], t));

/** Everything a shot does not ask for is put away. */
function clear(w, { paint = "night", mood = "focus", energy = 1, busu = 0, props = null, rug = true, laptop = false }) {
  const { stage, brain, scene } = w.room;
  stage.setPaint(paint);
  // Not one of the app's own screens, so it does not grow or make room by itself.
  stage.shot = "aside";
  stage.view = { eye: [0, 1.8, 10], aim: [0, 1.3, 0], busu, near: 0 };
  stage.busuX.snap(busu);
  stage.near.snap(0);
  stage.setProps(props, true);
  stage.numeral.visible = props === "number";
  stage.setMood(mood, energy);
  stage.dim.snap(1);
  stage.outside = true;
  brain.interest = null;
  brain.eyesOnYou = true;
  brain.nextHabit = Infinity;
  brain.nextBlink = 2;
  stage.balls.bounds.eye = 40;
  stage.balls.bounds.slope = 0.4;
  stage.balls.bounds.near = 4;
  stage.room.rug.visible = rug;
  w.laptop.visible = laptop;
  w.lamp = { key: 1, sky: 1, rim: 1, paper: 1 };
  w.dustLevel = 0;
  scene.visible = true;
}

/** Turns a move into the same move for a tall picture. */
const shot = (name, spec) => ({ name, start: SHOTS[name][0], end: SHOTS[name][1], set: "room", warm: 1.2, cues: [], ...spec });

const pom = (stage, i, at, radius, hue) => stage.balls.drop({ id: `p${i}`, radius, color: new Color(hue), at: new Vector3(...at) });
/** How far in front of its usual place the laptop stands, so there is room to hide behind it. */
const FRONT = 2;
/** When the typing stops. */
const STOPS = 2.3;
/** How long we read along before we see how alone it all is. */
const CLOSE = 2.8;
const HUES = [WOOL.dawn, WOOL.day, WOOL.dusk, WOOL.night];

export const shotList = [
  /* ─── Something in the dark. Then it looks at you. ─── */
  shot("eye", {
    warm: 2,
    setup(w) {
      clear(w, { paint: "night", mood: "asleep", energy: 0.9, rug: false });
      w.lamp = { key: 0.12, sky: 0.24, rim: 1.2, paper: 0.12 };
      w.dustLevel = 0.5;
      w.room.brain.nextBlink = 99;
    },
    cues: [
      [1.5, (w) => { w.room.stage.setMood("focus", 0.72); w.log("film", "eye"); }],
      [2.75, (w) => (w.room.brain.nextBlink = 0)],
      [3.35, (w) => { w.room.stage.setMood("asking", 1); }],
      [3.5, (w) => w.room.brain.play("tilt", 1)],
    ],
    step(w, t) {
      w.lamp.key = mix(0.14, 0.52, ease((t - 1.45) / 0.7));
      w.lamp.sky = mix(0.24, 0.5, ease((t - 1.45) / 0.9));
    },
    cam(t, tall, w) {
      const e = w.room.rig.eyes[1].ball.getWorldPosition(new Vector3());
      const k = ease((t + 0.1) / 2.0);
      const back = inOut((t - 2.9) / 1.9);
      const aim = [mix(e.x + (tall ? 0.34 : 0.5), e.x + 0.02, k) - back * (tall ? 0.24 : 0.1), mix(e.y + 0.5, e.y + 0.02, k) + back * 0.03, e.z];
      return { eye: [mix(1.5, 0.62, k) - back * 0.35, mix(2.4, 1.72, k), mix(1.5, 1.9, k) + back * (tall ? 2.1 : 0.9)], aim, fov: 24, focus: [e.x, e.y, e.z + 0.1], aperture: mix(0.035, 0.022, back), roll: mix(0.16, 0, k) };
    },
    look: (t) => ({ glow: 0.5, glowFrom: 0.7, vignette: 0.55, fade: 0.55 * (1 - ease(t / 0.35)), grain: 0.022 }),
  }),

  /* ─── The other thing that looks at you all day. ─── */
  shot("alone", {
    setup(w) {
      clear(w, { paint: "night", mood: "asking", energy: 1, rug: false, laptop: true });
      w.lamp = { key: 0.2, sky: 0.3, rim: 0.6, paper: 0.36 };
      w.dustLevel = 0.3;
      w.room.brain.nextBlink = 99;
      w.laptop.scale.setScalar(0.96);
      w.laptop.position.z = FRONT;
      w.up = { value: 0, speed: 0 };
      w.room.brain.eyesOnYou = false;
      w.room.brain.interest = new Vector3(0, 4, 12);
    },
    cues: [
      [4.1, (w) => { w.rise = 0.42; w.log("film", "ears"); }],
      [4.55, (w) => w.room.brain.play("twitch", 1)],
      [5.0, (w) => w.room.brain.play("twitch", -1)],
      [5.45, (w) => { w.rise = 0.92; w.log("film", "peek"); w.room.brain.eyesOnYou = true; }],
      [6.1, (w) => { w.room.brain.nextBlink = 0; }],
      [6.45, (w) => { w.room.brain.eyesOnYou = false; w.room.brain.interest = new Vector3(0, 0.2, 3.6); }],
      [7.0, (w) => { w.room.brain.eyesOnYou = true; w.room.brain.interest = null; }],
      [7.35, (w) => { w.rise = 1.12; w.log("film", "reach"); }],
      [7.6, (w) => w.log("film", "close")],
    ],
    step(w, t, dt) {
      w.up.speed += ((w.rise - w.up.value) * 70 - w.up.speed * 11) * dt;
      w.up.value += w.up.speed * dt;
      const typing = t < 3.95;
      w.small.draw(Math.min(Math.floor(Math.max(t + 0.4, 0) * 9), TYPED.length), typing || Math.floor(t * 1.9) % 2 === 0);
      const shut = clamp((t - 7.6) / 0.34) ** 2.2;
      w.laptop.shut = shut;
      // It hangs on to the lid, and goes down with it.
      w.room.mount.position.set(0, mix(mix(-0.9, 1.42, w.up.value), 0.12, shut), FRONT - 3.0);
      w.laptop.screen.value = 1 - smooth(0.92, 1, shut);
      if (t >= 7.94 && !w.slammed) { w.slammed = true; w.log("film", "slam"); }
      w.black = t >= 7.95 ? 1 : 0;
    },
    cam(t, tall) {
      if (t < CLOSE) {
        // Close enough to read over somebody's shoulder.
        const k = ease(t / 3.4);
        const line = [mix(-1.0, -0.42, k), 1.03, FRONT - 1.58];
        return tall
          ? { eye: [mix(-1.75, -1.05, k), 0.66, FRONT + 1.5], aim: [line[0] + 0.1, 0.72, line[2]], fov: 40, focus: line, aperture: 0.06, roll: -0.03 }
          : { eye: [mix(-2.5, -1.6, k), mix(0.56, 0.62, k), FRONT + 0.75], aim: [line[0] + 0.2, 0.84, line[2]], fov: 34, focus: line, aperture: 0.06, roll: mix(-0.07, -0.03, k) };
      }
      if (t < 5.3) {
        const k = ease(t / 6.2);
        return tall
          ? { eye: [mix(1.6, 0.5, k), mix(2.6, 2.3, k), FRONT + mix(16.5, 13.6, k)], aim: [0, mix(1.75, 2.0, k), FRONT], fov: 28, focus: [0, 1.6, FRONT - 1], aperture: 0.05 }
          : { eye: [mix(3.9, 1.3, k), mix(1.4, 2.0, k), FRONT + mix(10.6, 8.6, k)], aim: [mix(0.25, 0, k), mix(1.55, 1.85, k), FRONT - 0.4], fov: 27, focus: [0, 1.6, FRONT - 1], aperture: 0.06 };
      }
      const k = ease((t - 5.3) / 2.6);
      const fall = clamp((t - 7.62) / 0.36) ** 2;
      return tall
        ? { eye: [-0.3, 3.1, FRONT + mix(7.6, 6.9, k)], aim: [0, 2.95 - fall * 1.35, FRONT - 2], fov: 28, focus: [0, 3, FRONT - 2.4], aperture: 0.05 }
        : { eye: [mix(-0.8, -0.35, k), 3.0, FRONT + mix(4.6, 4.0, k)], aim: [0, mix(3.02, 2.9, k) - fall * 1.5, FRONT - 2], fov: 28, focus: [0, 3, FRONT - 2.4], aperture: 0.05 };
    },
    look: (t, w) => ({ glow: 0.7, glowFrom: 0.6, vignette: 0.5, grain: 0.02, fade: w.black, exposure: 1.2 }),
  }),

  /* ─── Lights. ─── */
  shot("reveal", {
    warm: 0.5,
    setup(w) {
      clear(w, { paint: "dusk", mood: "proud", energy: 1 });
      const { stage, sign } = { stage: w.room.stage, sign: w.room.stage.sign };
      if (w.portrait) { stage.fitSign(1.62, true); sign.position.y = 0.42; }
      else stage.fitSign(4.72, false);
      sign.snap(0);
      stage.brain.play("tada");
      w.dustLevel = 0.35;
      w.drops = 0;
    },
    cues: [
      [0.1, (w) => { w.room.stage.setProps("sign"); w.log("film", "sign"); }],
      [2.35, (w) => w.room.brain.play("clap")],
      [3.5, (w) => w.room.stage.setMood("asking", 1)],
    ],
    step(w, t) {
      const { stage } = w.room;
      while (w.drops < 30 && t > 0.02 + w.drops * 0.045) {
        const i = w.drops++;
        const wide = w.portrait ? 1.9 : 4.4;
        const x = (((i * 0.618034) % 1) * 2 - 1) * wide;
        pom(stage, i, [x, 3.9 + (i % 5) * 0.8, 1.7 + ((i * 0.414) % 1) * 2.0], 0.14 + ((i * 0.77) % 1) * 0.17, HUES[i % 4]);
      }
      stage.balls.bounds.eye = 15.5;
      stage.balls.bounds.slope = w.portrait ? 0.13 : 0.37;
    },
    cam(t, tall) {
      const k = outExpo(t / 1.15);
      const drift = ease(t / 4.4);
      return tall
        ? { eye: [mix(0.5, 0, k), mix(0.9, 2.1, k), mix(5, 18.4, k) - drift * 0.9], aim: [0, mix(1.5, 2.05, k), 0], fov: 24, focus: [0, 1.5, 0.5], aperture: mix(0.06, 0.05, k), roll: mix(-0.1, 0, k) }
        : { eye: [mix(-1.2, -0.5, k) + drift * 0.9, mix(0.5, 2.0, k), mix(4.2, 13.5, k) - drift * 1.0], aim: [0, mix(1.7, 1.3, k), 0], fov: 25, focus: [0, 1.5, 0.5], aperture: 0.07, roll: mix(0.12, 0, k) };
    },
    look: (t) => ({ glow: 0.5 + 1.6 * Math.exp(-t * 5), glowFrom: 0.85, vignette: 0.22, flash: 0.75 * Math.exp(-t * 12), exposure: 1.02 }),
  }),

  /* ─── One day, without a cut. ─── */
  shot("day", {
    setup(w) {
      clear(w, { paint: "dawn", mood: "focus", energy: 1, busu: 1.28, props: "number" });
      w.room.stage.setMinutes(50, true);
      w.room.stage.nextBat = Infinity;
      w.dustLevel = 0.25;
      if (w.portrait) {
        w.room.stage.numeral.position.set(0, 2.72, -1.25);
        w.room.stage.busuX.snap(0);
        w.room.stage.view.busu = 0;
      }
      w.minute = 50;
      w.spent = false;
    },
    cues: [
      [0.15, (w) => w.room.brain.play("nod")],
      [3.9, (w) => w.room.brain.play("yawn", -1)],
      [6.55, (w) => w.room.stage.setMood("asleep", 0)],
    ],
    step(w, t) {
      const { stage } = w.room;
      // The day goes faster and faster, the way they do.
      const k = clamp((t - 0.5) / 5.9);
      const gone = k ** 1.15;
      const m = Math.round(50 * (1 - gone) / 5) * 5;
      if (m !== w.minute) { w.minute = m; stage.setMinutes(m); w.log("film", "tick"); }
      if (t < 6.5) stage.setMood("focus", 1 - gone * 0.97);
      const order = ["dawn", "day", "dusk", "night"];
      const at = clamp((t - 0.9) / 5.5) * 3;
      const i = Math.min(Math.floor(at), 2);
      stage.repaint(blend(PAINTS[order[i]], PAINTS[order[i + 1]], ease((at - i - 0.36) / 0.26)));
      // The sun goes over.
      w.sun = mix(-1, 1, clamp(t / 7));
    },
    cam(t, tall) {
      const k = ease(t / 7.7);
      return tall
        ? { eye: [mix(-0.7, 0.5, k), 2.3, mix(17.6, 16.4, k)], aim: [0, mix(1.92, 1.84, k), 0], fov: 24, focus: [0, 1.5, 0.5], aperture: 0.04 }
        : { eye: [mix(-1.5, 1.6, k), mix(1.5, 1.75, k), mix(9.9, 8.3, k)], aim: [mix(0.05, 0.5, k), mix(1.3, 1.22, k), 0], fov: 24, focus: [1.2, 1.5, 0.5], aperture: 0.05 };
    },
    look: () => ({ glow: 0.5, glowFrom: 0.9, vignette: 0.28 }),
  }),

  /* ─── All the way over, just to ask. ─── */
  shot("visit", {
    set: "desktop",
    setup(w) {
      const { stage, brain, rig } = w.desktop;
      const { walk } = stage;
      const H = w.H, W = w.W;
      if (w.portrait) {
        // A tall screen has no room for ears at full size, so it stops a little further off.
        Object.defineProperty(walk, "big", { value: 362, configurable: true });
        Object.defineProperty(walk, "floor", { value: H - 490, configurable: true });
        Object.defineProperty(walk, "front", { value: { x: 0, z: 1 / 362 }, configurable: true });
      } else {
        Object.defineProperty(walk, "front", { get() { return { x: -250 / this.big, z: 1 / this.big }; }, configurable: true });
      }
      walk.resize(W, H);
      walk.home = { x: w.portrait ? W - 170 : W - 250, y: walk.floor, outside: false };
      walk.lift = 0;
      walk.heading = 0;
      walk.spot = walk.start;
      walk.enter("home");
      stage.facing.snap(0);
      stage.setPaint("night");
      stage.setMood("focus", 0.12);
      stage.outside = true;
      brain.interest = new Vector3(-3, 1.2, 4);
      brain.nextHabit = Infinity;
      brain.nextBlink = 1.4;
      brain.eyesOnYou = false;
      rig.settle();
      w.lamp = { key: 1, sky: 1, rim: 1, paper: 1 };
      w.ask = Infinity;
      w.letters = 0;
    },
    cues: [
      [0.5, (w) => w.desktop.brain.play("yawn", 1)],
      [3.05, (w) => { const { stage } = w.desktop; stage.setMood("asking", 1); stage.brain.interest = null; stage.walk.come({ ...stage.walk.home }); stage.facing.snap(0); w.log("film", "notice"); }],
    ],
    step(w, t) {
      const { stage, brain } = w.desktop;
      brain.nextHabit = Infinity;
      if (stage.walk.act === "here" && w.ask === Infinity) { w.ask = t + 0.3; w.log("film", "ask"); }
      if (stage.walk.act === "here") brain.eyesOnYou = true;
      // Somebody types, hesitates, and stops.
      const gaps = [0, 0.09, 0.05, 0.12, 0.07, 0.06, 0.15, 0.08];
      let at = STOPS, n = TYPED.length;
      while (at > t && n > 0) at -= 0.045 + gaps[n-- % 8] * 0.72;
      if (n !== w.letters) { w.letters = n; if (t > 0) w.log("film", "key"); }
      w.big.draw(n, t < STOPS || Math.floor((t - STOPS) * 1.9) % 2 === 1);
    },
    look: (t, w) => {
      const k = 1 - inOut((t - 2.0) / 1.15);
      const at = w.portrait ? [0.9, 0.15] : [0.72, 0];
      return { glow: 0.25, glowFrom: 1, vignette: 0.16, zoom: 1 + k * (w.portrait ? 0.15 : 0.3) + t * 0.0015, zoomAt: at, fringe: 0.002, grain: 0.014 };
    },
  }),

  /* ─── Wound up. ─── */
  shot("wound", {
    setup(w) {
      clear(w, { paint: "day", mood: "breathe" });
      w.word = ["wound", w.portrait ? [[0, 4.0, -0.8, 0.395, 0.1], [0, 3.1, -0.8, 0.395, 0.1]] : [0, 2.5, -1.1, 0.7, 0.62, 0.1]];
    },
    step(w, t) {
      const b = t < 1.45 ? ease((t + 0.05) / 1.35) : 1 - ease((t - 1.5) / 1.3);
      w.breath = b;
      w.room.stage.setBreath(b);
      w.room.rig.pose.fat.value = Math.max(w.room.rig.pose.fat.value, 0);
      w.room.brain.grown = b * 0.1;
    },
    cam(t, tall, w) {
      const b = w.breath ?? 0;
      return tall ? { eye: [0, 2.0, 16.2 - b * 0.9], aim: [0, 2.0, 0], fov: 24, focus: [0, 1.4, 0.5], aperture: 0.05 } : { eye: [0.3, 1.7, 11.9 - b * 0.8], aim: [0, 1.62, 0], fov: 25, focus: [0, 1.4, 0.5], aperture: 0.06 };
    },
    look: (t, w) => ({ glow: 0.45 + w.breath * 0.4, vignette: 0.34 - w.breath * 0.2, exposure: 0.94 + w.breath * 0.12 }),
  }),

  /* ─── Worn out. ─── */
  shot("worn", {
    setup(w) {
      clear(w, { paint: "dawn", mood: "focus", energy: 0.3 });
      w.word = ["worn", w.portrait ? [[0, 4.0, -0.8, 0.5, 0.2], [0, 2.95, -0.8, 0.5, 0.2]] : [0, 2.5, -1.1, 0.7, 0.66, 0.2]];
      w.dustLevel = 0;
    },
    cues: [[1.0, (w) => { w.room.stage.setMood("away", 0.2); }], [1.2, (w) => w.log("film", "dark")]],
    step(w, t) {
      const k = ease((t - 1.15) / 0.55);
      w.lamp = { key: 1 - k * 0.96, sky: 1 - k * 0.86, rim: 1 - k * 0.45, paper: 1 - k * 0.93 };
      w.dustLevel = k * 0.55;
    },
    cam(t, tall) {
      const k = ease(t / 2.8);
      return tall ? { eye: [mix(0.5, 0.2, k), 2.0, mix(16.2, 15.3, k)], aim: [0, 2.0, 0], fov: 24, focus: [0, 1.4, 0.5], aperture: 0.06 } : { eye: [mix(-0.9, -0.3, k), 1.7, mix(11.9, 11.0, k)], aim: [0, 1.62, 0], fov: 25, focus: [0, 1.4, 0.5], aperture: 0.06 };
    },
    look: () => ({ glow: 0.6, glowFrom: 0.7, vignette: 0.35 }),
  }),

  /* ─── Stiff. ─── */
  shot("stiff", {
    setup(w) {
      clear(w, { paint: "dusk", mood: "proud", energy: 1 });
      w.word = ["stiff", w.portrait ? [0, 3.05, -0.9, 0.66, 0.6, 0.12] : [0, 2.4, -1.2, 0.84, 0.62, 0.14]];
      w.room.brain.play("stretch", 1);
      for (let i = 0; i < 9; i++) pom(w.room.stage, i, [(w.portrait ? 0.42 : 1) * (-3.6 + i * 0.9), 0.3, 0.7 + (i % 3) * 0.55], 0.17 + (i % 4) * 0.03, HUES[i % 4]);
    },
    cues: [[0.95, (w) => w.room.brain.play("dance", 1)]],
    step(w, t) {
      // Everything else gets up too.
      for (const [i, at] of [1.4, 2.1, 2.8].entries()) if (t >= at && (w.jumps ?? 0) <= i) { w.jumps = i + 1; w.room.stage.balls.jolt(0, 3.2, 0.5); }
    },
    cam(t, tall) {
      const s = Math.sin((t / 0.7) * Math.PI) * smooth(0.9, 1.3, t);
      return tall ? { eye: [s * 0.35, 1.6, 15.6], aim: [0, 1.95, 0], fov: 24, focus: [0, 1.4, 0.5], aperture: 0.04, roll: s * 0.02 } : { eye: [s * 0.4, 1.3, 11.6], aim: [0, 1.66, 0], fov: 25, focus: [0, 1.4, 0.5], aperture: 0.045, roll: s * 0.018 };
    },
    look: () => ({ glow: 0.5, vignette: 0.22 }),
  }),

  /* ─── Whatever is on your mind. ─── */
  shot("mind", {
    setup(w) {
      clear(w, { paint: "night", mood: "asking", energy: 1, busu: w.portrait ? 0 : 1.0 });
      w.room.brain.grown = 0;
      w.dustLevel = 0.2;
      w.room.stage.notes.down.snap(1);
    },
    cues: [
      [0.35, (w) => {
        const { stage } = w.room;
        const from = w.portrait ? new Vector3(0, 3.35, 0.9) : new Vector3(-1.45, 1.9, 1.0);
        stage.notes.toss({ id: "worry", text: "What if it isn't good enough?", peg: WOOL.dawn }, from, 0.2);
        stage.notes.pegs.visible = false;
        stage.notes.find("worry").place = "open";
        stage.notes.stand.size = w.portrait ? 1.7 : 1.75;
        stage.notes.stand.at.set(from.x, from.y + (w.portrait ? 0.9 : 0.55), from.z);
        w.log("rustle");
      }],
      [1.72, (w) => { const p = w.room.stage.notes.find("worry"); p.place = "eaten"; p.flight = 0; p.from.set(p.at.x.value, p.at.y.value, p.at.z.value); w.log("rustle"); }],
    ],
    step(w, t) {
      const { stage, brain } = w.room;
      if (t > 0.35 && t < 1.72) { brain.eyesOnYou = false; brain.interest = new Vector3(w.portrait ? 0 : -1.6, w.portrait ? 3.6 : 1.9, 2.4); }
      else brain.eyesOnYou = t > 1.72;
      brain.grown = 0;
      stage.notes.visible = true;
    },
    after(w) {
      // The app only shows paper on its own notes screen. Here there is one sheet, and no line.
      const { notes } = w.room.stage;
      notes.down.snap(1);
      notes.visible = notes.pinned.length > 0;
      for (const yarn of notes.yarns) yarn.mesh.visible = false;
    },
    cam(t, tall) {
      const k = inOut((t - 1.9) / 1.3);
      return tall
        ? { eye: [0, mix(2.1, 1.75, k), mix(15.4, 11.4, k)], aim: [0, mix(1.95, 1.45, k), 0.3], fov: 24, focus: [0, 1.5, 0.6], aperture: 0.045 }
        : { eye: [mix(-0.3, -0.1, k), mix(1.75, 1.6, k), mix(9.6, 7.9, k)], aim: [mix(-0.3, -0.42, k), mix(1.5, 1.38, k), 0.2], fov: 25, focus: [0.9, 1.5, 0.7], aperture: 0.045 };
    },
    look: () => ({ glow: 0.6, glowFrom: 0.85, vignette: 0.34, exposure: 1.1 }),
  }),

  /* ─── And then it is morning. ─── */
  shot("sunrise", {
    warm: 2.5,
    setup(w) {
      clear(w, { paint: "night", mood: "asleep", energy: 0.05, busu: w.portrait ? 0.1 : 1.0, laptop: true });
      w.laptop.scale.setScalar(w.portrait ? 0.86 : 0.7);
      w.laptop.position.set(w.portrait ? 0 : -1.5, 0, w.portrait ? -0.55 : 0.1);
      w.laptop.rotation.y = w.portrait ? 0 : 0.5;
      w.small.draw(TYPED.length, false);
      if (w.portrait) w.room.mount.position.z = 1.9;
      w.room.stage.room.rug.position.z = w.portrait ? 1.9 : 0;
      const at = w.portrait ? [[1.3, 0.25, 2.6], [-1.3, 0.25, 2.2]] : [[-0.45, 0.25, 1.85], [2.55, 0.25, 0.9], [-3.1, 0.25, 1.35]];
      at.forEach((p, i) => pom(w.room.stage, i, p, 0.26 - i * 0.03, HUES[(i * 2 + 2) % 4]));
      w.dustLevel = 0.4;
    },
    cues: [
      [3.0, (w) => { w.room.stage.setMood("focus", 0.55); w.log("film", "wake"); }],
      [3.45, (w) => w.room.brain.play("stretch", 1)],
      [4.95, (w) => w.room.stage.setMood("asking", 1)],
    ],
    step(w, t) {
      const k = ease((t - 1.9) / 2.3);
      w.room.stage.repaint(blend(PAINTS.night, PAINTS.dawn, k));
      w.lamp = { key: mix(0.4, 1.05, k), sky: mix(0.6, 1, k), rim: mix(0.8, 1.15, k), paper: mix(0.5, 1, k) };
      w.sun = mix(-1.3, -0.1, k);
      // What the screen had, the morning gives back.
      w.laptop.screen.value = 1 - ease((t - 1.5) / 1.5);
      w.dustLevel = 0.25 + 0.35 * Math.sin(k * Math.PI);
    },
    cam(t, tall) {
      const k = ease(t / 5.6);
      return tall
        ? { eye: [mix(-0.6, 0.3, k), mix(1.6, 1.9, k), mix(17.6, 16.6, k)], aim: [0, mix(1.2, 1.4, k), 1], fov: 24, focus: [0, 1.3, 2.3], aperture: 0.05 }
        : { eye: [mix(1.6, 0.2, k), mix(1.0, 1.6, k), mix(8.4, 9.9, k)], aim: [mix(0.1, -0.25, k), mix(1.15, 1.42, k), 0], fov: 25, focus: [1.0, 1.3, 0.5], aperture: 0.06 };
    },
    look: (t) => ({ glow: 0.6 + 0.5 * Math.sin(ease((t - 1.9) / 2.6) * Math.PI), glowFrom: 0.75, vignette: 0.36 }),
  }),

  /* ─── Go on. ─── */
  shot("end", {
    setup(w) {
      clear(w, { paint: "day", mood: "asking", energy: 1, props: null });
      const { stage } = w.room;
      if (w.portrait) { stage.fitSign(1.62, true); stage.sign.position.y = 0.42; }
      else stage.fitSign(4.72, false);
      stage.sign.snap(0);
      const at = w.portrait ? [[-1.25, 0.3, 1.1], [1.2, 0.3, 1.4]] : [[-2.3, 0.3, 1.3], [-1.55, 0.3, 1.9], [2.1, 0.3, 1.5], [3.3, 0.3, 1.1]];
      at.forEach((p, i) => pom(stage, i, p, 0.2 + (i % 3) * 0.04, HUES[(i * 3) % 4]));
      w.dustLevel = 0.2;
    },
    cues: [
      [0.02, (w) => w.room.stage.setProps("sign")],
      [0.3, (w) => w.room.brain.play("wave", 1)],
      [2.55, (w) => w.room.brain.play("blast", 1)],
    ],
    step() {},
    cam(t, tall) {
      const k = outExpo(t / 1.3);
      const d = ease(t / 6.1);
      return tall
        ? { eye: [0, 2.0, mix(15.6, 19.6, k) - d * 0.5], aim: [0, 1.25, 0], fov: 24, focus: [0, 1.5, 0.4], aperture: 0.04 }
        : { eye: [0, 1.7, mix(10.8, 14.4, k) - d * 0.45], aim: [0, mix(1.0, 0.62, k), 0], fov: 25, focus: [0, 1.5, 0.4], aperture: 0.05 };
    },
    look: (t) => ({ glow: 0.45, vignette: 0.24, fade: 0 }),
  }),
];

/** Not in the film: the picture on the outside. */
export const posterShot = {
  ...shotList[0], name: "poster", start: 0, end: 99,
  cues: [[0.2, (w) => w.room.stage.setMood("asking", 1)], [0.3, (w) => w.room.brain.play("tilt", 1)]],
  step(w) { w.lamp.key = 0.62; w.lamp.sky = 0.6; w.lamp.rim = 1.35; w.dustLevel = 0.9; w.room.brain.nextBlink = 99; },
  cam: () => ({ eye: [-0.1, 1.5, 4.9], aim: [-0.78, 1.47, 0], fov: 24, focus: [0.2, 1.5, 0.62], aperture: 0.03, roll: 0 }),
  look: () => ({ glow: 0.6, glowFrom: 0.7, vignette: 0.45, grain: 0.012 }),
};

// Two cuts of one take: the ears come up in the first, and the lid goes down in the second.
const alone = shotList.find((s) => s.name === "alone");
alone.end = SHOTS.peek[1];
