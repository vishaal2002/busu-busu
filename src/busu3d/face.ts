import {
  BufferAttribute,
  BufferGeometry,
  Color,
  Mesh,
  Quaternion,
  ShaderMaterial,
  SphereGeometry,
  Vector2,
  Vector3,
  Vector4,
  type IUniform,
} from "three";
import { coatGeometry, furUniforms, growCoat, strandMaterial, surfaceFrame, type Surface } from "./fur";
import { LIGHT_GLSL, type Light } from "./light";
import type { V3 } from "./math";

const VERTEX = /* glsl */ `
varying vec3 vLocal, vWorld, vNormalW;
varying vec2 vUv2;
void main() {
  vLocal = position;
  vUv2 = uv;
  vec4 w = modelMatrix * vec4(position, 1.0);
  vWorld = w.xyz;
  vNormalW = normalize(mat3(modelMatrix) * normal);
  gl_Position = projectionMatrix * viewMatrix * w;
}
`;

const LID_GLSL = /* glsl */ `
uniform vec4 uLids;   // upper height, upper curve, lower height, lower curve
uniform float uSlant, uMirror;
float upperEdge(float x) { return uLids.x + uLids.y * x * x + uSlant * x * uMirror; }
float lowerEdge(float x) { return uLids.z + uLids.w * x * x + uSlant * 0.4 * x * uMirror; }
`;

const EYE_FRAGMENT = /* glsl */ `
#include <common>
${LIGHT_GLSL}
${LID_GLSL}
uniform mat4 modelMatrix;
uniform vec3 uGaze, uIrisDeep, uIrisLight, uWhite;
uniform float uPupil, uIris, uWet;
varying vec3 vLocal, vWorld, vNormalW;

float hash(float n) { return fract(sin(n) * 43758.5453); }
float grain(float x) { float i = floor(x), f = fract(x); return mix(hash(i), hash(i + 1.0), f * f * (3.0 - 2.0 * f)); }

void main() {
  vec3 q = normalize(vLocal);
  vec3 N = normalize(vNormalW);
  vec3 V = normalize(cameraPosition - vWorld);
  vec3 vLocalView = normalize(transpose(mat3(modelMatrix)) * V);

  // The iris sits behind clear liquid, so it slides a little as you move.
  vec3 gaze = normalize(uGaze);
  vec3 seen = normalize(q - vLocalView * 0.16);
  float ang = acos(clamp(dot(seen, gaze), -1.0, 1.0));
  vec3 gx = normalize(cross(vec3(0.0, 1.0, 0.0), gaze));
  vec3 gy = cross(gaze, gx);
  vec2 iv = vec2(dot(seen, gx), dot(seen, gy));
  float r = ang / uIris;
  float turn = atan(iv.y, iv.x);

  float shade = keyShadow(vWorld + N * 0.1);
  float wrap = clamp((dot(N, uKeyDir) + 0.5) / 1.5, 0.0, 1.0);
  vec3 lamp = uKeyColor * wrap * mix(0.35, 1.0, shade) + mix(uGroundColor, uSkyColor, N.y * 0.5 + 0.5) * 0.9;

  // Lids and the brow of fur above them shade the top of the ball.
  float up = upperEdge(q.x) - q.y;
  float under = smoothstep(0.0, 0.5, up) * 0.65 + 0.35;
  float rim = smoothstep(0.25, 0.9, q.z) * 0.75 + 0.25;

  vec3 white = uWhite * lamp * mix(vec3(0.42, 0.2, 0.17), vec3(0.92), under * rim);

  float fibre = grain(turn * 14.0) * 0.55 + grain(turn * 37.0 + 9.0) * 0.45;
  float glow = smoothstep(0.55, -0.9, iv.y / max(sin(uIris), 0.1)) ;
  vec3 iris = mix(uIrisDeep, uIrisLight, clamp(glow * 1.05 + (fibre - 0.5) * 0.35, 0.0, 1.0));
  iris *= mix(0.55, 1.15, smoothstep(uPupil / uIris, 0.75, r));
  iris *= 1.0 - 0.75 * smoothstep(0.74, 1.0, r);
  iris *= mix(0.55, 1.0, under) * (lamp * 0.75 + 0.3);

  float aa = max(fwidth(ang), 0.004);
  vec3 color = mix(iris, white, smoothstep(uIris - aa * 1.6, uIris + aa * 1.6, ang));
  color = mix(vec3(0.012, 0.007, 0.012), color, smoothstep(uPupil - aa * 2.0, uPupil + aa * 2.0, ang));

  // Two reflections: a big soft window, and a small one from the floor.
  vec3 R = reflect(-V, normalize(N + 0.12 * (mat3(modelMatrix) * (q - gaze))));
  vec3 kd = normalize(uKeyDir + vec3(0.12, 0.05, 0.75));
  vec3 kx = normalize(cross(vec3(0.0, 1.0, 0.0), kd));
  vec3 ky = cross(kd, kx);
  vec2 w = vec2(dot(R, kx), dot(R, ky));
  vec2 box = abs(w) - vec2(0.12, 0.15);
  float pane = length(max(box, 0.0)) + min(max(box.x, box.y), 0.0) - 0.13;
  float window = (1.0 - smoothstep(-0.015, 0.02, pane)) * step(0.0, dot(R, kd));
  vec3 kd2 = normalize(vec3(-kd.x * 0.9, -0.34, 0.9));
  float spark = smoothstep(0.972, 0.99, dot(R, kd2));
  float open = smoothstep(0.0, 0.1, up);
  color += (vec3(1.0) * window * 1.5 + mix(uIrisLight, vec3(1.0), 0.5) * spark * 0.4) * open;
  float fres = pow(1.0 - clamp(dot(N, V), 0.0, 1.0), 4.0);
  color += uSkyColor * fres * 0.35;
  // Tears of laughter or a yawn gather along the lower lid.
  float pool = smoothstep(0.16, 0.0, q.y - lowerEdge(q.x)) * uWet;
  color = mix(color, color + vec3(0.6, 0.7, 0.75), pool * 0.6);

  gl_FragColor = vec4(color, 1.0);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}
`;

const LID_FRAGMENT = /* glsl */ `
#include <common>
${LIGHT_GLSL}
${LID_GLSL}
uniform vec3 uFur, uLash;
varying vec3 vLocal, vWorld, vNormalW;
float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
float fuzz(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
  return mix(mix(hash(i), hash(i + vec2(1, 0)), f.x), mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), f.x), f.y); }
void main() {
  vec3 q = normalize(vLocal);
  float fromUpper = q.y - upperEdge(q.x);
  float fromLower = lowerEdge(q.x) - q.y;
  float inside = max(fromUpper, fromLower);
  if (q.z > 0.0 && inside < 0.0) discard;
  vec3 N = normalize(vNormalW);
  vec3 V = normalize(cameraPosition - vWorld);
  // Short velvet, brushed away from the edge.
  float nap = fuzz(vec2(q.x * 60.0, q.y * 14.0)) * 0.6 + fuzz(vec2(q.x * 110.0, q.y * 26.0)) * 0.4;
  vec3 base = uFur * mix(0.7, 1.12, nap);
  float wrap = clamp((dot(N, uKeyDir) + 0.4) / 1.4, 0.0, 1.0);
  vec3 lamp = uKeyColor * wrap * wrap * mix(0.2, 1.0, keyShadow(vWorld + N * 0.08)) + mix(uGroundColor, uSkyColor, N.y * 0.5 + 0.5) * 1.3;
  vec3 color = base * lamp;
  // A fold where the lid tucks under the brow, and a dark lash along its edge.
  float lash = smoothstep(0.1, 0.02, fromUpper) * step(-0.001, fromUpper);
  float lower = smoothstep(0.06, 0.0, fromLower) * step(-0.001, fromLower) * (1.0 - step(0.0, fromUpper));
  color = mix(color, uLash * (lamp * 0.6 + 0.1), max(lash, lower * 0.55));
  color *= mix(0.6, 1.0, smoothstep(0.15, 0.55, q.z));
  gl_FragColor = vec4(color, 1.0);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}
`;

const NOSE_FRAGMENT = /* glsl */ `
#include <common>
${LIGHT_GLSL}
uniform vec3 uFur;
varying vec3 vLocal, vWorld, vNormalW;
float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
void main() {
  vec3 N = normalize(vNormalW);
  vec3 V = normalize(cameraPosition - vWorld);
  float wrap = clamp((dot(N, uKeyDir) + 0.4) / 1.4, 0.0, 1.0);
  vec3 lamp = uKeyColor * wrap + mix(uGroundColor, uSkyColor, N.y * 0.5 + 0.5) * 0.8;
  vec3 color = uFur * lamp;
  vec3 R = reflect(-V, N);
  vec3 kd = normalize(uKeyDir + vec3(0.0, 0.1, 0.5));
  color += vec3(0.75) * smoothstep(0.9, 0.97, dot(R, kd)) + uSkyColor * 0.14 * smoothstep(0.1, 0.9, R.y);
  color += uRimColor * 0.05 * pow(1.0 - clamp(dot(N, V), 0.0, 1.0), 3.0);
  gl_FragColor = vec4(color, 1.0);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}
`;

const MOUTH_FRAGMENT = /* glsl */ `
#include <common>
${LIGHT_GLSL}
uniform float uSmile, uOpen, uWide, uTongue, uTooth, uSkew;
uniform vec3 uLine, uTooths;
varying vec3 vWorld, vNormalW;
varying vec2 vUv2;   // face units, zero at the middle of the mouth

float cap(vec2 p, vec2 a, vec2 b) { vec2 d = b - a; return length(p - a - d * clamp(dot(p - a, d) / dot(d, d), 0.0, 1.0)); }

void main() {
  vec2 p = vUv2;
  float aa = max(fwidth(p.x), 0.0008) * 1.2;
  float x = clamp(p.x / uWide, -1.0, 1.0);
  float arch = sqrt(max(1.0 - x * x, 0.0));
  // The line of the lips. Smiles lift the corners, sulks drop them.
  float lip = uSmile * uWide * (x * x * 0.62 - 0.2) + uSkew * x * uWide * 0.3 - 0.007 * exp(-p.x * p.x / 0.0009) * (1.0 - uOpen);
  float top = lip + uOpen * 0.05 * arch;
  float bottom = lip - uOpen * 0.24 * pow(arch, 0.8);

  float over = max(abs(p.x) - uWide, 0.0);
  float line = length(vec2(over, p.y - lip)) - 0.0066 * (1.0 - 0.45 * x * x);
  float inside = max(max(p.y - top, bottom - p.y), abs(p.x) - uWide);
  float seam = cap(p, vec2(0.0, uSmile * uWide * -0.2), vec2(0.0, 0.05)) - 0.0035;
  vec3 N = normalize(vNormalW);
  float wrap = clamp((dot(N, uKeyDir) + 0.5) / 1.5, 0.0, 1.0);
  vec3 lamp = uKeyColor * wrap + mix(uGroundColor, uSkyColor, 0.6) * 0.8;

  float gape = smoothstep(0.02, 0.1, uOpen);
  float edge = min(line, seam);
  float alpha = 1.0 - smoothstep(-aa, aa, edge);
  vec3 color = uLine * lamp * 0.6;

  float hollow = (1.0 - smoothstep(-aa, aa, inside)) * gape;
  float down = clamp((top - p.y) / max(top - bottom, 0.001), 0.0, 1.0);
  vec3 throat = mix(vec3(0.09, 0.012, 0.02), vec3(0.32, 0.05, 0.06), down) * (0.4 + lamp * 0.6);
  vec2 tp = vec2(p.x * 1.05, p.y - (bottom + 0.028 * uOpen + 0.02));
  float tongue = length(tp / vec2(uWide * 0.74, 0.03 + uOpen * 0.09 * uTongue)) - 1.0;
  float groove = 1.0 - 0.3 * exp(-p.x * p.x / 0.00012);
  vec3 lick = vec3(0.86, 0.22, 0.25) * lamp * groove * mix(0.75, 1.15, smoothstep(0.0, -0.9, tongue));
  throat = mix(throat, lick, (1.0 - smoothstep(-0.06, 0.04, tongue)) * uTongue);
  color = mix(color, throat, hollow);
  alpha = max(alpha, hollow);

  // One small tooth that never learned to stay in.
  float tx = uWide * 0.52;
  float lx = clamp(tx / uWide, -1.0, 1.0);
  float seat = uSmile * uWide * (lx * lx * 0.62 - 0.2) + uSkew * lx * uWide * 0.3;
  vec2 t = p - vec2(tx, mix(seat - 0.006, seat - uOpen * 0.24 * pow(sqrt(1.0 - lx * lx), 0.8), gape));
  t.x += t.y * 0.12;
  float half1 = 0.021 * (1.0 - smoothstep(0.0, 0.052, t.y) * 0.55);
  float tooth = max(abs(t.x) - half1, max(-t.y, t.y - 0.044)) ;
  tooth = length(max(vec2(abs(t.x) - half1 + 0.009, abs(t.y - 0.02) - 0.014), 0.0)) - 0.009;
  float ivory = (1.0 - smoothstep(-aa, aa, tooth)) * uTooth;
  color = mix(color, uTooths * (lamp * 0.85 + 0.12) * mix(0.8, 1.05, smoothstep(0.0, 0.04, t.y)), ivory);
  alpha = max(alpha, ivory);

  if (alpha < 0.01) discard;
  gl_FragColor = vec4(color, alpha);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}
`;

export interface EyeLook {
  deep: Color;
  light: Color;
  white: Color;
  fur: Color;
  lash: Color;
}

/** Short fur on the lids. It only stands where a lid is covering the eye. */
const LID_HAIR = {
  pars: LID_GLSL,
  length: /* glsl */ `
  vec3 onEye = normalize(aRoot);
  float covered = max(onEye.y - upperEdge(onEye.x), lowerEdge(onEye.x) - onEye.y);
  len *= onEye.z > 0.0 ? smoothstep(0.015, 0.12, covered) : 1.0;
  if (len < 1e-4) { gl_Position = vec4(2.0, 2.0, 2.0, 1.0); return; }`,
};

/** A wet, looking eye with its own lids. */
export class Eye {
  readonly ball: Mesh;
  readonly lid: Mesh;
  readonly hair: Mesh;
  readonly uniforms;
  private readonly aim = new Vector3();
  private readonly turn = new Quaternion();

  constructor(radius: number, mirror: number, look: EyeLook, light: Light, density = 1) {
    this.uniforms = {
      ...light,
      uSelf: { value: new Vector2(0, 2) },
      uLids: { value: new Vector4(0.8, -0.3, -0.85, 0.3) },
      uSlant: { value: 0 },
      uMirror: { value: mirror },
      uGaze: { value: new Vector3(0, 0, 1) },
      uIrisDeep: { value: look.deep },
      uIrisLight: { value: look.light },
      uWhite: { value: look.white },
      uPupil: { value: 0.56 },
      uIris: { value: 1.08 },
      uWet: { value: 0 },
      uFur: { value: look.fur },
      uLash: { value: look.lash },
    };
    const uniforms = this.uniforms as unknown as Record<string, IUniform>;
    this.ball = new Mesh(new SphereGeometry(radius, 48, 32), new ShaderMaterial({ uniforms, vertexShader: VERTEX, fragmentShader: EYE_FRAGMENT }));
    this.lid = new Mesh(new SphereGeometry(radius * 1.07, 48, 32), new ShaderMaterial({ uniforms, vertexShader: VERTEX, fragmentShader: LID_FRAGMENT }));
    const shell = radius * 1.07;
    const coat = growCoat(
      (d, out) => { out[0] = d[0] * shell; out[1] = d[1] * shell; out[2] = d[2] * shell; },
      (p, d, _n, hair, rand) => {
        hair.length = d[2] < 0.05 ? 0 : 0.036 * (0.7 + 0.6 * rand());
        hair.width = 0.0046 / Math.sqrt(density);
        hair.comb = [p[0] * 3 + (rand() - 0.5) * 0.4, d[1] > -0.35 ? 1.1 : -1.1, 0.1];
        hair.clump = 0.25;
        hair.color.copy(look.fur);
      },
      Math.round(5200 * density), 150, 7,
    );
    const hairs = { ...furUniforms(light), uSelf: this.uniforms.uSelf, uLids: this.uniforms.uLids, uSlant: this.uniforms.uSlant, uMirror: this.uniforms.uMirror };
    this.hair = new Mesh(coatGeometry(coat, 3), strandMaterial(hairs as unknown as Record<string, IUniform>, LID_HAIR));
    this.hair.frustumCulled = false;
    this.ball.add(this.lid, this.hair);
  }

  /** Look at a point in the world. */
  look(target: Vector3, strength: number): void {
    this.ball.getWorldPosition(this.aim);
    this.aim.subVectors(target, this.aim).normalize();
    this.ball.getWorldQuaternion(this.turn).invert();
    this.aim.applyQuaternion(this.turn);
    this.aim.x *= strength;
    this.aim.y *= strength;
    // An eye only turns so far before the head has to follow.
    const off = Math.hypot(this.aim.x, this.aim.y);
    if (off > 0.42) {
      this.aim.x *= 0.42 / off;
      this.aim.y *= 0.42 / off;
    }
    this.aim.z = Math.sqrt(1 - this.aim.x ** 2 - this.aim.y ** 2);
    this.uniforms.uGaze.value.copy(this.aim);
  }
}

export function createNose(color: Color, light: Light): Mesh {
  const g = new SphereGeometry(1, 32, 24);
  const p = g.getAttribute("position");
  for (let i = 0; i < p.count; i++) {
    const y = p.getY(i);
    p.setX(i, p.getX(i) * (1 + 0.28 * y));
  }
  g.computeVertexNormals();
  const uniforms = { ...light, uSelf: { value: new Vector2(0, 2) }, uFur: { value: color } } as unknown as Record<string, IUniform>;
  return new Mesh(g, new ShaderMaterial({ uniforms, vertexShader: VERTEX, fragmentShader: NOSE_FRAGMENT }));
}

/** The mouth is drawn on a patch of the face itself, so it wraps the muzzle. */
export function createMouth(surface: Surface, centre: number, lift: number, line: Color, light: Light) {
  const uniforms = {
    ...light,
    uSelf: { value: new Vector2(0, 2) },
    uSmile: { value: 0.5 },
    uOpen: { value: 0 },
    uWide: { value: 0.15 },
    uTongue: { value: 1 },
    uTooth: { value: 1 },
    uSkew: { value: 0 },
    uLine: { value: line },
    uTooths: { value: new Color("#fffaf0") },
  };
  const cols = 28;
  const rows = 28;
  const halfW = 0.3;
  const up = 0.12;
  const downTo = 0.32;
  const positions: number[] = [];
  const normals: number[] = [];
  const uvs: number[] = [];
  const index: number[] = [];
  const p: V3 = [0, 0, 0];
  const n: V3 = [0, 0, 0];
  for (let r = 0; r <= rows; r++) {
    for (let c = 0; c <= cols; c++) {
      const x = (c / cols) * 2 * halfW - halfW;
      const y = up - (r / rows) * (up + downTo);
      // Search for the direction whose surface point lands on this face position.
      const d: V3 = [x, centre + y, 0.7];
      for (let k = 0; k < 7; k++) {
        const l = Math.hypot(d[0], d[1], d[2]);
        surfaceFrame(surface, [d[0] / l, d[1] / l, d[2] / l], p, n);
        d[0] = d[0] / l + (x - p[0]) * 1.1;
        d[1] = d[1] / l + (centre + y - p[1]) * 1.1;
        d[2] /= l;
      }
      positions.push(p[0] + n[0] * lift, p[1] + n[1] * lift, p[2] + n[2] * lift);
      normals.push(n[0], n[1], n[2]);
      uvs.push(x, y);
      if (r < rows && c < cols) {
        const i = r * (cols + 1) + c;
        index.push(i, i + cols + 1, i + 1, i + 1, i + cols + 1, i + cols + 2);
      }
    }
  }
  const g = new BufferGeometry();
  g.setAttribute("position", new BufferAttribute(new Float32Array(positions), 3));
  g.setAttribute("normal", new BufferAttribute(new Float32Array(normals), 3));
  g.setAttribute("uv", new BufferAttribute(new Float32Array(uvs), 2));
  g.setIndex(index);
  const material = new ShaderMaterial({
    uniforms: uniforms as unknown as Record<string, IUniform>,
    vertexShader: VERTEX,
    fragmentShader: MOUTH_FRAGMENT,
    transparent: true,
    depthWrite: false,
  });
  return { mesh: new Mesh(g, material), uniforms };
}
