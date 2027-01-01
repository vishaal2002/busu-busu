import { AdditiveBlending, Color, Group, InstancedMesh, Matrix4, Mesh, PlaneGeometry, ShaderMaterial, Vector2 } from "three";
import { RoundedBoxGeometry } from "three/examples/jsm/geometries/RoundedBoxGeometry.js";
import { LIGHT_GLSL } from "../../src/busu3d/light";

/**
 * A laptop cut from the same painted paper as the room, lit by the same lamp, and in the shade of
 * the same Busu Busu. Proportions follow build3DLaptop in the explainer-video engine.
 */
const VERTEX = /* glsl */ `
varying vec3 vWorld, vN; varying vec2 vUv;
void main() {
  vUv = uv;
  mat4 m = modelMatrix;
  #ifdef USE_INSTANCING
    m = m * instanceMatrix;
  #endif
  vec4 w = m * vec4(position, 1.0);
  vWorld = w.xyz;
  vN = normalize(mat3(m) * normal);
  gl_Position = projectionMatrix * viewMatrix * w;
}`;
const PAINTED = /* glsl */ `
#include <common>
${LIGHT_GLSL}
uniform vec3 uColor, uScreenAt, uScreenColor;
uniform float uScreen;
varying vec3 vWorld, vN;
void main() {
  vec3 n = normalize(vN);
  vec3 V = normalize(cameraPosition - vWorld);
  vec2 cover = shelter(vWorld + n * 0.02, n);
  float wrap = clamp((dot(n, uKeyDir) + 0.3) / 1.3, 0.0, 1.0);
  vec3 c = uColor * (uKeyColor * wrap * wrap * cover.x + mix(uGroundColor, uSkyColor, n.y * 0.5 + 0.5) * cover.y * 0.9);
  float edge = pow(1.0 - clamp(dot(n, V), 0.0, 1.0), 3.0);
  c += uRimColor * uColor * edge * clamp(dot(n, uRimDir) * 0.7 + 0.4, 0.0, 1.0) * 0.5;
  vec3 H = normalize(uKeyDir + V);
  c += uKeyColor * pow(max(dot(n, H), 0.0), 60.0) * 0.1;
  // What the screen throws on the keys.
  vec3 to = uScreenAt - vWorld;
  c += uColor * uScreenColor * uScreen * max(dot(n, normalize(to)), 0.0) * 2.6 / (1.0 + dot(to, to) * 0.5);
  gl_FragColor = vec4(c, 1.0);
}`;
const SHOWN = /* glsl */ `
uniform sampler2D tMap; uniform float uScreen; varying vec2 vUv;
void main() { gl_FragColor = vec4(texture2D(tMap, vUv).rgb * uScreen * 0.72 + 0.004, 1.0); }`;
const SHADE = /* glsl */ `
uniform vec2 uHalf; uniform float uDark; varying vec2 vUv;
void main() {
  vec2 p = abs((vUv - 0.5) * 2.0) * vec2(4.6, 3.6);
  float d = length(max(p - uHalf, 0.0));
  gl_FragColor = vec4(0.0, 0.0, 0.0, exp(-d * d * 5.0) * uDark);
}`;
const SPILL = /* glsl */ `
uniform vec3 uColor; uniform float uScreen; varying vec2 vUv;
void main() { vec2 p = (vUv - vec2(0.5, 0.72)) * vec2(2.2, 2.6); gl_FragColor = vec4(uColor * uScreen * exp(-dot(p, p) * 3.2) * 0.55, 1.0); }`;

export class Laptop extends Group {
  constructor(light, texture) {
    super();
    const self = { value: new Vector2(-1, -1) };
    this.screen = { value: 1 };
    this.glow = { value: new Color("#9db8ff") };
    this.at = { value: null };
    const painted = (shade) => {
      const color = { value: new Color() };
      const m = new ShaderMaterial({ uniforms: { ...light, uSelf: self, uColor: color, uScreen: this.screen, uScreenColor: this.glow, uScreenAt: this.at }, vertexShader: VERTEX, fragmentShader: PAINTED });
      (this.coats ??= []).push({ color, shade });
      return m;
    };
    const shell = painted(1);
    const keys = painted(0.62);
    const dark = painted(0.3);
    const box = (w, h, d, r, m, x = 0, y = 0, z = 0) => {
      const mesh = new Mesh(new RoundedBoxGeometry(w, h, d, 5, r), m);
      mesh.position.set(x, y, z);
      return mesh;
    };
    const W = 4.6, D = 3.1, H = 0.15, L = 2.95;
    this.add(box(W, H, D, 0.07, shell, 0, H / 2, 0));
    this.add(box(W * 0.87, 0.02, 1.46, 0.01, dark, 0, H + 0.002, -0.42));
    this.add(box(1.5, 0.015, 0.86, 0.007, keys, 0, H + 0.002, 0.92));
    const caps = new InstancedMesh(new RoundedBoxGeometry(1, 1, 1, 3, 0.16), keys, 70);
    const m = new Matrix4();
    let i = 0;
    for (let r = 0; r < 5; r++) {
      const row = r === 4 ? [1, 1, 1, 1.25, 5.2, 1.25, 1, 1, 1] : Array(14).fill(1);
      const all = row.reduce((a, b) => a + b, 0);
      let x = -W * 0.42;
      for (const k of row) {
        const w = (k / all) * W * 0.84;
        m.makeScale(w - 0.045, 0.05, 0.235).setPosition(x + w / 2, H + 0.03, -0.98 + r * 0.28);
        caps.setMatrixAt(i++, m);
        x += w;
      }
    }
    caps.count = i;
    caps.frustumCulled = false;
    this.add(caps);
    this.lid = new Group();
    this.lid.position.set(0, H, -D / 2 + 0.06);
    this.lid.add(box(W, L, 0.09, 0.04, shell, 0, L / 2, 0));
    this.lid.add(box(W - 0.1, L - 0.1, 0.012, 0.005, dark, 0, L / 2, 0.042));
    this.display = new Mesh(new PlaneGeometry(W - 0.3, L - 0.3), new ShaderMaterial({ uniforms: { tMap: { value: texture }, uScreen: this.screen }, vertexShader: VERTEX, fragmentShader: SHOWN }));
    this.display.position.set(0, L / 2, 0.052);
    this.lid.add(this.display);
    this.add(this.lid);
    this.shade = new Mesh(new PlaneGeometry(9.2, 7.2), new ShaderMaterial({ uniforms: { uHalf: { value: new Vector2(2.2, 1.45) }, uDark: { value: 0.6 } }, vertexShader: VERTEX, fragmentShader: SHADE, transparent: true, depthWrite: false }));
    this.shade.rotation.x = -Math.PI / 2;
    this.shade.position.y = 0.006;
    this.spill = new Mesh(new PlaneGeometry(13, 9), new ShaderMaterial({ uniforms: { uColor: this.glow, uScreen: this.screen }, vertexShader: VERTEX, fragmentShader: SPILL, transparent: true, depthWrite: false, blending: AdditiveBlending }));
    this.spill.rotation.x = -Math.PI / 2;
    this.spill.position.set(0, 0.008, 2);
    this.add(this.shade, this.spill);
    this.at.value = this.display.position.clone();
    /** 0 open, 1 shut. */
    this.shut = 0;
  }

  update(paint) {
    for (const { color, shade } of this.coats) color.value.copy(paint.wool).multiplyScalar(shade * 0.9);
    this.lid.rotation.x = -0.2 + this.shut * (Math.PI / 2 + 0.2 - 0.02);
    this.updateMatrixWorld(true);
    this.display.getWorldPosition(this.at.value);
  }
}
