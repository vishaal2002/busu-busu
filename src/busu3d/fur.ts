import {
  BufferAttribute,
  BufferGeometry,
  Color,
  DoubleSide,
  Group,
  InstancedBufferAttribute,
  InstancedBufferGeometry,
  Mesh,
  ShaderMaterial,
  Vector2,
  Vector3,
  Vector4,
  type IUniform,
} from "three";
import { LIGHT_GLSL, type Light } from "./light";
import { mix, seeded, type V3 } from "./math";

/** What a single hair is told by the groomer. */
export interface Hair {
  /** Zero or less means no hair grows here. */
  length: number;
  width: number;
  /** Which way it lies, along the skin. Longer means flatter. */
  comb: V3;
  color: Color;
  /** How far it winds as it grows. */
  curl: number;
  /** 0 stands alone, 1 joins its lock completely. */
  clump: number;
}

/** A point on the skin for a direction from the middle of the part. */
export type Surface = (d: V3, out: V3) => void;
export type Groom = (p: V3, d: V3, n: V3, hair: Hair, rand: () => number) => void;

export interface Coat {
  roots: Float32Array;
  normals: Float32Array;
  combs: Float32Array;
  infos: Float32Array;
  tips: Float32Array;
  colors: Float32Array;
  count: number;
}

const STRAND_VERTEX = /* glsl */ `
#include <common>
${LIGHT_GLSL}
attribute vec3 aRoot, aNormal, aComb, aColor;
attribute vec4 aInfo; // length, width, seed, curl
attribute vec4 aTip;  // towards the lock, how buried the hair is
uniform vec3 uForce;     // gravity, inertia and shaking, in this part's space
uniform vec2 uBend;      // curvature of the whole part, for ears, arms and tails
uniform float uReach;    // length over which that bend happens
uniform vec4 uTouch;     // where a hand is, and how wide
uniform vec4 uStroke;    // which way it is going, and how hard
uniform float uGrow, uWind, uThin, uSheen;
uniform vec3 uTint;
varying vec3 vColor;

vec3 bend(vec3 p) {
  float k = length(uBend);
  if (k < 1e-3 || p.y <= 0.0) return p;
  vec2 d = uBend / k;
  k /= uReach;
  float a = k * p.y, c = dot(p.xz, d), s = sin(a), o = cos(a);
  vec2 rest = p.xz - d * c;
  float f = (1.0 - o) / k + c * o;
  return vec3(d.x * f + rest.x, s / k - c * s, d.y * f + rest.y);
}
BALL_PARS

void main() {
  float side = position.x, t = position.y;
  float seed = aInfo.z;
  float len = aInfo.x * uGrow;
  HAIR_LENGTH

  // Hair on the far side is never seen: fold it away before it costs anything.
  vec3 skinN = aNormal;
  vec3 rootB = bend(aRoot);
  skinN = bend(aRoot + aNormal * 0.05) - rootB;
  BALL_ROOT
  vec3 worldRoot = (modelMatrix * vec4(rootB, 1.0)).xyz;
  vec3 n = normalize(mat3(modelMatrix) * skinN);
  if (dot(n, normalize(cameraPosition - worldRoot)) < -0.45) { gl_Position = vec4(2.0, 2.0, 2.0, 1.0); return; }

  vec3 comb = aComb;
  vec3 hand = aRoot - uTouch.xyz;
  float press = uTouch.w > 0.0 ? exp(-dot(hand, hand) / (uTouch.w * uTouch.w)) : 0.0;
  comb += (uStroke.xyz * 1.6 + normalize(hand + aNormal * 0.02) * 0.5) * press * uStroke.w;

  vec3 lie = normalize(aNormal + comb);
  vec3 root = aRoot - aNormal * 0.006;
  float breeze = sin(uTime * 1.3 + aRoot.x * 3.0 + aRoot.y * 2.2 + seed * 1.4) * 0.6 + sin(uTime * 2.3 + aRoot.z * 4.0 + seed * 3.0) * 0.4;
  vec3 push = uForce + (vec3(0.8, 0.1, 0.5) * breeze) * uWind;
  vec3 mid = root + (normalize(aNormal * 1.2 + comb * 0.45) + push * 0.22) * len * 0.5;
  vec3 tip = root + normalize(lie + push) * len + aTip.xyz * uGrow;
  // A lock keeps its length however hard it is pushed.
  tip = root + (tip - root) * min(1.0, len * 1.12 / max(length(tip - root), 1e-4));

  float u = 1.0 - t;
  vec3 p = u * u * root + 2.0 * u * t * mid + t * t * tip;
  vec3 tangent = normalize(u * (mid - root) + t * (tip - mid) + aNormal * 1e-4);
  if (aInfo.w > 0.0) {
    float w = t * 9.0 + seed * 6.2831;
    vec3 a = normalize(cross(tangent, vec3(0.31, 0.2, 0.93)));
    p += (a * cos(w) + cross(tangent, a) * sin(w)) * aInfo.w * t * len;
  }
  vec3 next = p + tangent * 0.02;
  p = bend(p);
  next = bend(next);
  BALL_MOVE

  vec4 world = modelMatrix * vec4(p, 1.0);
  vec3 T = normalize((modelMatrix * vec4(next, 1.0)).xyz - world.xyz);
  vec3 V = normalize(cameraPosition - world.xyz);

  float facing = dot(n, V);
  float scale = length(modelMatrix[0].xyz);
  float taper = (1.0 - t * t * 0.9) * (0.75 + 0.25 * smoothstep(0.0, 0.2, t));
  vec3 across = normalize(cross(T, V) + 1e-5);
  world.xyz += across * side * aInfo.y * uThin * taper * scale;
  gl_Position = projectionMatrix * viewMatrix * world;

  // Shade with a normal that leans along the hair, so locks catch the light.
  vec3 N = normalize(n + T * 0.55 + across * side * 0.25);
  vec3 probe = worldRoot + n * len * scale * 0.9;
  vec2 cover = shelter(probe, n);
  float shade = cover.x;
  float open = cover.y;
  float depth = mix(0.3, 1.0, smoothstep(0.0, 0.85, t)) * mix(1.0, 0.72, aTip.w * (1.0 - t));

  vec3 tipColor = aColor * uTint * (0.86 + 0.28 * fract(seed * 7.31));
  vec3 rootColor = tipColor * tipColor * 0.55 + tipColor * 0.12;
  vec3 albedo = mix(rootColor, tipColor, smoothstep(0.05, 0.8, t));

  float wrap = clamp((dot(N, uKeyDir) + 0.38) / 1.38, 0.0, 1.0);
  vec3 lit = uKeyColor * wrap * wrap * mix(0.12, 1.0, shade);
  vec3 sky = mix(uGroundColor, uSkyColor, N.y * 0.5 + 0.5) * open;
  // Light that has been through its neighbours comes out warmer.
  vec3 bounce = albedo * uKeyColor * 0.22 * (1.0 - wrap) * wrap * 4.0 * shade;
  vec3 color = albedo * (lit + sky) * depth + bounce * depth;

  vec3 H = normalize(uKeyDir + V);
  float sh = (fract(seed * 13.7) - 0.5) * 0.35;
  float th = dot(normalize(T + n * (0.12 + sh)), H);
  float gloss = pow(sqrt(max(1.0 - th * th, 0.0)), 38.0) * smoothstep(0.25, 0.9, t);
  color += uKeyColor * mix(vec3(1.0), tipColor, 0.55) * gloss * uSheen * shade * smoothstep(-0.1, 0.5, dot(n, uKeyDir));

  // Fine tips against the light glow at the edge.
  float edge = pow(1.0 - clamp(facing, 0.0, 1.0), 2.6);
  float behind = clamp(dot(n, uRimDir) * 0.75 + 0.35, 0.0, 1.0);
  color += uRimColor * mix(vec3(0.55), tipColor * 1.5, 0.6) * edge * behind * t * t * open;
  vColor = color;
}
`;

const STRAND_FRAGMENT = /* glsl */ `
varying vec3 vColor;
void main() {
  gl_FragColor = vec4(vColor, 1.0);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}
`;

const SKIN_VERTEX = /* glsl */ `
#include <common>
${LIGHT_GLSL}
attribute vec3 aColor;
uniform vec2 uBend;
uniform float uReach;
uniform vec3 uTint;
varying vec3 vColor;
vec3 bend(vec3 p) {
  float k = length(uBend);
  if (k < 1e-3 || p.y <= 0.0) return p;
  vec2 d = uBend / k;
  k /= uReach;
  float a = k * p.y, c = dot(p.xz, d), s = sin(a), o = cos(a);
  vec2 rest = p.xz - d * c;
  float f = (1.0 - o) / k + c * o;
  return vec3(d.x * f + rest.x, s / k - c * s, d.y * f + rest.y);
}
void main() {
  vec3 p = bend(position);
  vec3 n = normalize(mat3(modelMatrix) * (bend(position + normal * 0.05) - p));
  vec4 world = modelMatrix * vec4(p, 1.0);
  gl_Position = projectionMatrix * viewMatrix * world;
  vec3 c = aColor * uTint;
  c = c * c * 0.5 + c * 0.12;
  float wrap = clamp((dot(n, uKeyDir) + 0.38) / 1.38, 0.0, 1.0);
  vec3 probe = world.xyz + n * 0.08;
  vec2 cover = shelter(probe, n);
  vColor = c * (uKeyColor * wrap * wrap * cover.x + mix(uGroundColor, uSkyColor, n.y * 0.5 + 0.5) * cover.y) * 0.55;
}
`;

const strands = new Map<number, BufferGeometry>();

/** One hair: a ribbon that ends in a point. Shared by every coat. */
function strandShape(segments: number): BufferGeometry {
  const cached = strands.get(segments);
  if (cached) return cached;
  const positions: number[] = [];
  const index: number[] = [];
  for (let i = 0; i < segments; i++) {
    const t = i / segments;
    positions.push(-1, t, 0, 1, t, 0);
    const a = i * 2;
    if (i < segments - 1) index.push(a, a + 1, a + 2, a + 1, a + 3, a + 2);
    else index.push(a, a + 1, a + 2);
  }
  positions.push(0, 1, 0);
  const g = new BufferGeometry();
  g.setAttribute("position", new BufferAttribute(new Float32Array(positions), 3));
  g.setIndex(index);
  strands.set(segments, g);
  return g;
}

export interface FurUniforms extends Record<string, IUniform> {
  uForce: { value: Vector3 };
  uBend: { value: Vector2 };
  uReach: { value: number };
  uTouch: { value: Vector4 };
  uStroke: { value: Vector4 };
  uGrow: { value: number };
  uWind: { value: number };
  uThin: { value: number };
  uSheen: { value: number };
  uTint: { value: Color };
  uSelf: { value: Vector2 };
}

export function furUniforms(light: Light): FurUniforms {
  return {
    ...light,
    uForce: { value: new Vector3() },
    uBend: { value: new Vector2() },
    uReach: { value: 1 },
    uTouch: { value: new Vector4() },
    uStroke: { value: new Vector4() },
    uGrow: { value: 1 },
    uWind: { value: 0.05 },
    uThin: { value: 1 },
    uSheen: { value: 0.35 },
    uTint: { value: new Color(1, 1, 1) },
    uSelf: { value: new Vector2(-1, -1) },
  };
}

/** Extra shader text, for hair that rides on something unusual. */
export interface Riders {
  pars: string;
  /** Moves the root and its normal. */
  root?: string;
  /** Moves the hair itself. */
  move?: string;
  length?: string;
}

export function strandMaterial(uniforms: Record<string, IUniform>, riders?: Riders): ShaderMaterial {
  return new ShaderMaterial({
    uniforms,
    vertexShader: STRAND_VERTEX.replace("BALL_PARS", riders?.pars ?? "").replace("BALL_MOVE", riders?.move ?? "").replace("BALL_ROOT", riders?.root ?? "").replace("HAIR_LENGTH", riders?.length ?? ""),
    fragmentShader: STRAND_FRAGMENT,
    side: DoubleSide,
  });
}

export function coatGeometry(coat: Coat, segments: number): InstancedBufferGeometry {
  const shape = strandShape(segments);
  const g = new InstancedBufferGeometry();
  g.setAttribute("position", shape.getAttribute("position"));
  g.setIndex(shape.getIndex());
  g.setAttribute("aRoot", new InstancedBufferAttribute(coat.roots, 3));
  g.setAttribute("aNormal", new InstancedBufferAttribute(coat.normals, 3));
  g.setAttribute("aComb", new InstancedBufferAttribute(coat.combs, 3));
  g.setAttribute("aInfo", new InstancedBufferAttribute(coat.infos, 4));
  g.setAttribute("aTip", new InstancedBufferAttribute(coat.tips, 4));
  g.setAttribute("aColor", new InstancedBufferAttribute(coat.colors, 3));
  g.instanceCount = coat.count;
  return g;
}

const norm = (v: V3): V3 => {
  const l = Math.hypot(v[0], v[1], v[2]) || 1;
  v[0] /= l;
  v[1] /= l;
  v[2] /= l;
  return v;
};

/** Outward normal and local area of a surface, by stepping a little each way. */
export function surfaceFrame(surface: Surface, d: V3, p: V3, n: V3): number {
  const h = 0.02;
  const ax: V3 = Math.abs(d[1]) < 0.9 ? [0, 1, 0] : [1, 0, 0];
  const u = norm([ax[1] * d[2] - ax[2] * d[1], ax[2] * d[0] - ax[0] * d[2], ax[0] * d[1] - ax[1] * d[0]]);
  const v: V3 = [d[1] * u[2] - d[2] * u[1], d[2] * u[0] - d[0] * u[2], d[0] * u[1] - d[1] * u[0]];
  const pu: V3 = [0, 0, 0];
  const pv: V3 = [0, 0, 0];
  surface(d, p);
  surface(norm([d[0] + u[0] * h, d[1] + u[1] * h, d[2] + u[2] * h]), pu);
  surface(norm([d[0] + v[0] * h, d[1] + v[1] * h, d[2] + v[2] * h]), pv);
  const ex = pu[0] - p[0], ey = pu[1] - p[1], ez = pu[2] - p[2];
  const fx = pv[0] - p[0], fy = pv[1] - p[1], fz = pv[2] - p[2];
  n[0] = ey * fz - ez * fy;
  n[1] = ez * fx - ex * fz;
  n[2] = ex * fy - ey * fx;
  const area = Math.hypot(n[0], n[1], n[2]);
  norm(n);
  return area / (h * h);
}

/** Gather loose hairs into locks: each leans its tip towards the nearest centre. */
export function gatherLocks(coat: Coat, clumps: Float32Array, locks: number, rand: () => number): void {
  if (locks < 1) return;
  const { roots, normals, combs, infos, tips, count } = coat;
  const tipOf = (i: number): V3 => {
    const l = norm([
      normals[i * 3] + combs[i * 3],
      normals[i * 3 + 1] + combs[i * 3 + 1],
      normals[i * 3 + 2] + combs[i * 3 + 2],
    ]);
    const len = infos[i * 4];
    return [roots[i * 3] + l[0] * len, roots[i * 3 + 1] + l[1] * len, roots[i * 3 + 2] + l[2] * len];
  };
  const heads = Array.from({ length: Math.min(locks, count) }, () => Math.floor(rand() * count));
  // Bin the lock centres so each hair only looks nearby.
  const cell = 0.16;
  const key = (x: number, y: number, z: number) => (x + 64) * 16384 + (y + 64) * 128 + (z + 64);
  const bins = new Map<number, number[]>();
  for (const h of heads) {
    const k = key(Math.floor(roots[h * 3] / cell), Math.floor(roots[h * 3 + 1] / cell), Math.floor(roots[h * 3 + 2] / cell));
    const bin = bins.get(k);
    if (bin) bin.push(h);
    else bins.set(k, [h]);
  }
  for (let i = 0; i < count; i++) {
    const x = roots[i * 3], y = roots[i * 3 + 1], z = roots[i * 3 + 2];
    const cx = Math.floor(x / cell), cy = Math.floor(y / cell), cz = Math.floor(z / cell);
    let best = -1;
    let near = cell * cell * 1.4;
    for (let a = -1; a <= 1; a++) for (let b = -1; b <= 1; b++) for (let c = -1; c <= 1; c++) {
      for (const h of bins.get(key(cx + a, cy + b, cz + c)) ?? []) {
        const dx = roots[h * 3] - x, dy = roots[h * 3 + 1] - y, dz = roots[h * 3 + 2] - z;
        const d = dx * dx + dy * dy + dz * dz;
        if (d < near) {
          near = d;
          best = h;
        }
      }
    }
    if (best < 0) continue;
    const mine = tipOf(i);
    const lock = tipOf(best);
    const pull = clumps[i];
    for (let a = 0; a < 3; a++) tips[i * 4 + a] = (lock[a] - mine[a]) * pull;
    tips[i * 4 + 3] = Math.min(1, Math.sqrt(near) / 0.07);
  }
}

export function emptyCoat(count: number): Coat {
  return {
    roots: new Float32Array(count * 3),
    normals: new Float32Array(count * 3),
    combs: new Float32Array(count * 3),
    infos: new Float32Array(count * 4),
    tips: new Float32Array(count * 4),
    colors: new Float32Array(count * 3),
    count,
  };
}

export const newHair = (): Hair => ({ length: 0, width: 0, comb: [0, 0, 0], color: new Color(), curl: 0, clump: 0 });

/** Write one groomed hair into the coat. */
export function plant(coat: Coat, clumps: Float32Array, i: number, p: V3, n: V3, hair: Hair, rand: () => number): void {
  coat.roots.set(p, i * 3);
  coat.normals.set(n, i * 3);
  coat.combs.set(hair.comb, i * 3);
  coat.infos.set([hair.length, hair.width, rand(), hair.curl], i * 4);
  coat.colors.set([hair.color.r, hair.color.g, hair.color.b], i * 3);
  clumps[i] = hair.clump;
}

export function growCoat(surface: Surface, groom: Groom, count: number, locks: number, seed: number): Coat {
  const rand = seeded(seed);
  const coat = emptyCoat(count);
  const clumps = new Float32Array(count);
  const p: V3 = [0, 0, 0];
  const n: V3 = [0, 0, 0];
  const d: V3 = [0, 0, 0];
  const hair = newHair();
  const aim = () => {
    d[1] = rand() * 2 - 1;
    const a = rand() * Math.PI * 2;
    const r = Math.sqrt(1 - d[1] * d[1]);
    d[0] = Math.cos(a) * r;
    d[2] = Math.sin(a) * r;
  };
  let largest = 0;
  for (let i = 0; i < 300; i++) {
    aim();
    largest = Math.max(largest, surfaceFrame(surface, d, p, n));
  }
  let planted = 0;
  for (let tries = 0; planted < count && tries < count * 40; tries++) {
    aim();
    const area = surfaceFrame(surface, d, p, n);
    if (rand() * largest > area) continue;
    groom(p, d, n, hair, rand);
    if (hair.length <= 0) continue;
    plant(coat, clumps, planted++, p, n, hair, rand);
  }
  coat.count = planted;
  gatherLocks(coat, clumps, locks, rand);
  return coat;
}

function skinGeometry(surface: Surface, groom: Groom, detail: number): BufferGeometry {
  const rows = detail;
  const cols = detail * 2;
  const positions: number[] = [];
  const normals: number[] = [];
  const colors: number[] = [];
  const index: number[] = [];
  const p: V3 = [0, 0, 0];
  const n: V3 = [0, 0, 0];
  const hair = newHair();
  const rand = seeded(5);
  for (let r = 0; r <= rows; r++) {
    const phi = (mix(0.002, 0.998, r / rows)) * Math.PI;
    for (let c = 0; c <= cols; c++) {
      const a = (c / cols) * Math.PI * 2;
      const d: V3 = [Math.sin(phi) * Math.cos(a), Math.cos(phi), Math.sin(phi) * Math.sin(a)];
      surfaceFrame(surface, d, p, n);
      groom(p, d, n, hair, rand);
      positions.push(p[0], p[1], p[2]);
      normals.push(n[0], n[1], n[2]);
      colors.push(hair.color.r, hair.color.g, hair.color.b);
      if (r < rows && c < cols) {
        const i = r * (cols + 1) + c;
        index.push(i, i + 1, i + cols + 1, i + 1, i + cols + 2, i + cols + 1);
      }
    }
  }
  const g = new BufferGeometry();
  g.setAttribute("position", new BufferAttribute(new Float32Array(positions), 3));
  g.setAttribute("normal", new BufferAttribute(new Float32Array(normals), 3));
  g.setAttribute("aColor", new BufferAttribute(new Float32Array(colors), 3));
  g.setIndex(index);
  return g;
}

export function skinMaterial(uniforms: Record<string, IUniform>): ShaderMaterial {
  return new ShaderMaterial({ uniforms, vertexShader: SKIN_VERTEX, fragmentShader: STRAND_FRAGMENT, side: DoubleSide });
}

export interface PartSpec {
  surface: Surface;
  groom: Groom;
  count: number;
  locks: number;
  seed: number;
  segments: number;
  /** Set for parts that curl along their own length. */
  reach?: number;
}

/** A furry piece of the body: skin, hair, and the uniforms that move them. */
export class FurPart extends Group {
  readonly fur: FurUniforms;
  readonly surface: Surface;

  constructor(spec: PartSpec, light: Light) {
    super();
    this.surface = spec.surface;
    this.fur = furUniforms(light);
    this.fur.uReach.value = spec.reach ?? 1;
    const skin = new Mesh(skinGeometry(spec.surface, spec.groom, 28), skinMaterial(this.fur));
    const coat = growCoat(spec.surface, spec.groom, spec.count, spec.locks, spec.seed);
    const hair = new Mesh(coatGeometry(coat, spec.segments), strandMaterial(this.fur));
    skin.frustumCulled = false;
    hair.frustumCulled = false;
    this.add(skin, hair);
  }

  dispose(): void {
    for (const child of this.children) {
      if (!(child instanceof Mesh)) continue;
      child.geometry.dispose();
      (child.material as ShaderMaterial).dispose();
    }
  }
}
