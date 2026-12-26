import { CanvasTexture, Color, CylinderGeometry, DoubleSide, Group, LinearMipmapLinearFilter, Mesh, PlaneGeometry, ShaderMaterial, SRGBColorSpace, Vector2, Vector3, type IUniform, type Ray } from "three";
import { LIGHT_GLSL, type Light } from "./light";
import { clamp, mix, seeded, smooth, Spring } from "./math";
import { PomPoms, type Ball } from "./pompoms";

/** Something you wrote down, for the stage to hang up. */
export interface PinnedNote {
  id: string;
  text: string;
  /** The pom-pom it is pegged with. */
  peg: string;
}

const PAPER_VERTEX = /* glsl */ `
uniform float uFlap, uCurl, uCrumple, uSeed, uClock;
varying vec3 vWorld, vN;
varying vec2 vUv;
float bump(vec2 p) { return sin(p.x * 9.0 + uSeed) * sin(p.y * 7.0 - uSeed * 1.7) + 0.6 * sin(p.x * 17.0 - p.y * 13.0 + uSeed * 3.0); }
vec3 shape(vec2 at) {
  // The sheet hangs from its top edge: the lower it is, the freer it swings.
  float down = 0.5 - at.y;
  float ripple = sin(uClock * 1.7 + down * 3.4 + uSeed) * 0.016 * down;
  vec3 flat3 = vec3(at.x, at.y - 0.5, uFlap * down * down + ripple + uCurl * (at.x * at.x * 1.6 - 0.12) * (0.3 + down));
  flat3.y += uFlap * uFlap * down * 0.35;
  float a = at.x * 5.4, b = at.y * 2.9;
  vec3 ball = vec3(sin(a) * cos(b), sin(b), cos(a) * cos(b)) * (0.34 + 0.05 * bump(at * 2.2)) + vec3(0.0, -0.5, 0.0);
  float c = uCrumple;
  vec3 worn = flat3 + vec3(0.0, 0.0, bump(at) * 0.05 * smoothstep(0.0, 0.3, c));
  return mix(worn, ball, smoothstep(0.1, 1.0, c));
}
void main() {
  vUv = uv;
  vec2 at = position.xy;
  vec3 p = shape(at);
  vec3 n = cross(shape(at + vec2(0.02, 0.0)) - p, shape(at + vec2(0.0, 0.02)) - p);
  vN = normalize(mat3(modelMatrix) * n);
  vec4 w = modelMatrix * vec4(p, 1.0);
  vWorld = w.xyz;
  gl_Position = projectionMatrix * viewMatrix * w;
}
`;

const PAPER_FRAGMENT = /* glsl */ `
#include <common>
${LIGHT_GLSL}
uniform sampler2D uPage;
uniform float uCrumple, uDim;
varying vec3 vWorld, vN;
varying vec2 vUv;
void main() {
  vec4 page = texture2D(uPage, vUv);
  if (page.a < 0.5) discard;
  vec3 n = normalize(vN);
  vec3 V = normalize(cameraPosition - vWorld);
  vec3 facet = normalize(cross(dFdx(vWorld), dFdy(vWorld)));
  if (dot(facet, V) < 0.0) facet = -facet;
  if (dot(n, V) < 0.0) n = -n;
  n = normalize(mix(n, facet, uCrumple * 0.85));
  vec2 cover = shelter(vWorld + n * 0.05, n);
  float wrap = clamp((dot(n, uKeyDir) + 0.5) / 1.5, 0.0, 1.0);
  // Paper is soft: it turns away from the lamp slowly, and darkens where it curls.
  float turn = pow(wrap, 1.5);
  vec3 lit = uKeyColor * turn * mix(0.35, 1.0, cover.x) * 0.86 + uSkyColor * mix(0.6, 1.0, cover.y) * 0.44;
  // Lamplight comes through paper from behind, too.
  lit += uRimColor * 0.035;
  gl_FragColor = vec4(page.rgb * lit * uDim, 1.0);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}
`;

const SHADE_VERTEX = /* glsl */ `
varying vec2 vP;
void main() { vP = position.xy * 2.0; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }
`;
const SHADE_FRAGMENT = /* glsl */ `
uniform float uDark;
varying vec2 vP;
void main() {
  vec2 q = max(abs(vP) - 0.52, 0.0);
  float a = 1.0 - smoothstep(0.0, 0.48, length(q));
  gl_FragColor = vec4(0.01, 0.03, 0.05, a * a * uDark);
}
`;

const YARN_VERTEX = /* glsl */ `
uniform float uTop, uSag, uBounce;
varying float vAlong, vAround;
varying vec3 vN;
void main() {
  // The cylinder is modelled upright; lay it across the room.
  float x = position.y;
  float h = x / 5.0;
  float y = uTop - uSag * (1.0 - h * h) + uBounce * cos(h * 1.57);
  vAlong = x;
  vAround = uv.x;
  vN = vec3(0.0, normal.x, normal.z);
  gl_Position = projectionMatrix * modelViewMatrix * vec4(x, y + position.x, position.z, 1.0);
}
`;

const YARN_FRAGMENT = /* glsl */ `
uniform vec3 uKeyColor, uSkyColor, uKeyDir, uYarn;
uniform float uDim;
varying float vAlong, vAround;
varying vec3 vN;
void main() {
  float twist = 0.5 + 0.5 * sin(vAlong * 62.0 + vAround * 12.566);
  vec3 lit = uKeyColor * clamp(dot(normalize(vN), uKeyDir) * 0.6 + 0.4, 0.0, 1.0) + uSkyColor * 0.6;
  gl_FragColor = vec4(uYarn * lit * mix(0.45, 1.05, twist) * uDim, 1.0);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}
`;

/** How far back in the room the line is strung. */
export const LINE_Z = -0.9;
const PAGE = 512;
const SAG = 0.16;
const PEG = 0.085;
const FLIGHT_S = 0.62;

type Place = "line" | "open" | "held" | "eaten";

export interface Pinned {
  note: PinnedNote;
  place: Place;
  mesh: Mesh;
  /** What it takes from the light behind it. */
  shade: Mesh;
  page: CanvasTexture | null;
  uniforms: Record<string, IUniform>;
  at: { x: Spring; y: Spring; z: Spring };
  size: Spring;
  swing: Spring;
  flap: Spring;
  crumple: number;
  flight: number;
  from: Vector3;
  peg: Ball;
}

function wrapLines(ctx: CanvasRenderingContext2D, text: string, width: number): string[] {
  const lines: string[] = [];
  let line = "";
  for (const word of text.split(/\s+/)) {
    const longer = line ? `${line} ${word}` : word;
    if (ctx.measureText(longer).width <= width) {
      line = longer;
      continue;
    }
    if (line) lines[lines.length] = line;
    line = word;
    // A word wider than the page is broken where it has to be.
    while (ctx.measureText(line).width > width) {
      let cut = line.length - 1;
      while (cut > 1 && ctx.measureText(line.slice(0, cut)).width > width) cut--;
      lines[lines.length] = line.slice(0, cut);
      line = line.slice(cut);
    }
  }
  if (line) lines[lines.length] = line;
  return lines;
}

/** Your notes, hung on yarn across the studio. */
export class NoteLine extends Group {
  readonly pinned: Pinned[] = [];
  private readonly pegs: PomPoms;
  private readonly yarns: { mesh: Mesh; uniforms: Record<string, IUniform>; bounce: Spring }[];
  private readonly sheet = new PlaneGeometry(1, 1, 18, 18);
  private readonly rope = new CylinderGeometry(0.018, 0.018, 10, 7, 90, true);
  private readonly yarn = { value: new Color() };
  private readonly dim = { value: 1 };
  /** 0 out of sight above the set, 1 hanging where you can read it. */
  private readonly down = new Spring(0, 46, 8.5);
  private readonly scroll = new Spring(0, 90, 17);
  private readonly v = new Vector3();
  private paper = "#ffffff";
  private ink = "#000000";
  private room = { left: -3, right: 0.9, top: 2.1, floor: 0.1 };
  private rows = 1;
  private side = 1;
  private clock = 0;
  /** Where the next new note starts from. */
  readonly origin = new Vector3(-1.9, 2.4, 1.4);
  /** Where an opened note is held up, and how large. */
  readonly stand = { at: new Vector3(-1, 2.2, 1.6), size: 1.7 };
  hovered: string | null = null;

  constructor(private readonly light: Light, private readonly font: string, private readonly calm: boolean) {
    super();
    this.pegs = new PomPoms(light, 48, 260);
    this.pegs.shadows.visible = false;
    this.yarns = [0, 1].map(() => {
      const uniforms = { ...light, uTop: { value: 9 }, uSag: { value: SAG }, uBounce: { value: 0 }, uYarn: this.yarn, uDim: this.dim } as unknown as Record<string, IUniform>;
      const mesh = new Mesh(this.rope, new ShaderMaterial({ uniforms, vertexShader: YARN_VERTEX, fragmentShader: YARN_FRAGMENT }));
      mesh.frustumCulled = false;
      mesh.position.z = LINE_Z - 0.03;
      return { mesh, uniforms, bounce: new Spring(0, 120, 5) };
    });
    this.add(this.pegs, ...this.yarns.map((y) => y.mesh));
    this.visible = false;
  }

  tint(paper: string, ink: string, yarn: Color): void {
    this.yarn.value.copy(yarn);
    if (paper === this.paper && ink === this.ink) return;
    this.paper = paper;
    this.ink = ink;
    for (const p of this.pinned) this.forget(p);
  }

  /** The part of the room that is free for notes, in metres at the line. */
  setRoom(left: number, right: number, top: number, floor: number): void {
    this.room = { left, right, top, floor };
    this.arrange();
  }

  show(on: boolean): void {
    this.down.target = on ? 1 : 0;
    if (on) this.visible = true;
    else this.close();
    if (!this.calm) return;
    this.down.snap();
    this.visible = on;
  }

  get shown(): boolean {
    return this.down.target === 1;
  }

  /** Newest first. New ones fly in from `origin`. */
  set(notes: PinnedNote[]): void {
    const old = new Map(this.pinned.map((p) => [p.note.id, p]));
    const settled = this.pinned.length > 0 || this.shown;
    const next = notes.map((note) => old.get(note.id) ?? this.hang(note, settled && this.shown));
    for (const p of this.pinned) if (!notes.some((n) => n.id === p.note.id)) this.drop(p);
    this.pinned.splice(0, this.pinned.length, ...next);
    this.arrange();
  }

  private hang(note: PinnedNote, arriving: boolean): Pinned {
    const seed = [...note.id].reduce((sum, c) => sum + c.charCodeAt(0), 0) % 40;
    const uniforms = {
      ...this.light, uSelf: { value: new Vector2(-1, -1) }, uPage: { value: null }, uFlap: { value: 0 }, uCurl: { value: 0.14 + (seed % 5) * 0.045 },
      uCrumple: { value: 0 }, uSeed: { value: seed }, uClock: { value: 0 }, uDim: this.dim,
    } as unknown as Record<string, IUniform>;
    const mesh = new Mesh(this.sheet, new ShaderMaterial({ uniforms, vertexShader: PAPER_VERTEX, fragmentShader: PAPER_FRAGMENT, side: DoubleSide }));
    mesh.frustumCulled = false;
    const shade = new Mesh(this.sheet, new ShaderMaterial({ uniforms: { uDark: { value: 0 } }, vertexShader: SHADE_VERTEX, fragmentShader: SHADE_FRAGMENT, transparent: true, depthWrite: false }));
    shade.frustumCulled = false;
    this.add(mesh, shade);
    const { origin } = this;
    const peg = this.pegs.drop({ id: note.id, radius: PEG, color: new Color(note.peg), at: new Vector3(0, 9, LINE_Z) }, false);
    peg.home = peg.at;
    const at = { x: new Spring(origin.x, 38, 8.4), y: new Spring(origin.y, 46, 8.4), z: new Spring(origin.z, 40, 11) };
    const pinned: Pinned = {
      note, place: "line", mesh, shade, page: null, uniforms, at, size: new Spring(arriving ? 0.15 : 1, 90, 11), swing: new Spring(0, 52, 2.6), flap: new Spring(0, 44, 3.4),
      crumple: arriving ? 0.9 : 0, flight: 0, from: new Vector3(), peg,
    };
    if (arriving) pinned.swing.kick(5);
    else pinned.flight = -1;
    return pinned;
  }

  private drop(p: Pinned): void {
    this.remove(p.mesh, p.shade);
    this.discard(p);
    // Its peg has nothing to hold any more.
    p.peg.home = null;
    p.peg.asleep = false;
    p.peg.speed.set((Math.random() - 0.5) * 1.2, 1.4, 1.2);
    p.peg.id = `loose ${this.clock}`;
    if (!this.shown || this.calm) this.pegs.keepOnly((b) => b !== p.peg);
  }

  private discard(p: Pinned): void {
    this.forget(p);
    for (const m of [p.mesh, p.shade]) (m.material as ShaderMaterial).dispose();
  }

  private forget(p: Pinned): void {
    p.page?.dispose();
    p.page = null;
    p.uniforms.uPage.value = null;
  }

  /** Write a note out by hand, as large as it fits. */
  private write(p: Pinned): void {
    const canvas = document.createElement("canvas");
    canvas.width = canvas.height = PAGE;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    const page = new CanvasTexture(canvas);
    page.colorSpace = SRGBColorSpace;
    page.minFilter = LinearMipmapLinearFilter;
    page.anisotropy = 8;
    p.page = page;
    p.uniforms.uPage.value = page;
    const pad = 46;
    const head = 70;
    const draw = () => {
      ctx.clearRect(0, 0, PAGE, PAGE);
      ctx.fillStyle = this.paper;
      ctx.beginPath();
      ctx.roundRect(2, 2, PAGE - 4, PAGE - 4, 44);
      ctx.fill();
      // Light from the upper left, a worn lower edge, and a little fibre.
      ctx.globalCompositeOperation = "source-atop";
      const fall = ctx.createLinearGradient(0, 0, PAGE * 0.55, PAGE);
      fall.addColorStop(0, "rgba(255,255,255,0.34)");
      fall.addColorStop(0.55, "rgba(255,255,255,0)");
      fall.addColorStop(1, `${this.ink}2e`);
      ctx.fillStyle = fall;
      ctx.fillRect(0, 0, PAGE, PAGE);
      const rand = seeded(p.note.id.length * 31 + p.note.text.length);
      for (let i = 0; i < 260; i++) {
        ctx.fillStyle = rand() < 0.5 ? "rgba(255,255,255,0.3)" : `${this.ink}14`;
        ctx.fillRect(rand() * PAGE, rand() * PAGE, 2 + rand() * 9, 1.5);
      }
      ctx.globalCompositeOperation = "source-over";
      ctx.fillStyle = this.ink;
      ctx.textBaseline = "alphabetic";
      let size = 78;
      let lines: string[] = [];
      for (; size > 26; size -= 3) {
        ctx.font = `600 ${size}px ${this.font}`;
        lines = wrapLines(ctx, p.note.text, PAGE - pad * 2);
        if (lines.length * size * 1.13 <= PAGE - head - pad) break;
      }
      lines.forEach((line, i) => ctx.fillText(line, pad, head + size * 0.86 + i * size * 1.13));
      page.needsUpdate = true;
    };
    draw();
    // Accents and other alphabets may still be on their way.
    document.fonts.load(`600 40px ${this.font}`, p.note.text).then((faces) => faces.length > 0 && p.page === page && draw()).catch(() => {});
  }

  /* ─── Where everything hangs ───────────────────────────────────── */

  private pitch = 1;
  private first = 0;

  private arrange(): void {
    const { left, right, top, floor } = this.room;
    const n = this.pinned.length;
    const tall = Math.max(top - floor, 0.6);
    this.rows = n > 3 && tall > 1.4 ? 2 : 1;
    this.side = this.rows === 1 ? Math.min(1.35, tall - 0.2, (right - left) / (Math.max(n, 1) * 1.12)) : Math.min(1.06, (tall - 0.42) / 2);
    this.pitch = this.side * 1.12;
    this.first = left + this.side / 2;
    const columns = Math.ceil(n / this.rows);
    const most = Math.max(0, columns * this.pitch - (right - left));
    this.reach = most;
    this.scroll.target = clamp(this.scroll.target, 0, most);
  }
  private reach = 0;

  private lineAt(row: number, x: number): number {
    const h = x / 5;
    const yarn = this.yarns[row];
    return this.topOf(row) - SAG * (1 - h * h) + yarn.bounce.value * Math.cos(h * 1.57);
  }

  private topOf(row: number): number {
    const top = this.room.top - row * (this.side + 0.2) + SAG;
    return top + (1 - this.down.value) * (3.4 + row * 0.7);
  }

  private slot(i: number, out: Vector3): number {
    const row = this.rows === 1 ? 0 : i % 2;
    const column = this.rows === 1 ? i : Math.floor(i / 2);
    // The rows are staggered, the way washing never lines up.
    const x = this.first + column * this.pitch + (row === 1 ? this.pitch * 0.16 : 0) - this.scroll.value;
    out.set(x, this.lineAt(row, x), LINE_Z);
    return row;
  }

  /** Pull the line along. Returns whether there was anywhere to go. */
  haul(metres: number): boolean {
    if (!this.shown || this.reach === 0) return false;
    this.scroll.target = clamp(this.scroll.target + metres, 0, this.reach);
    if (this.calm) this.scroll.snap();
    return true;
  }

  /** Bring a note into view. */
  reveal(id: string): void {
    const i = this.pinned.findIndex((p) => p.note.id === id);
    if (i < 0) return;
    const column = this.rows === 1 ? i : Math.floor(i / 2);
    const x = column * this.pitch;
    const width = this.room.right - this.room.left - this.pitch;
    this.scroll.target = clamp(clamp(this.scroll.target, x - Math.max(width, 0), x), 0, this.reach);
    if (this.calm) this.scroll.snap();
  }

  /* ─── Hands ────────────────────────────────────────────────────── */

  find(id: string | null): Pinned | undefined {
    return this.pinned.find((p) => p.note.id === id);
  }

  get opened(): Pinned | undefined {
    return this.pinned.find((p) => p.place === "open");
  }

  open(id: string): void {
    this.close();
    const p = this.find(id);
    if (!p || p.place === "eaten") return;
    p.place = "open";
    this.pluck(p, 1.1);
  }

  close(): void {
    for (const p of this.pinned) if (p.place === "open") p.place = "line";
  }

  private pluck(p: Pinned, power: number): void {
    const row = this.rows === 1 ? 0 : this.pinned.indexOf(p) % 2;
    this.yarns[row].bounce.kick(power);
  }

  /** Take it off the line. `move` it from then on, until `release`. */
  hold(id: string): void {
    const p = this.find(id);
    if (!p || p.place === "eaten") return;
    p.place = "held";
    this.pluck(p, 1.4);
  }

  move(p: Pinned, to: Vector3): void {
    p.at.x.target = to.x;
    p.at.y.target = to.y;
    p.at.z.target = to.z;
  }

  release(p: Pinned): void {
    if (p.place === "held") p.place = "line";
  }

  /** One sheet that never hangs anywhere: from a hand straight to the mouth. */
  toss(note: PinnedNote, from: Vector3, size: number): void {
    this.visible = true;
    const p = this.hang(note, true);
    for (const [s, v] of [[p.at.x, from.x], [p.at.y, from.y], [p.at.z, from.z], [p.size, size]] as const) s.snap(v);
    p.from.copy(from);
    p.place = "eaten";
    this.pinned.push(p);
  }

  /** Off it goes. The stage says where the mouth is, every frame. */
  feed(p: Pinned): void {
    if (p.place === "eaten") return;
    this.pluck(p, 1.4);
    p.place = "eaten";
    p.flight = 0;
    p.from.set(p.at.x.value, p.at.y.value, p.at.z.value);
  }

  /** The note under a ray, and how far along it. */
  hit(ray: Ray): { id: string; distance: number } | null {
    if (!this.shown) return null;
    let best: { id: string; distance: number } | null = null;
    for (const p of this.pinned) {
      if (p.place === "eaten" || !p.mesh.visible) continue;
      const t = (p.at.z.value - ray.origin.z) / ray.direction.z;
      if (t < 0 || (best && t >= best.distance)) continue;
      this.v.copy(ray.direction).multiplyScalar(t).add(ray.origin);
      const dx = this.v.x - p.at.x.value;
      const dy = this.v.y - p.at.y.value;
      const c = Math.cos(p.swing.value), s = Math.sin(p.swing.value);
      const x = dx * c + dy * s;
      const y = dy * c - dx * s;
      const side = p.mesh.scale.x;
      if (Math.abs(x) < side / 2 && y < side * 0.06 && y > -side) best = { id: p.note.id, distance: t };
    }
    return best;
  }

  /** A hand passing, a sneeze, a big landing. */
  gust(x: number, z: number): void {
    for (const p of this.pinned) {
      p.swing.kick(x * (0.7 + Math.random() * 0.6));
      p.flap.kick(z * (0.7 + Math.random() * 0.6));
    }
    for (const y of this.yarns) y.bounce.kick(Math.abs(x) * 0.1);
  }

  get busy(): boolean {
    return this.visible && (Math.abs(this.down.velocity) > 0.02 || Math.abs(this.scroll.velocity) > 0.02 || this.pegs.awake
      || this.pinned.some((p) => p.place === "held" || p.place === "eaten" || Math.abs(p.swing.velocity) > 0.12 || Math.abs(p.at.x.velocity) + Math.abs(p.at.y.velocity) > 0.05));
  }

  /** Moves the paper. Returns the note that has just gone down the hatch. */
  update(dt: number, mouth: Vector3, dim: number): string | null {
    if (!this.visible) return null;
    this.clock += dt;
    this.dim.value = dim;
    this.down.step(dt);
    this.scroll.step(dt);
    let swallowed: string | null = null;
    const { v, calm } = this;
    const half = this.side / 2;

    this.yarns.forEach((yarn, row) => {
      yarn.bounce.step(dt);
      yarn.mesh.visible = row < this.rows;
      yarn.uniforms.uTop.value = this.topOf(row);
      yarn.uniforms.uBounce.value = yarn.bounce.value;
    });

    this.pinned.forEach((p, i) => {
      const { at } = p;
      const row = this.slot(i, v);
      p.peg.at.copy(v);
      p.peg.at.y -= PEG * 0.35;
      p.peg.at.z += 0.07;
      p.peg.size = 1;
      const onLine = p.place === "line";
      const hovered = onLine && this.hovered === p.note.id;
      let side = this.side;
      if (p.place === "eaten") {
        p.flight = calm ? 1 : Math.min(1, p.flight + dt / FLIGHT_S);
        const t = p.flight;
        const k = t * t * (3 - 2 * t);
        at.x.snap(mix(p.from.x, mouth.x, k));
        at.y.snap(mix(p.from.y, mouth.y, k) + Math.sin(t * Math.PI) * 0.55);
        at.z.snap(mix(p.from.z, mouth.z, k));
        p.crumple = smooth(0, 0.55, t);
        side = mix(p.size.value, 0.2, smooth(0.1, 0.95, t));
        p.size.snap(side);
        p.swing.kick(dt * 60);
        if (t >= 1) swallowed = p.note.id;
      } else {
        const quick = p.place === "held" ? 260 : p.place === "open" ? 80 : 44;
        for (const s of [at.x, at.y, at.z]) {
          s.stiffness = quick;
          s.damping = p.place === "held" ? 26 : p.place === "open" ? 13 : 9;
        }
        if (onLine) {
          this.move(p, v);
          if (hovered) at.z.target = LINE_Z + 0.35;
        } else if (p.place === "open") {
          this.move(p, this.stand.at);
          side = this.stand.size;
        } else side = Math.min(this.side, 1.05);
        p.size.target = side * (hovered ? 1.06 : 1);
        if (p.flight === -1 || calm) {
          // Already up there when the lights came on.
          for (const s of [at.x, at.y, at.z, p.size]) s.snap();
          p.flight = 0;
        } else if (onLine && Math.abs(this.down.value - 1) > 0.02) {
          at.x.snap();
          at.y.snap();
        }
        for (const s of [at.x, at.y, at.z, p.size]) s.step(dt);
        p.crumple += ((p.place === "held" ? 0.05 : 0) - p.crumple) * clamp(dt * 5);
      }

      const breeze = calm ? 0 : Math.sin(this.clock * 0.9 + i * 1.3 + row) * 0.022;
      p.swing.target = calm ? 0 : clamp(-at.x.velocity * 0.11, -0.42, 0.42) + (p.place === "open" ? breeze * 0.4 : breeze);
      p.flap.target = calm ? 0 : clamp(-at.z.velocity * 0.12 + at.y.velocity * 0.06, -0.8, 0.8) + breeze;
      p.swing.damping = p.place === "open" ? 8 : 2.6;
      p.flap.damping = p.place === "open" ? 8 : 3.4;
      p.swing.step(dt);
      p.flap.step(dt);

      const { mesh, uniforms } = p;
      mesh.position.set(at.x.value, at.y.value, at.z.value);
      mesh.rotation.z = p.swing.value;
      mesh.scale.setScalar(Math.max(p.size.value, 0.01));
      const { shade } = p;
      const off = 0.05 + (at.z.value - LINE_Z) * 0.11;
      shade.rotation.z = mesh.rotation.z;
      shade.scale.setScalar(mesh.scale.x * (1.24 + off * 0.3));
      const drop = mesh.scale.x * 0.5;
      shade.position.set(at.x.value + Math.sin(p.swing.value) * drop + off, at.y.value - Math.cos(p.swing.value) * drop - off * 1.3, at.z.value - 0.12 - Math.abs(p.flap.value) * mesh.scale.x);
      (shade.material as ShaderMaterial).uniforms.uDark.value = 0.26 * (1 - p.crumple);
      mesh.visible = shade.visible = !onLine || (Math.abs(at.x.value) < 4.6 + half && at.y.value < 5);
      if (mesh.visible && !p.page) this.write(p);
      uniforms.uFlap.value = clamp(p.flap.value, -0.9, 0.9);
      uniforms.uCrumple.value = p.crumple;
      uniforms.uClock.value = calm ? 0 : this.clock;
    });

    // Pegs that fell roll about for a moment, then they are gone.
    for (const b of this.pegs.balls) if (!b.home) b.radius -= dt * 0.022;
    this.pegs.keepOnly((b) => b.radius > 0.012);
    this.pegs.update(dt, []);

    if (!this.shown && this.down.value < 0.04 && !this.pinned.some((p) => p.place === "eaten")) {
      this.visible = false;
      for (const p of this.pinned) this.forget(p);
    }
    return swallowed;
  }

  dispose(): void {
    for (const p of this.pinned) this.discard(p);
    for (const y of this.yarns) (y.mesh.material as ShaderMaterial).dispose();
    this.sheet.dispose();
    this.rope.dispose();
    this.pegs.dispose();
  }
}
