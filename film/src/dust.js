import { AdditiveBlending, BufferAttribute, BufferGeometry, Color, Points, ShaderMaterial } from "three";
import { seeded } from "../../src/busu3d/math";

/** Lint in the light. Out of focus, it turns into lanterns. */
export class Dust extends Points {
  constructor(light, count = 260) {
    const rand = seeded(77);
    const at = new Float32Array(count * 3);
    const how = new Float32Array(count * 2);
    for (let i = 0; i < count; i++) {
      at.set([(rand() - 0.5) * 12, rand() * 5.2, -2 + rand() * 9], i * 3);
      how.set([rand(), 0.4 + rand() * 0.9], i * 2);
    }
    const g = new BufferGeometry();
    g.setAttribute("position", new BufferAttribute(at, 3));
    g.setAttribute("aHow", new BufferAttribute(how, 2));
    const uniforms = { uTime: light.uTime, uColor: { value: new Color("#ffffff") }, uShown: { value: 0 }, uTall: { value: 1080 } };
    super(g, new ShaderMaterial({
      uniforms, transparent: true, depthWrite: false, blending: AdditiveBlending,
      vertexShader: /* glsl */ `
        attribute vec2 aHow; uniform float uTime, uTall; varying float vA;
        void main() {
          float s = aHow.x * 6.2831;
          vec3 p = position + vec3(sin(uTime * 0.21 * aHow.y + s), sin(uTime * 0.17 + s * 2.0) * 0.7, cos(uTime * 0.19 + s * 3.0)) * 0.5;
          vec4 v = viewMatrix * vec4(p, 1.0);
          gl_Position = projectionMatrix * v;
          gl_PointSize = max(uTall * 0.014 * aHow.y * projectionMatrix[1][1] * 0.2 / -v.z * 1.6, 1.0);
          vA = (0.35 + 0.65 * pow(0.5 + 0.5 * sin(uTime * 0.9 * aHow.y + s * 5.0), 3.0)) * smoothstep(2.5, 5.0, -v.z);
        }`,
      fragmentShader: /* glsl */ `
        uniform vec3 uColor; uniform float uShown; varying float vA;
        void main() { float d = length(gl_PointCoord - 0.5) * 2.0; gl_FragColor = vec4(uColor * uShown * vA * exp(-d * d * 4.0), 1.0); }`,
    }));
    this.frustumCulled = false;
    this.uniforms = uniforms;
  }
}
